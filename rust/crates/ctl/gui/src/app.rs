//! 런처 창 (GUI_APP_SRS FR-GUI-20~29·40~57·60~66·100~105).

use std::collections::HashMap;
use std::io::Write;
use std::path::PathBuf;
use std::sync::Arc;
use std::sync::mpsc::{self, Receiver, Sender};
use std::time::Instant;

use eframe::egui;
use egui::text::LayoutJob;
use egui::{Color32, FontId, RichText, ScrollArea, TextEdit, TextFormat, TextWrapMode};

use crate::ansi::AnsiParser;
use crate::elevate::{self, Elevation, Outcome};
use crate::entry::Os;
use crate::flow::UninstallFlow;
use crate::form::{
    ActionId, CommonInput, ConfigKey, ConfigSub, Confirm, Forms, OtpCmd, RollbackFile, StartMode,
    UninstallStep,
};
use crate::i18n::{Locale, resolve_locale, t};
use crate::launcher::{self, Art, Primary, ServerState, Status, TOOLS};
use crate::layout;
use crate::lines::{Line, LineBuffer, Stream};
use crate::quote::{command_line, preview_rows};
use crate::runner::{Event, Job, Sink};
use crate::selfupdate::{self, Busy, Finish, UpdateView};
use crate::settings::{UiSettings, read_settings};
use crate::stop::{SERVER_STOP_GRACE, StopPlan, StopStep, stop_args};
use crate::theme::{Catalog, Theme, resolve};
use crate::updater::{self, Plan};
use crate::watch::SettingsWatch;
use crate::{fonts, style, sys};

const APP_ID: &str = "otterminal";
const OUTPUT_LINES: usize = 20_000;
const SERVER_LINES: usize = 50_000;
/// 한 번 그릴 때 받는 사건 수 상한이다 (NFR-GUI-2). 남은 것은 다음 그리기로 넘긴다.
const EVENTS_PER_FRAME: usize = 2_000;
/// 펼친 로그 서랍의 기본 높이다.
const DRAWER_HEIGHT: f32 = 240.0;
/// 실행 줄(미리보기·실행 단추)의 최소 높이다. 첫 그리기부터 로그 서랍에 덮이지 않게 한다.
const COMMAND_BAR_MIN_HEIGHT: f32 = 168.0;
/// 런처 창 크기다 (I-11).
const WINDOW_SIZE: [f32; 2] = [480.0, 760.0];
const MIN_WINDOW_SIZE: [f32; 2] = [440.0, 640.0];
const HOME_PAD: f32 = 20.0;
const BANNER_HEIGHT: f32 = 176.0;
/// `otter-02` 의 가로세로 비(1000×342)와 최대 폭이다.
const SLEEP_ASPECT: f32 = 342.0 / 1000.0;
const SLEEP_MAX_WIDTH: f32 = 360.0;
const AWAKE_HEIGHT: f32 = 128.0;
const FACE: f32 = 20.0;
const FACE_SMALL: f32 = 16.0;
const CONFIRM_ART_SIZE: f32 = 64.0;
const TILE_COLUMNS: usize = 4;
const DRAWER_TOGGLE_WIDTH: f32 = 64.0;
const TRIANGLE: f32 = 4.0;
const PORT_FIELD_WIDTH: f32 = 120.0;
/// 미리보기 줄 끝 `복사` 단추의 자리다.
const COPY_RESERVE: f32 = 64.0;
const SHORT_FIELD_WIDTH: f32 = 120.0;
const GEN_FIELD_WIDTH: f32 = 240.0;
const MODAL_WIDTH: f32 = 360.0;

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
enum Kind {
    Output,
    Server,
    Stop,
    Elevated,
    Health,
    Update,
}

#[derive(Clone, Copy, PartialEq, Eq)]
enum Page {
    Home,
    Tool,
}

enum Msg {
    Job(Kind, Event),
    Settings,
    Update(updater::Outcome),
}

#[derive(Clone, Copy, PartialEq, Eq)]
enum Tab {
    Output,
    Server,
}

#[derive(Clone, Copy, PartialEq, Eq)]
enum Pending {
    Run(ActionId),
    UninstallApply,
    Quit,
    Reinstall,
}

#[derive(Clone, Copy, PartialEq, Eq)]
enum PathKind {
    SaveZip,
    OpenZip,
    SaveFile,
    Folder,
}

struct Running {
    job: Job,
    uninstall_dry: Option<Vec<String>>,
}

pub struct GuiApp {
    ctx: egui::Context,
    os: Os,
    exe: String,
    home: PathBuf,
    catalog: Catalog,
    settings: UiSettings,
    theme: Theme,
    pal: style::Palette,
    locale: Locale,
    system_dark: bool,
    selected: ActionId,
    forms: Forms,
    common: CommonInput,
    output: LineBuffer,
    out_parser: AnsiParser,
    err_parser: AnsiParser,
    server_lines: LineBuffer,
    server_parser: AnsiParser,
    tab: Tab,
    tx: Sender<Msg>,
    rx: Receiver<Msg>,
    job: Option<Running>,
    server: Option<Job>,
    server_common: CommonInput,
    stop_plan: Option<StopPlan>,
    stop_job: Option<Job>,
    elevated_stderr: String,
    elevated_running: bool,
    pending: Option<Pending>,
    quitting: bool,
    allow_close: bool,
    uninstall: UninstallFlow,
    status: Status,
    page: Page,
    drawer_open: bool,
    label_w: f32,
    health_job: Option<Job>,
    server_seen: bool,
    arts: HashMap<Art, Arc<[u8]>>,
    _watch: Option<SettingsWatch>,
    upd: UpdateView,
    upd_plan: Plan,
    upd_tag: String,
    upd_cleanup: Option<PathBuf>,
    upd_stderr: String,
}

fn is_dark(ctx: &egui::Context) -> bool {
    ctx.system_theme() != Some(egui::Theme::Light)
}

fn info(text: String) -> Line {
    Line {
        stream: Stream::Info,
        spans: vec![crate::ansi::Span {
            text,
            style: crate::ansi::Style::default(),
        }],
    }
}

fn err_line(text: String) -> Line {
    Line {
        stream: Stream::Err,
        ..info(text)
    }
}

impl GuiApp {
    pub fn new(cc: &eframe::CreationContext<'_>) -> Self {
        fonts::install(&cc.egui_ctx);
        egui_extras::install_image_loaders(&cc.egui_ctx);
        let (tx, rx) = mpsc::channel();
        let home = PathBuf::from(
            otter_ctl_cli::Common::default()
                .resolve_home()
                .unwrap_or_default(),
        );
        let watch = {
            let tx = tx.clone();
            let ctx = cc.egui_ctx.clone();
            SettingsWatch::start(
                &home,
                Box::new(move || {
                    let _ = tx.send(Msg::Settings);
                    ctx.request_repaint();
                }),
            )
            .ok()
        };
        let settings = read_settings(&home);
        let catalog = Catalog::embedded();
        let system_dark = is_dark(&cc.egui_ctx);
        let theme = resolve(&catalog, &settings, system_dark);
        let locale = resolve_locale(&settings.locale);
        let exe = std::env::current_exe()
            .map(|p| p.to_string_lossy().into_owned())
            .unwrap_or_default();
        let upd_plan = update_plan(&exe);
        let auto = selfupdate::auto_check(
            otter_shared_serverconf::resolve(&otter_shared_serverconf::Inputs {
                home: &home,
                ..Default::default()
            })
            .update_check,
            &std::env::var(otter_shared_otterenv::ENV_NO_CHECK).unwrap_or_default(),
        );
        let mut app = Self {
            ctx: cc.egui_ctx.clone(),
            os: Os::current(),
            exe,
            home,
            catalog,
            settings,
            pal: style::palette(&theme),
            theme,
            locale,
            system_dark,
            selected: ActionId::Start,
            forms: Forms::default(),
            common: CommonInput::default(),
            output: LineBuffer::new(OUTPUT_LINES),
            out_parser: AnsiParser::default(),
            err_parser: AnsiParser::default(),
            server_lines: LineBuffer::new(SERVER_LINES),
            server_parser: AnsiParser::default(),
            tab: Tab::Output,
            tx,
            rx,
            job: None,
            server: None,
            server_common: CommonInput::default(),
            stop_plan: None,
            stop_job: None,
            elevated_stderr: String::new(),
            elevated_running: false,
            pending: None,
            quitting: false,
            allow_close: false,
            uninstall: UninstallFlow::default(),
            status: Status::new(),
            page: Page::Home,
            drawer_open: false,
            label_w: layout::LABEL_MIN,
            health_job: None,
            server_seen: false,
            arts: launcher::ALL_ARTS
                .iter()
                .filter_map(|a| otter_web_assets::get(a).map(|b| (*a, Arc::from(b.as_ref()))))
                .collect(),
            _watch: watch,
            upd: UpdateView::default(),
            upd_plan,
            upd_tag: String::new(),
            upd_cleanup: None,
            upd_stderr: String::new(),
        };
        app.apply_theme();
        app.check_health();
        if auto {
            app.spawn_check();
        }
        app
    }

