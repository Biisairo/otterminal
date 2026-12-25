use std::sync::{Arc, Mutex, MutexGuard};
use std::time::Duration;

use http::StatusCode;
use otter_shared_httpresp::{self as httpresp, Response};
use otter_shared_otterlog::{infof, warnf};
use otter_shared_updatecheck::Snapshot;
use otter_webserver_apierr as apierr;
use serde::Serialize;

use crate::httperr::{code_fail, http_err, write_json};
use crate::req::Req;
use crate::tools_api::off_thread;
use crate::{Server, ServerOps};

pub(crate) const RESTART_AFTER: Duration = Duration::from_millis(300);
pub(crate) const RESTART_LIMIT: Duration = Duration::from_secs(30);

#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
enum Busy {
    #[default]
    Idle,
    Installing,
    Restarting,
}

#[derive(Clone, Default)]
struct State {
    busy: Busy,
    installed: String,
    install_error: String,
    restart_error: String,
}

#[derive(Default)]
pub(crate) struct OpsState(Mutex<State>);

impl OpsState {
    fn lock(&self) -> MutexGuard<'_, State> {
        self.0.lock().unwrap_or_else(|p| p.into_inner())
    }

    fn begin(&self, next: Busy) -> Result<(), Busy> {
        let mut st = self.lock();
        if st.busy != Busy::Idle {
            return Err(st.busy);
        }
        st.busy = next;
        match next {
            Busy::Installing => st.install_error.clear(),
            Busy::Restarting => st.restart_error.clear(),
            Busy::Idle => {}
        }
        Ok(())
    }

    fn installed(&self, r: Result<String, String>) {
        let mut st = self.lock();
        st.busy = Busy::Idle;
        match r {
            Ok(tag) => st.installed = tag,
            Err(e) => st.install_error = e,
        }
    }

    fn restart_failed(&self, e: String) {
        let mut st = self.lock();
        st.busy = Busy::Idle;
        st.restart_error = e;
    }
}

#[derive(Serialize)]
struct InstallView {
    ok: bool,
    #[serde(skip_serializing_if = "str::is_empty")]
    reason: &'static str,
    #[serde(skip_serializing_if = "std::ops::Not::not")]
    busy: bool,
    #[serde(skip_serializing_if = "String::is_empty")]
    installed: String,
    #[serde(skip_serializing_if = "String::is_empty")]
    error: String,
}

#[derive(Serialize)]
struct RestartView {
    ok: bool,
    #[serde(skip_serializing_if = "str::is_empty")]
    reason: &'static str,
    #[serde(skip_serializing_if = "std::ops::Not::not")]
    busy: bool,
    #[serde(skip_serializing_if = "String::is_empty")]
    error: String,
    log: String,
}

#[derive(Serialize)]
struct UpdateView {
    #[serde(flatten)]
    snap: Snapshot,
    #[serde(skip_serializing_if = "Option::is_none")]
    install: Option<InstallView>,
    #[serde(skip_serializing_if = "Option::is_none")]
    restart: Option<RestartView>,
}

fn views(ops: &dyn ServerOps, st: State) -> (InstallView, RestartView) {
    let (install, restart) = (ops.install_refusal(), ops.restart_refusal());
    (
        InstallView {
            ok: install.is_none(),
            reason: install.unwrap_or_default(),
            busy: st.busy == Busy::Installing,
            installed: st.installed,
            error: st.install_error,
        },
        RestartView {
            ok: restart.is_none(),
            reason: restart.unwrap_or_default(),
            busy: st.busy == Busy::Restarting,
            error: st.restart_error,
            log: ops.restart_log(),
        },
    )
}

pub(crate) fn unavailable() -> Response {
    http_err(
        "update check unavailable",
        StatusCode::SERVICE_UNAVAILABLE,
        apierr::CODE_UPDATE_UNREADY,
    )
}

fn busy(b: Busy) -> Response {
    let (code, msg) = match b {
        Busy::Restarting => (apierr::CODE_RESTART_BUSY, "restart in progress"),
        Busy::Installing | Busy::Idle => (apierr::CODE_UPDATE_BUSY, "install in progress"),
    };
    code_fail(StatusCode::CONFLICT, code, msg)
}

