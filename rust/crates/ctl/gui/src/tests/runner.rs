use super::*;
#[cfg(unix)]
use crate::lines::Stream;
use std::sync::{Arc, Mutex};
#[cfg(unix)]
use std::time::Duration;

fn collect() -> (Sink, Arc<Mutex<Vec<Event>>>, std::sync::mpsc::Receiver<()>) {
    let got = Arc::new(Mutex::new(Vec::new()));
    let (tx, rx) = std::sync::mpsc::channel();
    let g = Arc::clone(&got);
    let tx = Mutex::new(tx);
    let sink: Sink = Arc::new(move |e: Event| {
        let done = matches!(e, Event::Exit(_));
        g.lock().unwrap().push(e);
        if done {
            let _ = tx.lock().unwrap().send(());
        }
    });
    (sink, got, rx)
}

#[cfg(unix)]
const WAIT: Duration = Duration::from_secs(20);

#[cfg(unix)]
#[test]
fn streams_lines_then_exit_code() {
    let (sink, got, rx) = collect();
    let args = vec![
        "-c".to_owned(),
        "echo out; echo err 1>&2; printf 'tail'; exit 3".to_owned(),
    ];
    let _job = Job::spawn("sh", &args, sink).unwrap();
    rx.recv_timeout(WAIT).unwrap();
    let ev = got.lock().unwrap().clone();
    assert!(
        ev.contains(&Event::Line(Stream::Out, "out".into())),
        "{ev:?}"
    );
    assert!(
        ev.contains(&Event::Line(Stream::Err, "err".into())),
        "{ev:?}"
    );
    assert!(
        ev.contains(&Event::Line(Stream::Out, "tail".into())),
        "{ev:?}"
    );
    assert_eq!(ev.last(), Some(&Event::Exit(Some(3))));
}

#[cfg(unix)]
#[test]
fn crlf_is_trimmed() {
    let (sink, got, rx) = collect();
    let args = vec!["-c".to_owned(), "printf 'a\\r\\n'".to_owned()];
    let _job = Job::spawn("sh", &args, sink).unwrap();
    rx.recv_timeout(WAIT).unwrap();
    assert!(
        got.lock()
            .unwrap()
            .contains(&Event::Line(Stream::Out, "a".into()))
    );
}

#[cfg(unix)]
#[test]
fn kill_ends_the_job() {
    let (sink, got, rx) = collect();
    let job = Job::spawn("sh", &["-c".to_owned(), "sleep 30".to_owned()], sink).unwrap();
    job.kill();
    rx.recv_timeout(WAIT).unwrap();
    let last = got.lock().unwrap().last().cloned();
    assert!(
        matches!(last, Some(Event::Exit(c)) if c != Some(0)),
        "{last:?}"
    );
}

#[test]
fn missing_program_fails_to_spawn() {
    let (sink, _, _) = collect();
    let err = Job::spawn("/definitely/not/here/otterminal-x", &[], sink)
        .err()
        .unwrap();
    assert!(!err.is_empty());
}