    fn tr(&self, key: &str) -> String {
        t(self.locale, key).to_owned()
    }

    fn apply_theme(&self) {
        style::apply(&self.ctx, &self.pal);
    }

    fn reload_settings(&mut self) {
        self.settings = read_settings(&self.home);
        self.locale = resolve_locale(&self.settings.locale);
        self.retheme();
    }

    fn retheme(&mut self) {
        self.theme = resolve(&self.catalog, &self.settings, self.system_dark);
        self.pal = style::palette(&self.theme);
        self.apply_theme();
    }

    fn sink(&self, kind: Kind) -> Sink {
        let tx = self.tx.clone();
        let ctx = self.ctx.clone();
        Arc::new(move |e| {
            let _ = tx.send(Msg::Job(kind, e));
            ctx.request_repaint();
        })
    }

    fn push_output(&mut self, stream: Stream, text: &str) {
        let parser = match stream {
            Stream::Err => &mut self.err_parser,
            _ => &mut self.out_parser,
        };
        let spans = parser.line(text);
        self.output.push(Line { stream, spans });
    }

    fn exit_line(&self, code: Option<i32>) -> Line {
        match code {
            Some(0) => info(self.tr("status.exit_ok").replace("{code}", "0")),
            Some(c) => err_line(
                self.tr("status.exit_fail")
                    .replace("{code}", &c.to_string()),
            ),
            None => err_line(self.tr("status.killed")),
        }
    }

    fn drain(&mut self) {
        for _ in 0..EVENTS_PER_FRAME {
            let Ok(msg) = self.rx.try_recv() else {
                return;
            };
            match msg {
                Msg::Settings => self.reload_settings(),
                Msg::Job(kind, ev) => self.on_event(kind, ev),
                Msg::Update(o) => self.on_update(o),
            }
        }
        self.ctx.request_repaint();
    }

    fn on_event(&mut self, kind: Kind, ev: Event) {
        match (kind, ev) {
            (Kind::Output, Event::Line(s, text)) => self.push_output(s, &text),
            (Kind::Output, Event::Exit(code)) => {
                let line = self.exit_line(code);
                self.output.push(line);
                if let Some(dry) = self.job.take().and_then(|r| r.uninstall_dry) {
                    self.uninstall.finished(&dry, code);
                }
                self.finished(code);
            }
            (Kind::Elevated, Event::Line(s, text)) => {
                if s == Stream::Err {
                    self.elevated_stderr.push_str(&text);
                    self.elevated_stderr.push('\n');
                }
                self.push_output(s, &text);
            }
            (Kind::Elevated, Event::Exit(code)) => {
                self.elevated_running = false;
                let line = match elevate::classify(self.os, code, &self.elevated_stderr) {
                    Outcome::Cancelled => info(self.tr("status.cancelled")),
                    Outcome::Exited(c) => self.exit_line(Some(c)),
                };
                self.output.push(line);
                self.finished(code);
            }
            (Kind::Server, Event::Line(_, text)) => {
                let spans = self.server_parser.line(&text);
                self.server_lines.push(Line {
                    stream: Stream::Out,
                    spans,
                });
                if !self.server_seen {
                    self.server_seen = true;
                    self.check_health();
                }
            }
            (Kind::Server, Event::Exit(code)) => {
                self.server = None;
                self.stop_plan = None;
                let line = self.exit_line(code);
                self.server_lines.push(line);
                self.finished(code);
            }
            (Kind::Stop, Event::Line(_, text)) => self.server_lines.push(info(text)),
            (Kind::Stop, Event::Exit(_)) => self.stop_job = None,
            (Kind::Update, Event::Line(s, text)) => {
                if s == Stream::Err {
                    self.upd_stderr.push_str(&text);
                    self.upd_stderr.push('\n');
                }
            }
            (Kind::Update, Event::Exit(code)) => {
                if let Some(dir) = self.upd_cleanup.take() {
                    let _ = std::fs::remove_dir_all(dir);
                }
                let f = match elevate::classify(self.os, code, &self.upd_stderr) {
                    Outcome::Cancelled => Finish::Cancelled,
                    Outcome::Exited(0) => Finish::Installed(std::mem::take(&mut self.upd_tag)),
                    Outcome::Exited(c) => {
                        Finish::Failed(format!("{c}: {}", self.upd_stderr.trim()))
                    }
                };
                self.upd.finished(f);
            }
            (Kind::Health, Event::Line(..)) => {}
            (Kind::Health, Event::Exit(code)) => {
                self.health_job = None;
                self.status.health_done(code);
            }
        }
    }

    /// 실행이 끝났다. 서버 상태를 다시 본다 (FR-GUI-28).
    fn finished(&mut self, code: Option<i32>) {
        self.status.run_finished(code);
        self.check_health();
    }

    fn check_health(&mut self) {
        self.status.recheck();
        if self.health_job.is_some() {
            return;
        }
        let args = Forms::default().args(ActionId::Health, &self.common);
        self.health_job = Job::spawn(&self.exe, &args, self.sink(Kind::Health)).ok();
        if self.health_job.is_none() {
            self.status.health_done(None);
        }
    }