impl Server {
    async fn update_view(&self) -> Option<UpdateView> {
        let snap = self.deps.updates.as_ref()?.snapshot();
        let (mut install, mut restart) = (None, None);
        if let Some(ops) = self.deps.ops.clone() {
            let st = self.ops.lock().clone();
            (install, restart) = off_thread(move || views(&*ops, st)).await.unzip();
        }
        Some(UpdateView {
            snap,
            install,
            restart,
        })
    }

    pub(crate) async fn update_answer(&self) -> Response {
        if let (Some(u), None) = (&self.deps.updates, &self.deps.ops) {
            return write_json(&u.snapshot());
        }
        match self.update_view().await {
            Some(v) => write_json(&v),
            None => unavailable(),
        }
    }

    async fn update_accepted(&self) -> Response {
        match self.update_view().await {
            Some(v) => httpresp::json(StatusCode::ACCEPTED, &v),
            None => unavailable(),
        }
    }

    pub(crate) async fn api_update_check(&self, _r: &mut Req) -> Response {
        let Some(u) = self.deps.updates.clone() else {
            return unavailable();
        };
        u.check_now();
        self.update_answer().await
    }

    pub(crate) async fn api_update_install(&self, _r: &mut Req) -> Response {
        let (Some(ops), Some(srv)) = (self.deps.ops.clone(), self.arc()) else {
            return unavailable();
        };
        let asked = ops.clone();
        if let Some(reason) = off_thread(move || asked.install_refusal()).await.flatten() {
            return code_fail(StatusCode::CONFLICT, apierr::CODE_UPDATE_REFUSED, reason);
        }
        if let Err(b) = self.ops.begin(Busy::Installing) {
            return busy(b);
        }
        self.update_changed();
        tokio::spawn(async move {
            let done = off_thread(move || ops.install())
                .await
                .unwrap_or_else(|| Err("install cancelled".to_owned()));
            match &done {
                Ok(tag) => infof!(None, "[update] {tag} 를 설치했습니다"),
                Err(e) => warnf!(None, "[update] 설치하지 못했습니다: {e}"),
            }
            srv.ops.installed(done);
            srv.update_changed();
        });
        self.update_accepted().await
    }

    pub(crate) async fn api_server_restart(&self, _r: &mut Req) -> Response {
        let (Some(ops), Some(srv)) = (self.deps.ops.clone(), self.arc()) else {
            return unavailable();
        };
        let asked = ops.clone();
        let checked = off_thread(move || match asked.restart_refusal() {
            Some(reason) => Err((
                StatusCode::CONFLICT,
                apierr::CODE_RESTART_REFUSED,
                reason.to_owned(),
            )),
            None => asked.restart_ready().map_err(|e| {
                (
                    StatusCode::INTERNAL_SERVER_ERROR,
                    apierr::CODE_RESTART_FAILED,
                    e,
                )
            }),
        })
        .await;
        if let Some(Err((status, code, msg))) = checked {
            return code_fail(status, code, &msg);
        }
        if let Err(b) = self.ops.begin(Busy::Restarting) {
            return busy(b);
        }
        self.update_changed();
        tokio::spawn(async move { srv.restart_later(ops).await });
        self.update_accepted().await
    }

    async fn restart_later(self: Arc<Self>, ops: Arc<dyn ServerOps>) {
        tokio::time::sleep(RESTART_AFTER).await;
        infof!(None, "[restart] 서버를 다시 시작합니다");
        let started = off_thread(move || ops.restart()).await.unwrap_or(Ok(()));
        let e = match started {
            Err(e) => e,
            Ok(()) => {
                tokio::time::sleep(RESTART_LIMIT).await;
                format!(
                    "{}초 안에 새 서버가 뜨지 않았습니다",
                    RESTART_LIMIT.as_secs()
                )
            }
        };
        warnf!(None, "[restart] 다시 시작하지 못했습니다: {e}");
        self.ops.restart_failed(e);
        self.update_changed();
    }
}
