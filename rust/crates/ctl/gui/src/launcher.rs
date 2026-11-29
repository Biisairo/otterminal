//! 런처 홈의 상태와 그림 (GUI_APP_SRS FR-GUI-21·27~29·100~105).
//! 그림은 `otter-web-assets` 가 임베드한 `web/assets/brand` 의 경로다 (FR-GUI-100).

use crate::form::ActionId;

/// 임베드 자산 안의 SVG 경로다.
pub type Art = &'static str;

const ART_SLEEP: Art = "assets/brand/otter-02.svg";
const ART_AWAKE: Art = "assets/brand/otter-01.svg";
const ART_TERMINAL: Art = "assets/brand/otter-04.svg";
const ART_BOX: Art = "assets/brand/otter-10.svg";
const ART_BASE: Art = "assets/brand/otter-15.svg";
const ART_GREEN: Art = "assets/brand/otter-14-green.svg";
const ART_YELLOW: Art = "assets/brand/otter-14-yellow.svg";
const ART_RED: Art = "assets/brand/otter-14-red.svg";
/// 위험 확인 창의 그림이다 (FR-GUI-104).
pub const CONFIRM_ART: Art = ART_RED;
const LOOPBACK: &str = "127.0.0.1";
/// 화면이 쓰는 그림 전부다. 시작할 때 한 번 읽어 둔다.
pub const ALL_ARTS: [Art; 8] = [
    ART_SLEEP,
    ART_AWAKE,
    ART_TERMINAL,
    ART_BOX,
    ART_BASE,
    ART_GREEN,
    ART_YELLOW,
    ART_RED,
];

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum ServerState {
    Checking,
    Stopped,
    Running,
}

/// 홈의 주 단추다 (FR-GUI-27).
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Primary {
    Start,
    Window,
}

impl Primary {
    pub fn action(self) -> ActionId {
        match self {
            Primary::Start => ActionId::Start,
            Primary::Window => ActionId::Window,
        }
    }

    pub fn art(self) -> Art {
        match self {
            Primary::Start => ART_BASE,
            Primary::Window => ART_TERMINAL,
        }
    }

    pub fn label_key(self) -> &'static str {
        match self {
            Primary::Start => "launcher.start",
            Primary::Window => "launcher.window",
        }
    }
}

/// 서버 상태와 마지막 실행의 결과다 (FR-GUI-28).
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Status {
    pub server: ServerState,
    busy: bool,
    failed: bool,
}

impl Default for Status {
    fn default() -> Self {
        Self::new()
    }
}

impl Status {
    pub fn new() -> Self {
        Self {
            server: ServerState::Checking,
            busy: false,
            failed: false,
        }
    }

    pub fn health_done(&mut self, code: Option<i32>) {
        self.server = if code == Some(0) {
            ServerState::Running
        } else {
            ServerState::Stopped
        };
    }

    pub fn run_started(&mut self) {
        self.busy = true;
    }

    /// 실행이 끝났다. 서버 상태는 다시 확인해야 한다.
    pub fn run_finished(&mut self, code: Option<i32>) {
        self.busy = false;
        self.failed = code != Some(0);
        self.server = ServerState::Checking;
    }

    pub fn recheck(&mut self) {
        self.server = ServerState::Checking;
    }

    /// 상태 그림이다. 웹 파비콘과 뜻이 같다 (FR-GUI-102).
    pub fn face(&self) -> Art {
        if self.busy || self.server == ServerState::Checking {
            ART_YELLOW
        } else if self.failed {
            ART_RED
        } else if self.server == ServerState::Running {
            ART_GREEN
        } else {
            ART_BASE
        }
    }

    pub fn banner(&self) -> Art {
        match self.server {
            ServerState::Running => ART_AWAKE,
            ServerState::Checking | ServerState::Stopped => ART_SLEEP,
        }
    }

    pub fn primary(&self) -> Primary {
        match self.server {
            ServerState::Running => Primary::Window,
            ServerState::Checking | ServerState::Stopped => Primary::Start,
        }
    }

    pub fn primary_enabled(&self) -> bool {
        !self.busy
    }

    pub fn hint_key(&self) -> &'static str {
        match self.server {
            ServerState::Checking => "launcher.hint.checking",
            ServerState::Stopped => "launcher.hint.stopped",
            ServerState::Running => "launcher.hint.running",
        }
    }
}

/// 홈의 도구 타일이다. 홈의 단추·판 표시가 맡는 넷을 뺀 액션 표 순서다 (FR-GUI-21).
pub const TOOLS: [ActionId; 12] = [
    ActionId::Migrate,
    ActionId::Rollback,
    ActionId::Backup,
    ActionId::Restore,
    ActionId::Uninstall,
    ActionId::Service,
    ActionId::Update,
    ActionId::Config,
    ActionId::Health,
    ActionId::Doctor,
    ActionId::Verify,
    ActionId::Otp,
];

/// 도구 타일의 그림이다. 뜻이 맞는 액션에만 있다 (FR-GUI-103).
pub fn tile_art(a: ActionId) -> Option<Art> {
    match a {
        ActionId::Doctor => Some(ART_TERMINAL),
        ActionId::Backup | ActionId::Restore => Some(ART_BOX),
        ActionId::Otp => Some(ART_YELLOW),
        _ => None,
    }
}

pub fn url(port: &str) -> String {
    format!("http://{LOOPBACK}:{port}")
}

#[cfg(test)]
#[path = "tests/launcher.rs"]
mod tests;
