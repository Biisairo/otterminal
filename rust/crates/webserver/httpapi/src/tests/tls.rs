use std::io;
use std::net::{IpAddr, Ipv4Addr, Ipv6Addr};
use std::path::Path;
use std::sync::Arc;
use std::time::{Duration, Instant};

use rustls::client::danger::{HandshakeSignatureValid, ServerCertVerified, ServerCertVerifier};
use rustls::crypto::{CryptoProvider, verify_tls12_signature, verify_tls13_signature};
use rustls::pki_types::pem::PemObject;
use rustls::pki_types::{CertificateDer, ServerName, UnixTime};
use rustls::{ClientConfig, DigitallySignedStruct, SignatureScheme};
use tokio::io::{AsyncRead, AsyncReadExt, AsyncWrite, AsyncWriteExt};
use tokio::net::TcpStream;
use tokio_rustls::TlsConnector;
use tokio_rustls::client::TlsStream;
use tokio_util::sync::CancellationToken;
use x509_parser::extensions::GeneralName;
use x509_parser::prelude::{FromDer, X509Certificate};

use super::rebind::{free_port, post_bind};
use crate::tls::{self, Names};
use crate::{Config, Deps, Server};

const WAIT: Duration = Duration::from_secs(3);
const WS_KEY: &str = "dGhlIHNhbXBsZSBub25jZQ==";
const LAN_IP: IpAddr = IpAddr::V4(Ipv4Addr::new(192, 168, 7, 9));

fn cert_path(home: &Path) -> std::path::PathBuf {
    home.join(tls::DIR).join(tls::CERT_FILE)
}

fn key_path(home: &Path) -> std::path::PathBuf {
    home.join(tls::DIR).join(tls::KEY_FILE)
}

fn sample_names() -> Names {
    tls::san_names(Some("Box.lan"), &[LAN_IP, IpAddr::V4(Ipv4Addr::LOCALHOST)])
}

#[derive(Debug)]
struct AnyCert(Arc<CryptoProvider>);

