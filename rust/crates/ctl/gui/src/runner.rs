//! 액션을 자기 실행 파일의 자식 프로세스로 실행한다 (FR-GUI-40·41·43·46, D-GUI-2).

use std::io::{BufRead, BufReader, Read};
use std::process::{Command, Stdio};
use std::sync::Arc;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::mpsc;
use std::time::{Duration, Instant};

use crate::lines::Stream;

/// 자식이 끝난 뒤 남은 출력을 받으려고 기다리는 시간이다. 자손이 파이프를 쥐고 있으면 더 기다리지 않는다.
const READER_DRAIN: Duration = Duration::from_millis(500);
#[cfg(windows)]
const CREATE_NO_WINDOW: u32 = 0x0800_0000;

#[derive(Clone, Debug, PartialEq, Eq)]
pub enum Event {
    Line(Stream, String),
    /// 종료 코드다. 시그널로 끝났으면 `None` 이다.
    Exit(Option<i32>),
}

/// 받는 쪽이다. 읽기 스레드에서 불린다.
pub type Sink = Arc<dyn Fn(Event) + Send + Sync>;

pub struct Job {
    pid: u32,
    exited: Arc<AtomicBool>,
}

fn spawn_reader(r: impl Read + Send + 'static, stream: Stream, sink: Sink, done: mpsc::Sender<()>) {
    std::thread::spawn(move || {
        let mut rd = BufReader::new(r);
        let mut buf = Vec::new();
        loop {
            buf.clear();
            match rd.read_until(b'\n', &mut buf) {
                Ok(0) | Err(_) => break,
                Ok(_) => {
                    while buf.last().is_some_and(|b| *b == b'\n' || *b == b'\r') {
                        buf.pop();
                    }
                    sink(Event::Line(
                        stream,
                        String::from_utf8_lossy(&buf).into_owned(),
                    ));
                }
            }
        }
        let _ = done.send(());
    });
}

impl Job {
    pub fn spawn(program: &str, args: &[String], sink: Sink) -> Result<Job, String> {
        let mut cmd = Command::new(program);
        cmd.args(args)
            .stdin(Stdio::null())
            .stdout(Stdio::piped())
            .stderr(Stdio::piped());
        #[cfg(windows)]
        {
            use std::os::windows::process::CommandExt;
            cmd.creation_flags(CREATE_NO_WINDOW);
        }
        let mut child = cmd.spawn().map_err(|e| e.to_string())?;
        let pid = child.id();
        let (done_tx, done_rx) = mpsc::channel();
        let mut readers = 0;
        if let Some(out) = child.stdout.take() {
            spawn_reader(out, Stream::Out, Arc::clone(&sink), done_tx.clone());
            readers += 1;
        }
        if let Some(err) = child.stderr.take() {
            spawn_reader(err, Stream::Err, Arc::clone(&sink), done_tx.clone());
            readers += 1;
        }
        drop(done_tx);
        let exited = Arc::new(AtomicBool::new(false));
        let flag = Arc::clone(&exited);
        std::thread::spawn(move || {
            let code = child.wait().ok().and_then(|s| s.code());
            flag.store(true, Ordering::SeqCst);
            let deadline = Instant::now() + READER_DRAIN;
            for _ in 0..readers {
                let left = deadline.saturating_duration_since(Instant::now());
                if done_rx.recv_timeout(left).is_err() {
                    break;
                }
            }
            sink(Event::Exit(code));
        });
        Ok(Job { pid, exited })
    }

    pub fn pid(&self) -> u32 {
        self.pid
    }

    /// 자식을 바로 끝낸다. 이미 끝났으면 아무것도 하지 않는다 — 다시 쓰인 pid 를 건드리지 않는다.
    pub fn kill(&self) {
        if self.exited.load(Ordering::SeqCst) {
            return;
        }
        if let Ok(pid) = i32::try_from(self.pid) {
            let _ = otter_shared_platform::current().process.kill(pid);
        }
    }
}

#[cfg(test)]
#[path = "tests/runner.rs"]
mod tests;
