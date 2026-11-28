//! 좌석을 쥔 도구만 출력을 민다 (PERF FR-OUT-1~6, D-71). 서버가 `outseat` 를 말했을 때만 거른다.

use std::time::{Duration, Instant};

use otter_shared_toolipc as ipc;
use serde_json::Value;

use super::fake::{fake_tools, get};
use super::{Raw, daemon, raw};

const SYNC: &str = r#"{"id":50,"method":"busy","params":{"id":"zz"}}"#;
const SYNC_REPLY: &str = r#"{"id":50,"result":{"busy":false}}"#;

fn wait(what: &str, cond: impl Fn() -> bool) {
    let deadline = Instant::now() + Duration::from_secs(5);
    while !cond() {
        assert!(Instant::now() < deadline, "{what}");
        std::thread::sleep(Duration::from_millis(10));
    }
}

/// 동기 요청의 응답이 다음 줄이면 그 앞에 push 가 없었다.
fn assert_no_push(c: &mut Raw) {
    assert_eq!(c.call(SYNC), SYNC_REPLY, "push 가 나갔다");
}

fn seat(c: &mut Raw, id: i64, tool: &str, held: bool) {
    let r = c.call(&format!(
        r#"{{"id":{id},"method":"seat","params":{{"held":{held},"id":"{tool}"}}}}"#
    ));
    assert!(r.contains("repliedEnd"), "{r}");
}

#[tokio::test(flavor = "multi_thread")]
async fn outseat_server_gets_output_only_for_seated_tools() {
    let d = daemon("b");
    let reg = fake_tools(&d.srv.inner.pm, None, &["a", "b"]);
    let (fa, fb) = (get(&reg, "a"), get(&reg, "b"));
    let (ta, tb) = (
        d.srv.inner.pm.get("a").unwrap(),
        d.srv.inner.pm.get("b").unwrap(),
    );
    let mut c = raw(&d.sock);
    c.hello(&[ipc::FEATURE_OUTPUT_SEAT]);

    fa.feed(b"x");
    wait("a 에 출력이 들어간다", || {
        ta.stream().unwrap().offset() == 1
    });
    assert_no_push(&mut c);

    seat(&mut c, 1, "a", true);
    fa.feed(b"y");
    assert_eq!(
        c.recv(),
        r#"{"data":"eQ==","end":2,"event":"output","tool":"a"}"#
    );
    fb.feed(b"z");
    wait("b 에 출력이 들어간다", || {
        tb.stream().unwrap().offset() == 1
    });
    assert_no_push(&mut c);

    seat(&mut c, 2, "a", false);
    fa.feed(b"w");
    wait("a 에 출력이 더 들어간다", || {
        ta.stream().unwrap().offset() == 3
    });
    assert_no_push(&mut c);
}

/// outseat 를 말하지 않은 서버는 지금처럼 모든 출력을 받는다 (FR-OUT-6).
#[tokio::test(flavor = "multi_thread")]
async fn old_server_gets_every_output() {
    let d = daemon("b");
    let reg = fake_tools(&d.srv.inner.pm, None, &["a"]);
    let mut c = raw(&d.sock);
    c.hello(&[]);
    get(&reg, "a").feed(b"hi");
    assert_eq!(
        c.recv(),
        r#"{"data":"aGk=","end":2,"event":"output","tool":"a"}"#
    );
}

/// 크기·종료는 좌석과 무관하게 민다 (FR-OUT-4).
#[tokio::test(flavor = "multi_thread")]
async fn outseat_still_pushes_size_and_exit() {
    let d = daemon("b");
    let pm = std::sync::Arc::clone(&d.srv.inner.pm);
    let reg = fake_tools(&pm, None, &[]);
    pm.restore("a", "R", "/tmp", 10, 10).unwrap();
    let mut c = raw(&d.sock);
    c.hello(&[ipc::FEATURE_OUTPUT_SEAT]);
    pm.resize("a", 80, 24).unwrap();
    assert_eq!(
        c.recv(),
        r#"{"cols":80,"event":"size","rows":24,"tool":"a"}"#
    );
    get(&reg, "a").end();
    assert_eq!(c.recv(), r#"{"code":-1,"event":"exit","tool":"a"}"#);
}

/// 마지막 출력 시각을 묻는다 (FR-OUT-5, D-71). 없는 도구는 not found 다.
#[tokio::test(flavor = "multi_thread")]
async fn lastoutput_answers_tool_clock_and_not_found() {
    let d = daemon("b");
    let reg = fake_tools(&d.srv.inner.pm, None, &["a"]);
    let t = d.srv.inner.pm.get("a").unwrap();
    let mut c = raw(&d.sock);
    c.hello(&[ipc::FEATURE_OUTPUT_SEAT]);
    get(&reg, "a").feed(b"x");
    wait("출력이 들어간다", || {
        t.stream().unwrap().offset() == 1
    });
    let r: Value =
        serde_json::from_str(&c.call(r#"{"id":1,"method":"lastoutput","params":{"id":"a"}}"#))
            .unwrap();
    assert_eq!(r["result"]["at"], t.last_output_at(), "{r}");
    assert!(t.last_output_at() > 0);
    let r = c.call(r#"{"id":2,"method":"lastoutput","params":{"id":"zz"}}"#);
    assert!(r.contains(r#""code":-32011"#), "{r}");
}
