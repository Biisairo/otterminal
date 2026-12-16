use std::fmt;
use std::io;
use std::net::{IpAddr, Ipv4Addr, Ipv6Addr};
use std::path::{Path, PathBuf};
use std::sync::Arc;

use otter_shared_otterlog::warnf;
use otter_shared_platform::write_file_atomic;
use rustls::ServerConfig;
use rustls::pki_types::pem::PemObject;
use rustls::pki_types::{CertificateDer, DnsName, PrivateKeyDer};
use time::{Duration, OffsetDateTime};
use tokio_rustls::TlsAcceptor;

pub(crate) const DIR: &str = otter_shared_serverconf::TLS_DIR;
pub(crate) const CERT_FILE: &str = "cert.pem";
pub(crate) const KEY_FILE: &str = "key.pem";
pub(crate) const VALIDITY_DAYS: i64 = 825;
pub(crate) const HANDSHAKE_BYTE: u8 = 0x16;
const COMMON_NAME: &str = "otterminal";
const LOCALHOST: &str = "localhost";
const LOCAL_SUFFIX: &str = ".local";
const ALPN_HTTP1: &[u8] = b"http/1.1";
const KEY_MODE: u32 = 0o600;
const CERT_MODE: u32 = 0o644;

#[derive(Debug)]
pub(crate) struct TlsError(String);

impl fmt::Display for TlsError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.write_str(&self.0)
    }
}

impl From<io::Error> for TlsError {
    fn from(e: io::Error) -> TlsError {
        TlsError(e.to_string())
    }
}

impl From<rcgen::Error> for TlsError {
    fn from(e: rcgen::Error) -> TlsError {
        TlsError(e.to_string())
    }
}

impl From<rustls::Error> for TlsError {
    fn from(e: rustls::Error) -> TlsError {
        TlsError(e.to_string())
    }
}

impl From<rustls::pki_types::pem::Error> for TlsError {
    fn from(e: rustls::pki_types::pem::Error) -> TlsError {
        TlsError(e.to_string())
    }
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub(crate) struct Names {
    pub(crate) dns: Vec<String>,
    pub(crate) ips: Vec<IpAddr>,
}

fn push_unique<T: PartialEq>(v: &mut Vec<T>, x: T) {
    if !v.contains(&x) {
        v.push(x);
    }
}

pub(crate) fn san_names(hostname: Option<&str>, addrs: &[IpAddr]) -> Names {
    let mut dns = vec![LOCALHOST.to_owned()];
    let host = hostname
        .map(str::trim)
        .filter(|h| DnsName::try_from(*h).is_ok());
    if let Some(h) = host {
        let short = h.split('.').next().unwrap_or(h);
        push_unique(&mut dns, h.to_owned());
        push_unique(&mut dns, short.to_owned());
        push_unique(&mut dns, format!("{short}{LOCAL_SUFFIX}"));
    }
    let mut ips = vec![
        IpAddr::V4(Ipv4Addr::LOCALHOST),
        IpAddr::V6(Ipv6Addr::LOCALHOST),
    ];
    for a in addrs {
        push_unique(&mut ips, *a);
    }
    Names { dns, ips }
}

fn paths(home: &Path) -> (PathBuf, PathBuf) {
    let dir = home.join(DIR);
    (dir.join(CERT_FILE), dir.join(KEY_FILE))
}

fn generate(names: &Names) -> Result<(String, String), TlsError> {
    let kp = rcgen::KeyPair::generate_for(&rcgen::PKCS_ECDSA_P256_SHA256)?;
    let mut params = rcgen::CertificateParams::new(names.dns.clone())?;
    params
        .subject_alt_names
        .extend(names.ips.iter().map(|ip| rcgen::SanType::IpAddress(*ip)));
    params.distinguished_name = rcgen::DistinguishedName::new();
    params
        .distinguished_name
        .push(rcgen::DnType::CommonName, COMMON_NAME);
    let now = OffsetDateTime::now_utc();
    params.not_before = now;
    params.not_after = now + Duration::days(VALIDITY_DAYS);
    params.is_ca = rcgen::IsCa::ExplicitNoCa;
    params.key_usages = vec![rcgen::KeyUsagePurpose::DigitalSignature];
    params.extended_key_usages = vec![rcgen::ExtendedKeyUsagePurpose::ServerAuth];
    let cert = params.self_signed(&kp)?;
    Ok((cert.pem(), kp.serialize_pem()))
}

#[cfg(unix)]
fn make_dir(dir: &Path) -> io::Result<()> {
    use std::os::unix::fs::{DirBuilderExt, PermissionsExt};
    const DIR_MODE: u32 = 0o700;
    std::fs::DirBuilder::new()
        .recursive(true)
        .mode(DIR_MODE)
        .create(dir)?;
    std::fs::set_permissions(dir, std::fs::Permissions::from_mode(DIR_MODE))
}

#[cfg(not(unix))]
fn make_dir(dir: &Path) -> io::Result<()> {
    std::fs::create_dir_all(dir)
}

pub(crate) fn ensure(home: &Path, names: impl FnOnce() -> Names) -> Result<bool, TlsError> {
    let (cert, key) = paths(home);
    match (cert.exists(), key.exists()) {
        (true, true) => return Ok(false),
        (false, false) => {}
        _ => {
            return Err(TlsError(format!(
                "{} 와 {} 가운데 하나만 있습니다",
                cert.display(),
                key.display()
            )));
        }
    }
    let (cert_pem, key_pem) = generate(&names())?;
    make_dir(&home.join(DIR))?;
    write_file_atomic(&key, key_pem.as_bytes(), KEY_MODE)?;
    write_file_atomic(&cert, cert_pem.as_bytes(), CERT_MODE)?;
    Ok(true)
}

pub(crate) fn acceptor(home: &Path) -> Result<TlsAcceptor, TlsError> {
    let (cert, key) = paths(home);
    let chain = CertificateDer::pem_file_iter(&cert)?.collect::<Result<Vec<_>, _>>()?;
    if chain.is_empty() {
        return Err(TlsError(format!("{} 에 인증서가 없습니다", cert.display())));
    }
    let key = PrivateKeyDer::from_pem_file(&key)?;
    let mut cfg =
        ServerConfig::builder_with_provider(Arc::new(rustls::crypto::ring::default_provider()))
            .with_protocol_versions(&[&rustls::version::TLS13, &rustls::version::TLS12])?
            .with_no_client_auth()
            .with_single_cert(chain, key)?;
    cfg.alpn_protocols = vec![ALPN_HTTP1.to_vec()];
    Ok(TlsAcceptor::from(Arc::new(cfg)))
}

pub(crate) fn prepare(home: &Path) -> Option<TlsAcceptor> {
    if home.as_os_str().is_empty() {
        return None;
    }
    let local = || {
        let host = otter_shared_platform::hostname().ok();
        let addrs = otter_shared_platform::interface_addrs().unwrap_or_default();
        san_names(host.as_deref(), &addrs)
    };
    match ensure(home, local).and_then(|_| acceptor(home)) {
        Ok(a) => Some(a),
        Err(e) => {
            warnf!(None, "HTTPS 를 켜지 못해 평문 HTTP 만 받습니다: {e}");
            None
        }
    }
}