impl ServerCertVerifier for AnyCert {
    fn verify_server_cert(
        &self,
        _: &CertificateDer<'_>,
        _: &[CertificateDer<'_>],
        _: &ServerName<'_>,
        _: &[u8],
        _: UnixTime,
    ) -> Result<ServerCertVerified, rustls::Error> {
        Ok(ServerCertVerified::assertion())
    }

    fn verify_tls12_signature(
        &self,
        m: &[u8],
        c: &CertificateDer<'_>,
        d: &DigitallySignedStruct,
    ) -> Result<HandshakeSignatureValid, rustls::Error> {
        verify_tls12_signature(m, c, d, &self.0.signature_verification_algorithms)
    }

    fn verify_tls13_signature(
        &self,
        m: &[u8],
        c: &CertificateDer<'_>,
        d: &DigitallySignedStruct,
    ) -> Result<HandshakeSignatureValid, rustls::Error> {
        verify_tls13_signature(m, c, d, &self.0.signature_verification_algorithms)
    }

    fn supported_verify_schemes(&self) -> Vec<SignatureScheme> {
        self.0.signature_verification_algorithms.supported_schemes()
    }
}

async fn tls_dial(port: u16) -> io::Result<TlsStream<TcpStream>> {
    let p = Arc::new(rustls::crypto::ring::default_provider());
    let mut cfg = ClientConfig::builder_with_provider(Arc::clone(&p))
        .with_safe_default_protocol_versions()
        .map_err(io::Error::other)?
        .dangerous()
        .with_custom_certificate_verifier(Arc::new(AnyCert(p)))
        .with_no_client_auth();
    cfg.alpn_protocols = vec![b"http/1.1".to_vec()];
    let tcp = TcpStream::connect(("127.0.0.1", port)).await?;
    let name = ServerName::try_from("localhost").map_err(io::Error::other)?;
    TlsConnector::from(Arc::new(cfg)).connect(name, tcp).await
}

async fn read_head<S: AsyncRead + Unpin>(s: &mut S) -> String {
    let mut buf = Vec::new();
    loop {
        if let Some(i) = buf.windows(4).position(|w| w == b"\r\n\r\n") {
            return String::from_utf8_lossy(&buf[..i]).into_owned();
        }
        let mut chunk = [0u8; 4096];
        let n = tokio::time::timeout(WAIT, s.read(&mut chunk))
            .await
            .expect("응답이 오지 않았다")
            .unwrap_or(0);
        if n == 0 {
            return String::from_utf8_lossy(&buf).into_owned();
        }
        buf.extend_from_slice(&chunk[..n]);
    }
}

async fn get<S: AsyncRead + AsyncWrite + Unpin>(s: &mut S, port: u16, path: &str) -> String {
    let req = format!("GET {path} HTTP/1.1\r\nHost: 127.0.0.1:{port}\r\nConnection: close\r\n\r\n");
    s.write_all(req.as_bytes()).await.unwrap();
    read_head(s).await
}

fn header(head: &str, name: &str) -> String {
    head.split("\r\n")
        .filter_map(|l| l.split_once(':'))
        .find(|(k, _)| k.trim().eq_ignore_ascii_case(name))
        .map(|(_, v)| v.trim().to_owned())
        .unwrap_or_default()
}

struct Running {
    port: u16,
    stop: CancellationToken,
    done: tokio::task::JoinHandle<io::Result<()>>,
    _home: tempfile::TempDir,
}

impl Running {
    async fn shutdown(self) {
        self.stop.cancel();
        self.done.await.unwrap().unwrap();
    }
}

async fn plain_ping(port: u16) -> bool {
    let Ok(mut c) = TcpStream::connect(("127.0.0.1", port)).await else {
        return false;
    };
    get(&mut c, port, "/api/ping")
        .await
        .starts_with("HTTP/1.1 200")
}

async fn start(prep_home: impl FnOnce(&Path), prep: impl FnOnce(&mut Server)) -> Running {
    let home = tempfile::tempdir().unwrap();
    prep_home(home.path());
    let srv = Server::new_with(
        Config {
            data_dir: home.path().to_path_buf(),
            ..Config::default()
        },
        Deps::default(),
        prep,
    );
    let port = free_port();
    let stop = CancellationToken::new();
    let t = stop.clone();
    let done = tokio::spawn(async move { srv.run(t, &format!("127.0.0.1:{port}")).await });
    let deadline = Instant::now() + WAIT;
    while !plain_ping(port).await {
        assert!(Instant::now() < deadline, "서버가 뜨지 않았다");
        tokio::time::sleep(Duration::from_millis(20)).await;
    }
    Running {
        port,
        stop,
        done,
        _home: home,
    }
}

#[test]
fn san_names_dedupes_and_adds_local() {
    let n = sample_names();
    assert_eq!(n.dns, vec!["localhost", "Box.lan", "Box", "Box.local"]);
    assert_eq!(
        n.ips,
        vec![
            IpAddr::V4(Ipv4Addr::LOCALHOST),
            IpAddr::V6(Ipv6Addr::LOCALHOST),
            LAN_IP
        ]
    );
    let n = tls::san_names(Some("mac.local"), &[]);
    assert_eq!(n.dns, vec!["localhost", "mac.local", "mac"]);
}

#[test]
fn san_names_without_hostname_or_invalid_hostname() {
    assert_eq!(tls::san_names(None, &[]).dns, vec!["localhost"]);
    assert_eq!(tls::san_names(Some("  "), &[]).dns, vec!["localhost"]);
    assert_eq!(tls::san_names(Some("bad host"), &[]).dns, vec!["localhost"]);
}

#[test]
fn ensure_creates_self_signed_pair() {
    let home = tempfile::tempdir().unwrap();
    let created = tls::ensure(home.path(), sample_names).unwrap();
    assert!(created);
    let pem = std::fs::read(cert_path(home.path())).unwrap();
    let der = CertificateDer::pem_slice_iter(&pem)
        .next()
        .unwrap()
        .unwrap();
    let (_, cert) = X509Certificate::from_der(der.as_ref()).unwrap();
    assert!(!cert.is_ca());
    let days =
        (cert.validity().not_after.timestamp() - cert.validity().not_before.timestamp()) / 86_400;
    assert_eq!(days, tls::VALIDITY_DAYS);
    let san = cert.subject_alternative_name().unwrap().unwrap().value;
    let mut dns = Vec::new();
    let mut ips = Vec::new();
    for g in &san.general_names {
        match g {
            GeneralName::DNSName(d) => dns.push((*d).to_owned()),
            GeneralName::IPAddress(b) => ips.push(b.to_vec()),
            _ => {}
        }
    }
    assert_eq!(dns, vec!["localhost", "Box.lan", "Box", "Box.local"]);
    assert!(ips.contains(&vec![127, 0, 0, 1]));
    assert!(ips.contains(&Ipv6Addr::LOCALHOST.octets().to_vec()));
    assert!(ips.contains(&vec![192, 168, 7, 9]));
    assert!(tls::acceptor(home.path()).is_ok());
}

#[cfg(unix)]
#[test]
fn ensure_sets_modes() {
    use std::os::unix::fs::PermissionsExt;
    let home = tempfile::tempdir().unwrap();
    tls::ensure(home.path(), sample_names).unwrap();
    let mode = |p: &Path| std::fs::metadata(p).unwrap().permissions().mode() & 0o777;
    assert_eq!(mode(&home.path().join(tls::DIR)), 0o700);
    assert_eq!(mode(&key_path(home.path())), 0o600);
    assert_eq!(mode(&cert_path(home.path())), 0o644);
}

#[test]
fn ensure_keeps_existing_pair() {
    let home = tempfile::tempdir().unwrap();
    tls::ensure(home.path(), sample_names).unwrap();
    let before = (
        std::fs::read(cert_path(home.path())).unwrap(),
        std::fs::read(key_path(home.path())).unwrap(),
    );
    let created = tls::ensure(home.path(), || panic!("이름을 다시 구했다")).unwrap();
    assert!(!created);
    let after = (
        std::fs::read(cert_path(home.path())).unwrap(),
        std::fs::read(key_path(home.path())).unwrap(),
    );
    assert_eq!(before, after);
}

#[test]
fn ensure_rejects_half_pair() {
    let home = tempfile::tempdir().unwrap();
    tls::ensure(home.path(), sample_names).unwrap();
    std::fs::remove_file(key_path(home.path())).unwrap();
    let before = std::fs::read(cert_path(home.path())).unwrap();
    assert!(tls::ensure(home.path(), sample_names).is_err());
    assert!(!key_path(home.path()).exists());
    assert_eq!(std::fs::read(cert_path(home.path())).unwrap(), before);
}

#[test]
fn acceptor_rejects_broken_or_mismatched_files() {
    let home = tempfile::tempdir().unwrap();
    tls::ensure(home.path(), sample_names).unwrap();
    std::fs::write(cert_path(home.path()), b"not a pem").unwrap();
    assert!(tls::acceptor(home.path()).is_err());

    let other = tempfile::tempdir().unwrap();
    tls::ensure(other.path(), sample_names).unwrap();
    std::fs::copy(cert_path(other.path()), cert_path(home.path())).unwrap();
    assert!(tls::acceptor(home.path()).is_err());
}

#[test]
fn prepare_skips_empty_home() {
    assert!(tls::prepare(Path::new("")).is_none());
}

#[tokio::test]
async fn same_port_serves_plain_and_tls() {
    let r = start(|_| {}, |_| {}).await;
    assert!(plain_ping(r.port).await);
    let mut s = tls_dial(r.port).await.unwrap();
    assert_eq!(s.get_ref().1.alpn_protocol(), Some(&b"http/1.1"[..]));
    let head = get(&mut s, r.port, "/api/ping").await;
    assert!(head.starts_with("HTTP/1.1 200"), "{head}");
    r.shutdown().await;
}

#[tokio::test]
async fn tls_websocket_upgrade() {
    let r = start(|_| {}, |_| {}).await;
    let mut s = tls_dial(r.port).await.unwrap();
    let p = r.port;
    let req = format!(
        "GET /channel?v=1 HTTP/1.1\r\nHost: 127.0.0.1:{p}\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Key: {WS_KEY}\r\nSec-WebSocket-Version: 13\r\nSec-WebSocket-Extensions: {}\r\n\r\n",
        super::wsc::OFFER
    );
    s.write_all(req.as_bytes()).await.unwrap();
    let head = read_head(&mut s).await;
    assert!(head.starts_with("HTTP/1.1 101"), "{head}");
    r.shutdown().await;
}

#[tokio::test]
async fn tls_grace_redirect_keeps_https() {
    let r = start(|_| {}, |s| s.rebind.grace = Duration::from_secs(5)).await;
    let (p1, p2) = (r.port, free_port());
    let (code, _, body) = post_bind(p1, &format!(r#"{{"port":{p2}}}"#)).await;
    assert_eq!(code, 200, "{body}");
    let mut s = tls_dial(p1).await.unwrap();
    let head = get(&mut s, p1, "/?x=1").await;
    assert!(head.starts_with("HTTP/1.1 307"), "{head}");
    assert_eq!(
        header(&head, "location"),
        format!("https://127.0.0.1:{p2}/?x=1")
    );
    let mut c = TcpStream::connect(("127.0.0.1", p1)).await.unwrap();
    let head = get(&mut c, p1, "/?x=1").await;
    assert_eq!(
        header(&head, "location"),
        format!("http://127.0.0.1:{p2}/?x=1")
    );
    let stop = r.stop.clone();
    stop.cancel();
    r.done.await.unwrap().unwrap();
}

#[tokio::test]
async fn silent_and_stalled_handshake_close_at_header_timeout() {
    let r = start(
        |_| {},
        |s| s.rebind.timeouts.read_header = Duration::from_millis(300),
    )
    .await;
    for first in [&b""[..], &[tls::HANDSHAKE_BYTE][..]] {
        let mut c = TcpStream::connect(("127.0.0.1", r.port)).await.unwrap();
        c.write_all(first).await.unwrap();
        let t0 = Instant::now();
        let mut buf = Vec::new();
        let n = tokio::time::timeout(WAIT, c.read_to_end(&mut buf))
            .await
            .expect("머리 시한에 닫히지 않았다");
        assert!(n.is_err() || buf.is_empty());
        assert!(
            t0.elapsed() >= Duration::from_millis(200),
            "{:?}",
            t0.elapsed()
        );
    }
    r.shutdown().await;
}

#[tokio::test]
async fn broken_cert_falls_back_to_plain() {
    let r = start(
        |home| {
            std::fs::create_dir_all(home.join(tls::DIR)).unwrap();
            std::fs::write(cert_path(home), b"broken").unwrap();
            std::fs::write(key_path(home), b"broken").unwrap();
        },
        |_| {},
    )
    .await;
    assert!(plain_ping(r.port).await);
    assert!(tls_dial(r.port).await.is_err());
    r.shutdown().await;
}