    fn art(&self, art: Art) -> Option<egui::Image<'static>> {
        let bytes = self.arts.get(art)?.clone();
        Some(egui::Image::from_bytes(
            format!("bytes://{art}"),
            egui::load::Bytes::Shared(bytes),
        ))
    }

    fn start_job(&mut self, args: Vec<String>, uninstall_dry: Option<Vec<String>>) {
        self.tab = Tab::Output;
        self.output.push(info(format!(
            "$ {}",
            command_line(self.os, &self.exe, &args)
        )));
        match Job::spawn(&self.exe, &args, self.sink(Kind::Output)) {
            Ok(job) => {
                self.job = Some(Running { job, uninstall_dry });
                self.status.run_started();
                if self.page == Page::Tool {
                    self.drawer_open = true;
                }
            }
            Err(e) => {
                let line = err_line(self.tr("status.spawn_failed").replace("{err}", &e));
                self.output.push(line);
            }
        }
    }

    fn start_server(&mut self) {
        let args = self.forms.args(ActionId::Start, &self.common);
        self.server_common = self.common.clone();
        self.tab = Tab::Server;
        self.drawer_open = true;
        self.server_seen = false;
        self.server_lines.push(info(format!(
            "$ {}",
            command_line(self.os, &self.exe, &args)
        )));
        match Job::spawn(&self.exe, &args, self.sink(Kind::Server)) {
            Ok(job) => self.server = Some(job),
            Err(e) => {
                let line = err_line(self.tr("status.spawn_failed").replace("{err}", &e));
                self.server_lines.push(line);
            }
        }
    }

    fn stop_server(&mut self) {
        if self.server.is_none() || self.stop_plan.is_some() {
            return;
        }
        self.server_lines
            .push(info(self.tr("status.server_stopping")));
        let args = stop_args(&self.server_common);
        self.stop_job = Job::spawn(&self.exe, &args, self.sink(Kind::Stop)).ok();
        self.stop_plan = Some(StopPlan::new(Instant::now(), SERVER_STOP_GRACE));
    }

    fn drive_stop(&mut self) {
        let Some(plan) = self.stop_plan else {
            return;
        };
        let now = Instant::now();
        match plan.step(now, self.server.is_none()) {
            StopStep::Done => self.stop_plan = None,
            StopStep::Kill => {
                if let Some(s) = &self.server {
                    s.kill();
                }
                self.server_lines
                    .push(err_line(self.tr("status.server_killed")));
                self.stop_plan = None;
            }
            StopStep::Wait => self.ctx.request_repaint_after(plan.remaining(now)),
        }
    }

    fn run_elevated(&mut self) {
        self.tab = Tab::Output;
        if !otter_ctl_privhelper::SUPPORTED {
            self.output
                .push(err_line(self.tr("status.otp_unsupported")));
            return;
        }
        let Some(who) = sys::installer() else {
            let line = err_line(self.tr("status.spawn_failed").replace("{err}", "installer"));
            self.output.push(line);
            return;
        };
        let mut args = self.forms.args(ActionId::Otp, &self.common);
        args.extend(elevate::installer_args(self.os, &who));
        self.output.push(info(format!(
            "$ {}",
            command_line(self.os, &self.exe, &args)
        )));
        self.elevated_stderr.clear();
        match elevate::elevate(self.os, &self.exe, &args) {
            Elevation::Spawn { program, args: a } => {
                if self.os == Os::Linux && otter_shared_platform::try_look_path(&program).is_err() {
                    self.output.push(err_line(self.tr("status.no_pkexec")));
                    self.output.push(info(elevate::sudo_hint(&self.exe, &args)));
                    return;
                }
                match Job::spawn(&program, &a, self.sink(Kind::Elevated)) {
                    Ok(_) => {
                        self.elevated_running = true;
                        self.status.run_started();
                    }
                    Err(e) => {
                        let line = err_line(self.tr("status.spawn_failed").replace("{err}", &e));
                        self.output.push(line);
                    }
                }
            }
            Elevation::Runas { file, params } => {
                self.output.push(info(self.tr("status.windows_console")));
                self.elevated_running = true;
                self.status.run_started();
                let sink = self.sink(Kind::Elevated);
                std::thread::spawn(move || sink(Event::Exit(sys::run_elevated(&file, &params))));
            }
        }
    }

    fn request_run(&mut self, id: ActionId) {
        match self.forms.confirm(id) {
            Some(Confirm::Uninstall) | None => self.run(id),
            Some(_) => self.pending = Some(Pending::Run(id)),
        }
    }

    fn run(&mut self, id: ActionId) {
        if self.forms.is_foreground(id) {
            self.start_server();
        } else if self.forms.is_elevated(id) {
            self.run_elevated();
        } else {
            let args = self.forms.args(id, &self.common);
            let dry = (id == ActionId::Uninstall).then(|| args.clone());
            self.start_job(args, dry);
        }
    }

    fn confirm_text(&self, p: Pending) -> String {
        let key = match p {
            Pending::Quit => "confirm.quit",
            Pending::Reinstall => "update.reinstall_confirm",
            Pending::UninstallApply => "confirm.uninstall",
            Pending::Run(id) => match self.forms.confirm(id) {
                Some(Confirm::RefreshDaemon) => "confirm.refresh_daemon",
                Some(Confirm::StopAll) => "confirm.stop_all",
                Some(Confirm::Rollback) => "confirm.rollback",
                Some(Confirm::Restore) => "confirm.restore",
                Some(Confirm::Uninstall) | None => "confirm.uninstall",
            },
        };
        self.tr(key)
    }

    fn accept(&mut self, p: Pending) {
        match p {
            Pending::Run(id) => self.run(id),
            Pending::UninstallApply => {
                let args = self
                    .forms
                    .uninstall_args(&self.common, UninstallStep::Apply);
                self.uninstall.reset();
                self.start_job(args, None);
            }
            Pending::Quit => {
                self.quitting = true;
                self.stop_server();
            }
            Pending::Reinstall => self.spawn_install(None),
        }
    }

    fn update_sender(&self) -> impl Fn(updater::Outcome) + Send + 'static {
        let tx = self.tx.clone();
        let ctx = self.ctx.clone();
        move |o| {
            let _ = tx.send(Msg::Update(o));
            ctx.request_repaint();
        }
    }

    fn spawn_check(&mut self) {
        if !self.upd.can_check() {
            return;
        }
        self.upd.begin(Busy::Checking);
        let plan = self.upd_plan.clone();
        let send = self.update_sender();
        std::thread::spawn(move || send(updater::Outcome::Checked(updater::check(&plan))));
    }

    fn spawn_install(&mut self, release: Option<otter_shared_release::Release>) {
        if self.upd.busy() {
            return;
        }
        self.upd.begin(Busy::Installing);
        let plan = self.upd_plan.clone();
        let send = self.update_sender();
        std::thread::spawn(move || send(updater::install(&plan, release)));
    }

    fn on_update(&mut self, o: updater::Outcome) {
        match o {
            updater::Outcome::Checked(r) => self.upd.checked(r),
            updater::Outcome::Done(f) => self.upd.finished(f),
            updater::Outcome::Elevate {
                tag,
                elevation,
                cleanup,
            } => {
                self.upd_tag = tag;
                self.upd_cleanup = Some(cleanup);
                self.upd_stderr.clear();
                self.run_update_elevation(elevation);
            }
        }
    }

    fn run_update_elevation(&mut self, elevation: Elevation) {
        match elevation {
            Elevation::Spawn { program, args } => {
                if self.os == Os::Linux && otter_shared_platform::try_look_path(&program).is_err() {
                    self.upd
                        .finished(Finish::Failed(self.tr("status.no_pkexec")));
                    return;
                }
                if let Err(e) = Job::spawn(&program, &args, self.sink(Kind::Update)) {
                    self.upd.finished(Finish::Failed(e));
                }
            }
            Elevation::Runas { file, params } => {
                let sink = self.sink(Kind::Update);
                std::thread::spawn(move || sink(Event::Exit(sys::run_elevated(&file, &params))));
            }
        }
    }

    fn installed_banner(&mut self, ui: &mut egui::Ui) {
        let Some(tag) = self.upd.installed.clone() else {
            return;
        };
        let p = self.pal;
        let running = self.status.server == ServerState::Running;
        let fg_busy = self.forms.is_foreground(ActionId::Start) && self.server.is_some();
        let enabled = !fg_busy
            && if running {
                self.status.restart_enabled()
            } else {
                self.status.primary_enabled()
            };
        egui::Frame::new()
            .fill(p.side)
            .inner_margin(egui::Margin::same(style::SP_6 as i8))
            .show(ui, |ui| {
                ui.label(
                    RichText::new(self.tr("update.installed").replace("{version}", &tag))
                        .size(style::FS_MD)
                        .color(p.bright),
                );
                ui.add_space(style::SP_4);
                let label = self.tr(selfupdate::banner_action_key(running));
                let w = style::text_width(ui, &label, style::FS_MD) + style::SP_8 * 2.0;
                if style::chip_on(ui, &p, &label, w, enabled).clicked() {
                    self.press_primary(Primary::Start);
                }
            });
    }

    fn update_section(&mut self, ui: &mut egui::Ui) {
        let p = self.pal;
        style::section_head(ui, &p, &self.tr("update.section"));
        ui.add_space(style::SP_2);
        let replaceable = self.upd_plan.replaceable();
        if let Some(s) = self.upd.status() {
            let text = self
                .tr(s.key)
                .replace("{version}", &s.version)
                .replace("{err}", &s.detail);
            ui.label(RichText::new(text).size(style::FS_MD).color(p.text));
        }
        if !replaceable && self.upd.release().is_some() {
            Self::hint(ui, &p, &self.tr("update.manual"));
        }
        ui.add_space(style::SP_4);
        ui.horizontal(|ui| {
            ui.spacing_mut().item_spacing.x = style::SP_4;
            let cols = 3.0;
            let w = ((ui.available_width() - style::SP_4 * (cols - 1.0)) / cols).floor();
            if style::chip_on(ui, &p, &self.tr("update.check"), w, self.upd.can_check()).clicked() {
                self.spawn_check();
            }
            if replaceable {
                let tag = self
                    .upd
                    .release()
                    .map(|r| r.tag.clone())
                    .unwrap_or_default();
                let label = self.tr("update.install").replace("{version}", &tag);
                if style::chip_on(ui, &p, &label, w, self.upd.can_install()).clicked() {
                    let rel = self.upd.release().cloned();
                    self.spawn_install(rel);
                }
                if style::chip_on(
                    ui,
                    &p,
                    &self.tr("update.reinstall"),
                    w,
                    self.upd.can_reinstall(),
                )
                .clicked()
                {
                    self.pending = Some(Pending::Reinstall);
                }
            } else if let Some(link) = self.upd.release().map(|r| r.link.clone())
                && style::chip(ui, &p, &self.tr("update.open_release"), w).clicked()
            {
                self.ctx.open_url(egui::OpenUrl::new_tab(link));
            }
        });
    }

    fn handle_close(&mut self) {
        let asked = self.ctx.input(|i| i.viewport().close_requested());
        if asked && !self.allow_close && self.server.is_some() {
            self.ctx
                .send_viewport_cmd(egui::ViewportCommand::CancelClose);
            if !self.quitting {
                self.pending = Some(Pending::Quit);
            }
        }
        if self.quitting && self.server.is_none() {
            self.allow_close = true;
            self.ctx.send_viewport_cmd(egui::ViewportCommand::Close);
        }
    }

    // ── 화면 ─────────────────────────────────────────────

    fn open_tool(&mut self, id: ActionId) {
        self.selected = id;
        self.page = Page::Tool;
    }

    fn state_key(&self) -> &'static str {
        match self.status.server {
            ServerState::Checking => "launcher.state.checking",
            ServerState::Stopped => "launcher.state.stopped",
            ServerState::Running => "launcher.state.running",
        }
    }

    fn server_url(&self) -> String {
        launcher::url(&self.port())
    }

    fn banner(&mut self, ui: &mut egui::Ui) {
        let p = self.pal;
        let (rect, _) = ui.allocate_exact_size(
            egui::vec2(ui.available_width(), BANNER_HEIGHT),
            egui::Sense::hover(),
        );
        style::paint_banner(ui, &p, rect);
        let state = self.tr(self.state_key());
        if self.status.server == ServerState::Running {
            if let Some(img) = self.art(self.status.banner()) {
                let r = egui::Rect::from_min_size(
                    egui::pos2(
                        rect.min.x + style::SP_8,
                        rect.center().y - AWAKE_HEIGHT / 2.0,
                    ),
                    egui::Vec2::splat(AWAKE_HEIGHT),
                );
                img.paint_at(ui, r);
            }
            let right = rect.max.x - style::SP_8;
            let font = FontId::proportional(style::FS_LG + 2.0);
            let galley = ui.painter().layout_no_wrap(state, font, p.bright);
            let y = rect.center().y - style::SP_6;
            let text_pos = egui::pos2(right - galley.size().x, y - galley.size().y / 2.0);
            if let Some(face) = self.art(self.status.face()) {
                let r = egui::Rect::from_center_size(
                    egui::pos2(text_pos.x - style::SP_4 - FACE / 2.0, y),
                    egui::Vec2::splat(FACE),
                );
                face.paint_at(ui, r);
            }
            ui.painter().galley(text_pos, galley, p.bright);
            ui.painter().text(
                egui::pos2(right, y + style::SP_8),
                egui::Align2::RIGHT_CENTER,
                self.server_url(),
                FontId::monospace(style::FS_MONO),
                p.text,
            );
        } else {
            let w = SLEEP_MAX_WIDTH.min(rect.width() - style::SP_8 * 2.0);
            let art = egui::Rect::from_min_size(
                egui::pos2(rect.center().x - w / 2.0, rect.min.y + style::SP_4),
                egui::vec2(w, w * SLEEP_ASPECT),
            );
            if let Some(img) = self.art(self.status.banner()) {
                img.paint_at(ui, art);
            }
            let line = if self.status.server == ServerState::Stopped {
                let port = self
                    .tr("launcher.banner.port")
                    .replace("{port}", &self.port());
                format!("{state} · {port}")
            } else {
                state
            };
            let galley =
                ui.painter()
                    .layout_no_wrap(line, FontId::proportional(style::FS_MD), p.muted);
            let y = (art.max.y + rect.max.y) / 2.0;
            let x = rect.center().x - (FACE_SMALL + style::SP_3 + galley.size().x) / 2.0;
            if let Some(face) = self.art(self.status.face()) {
                let r = egui::Rect::from_min_size(
                    egui::pos2(x, y - FACE_SMALL / 2.0),
                    egui::Vec2::splat(FACE_SMALL),
                );
                face.paint_at(ui, r);
            }
            let pos = egui::pos2(x + FACE_SMALL + style::SP_3, y - galley.size().y / 2.0);
            ui.painter().galley(pos, galley, p.muted);
        }
        let version = format!("v{}", env!("CARGO_PKG_VERSION"));
        let corner = egui::pos2(rect.max.x - style::SP_6, rect.min.y + style::SP_4);
        if style::version_link(ui, &p, &version, corner).clicked() {
            self.open_tool(ActionId::Version);
        }
    }

    fn port(&self) -> String {
        otter_ctl_cli::Common {
            port: self.common.port.clone(),
            home: self.common.home.clone(),
        }
        .resolve_port()
    }

    /// 홈의 명령 미리보기 한 줄이다 (WEB_GUI_UNSLOP_SRS FR-WGU-13). 누르면 상태를 다시 확인한다.
    fn home_preview(&mut self, ui: &mut egui::Ui) {
        let p = self.pal;
        let primary = self.status.primary();
        let args = self.forms.args(primary.action(), &self.common);
        let line = command_line(self.os, APP_ID, &args);
        let resp = style::terminal_frame(&p)
            .show(ui, |ui| {
                ui.set_width(ui.available_width());
                let mono = FontId::monospace(style::FS_MONO);
                let mut job = LayoutJob::default();
                job.append("$ ", 0.0, TextFormat::simple(mono.clone(), p.muted));
                job.append(&line, 0.0, TextFormat::simple(mono, p.term_fg));
                job.wrap.max_width = ui.available_width();
                ui.label(job);
            })
            .response
            .interact(egui::Sense::click());
        if resp.clicked() {
            self.check_health();
        }
    }

    fn options_menu(&mut self, ui: &mut egui::Ui, width: f32) {
        let p = self.pal;
        let label = self.tr("launcher.options");
        let items = [
            ("launcher.opt.start", ActionId::Start),
            ("launcher.opt.stop", ActionId::Stop),
            ("launcher.opt.window", ActionId::Window),
        ];
        let mut picked = None;
        let resp = style::chip(ui, &p, &label, width);
        egui::Popup::menu(&resp).show(|ui| {
            for (key, id) in items {
                if ui.button(t(self.locale, key)).clicked() {
                    picked = Some(id);
                    ui.close();
                }
            }
        });
        if let Some(id) = picked {
            self.open_tool(id);
        }
    }

    fn press_primary(&mut self, primary: Primary) {
        if primary == Primary::Start && !self.forms.is_foreground(ActionId::Start) {
            self.drawer_open = false;
        }
        self.request_run(primary.action());
    }

    fn press_stop(&mut self) {
        if self.server.is_some() {
            self.stop_server();
        } else {
            self.request_run(ActionId::Stop);
        }
    }

    fn tiles(&mut self, ui: &mut egui::Ui) {
        let p = self.pal;
        let gap = style::SP_4;
        let cols = TILE_COLUMNS as f32;
        let w = ((ui.available_width() - gap * (cols - 1.0)) / cols).floor();
        let mut picked = None;
        ui.scope(|ui| {
            ui.spacing_mut().item_spacing = egui::vec2(gap, gap);
            for row in TOOLS.chunks(TILE_COLUMNS) {
                ui.horizontal(|ui| {
                    for a in row {
                        let name = self.tr(&format!("action.{}", a.name()));
                        let brief = self.tr(&format!("action.{}.brief", a.name()));
                        if style::tile(ui, &p, &name, w)
                            .on_hover_text(&brief)
                            .clicked()
                        {
                            picked = Some(*a);
                        }
                    }
                });
            }
        });
        if let Some(a) = picked {
            self.open_tool(a);
        }
    }

    fn home(&mut self, ui: &mut egui::Ui) {
        let p = self.pal;
        self.installed_banner(ui);
        self.banner(ui);
        egui::Frame::new()
            .inner_margin(egui::Margin::symmetric(HOME_PAD as i8, 0))
            .show(ui, |ui| {
                ui.add_space(style::SP_7);
                self.home_preview(ui);
                ui.add_space(style::SP_6);
                let primary = self.status.primary();
                let enabled = self.status.primary_enabled()
                    && !(primary == Primary::Start
                        && self.forms.is_foreground(ActionId::Start)
                        && self.server.is_some());
                let label = self.tr(primary.label_key());
                if style::big_button(ui, &p, &label, enabled).clicked() {
                    self.press_primary(primary);
                }
                ui.add_space(style::SP_4);
                ui.horizontal(|ui| {
                    ui.spacing_mut().item_spacing.x = style::SP_4;
                    let cols = if primary == Primary::Start { 3.0 } else { 4.0 };
                    let w = ((ui.available_width() - style::SP_4 * (cols - 1.0)) / cols).floor();
                    if primary == Primary::Start {
                        let (expose, fg) =
                            (self.tr("launcher.expose"), self.tr("launcher.foreground"));
                        let widths = [
                            style::switch_width(ui, &expose),
                            style::switch_width(ui, &fg),
                            w,
                        ];
                        let fits = layout::row_fits(&widths, style::SP_6, ui.available_width());
                        style::switch(ui, &p, &mut self.forms.start.expose, &expose);
                        ui.add_space(style::SP_6);
                        style::switch(ui, &p, &mut self.forms.start.foreground, &fg);
                        if fits {
                            ui.with_layout(
                                egui::Layout::right_to_left(egui::Align::Center),
                                |ui| {
                                    self.options_menu(ui, w);
                                },
                            );
                        }
                    } else {
                        let restart = self.status.restart_enabled()
                            && !(self.forms.is_foreground(ActionId::Start)
                                && self.server.is_some());
                        if style::chip_on(ui, &p, &self.tr("launcher.restart"), w, restart)
                            .clicked()
                        {
                            self.press_primary(Primary::Start);
                        }
                        if style::chip(ui, &p, &self.tr("launcher.stop"), w).clicked() {
                            self.press_stop();
                        }
                        if style::chip(ui, &p, &self.tr("launcher.copy_url"), w).clicked() {
                            self.ctx.copy_text(self.server_url());
                        }
                        self.options_menu(ui, w);
                    }
                });
                if primary == Primary::Start {
                    let w = ((ui.available_width() - style::SP_4 * 2.0) / 3.0).floor();
                    let (expose, fg) = (self.tr("launcher.expose"), self.tr("launcher.foreground"));
                    let widths = [
                        style::switch_width(ui, &expose),
                        style::switch_width(ui, &fg),
                        w,
                    ];
                    if !layout::row_fits(&widths, style::SP_6, ui.available_width()) {
                        ui.add_space(style::SP_4);
                        ui.with_layout(egui::Layout::right_to_left(egui::Align::Center), |ui| {
                            self.options_menu(ui, w);
                        });
                    }
                }
                ui.add_space(style::SP_8);
                style::section_head(ui, &p, &self.tr("launcher.tools"));
                ui.add_space(style::SP_2);
                self.tiles(ui);
                ui.add_space(style::SP_8);
                self.update_section(ui);
                ui.add_space(style::SP_7);
            });
    }

    /// 홈 바닥의 안내 한 줄이다 (FR-GUI-29, WEB_GUI_UNSLOP_SRS FR-WGU-18). 로그 서랍 바로 위에 붙는다.
    fn home_hint(&self, ui: &mut egui::Ui) {
        let hint = self.tr(self.status.hint_key());
        ui.centered_and_justified(|ui| {
            ui.with_layout(egui::Layout::left_to_right(egui::Align::Center), |ui| {
                ui.label(RichText::new(hint).size(style::FS_SM).color(self.pal.hint));
            });
        });
    }

    fn tool_head(&mut self, ui: &mut egui::Ui) {
        let p = self.pal;
        let id = self.selected;
        let back = format!("← {}", self.tr("launcher.back"));
        let title = self.tr(&format!("action.{}", id.name()));
        let state = self.tr(self.state_key());
        let face = self.art(self.status.face());
        let mut go_home = false;
        style::panel_head(ui, &p, |ui| {
            ui.add_space(style::SP_2);
            if style::button(ui, &p, style::Kind::Ghost, true, &back).clicked() {
                go_home = true;
            }
            ui.add_space(style::SP_4);
            ui.label(RichText::new(title).size(style::FS_LG).color(p.bright));
            ui.with_layout(egui::Layout::right_to_left(egui::Align::Center), |ui| {
                ui.add_space(style::SP_6);
                ui.label(RichText::new(state).color(p.hint));
                ui.add_space(style::SP_3);
                if let Some(img) = face {
                    ui.add(img.fit_to_exact_size(egui::Vec2::splat(FACE_SMALL)));
                }
            });
        });
        if go_home {
            self.page = Page::Home;
        }
    }

    fn tool_body(&mut self, ui: &mut egui::Ui) {
        let id = self.selected;
        let p = self.pal;
        let brief = self.tr(&format!("action.{}.brief", id.name()));
        ScrollArea::vertical()
            .auto_shrink([false, false])
            .show(ui, |ui| {
                ui.add(egui::Label::new(RichText::new(brief).color(p.muted)).wrap());
                ui.add_space(style::SP_8);
                let widths: Vec<f32> = layout::label_keys(id)
                    .into_iter()
                    .map(|k| style::text_width(ui, t(self.locale, k), style::FS_MD))
                    .collect();
                self.label_w = layout::label_column(&widths, ui.available_width());
                if id.takes_port() || id.takes_home() {
                    self.common_section(ui);
                    ui.add_space(style::SP_7);
                }
                if id != ActionId::Otp {
                    style::section_head(ui, &p, &self.tr("section.options"));
                }
                self.form_section(ui);
            });
    }

    fn path_field(&mut self, ui: &mut egui::Ui, label: &str, kind: PathKind, value: &mut String) {
        let p = self.pal;
        let browse = self.tr("button.browse");
        let reserve = layout::reserve(
            style::text_width(ui, &browse, style::FS_MD),
            style::BTN_PX,
            ui.spacing().item_spacing.x * 2.0,
        );
        style::field(ui, &p, label, self.label_w, |ui| {
            let w = layout::field_width(ui.available_width(), reserve);
            ui.add(TextEdit::singleline(value).desired_width(w));
            if style::button(ui, &p, style::Kind::Normal, true, &browse).clicked() {
                let dlg = rfd::FileDialog::new();
                let picked = match kind {
                    PathKind::SaveZip => dlg.add_filter("zip", &["zip"]).save_file(),
                    PathKind::OpenZip => dlg.add_filter("zip", &["zip"]).pick_file(),
                    PathKind::SaveFile => dlg.save_file(),
                    PathKind::Folder => dlg.pick_folder(),
                };
                if let Some(picked) = picked {
                    *value = picked.to_string_lossy().into_owned();
                }
            }
        });
    }

    fn common_section(&mut self, ui: &mut egui::Ui) {
        let id = self.selected;
        let p = self.pal;
        style::section_head(ui, &p, &self.tr("section.common"));
        let (default, not_taken) = (self.tr("label.default"), self.tr("label.not_taken"));
        let port = &mut self.common.port;
        style::field(ui, &p, t(self.locale, "label.port"), self.label_w, |ui| {
            if id.takes_port() {
                let w = style::hint_field_width(ui, &default, PORT_FIELD_WIDTH);
                ui.add(
                    TextEdit::singleline(port)
                        .hint_text(RichText::new(default).color(p.hint))
                        .desired_width(w),
                );
            } else {
                ui.add_enabled(
                    false,
                    TextEdit::singleline(port).desired_width(PORT_FIELD_WIDTH),
                );
                ui.label(RichText::new(not_taken).color(p.hint));
            }
        });
        ui.add_enabled_ui(id.takes_home(), |ui| {
            let mut home = std::mem::take(&mut self.common.home);
            let label = self.tr("label.home");
            self.path_field(ui, &label, PathKind::Folder, &mut home);
            self.common.home = home;
        });
    }

    fn checkbox(ui: &mut egui::Ui, lw: f32, v: &mut bool, label: String) {
        ui.horizontal(|ui| {
            ui.add_space(lw + ui.spacing().item_spacing.x);
            ui.style_mut().wrap_mode = Some(egui::TextWrapMode::Wrap);
            ui.add(egui::Checkbox::new(v, label));
        });
    }

    fn hint(ui: &mut egui::Ui, p: &style::Palette, text: &str) {
        ui.label(RichText::new(text).color(p.muted));
    }

    fn form_section(&mut self, ui: &mut egui::Ui) {
        let loc = self.locale;
        let tr = move |k: &str| t(loc, k).to_owned();
        let p = self.pal;
        let lw = self.label_w;
        match self.selected {
            ActionId::Start => {
                let f = &mut self.forms.start;
                style::field(ui, &p, &tr("opt.start.mode"), lw, |ui| {
                    ui.vertical(|ui| {
                        ui.style_mut().wrap_mode = Some(egui::TextWrapMode::Wrap);
                        for (mode, key) in [
                            (StartMode::Default, "opt.start.mode_default"),
                            (StartMode::ServerOnly, "opt.start.server_only"),
                            (StartMode::RefreshDaemon, "opt.start.refresh_daemon"),
                        ] {
                            ui.radio_value(&mut f.mode, mode, tr(key));
                        }
                    });
                });
                ui.add_space(style::SP_4);
                Self::checkbox(ui, lw, &mut f.expose, tr("opt.start.expose"));
                Self::checkbox(ui, lw, &mut f.isolated, tr("opt.start.isolated"));
                Self::checkbox(ui, lw, &mut f.foreground, tr("opt.start.foreground"));
            }
            ActionId::Stop => Self::checkbox(ui, lw, &mut self.forms.stop.all, tr("opt.stop.all")),
            ActionId::Migrate => Self::checkbox(
                ui,
                lw,
                &mut self.forms.migrate.dry_run,
                tr("opt.migrate.dry_run"),
            ),
            ActionId::Rollback => {
                let f = &mut self.forms.rollback;
                style::field(ui, &p, &tr("opt.rollback.file"), lw, |ui| {
                    egui::ComboBox::from_id_salt("rollback-file")
                        .selected_text(f.file.file_name())
                        .show_ui(ui, |ui| {
                            for x in RollbackFile::ALL {
                                ui.selectable_value(&mut f.file, x, x.file_name());
                            }
                        });
                });
                style::field(ui, &p, &tr("opt.rollback.gen"), lw, |ui| {
                    let hint = tr("opt.rollback.gen_hint");
                    let w = style::hint_field_width(ui, &hint, GEN_FIELD_WIDTH);
                    ui.add(
                        TextEdit::singleline(&mut f.generation)
                            .hint_text(hint)
                            .desired_width(w),
                    );
                });
            }
            ActionId::Backup => {
                let mut v = std::mem::take(&mut self.forms.backup.out);
                self.path_field(ui, &tr("opt.backup.out"), PathKind::SaveZip, &mut v);
                self.forms.backup.out = v;
            }
            ActionId::Restore => {
                let mut v = std::mem::take(&mut self.forms.restore.zip);
                self.path_field(ui, &tr("opt.restore.zip"), PathKind::OpenZip, &mut v);
                self.forms.restore.zip = v;
            }
            ActionId::Uninstall => {
                Self::checkbox(
                    ui,
                    lw,
                    &mut self.forms.uninstall.purge,
                    tr("opt.uninstall.purge"),
                );
                Self::hint(ui, &p, &tr("opt.uninstall.hint"));
            }
            ActionId::Service => {
                let mut v = std::mem::take(&mut self.forms.service.out);
                self.path_field(ui, &tr("opt.service.out"), PathKind::SaveFile, &mut v);
                self.forms.service.out = v;
                Self::hint(ui, &p, &tr("opt.service.out_hint"));
            }
            ActionId::Update => {
                Self::checkbox(ui, lw, &mut self.forms.update.check, tr("opt.update.check"))
            }
            ActionId::Config => {
                let f = &mut self.forms.config;
                style::field(ui, &p, &tr("opt.config.sub"), lw, |ui| {
                    let opts: Vec<_> = ConfigSub::ALL.iter().map(|s| (*s, s.name())).collect();
                    style::segment(ui, &p, &mut f.sub, &opts);
                });
                match f.sub {
                    ConfigSub::Show | ConfigSub::Validate => {
                        Self::checkbox(ui, lw, &mut f.json, tr("opt.config.json"))
                    }
                    ConfigSub::Get => {}
                    ConfigSub::Set => {
                        style::field(ui, &p, &tr("opt.config.key"), lw, |ui| {
                            let opts: Vec<_> =
                                ConfigKey::ALL.iter().map(|k| (*k, k.name())).collect();
                            style::segment(ui, &p, &mut f.key, &opts);
                        });
                        style::field(ui, &p, &tr("opt.config.value"), lw, |ui| {
                            ui.add(
                                TextEdit::singleline(&mut f.value).desired_width(SHORT_FIELD_WIDTH),
                            );
                        });
                    }
                }
            }
            ActionId::Health => Self::checkbox(
                ui,
                lw,
                &mut self.forms.health.daemon,
                tr("opt.health.daemon"),
            ),
            ActionId::Doctor => {
                let mut v = std::mem::take(&mut self.forms.doctor.bundle);
                self.path_field(ui, &tr("opt.doctor.bundle"), PathKind::SaveZip, &mut v);
                self.forms.doctor.bundle = v;
            }
            ActionId::Verify => {
                let mut v = std::mem::take(&mut self.forms.verify.repo);
                self.path_field(ui, &tr("opt.verify.repo"), PathKind::Folder, &mut v);
                self.forms.verify.repo = v;
            }
            ActionId::Otp => self.otp_section(ui),
            ActionId::Window | ActionId::Version => {
                Self::hint(ui, &p, &tr("label.no_options"));
            }
        }
    }

    fn otp_section(&mut self, ui: &mut egui::Ui) {
        let p = self.pal;
        Self::hint(ui, &p, &self.tr("opt.otp.hint"));
        ui.add_space(style::SP_4);
        let idle = !self.elevated_running && self.job.is_none();
        let supported = otter_ctl_privhelper::SUPPORTED;
        ui.horizontal(|ui| {
            for (cmd, key, needs, kind) in [
                (
                    OtpCmd::Install,
                    "button.otp_install",
                    true,
                    style::Kind::Primary,
                ),
                (
                    OtpCmd::Uninstall,
                    "button.otp_uninstall",
                    true,
                    style::Kind::Normal,
                ),
                (
                    OtpCmd::Status,
                    "button.otp_status",
                    false,
                    style::Kind::Normal,
                ),
            ] {
                let enabled = idle && (supported || !needs);
                if style::button(ui, &p, kind, enabled, &self.tr(key)).clicked() {
                    self.forms.otp = cmd;
                    self.request_run(ActionId::Otp);
                }
            }
        });
        if !supported {
            ui.label(RichText::new(self.tr("status.otp_unsupported")).color(p.danger_text));
        }
    }

    fn run_row(&mut self, ui: &mut egui::Ui, valid: bool) {
        let id = self.selected;
        if id == ActionId::Otp {
            return;
        }
        let p = self.pal;
        let (primary, normal) = (style::Kind::Primary, style::Kind::Normal);
        ui.horizontal(|ui| {
            if self.forms.is_foreground(id) {
                let can = valid && self.server.is_none();
                if style::button(ui, &p, primary, can, &self.tr("button.run")).clicked() {
                    self.request_run(id);
                }
                if self.server.is_some()
                    && style::button(ui, &p, normal, true, &self.tr("button.server_stop")).clicked()
                {
                    self.stop_server();
                }
                return;
            }
            if let Some(r) = &self.job {
                if style::button(ui, &p, normal, true, &self.tr("button.stop")).clicked() {
                    r.job.kill();
                }
            } else if style::button(ui, &p, primary, valid, &self.tr("button.run")).clicked() {
                self.request_run(id);
            }
            if id == ActionId::Uninstall {
                let dry = self
                    .forms
                    .uninstall_args(&self.common, UninstallStep::DryRun);
                let can = self.job.is_none() && self.uninstall.can_apply(&dry);
                let label = self.tr("button.uninstall_apply");
                if style::button(ui, &p, style::Kind::Danger, can, &label).clicked() {
                    self.pending = Some(Pending::UninstallApply);
                }
            }
        });
    }

    fn preview(&self, ui: &mut egui::Ui, line: &str) {
        let p = self.pal;
        let copy = self.tr("button.copy");
        style::terminal_frame(&p).show(ui, |ui| {
            ui.set_width(ui.available_width());
            ui.horizontal_top(|ui| {
                let mono = FontId::monospace(style::FS_MONO);
                let width = (ui.available_width() - COPY_RESERVE).max(0.0);
                let head = "$ ";
                let rows = preview_rows(head, line, width, |s| {
                    ui.ctx().fonts_mut(|f| {
                        f.layout_no_wrap(s.to_owned(), mono.clone(), p.term_fg)
                            .size()
                            .x
                    })
                });
                let mut job = LayoutJob::default();
                job.append(head, 0.0, TextFormat::simple(mono.clone(), p.muted));
                job.append(&rows, 0.0, TextFormat::simple(mono, p.term_fg));
                job.wrap.break_anywhere = false;
                ui.allocate_ui(egui::vec2(width, 0.0), |ui| {
                    ui.set_width(width);
                    ui.add(egui::Label::new(job).wrap());
                });
                ui.with_layout(egui::Layout::right_to_left(egui::Align::Min), |ui| {
                    if style::button(ui, &p, style::Kind::Ghost, true, &copy).clicked() {
                        self.ctx.copy_text(line.to_owned());
                    }
                });
            });
        });
    }

    fn command_bar(&mut self, ui: &mut egui::Ui) {
        let id = self.selected;
        let p = self.pal;
        let invalid = self.forms.invalid_key(id, &self.common);
        let args = self.forms.args(id, &self.common);
        style::section_head(ui, &p, &self.tr("section.preview"));
        let line = command_line(self.os, &self.exe, &args);
        self.preview(ui, &line);
        ui.add_space(style::SP_4);
        self.run_row(ui, invalid.is_none());
        if let Some(key) = invalid {
            ui.label(RichText::new(self.tr(key)).color(p.danger_text));
        }
    }

    fn line_job(&self, line: &Line, default: Color32) -> LayoutJob {
        let base = match line.stream {
            Stream::Out => default,
            Stream::Err => self.pal.danger_text,
            Stream::Info => self.pal.muted,
        };
        let mut job = LayoutJob::default();
        for s in &line.spans {
            let color = s
                .style
                .fg
                .and_then(|i| style::ansi(&self.theme, i))
                .unwrap_or(base);
            job.append(
                &s.text,
                0.0,
                TextFormat::simple(FontId::monospace(style::FS_MONO), color),
            );
        }
        job
    }

    fn lines_view(&self, ui: &mut egui::Ui, buf: &LineBuffer, default: Color32, id: &str) {
        if buf.dropped() > 0 {
            Self::hint(
                ui,
                &self.pal,
                &self
                    .tr("status.dropped")
                    .replace("{n}", &buf.dropped().to_string()),
            );
        }
        let row = ui.text_style_height(&egui::TextStyle::Monospace);
        ScrollArea::both()
            .id_salt(id)
            .stick_to_bottom(true)
            .auto_shrink([false, false])
            .show_rows(ui, row, buf.len(), |ui, range| {
                ui.spacing_mut().item_spacing.y = 0.0;
                for i in range {
                    if let Some(l) = buf.get(i) {
                        ui.add(
                            egui::Label::new(self.line_job(l, default))
                                .wrap_mode(TextWrapMode::Extend),
                        );
                    }
                }
            });
    }

    fn last_line(&self) -> Option<String> {
        let buf = match self.tab {
            Tab::Output => &self.output,
            Tab::Server => &self.server_lines,
        };
        let l = buf.get(buf.len().checked_sub(1)?)?;
        Some(l.spans.iter().map(|s| s.text.as_str()).collect())
    }

    fn drawer_toggle(&mut self, ui: &mut egui::Ui) {
        let p = self.pal;
        let (rect, resp) = ui.allocate_exact_size(
            egui::vec2(DRAWER_TOGGLE_WIDTH, style::PANEL_HEAD_H),
            egui::Sense::click(),
        );
        let color = if resp.hovered() {
            p.accent_text
        } else {
            p.muted
        };
        let c = egui::pos2(rect.min.x + style::SP_7, rect.center().y);
        let pts = if self.drawer_open {
            vec![
                c + egui::vec2(-TRIANGLE, -TRIANGLE / 2.0),
                c + egui::vec2(TRIANGLE, -TRIANGLE / 2.0),
                c + egui::vec2(0.0, TRIANGLE),
            ]
        } else {
            vec![
                c + egui::vec2(-TRIANGLE / 2.0, -TRIANGLE),
                c + egui::vec2(TRIANGLE, 0.0),
                c + egui::vec2(-TRIANGLE / 2.0, TRIANGLE),
            ]
        };
        ui.painter()
            .add(egui::Shape::convex_polygon(pts, color, egui::Stroke::NONE));
        ui.painter().text(
            egui::pos2(c.x + style::SP_4 + TRIANGLE, c.y),
            egui::Align2::LEFT_CENTER,
            self.tr("launcher.log"),
            FontId::proportional(style::FS_SM),
            color,
        );
        if resp.clicked() {
            self.drawer_open = !self.drawer_open;
        }
    }

    fn drawer(&mut self, ui: &mut egui::Ui) {
        let p = self.pal;
        let ghost = style::Kind::Ghost;
        let face = self.art(self.status.face());
        style::panel_head(ui, &p, |ui| {
            self.drawer_toggle(ui);
            if let Some(img) = face {
                ui.add(img.fit_to_exact_size(egui::Vec2::splat(FACE_SMALL)));
                ui.add_space(style::SP_4);
            }
            if !self.drawer_open {
                let (text, color) = match self.last_line() {
                    Some(l) => (l, p.text),
                    None => (self.tr("launcher.log_empty"), p.hint),
                };
                ui.add(egui::Label::new(RichText::new(text).monospace().color(color)).truncate());
                return;
            }
            if style::panel_tab(ui, &p, &self.tr("tab.output"), self.tab == Tab::Output).clicked() {
                self.tab = Tab::Output;
            }
            let mut server = self.tr("tab.server");
            if self.server.is_some() {
                server.push_str(" ●");
            }
            if style::panel_tab(ui, &p, &server, self.tab == Tab::Server).clicked() {
                self.tab = Tab::Server;
            }
            ui.with_layout(egui::Layout::right_to_left(egui::Align::Center), |ui| {
                ui.add_space(style::SP_2);
                ui.spacing_mut().item_spacing.x = style::SP_1;
                if self.tab == Tab::Server
                    && self.server.is_some()
                    && style::button(
                        ui,
                        &p,
                        style::Kind::Normal,
                        true,
                        &self.tr("button.server_stop"),
                    )
                    .clicked()
                {
                    self.stop_server();
                }
                if style::button(ui, &p, ghost, true, &self.tr("button.clear")).clicked() {
                    match self.tab {
                        Tab::Output => self.output.clear(),
                        Tab::Server => self.server_lines.clear(),
                    }
                }
                if style::button(ui, &p, ghost, true, &self.tr("button.copy_all")).clicked() {
                    let text = match self.tab {
                        Tab::Output => self.output.text(),
                        Tab::Server => self.server_lines.text(),
                    };
                    self.ctx.copy_text(text);
                }
            });
        });
        if !self.drawer_open {
            return;
        }
        let (fill, fg, buf, id, empty) = match self.tab {
            Tab::Output => (
                p.side,
                p.text,
                &self.output,
                "output-lines",
                "status.output_empty",
            ),
            Tab::Server => (
                p.term_bg,
                p.term_fg,
                &self.server_lines,
                "server-lines",
                "status.server_empty",
            ),
        };
        egui::Frame::new()
            .fill(fill)
            .inner_margin(egui::Margin::symmetric(
                style::SP_6 as i8,
                style::SP_4 as i8,
            ))
            .show(ui, |ui| {
                ui.set_min_size(ui.available_size());
                if buf.is_empty() {
                    Self::hint(ui, &p, &self.tr(empty));
                } else {
                    self.lines_view(ui, buf, fg, id);
                }
            });
    }

    fn confirm_modal(&mut self) {
        let Some(pending) = self.pending else {
            return;
        };
        let p = self.pal;
        let text = self.confirm_text(pending);
        let (title, ok, cancel) = (
            self.tr("confirm.title"),
            self.tr("button.confirm"),
            self.tr("button.cancel"),
        );
        let art = self.art(launcher::CONFIRM_ART);
        let mut choice = None;
        egui::Modal::new(egui::Id::unique("otterminal-confirm"))
            .frame(style::modal_frame(&p))
            .show(&self.ctx, |ui| {
                ui.set_width(MODAL_WIDTH);
                ui.vertical_centered(|ui| {
                    if let Some(img) = art {
                        ui.add(img.fit_to_exact_size(egui::Vec2::splat(CONFIRM_ART_SIZE)));
                    }
                    ui.add_space(style::SP_4);
                    ui.label(RichText::new(title).size(style::FS_LG).color(p.bright));
                    ui.add_space(style::SP_4);
                    ui.label(text);
                });
                ui.add_space(style::SP_8);
                ui.with_layout(egui::Layout::right_to_left(egui::Align::Center), |ui| {
                    if style::button(ui, &p, style::Kind::Danger, true, &ok).clicked() {
                        choice = Some(true);
                    }
                    if style::button(ui, &p, style::Kind::Normal, true, &cancel).clicked() {
                        choice = Some(false);
                    }
                });
            });
        match choice {
            Some(true) => {
                self.pending = None;
                self.accept(pending);
            }
            Some(false) => self.pending = None,
            None => {}
        }
    }
}

