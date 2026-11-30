//! 시험의 포트.

use std::net::{Ipv4Addr, SocketAddr};

use socket2::{Domain, Socket, Type};

/// 닫힌 포트다. `range` 에서 빈 포트를 고른다. 접속은 거절된다.
///
/// 묶은 채 listen 하지 않고 프로세스가 끝날 때까지 쥔다 — 놓으면 다른 시험의 서버나 접속의
/// 임시 포트가 그 번호를 받을 수 있고, 임시 포트가 같으면 TCP 가 자기 자신에게 붙는다(Windows 는
/// 거절까지 2초를 다시 시도하므로 그 틈이 넓다). macOS 는 묶기만 한 포트로 온 접속을 거절하지
/// 않고 버리므로(시간 초과) 쥐지 않고 놓는다.
pub fn closed_port(range: impl IntoIterator<Item = u16>) -> u16 {
    for port in range {
        let Ok(sock) = Socket::new(Domain::IPV4, Type::STREAM, None) else {
            continue;
        };
        let addr = SocketAddr::from((Ipv4Addr::LOCALHOST, port));
        if sock.bind(&addr.into()).is_ok() {
            if bound_port_refuses() {
                std::mem::forget(sock);
            }
            return port;
        }
    }
    panic!("빈 포트가 없다");
}

/// 묶기만 하고 listen 하지 않은 포트로 온 접속을 OS 가 거절(RST)하는가.
fn bound_port_refuses() -> bool {
    !cfg!(target_os = "macos")
}