impl eframe::App for GuiApp {
    fn ui(&mut self, ui: &mut egui::Ui, _frame: &mut eframe::Frame) {
        self.drain();
        let dark = is_dark(&self.ctx);
        if dark != self.system_dark {
            self.system_dark = dark;
            self.retheme();
        }
        self.drive_stop();
        self.handle_close();
        let p = self.pal;
        let drawer = egui::Panel::bottom(if self.drawer_open {
            "drawer-open"
        } else {
            "drawer-closed"
        })
        .frame(egui::Frame::new().fill(p.side));
        let drawer = if self.drawer_open {
            drawer.resizable(true).default_size(DRAWER_HEIGHT)
        } else {
            drawer.resizable(false).exact_size(style::PANEL_HEAD_H)
        };
        drawer.show(ui, |ui| self.drawer(ui));
        if self.page == Page::Tool {
            egui::Panel::top("tool-head")
                .resizable(false)
                .exact_size(style::PANEL_HEAD_H)
                .frame(egui::Frame::new().fill(p.side))
                .show(ui, |ui| self.tool_head(ui));
            egui::Panel::bottom("command")
                .resizable(false)
                .min_size(COMMAND_BAR_MIN_HEIGHT)
                .frame(
                    egui::Frame::new()
                        .fill(p.bg)
                        .inner_margin(egui::Margin::symmetric(HOME_PAD as i8, style::SP_7 as i8)),
                )
                .show(ui, |ui| self.command_bar(ui));
            egui::CentralPanel::default()
                .frame(
                    egui::Frame::new()
                        .fill(p.bg)
                        .inner_margin(egui::Margin::same(HOME_PAD as i8)),
                )
                .show(ui, |ui| self.tool_body(ui));
        } else {
            egui::Panel::bottom("home-hint")
                .resizable(false)
                .exact_size(style::PANEL_HEAD_H)
                .frame(
                    egui::Frame::new()
                        .fill(p.side)
                        .inner_margin(egui::Margin::symmetric(style::SP_7 as i8, 0)),
                )
                .show(ui, |ui| self.home_hint(ui));
            egui::CentralPanel::default()
                .frame(egui::Frame::new().fill(p.bg))
                .show(ui, |ui| {
                    ScrollArea::vertical()
                        .auto_shrink([false, false])
                        .show(ui, |ui| self.home(ui));
                });
        }
        self.confirm_modal();
    }
}

fn update_plan(exe: &str) -> Plan {
    let os = Os::current();
    let appimage = std::env::var_os("APPIMAGE").map(PathBuf::from);
    let version = otter_ctl_cli::VERSION;
    Plan {
        os,
        app: selfupdate::app_target(os, std::path::Path::new(exe), version, appimage.as_deref())
            .filter(|p| p.exists()),
        asset: selfupdate::asset_name(os, std::env::consts::ARCH),
        current: version.to_owned(),
        endpoint: String::new(),
    }
}

/// 옵션 선택 창을 띄우고 닫힐 때까지 돈다.
pub fn run() -> i32 {
    let title = t(Locale::Ko, "app.title");
    let mut viewport = egui::ViewportBuilder::default()
        .with_title(title)
        .with_inner_size(WINDOW_SIZE)
        .with_min_inner_size(MIN_WINDOW_SIZE);
    if let Some(icon) = crate::icon::app_icon() {
        viewport = viewport.with_icon(icon);
    }
    let opts = eframe::NativeOptions {
        viewport,
        persist_window: true,
        ..Default::default()
    };
    match eframe::run_native(APP_ID, opts, Box::new(|cc| Ok(Box::new(GuiApp::new(cc))))) {
        Ok(()) => 0,
        Err(e) => {
            let _ = writeln!(std::io::stderr(), "GUI 를 띄우지 못했습니다: {e}");
            1
        }
    }
}
