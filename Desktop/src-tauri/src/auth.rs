//! Sign-in through the system browser with a loopback callback, and the refresh token in the OS
//! credential store (Windows Credential Manager, macOS Keychain, Secret Service on Linux).
//!
//! 1. The app listens on 127.0.0.1:<random port in 49152-65535> and opens
//!    `<YIGLY_SIGNIN_URL>?port=<port>&state=<random>` in the default browser.
//! 2. That website page signs in with Firebase (Google or email, as on the web), shows the account,
//!    and only after the user clicks "Sign in to Yigly Desktop" submits a form:
//!    `POST http://127.0.0.1:<port>/callback` with `state` and `firebaseToken` in the urlencoded
//!    body (never in the URL, so the token stays out of browser history).
//! 3. The app accepts only that POST, only from the website's origin and only with its own
//!    `state`; then it exchanges the token at `POST /v1/auth/login` (same as mobile).
//!    The website has two addresses: yigly.app and the old yiglychecker.kharagedition.com (which
//!    still serves /desktop-signin for apps installed before the move). Either one is accepted when
//!    the sign-in page is on one of them; see [allowed_origins].

use std::io::{BufRead, BufReader, Read, Write};
use std::net::{TcpListener, TcpStream};
use std::time::{Duration, Instant};

const KEYRING_SERVICE: &str = "com.kharagedition.yigly.desktop";
const KEYRING_USER: &str = "refresh-token";
/// How long the browser has to come back.
pub const SIGNIN_TIMEOUT: Duration = Duration::from_secs(300);
/// Ports the app may listen on (the IANA dynamic range); the website refuses any other port.
pub const PORT_MIN: u16 = 49152;
pub const PORT_MAX: u16 = 65535;
/// A Firebase ID token is about 1 KB; anything much bigger is not ours.
const MAX_BODY: usize = 16 * 1024;
const MAX_HEADER_LINE: u64 = 8 * 1024;
const MAX_HEADERS: usize = 64;

pub fn load_refresh_token() -> Option<String> {
    keyring::Entry::new(KEYRING_SERVICE, KEYRING_USER).ok()?.get_password().ok()
}

pub fn store_refresh_token(token: &str) {
    match keyring::Entry::new(KEYRING_SERVICE, KEYRING_USER).and_then(|e| e.set_password(token)) {
        Ok(()) => {}
        Err(e) => log::warn!("could not store the refresh token: {e}"),
    }
}

pub fn clear_refresh_token() {
    if let Ok(e) = keyring::Entry::new(KEYRING_SERVICE, KEYRING_USER) {
        let _ = e.delete_credential();
    }
}

/// What the browser brought back.
#[derive(Debug, PartialEq, Eq)]
pub enum Callback {
    Token(String),
    Error(String),
}

/// The parts of an HTTP request the callback looks at.
#[derive(Debug, Default)]
pub struct Request {
    pub method: String,
    pub path: String,
    pub origin: Option<String>,
    pub content_type: Option<String>,
    pub body: String,
}

/// Reads one line of at most `MAX_HEADER_LINE` bytes; None at EOF or when it is cut off.
fn read_line<R: Read>(reader: &mut BufReader<R>, line: &mut String) -> Option<()> {
    line.clear();
    let n = reader.by_ref().take(MAX_HEADER_LINE).read_line(line).ok()?;
    (n > 0 && line.ends_with('\n')).then_some(())
}

/// Reads one HTTP/1.1 request (request line, headers, `Content-Length` body). None when it is
/// malformed or too big.
pub fn read_request(stream: impl Read) -> Option<Request> {
    let mut reader = BufReader::new(stream);
    let mut line = String::new();
    read_line(&mut reader, &mut line)?;
    let mut parts = line.split_whitespace();
    let mut req = Request { method: parts.next()?.to_string(), path: parts.next()?.to_string(), ..Default::default() };
    let mut length = 0usize;
    for _ in 0..MAX_HEADERS {
        read_line(&mut reader, &mut line)?;
        let header = line.trim_end_matches(['\r', '\n']);
        if header.is_empty() {
            if length > MAX_BODY {
                return None;
            }
            let mut body = vec![0u8; length];
            reader.read_exact(&mut body).ok()?;
            req.body = String::from_utf8(body).ok()?;
            return Some(req);
        }
        let (name, value) = header.split_once(':')?;
        let value = value.trim().to_string();
        match name.trim().to_ascii_lowercase().as_str() {
            "origin" => req.origin = Some(value),
            "content-type" => req.content_type = Some(value),
            "content-length" => length = value.parse().ok()?,
            _ => {}
        }
    }
    None
}

/// Compares without stopping at the first different byte.
fn same_secret(a: &str, b: &str) -> bool {
    a.len() == b.len() && a.bytes().zip(b.bytes()).fold(0u8, |acc, (x, y)| acc | (x ^ y)) == 0
}

/// What one request on the loopback is.
#[derive(Debug, PartialEq, Eq)]
pub enum Outcome {
    /// CORS preflight from the website: allowed.
    Preflight,
    /// The callback, from the website's origin, with our state.
    Done(Callback),
    /// Wrong origin, wrong state, a token in the URL, or not ours at all. Ignored.
    Refused,
}

/// Only `POST /callback` from one of `allowed_origins` (exact match) with an urlencoded body
/// carrying `expected_state` is accepted. A `firebaseToken` in the query string never is.
pub fn check_request<S: AsRef<str>>(req: &Request, expected_state: &str, allowed_origins: &[S]) -> Outcome {
    let allowed = req.origin.as_deref().is_some_and(|o| allowed_origins.iter().any(|a| a.as_ref() == o));
    if req.path != "/callback" || !allowed {
        return Outcome::Refused;
    }
    match req.method.as_str() {
        "OPTIONS" => Outcome::Preflight,
        "POST" => {
            let urlencoded = req
                .content_type
                .as_deref()
                .and_then(|t| t.split(';').next())
                .is_some_and(|t| t.trim().eq_ignore_ascii_case("application/x-www-form-urlencoded"));
            if !urlencoded {
                return Outcome::Refused;
            }
            let get = |k: &str| url::form_urlencoded::parse(req.body.as_bytes()).find(|(key, _)| key == k).map(|(_, v)| v.into_owned());
            if !get("state").is_some_and(|s| same_secret(&s, expected_state)) {
                return Outcome::Refused;
            }
            if let Some(err) = get("error") {
                return Outcome::Done(Callback::Error(err));
            }
            match get("firebaseToken").filter(|t| !t.is_empty()) {
                Some(t) => Outcome::Done(Callback::Token(t)),
                None => Outcome::Refused,
            }
        }
        _ => Outcome::Refused,
    }
}

/// The scheme://host[:port] of a URL, as a browser sends it in `Origin`.
pub fn origin_of(url: &str) -> Option<String> {
    let origin = url::Url::parse(url).ok()?.origin();
    origin.is_tuple().then(|| origin.ascii_serialization())
}

/// The website's two addresses: yigly.app (since 2026-12) and the old host, which redirects to it
/// except /desktop-signin (Web/landing/src/lib/domain-redirect.ts).
pub const YIGLY_SITE_ORIGINS: [&str; 2] = ["https://yigly.app", "https://yiglychecker.kharagedition.com"];

/// Origins allowed to call back for the sign-in page at `signin_base`: its own origin, plus the
/// website's other address when the page is on one of [YIGLY_SITE_ORIGINS]. A custom (dev) page
/// gets only its own origin.
pub fn allowed_origins(signin_base: &str) -> Option<Vec<String>> {
    let own = origin_of(signin_base)?;
    let mut list = vec![own.clone()];
    if YIGLY_SITE_ORIGINS.contains(&own.as_str()) {
        list.extend(YIGLY_SITE_ORIGINS.iter().filter(|o| **o != own).map(|o| o.to_string()));
    }
    Some(list)
}

/// A random port in `PORT_MIN..=PORT_MAX`.
fn random_port() -> u16 {
    let span = u128::from(PORT_MAX - PORT_MIN) + 1;
    PORT_MIN + (uuid::Uuid::new_v4().as_u128() % span) as u16
}

/// One request must arrive whole within this time, so a slow client cannot hold the loopback.
const REQUEST_TIMEOUT: Duration = Duration::from_secs(5);

/// Reads from the stream until `deadline`, however slowly the bytes come.
struct DeadlineReader<'a> {
    stream: &'a TcpStream,
    deadline: Instant,
}

impl Read for DeadlineReader<'_> {
    fn read(&mut self, buf: &mut [u8]) -> std::io::Result<usize> {
        let left = self.deadline.saturating_duration_since(Instant::now());
        if left.is_zero() {
            return Err(std::io::ErrorKind::TimedOut.into());
        }
        let mut stream = self.stream;
        stream.set_read_timeout(Some(left))?;
        stream.read(buf)
    }
}

/// Listens on 127.0.0.1:`port` so that no other socket can bind the port while we hold it. On
/// Windows that takes SO_EXCLUSIVEADDRUSE: without it another process can bind the same port
/// (with SO_REUSEADDR, or on 0.0.0.0) and receive the browser's callback.
#[cfg(windows)]
fn listen_exclusive(port: u16) -> std::io::Result<TcpListener> {
    use std::os::windows::io::AsRawSocket;
    use windows::Win32::Networking::WinSock::{setsockopt, SOCKET, SOL_SOCKET, SO_EXCLUSIVEADDRUSE};
    let socket = socket2::Socket::new(socket2::Domain::IPV4, socket2::Type::STREAM, Some(socket2::Protocol::TCP))?;
    let on: i32 = 1;
    let rc = unsafe { setsockopt(SOCKET(socket.as_raw_socket() as usize), SOL_SOCKET, SO_EXCLUSIVEADDRUSE, Some(&on.to_ne_bytes())) };
    if rc != 0 {
        return Err(std::io::Error::last_os_error());
    }
    let addr: std::net::SocketAddr = ([127, 0, 0, 1], port).into();
    socket.bind(&addr.into())?;
    socket.listen(16)?;
    Ok(socket.into())
}

/// Elsewhere a listening port cannot be shared without SO_REUSEPORT, which std does not set.
#[cfg(not(windows))]
fn listen_exclusive(port: u16) -> std::io::Result<TcpListener> {
    TcpListener::bind(("127.0.0.1", port))
}

pub struct Loopback {
    listener: TcpListener,
    pub state: String,
    /// The website's origins: the only ones allowed to call back ([allowed_origins]).
    origins: Vec<String>,
    url: String,
}

impl Loopback {
    /// Listens on 127.0.0.1 at a random port in the allowed range, for the sign-in page at
    /// `signin_base`.
    pub fn bind(signin_base: &str) -> std::io::Result<Self> {
        let invalid = || std::io::Error::new(std::io::ErrorKind::InvalidInput, "bad sign-in url");
        let origins = allowed_origins(signin_base).ok_or_else(invalid)?;
        let mut last = std::io::Error::new(std::io::ErrorKind::AddrInUse, "no free port");
        for _ in 0..64 {
            match listen_exclusive(random_port()) {
                Ok(listener) => {
                    let state = uuid::Uuid::new_v4().simple().to_string();
                    let port = listener.local_addr()?.port();
                    let mut url = url::Url::parse(signin_base).map_err(|_| invalid())?;
                    url.query_pairs_mut().append_pair("port", &port.to_string()).append_pair("state", &state).append_pair("client", "desktop");
                    return Ok(Loopback { listener, state, origins, url: url.to_string() });
                }
                Err(e) => last = e,
            }
        }
        Err(last)
    }

    pub fn port(&self) -> u16 {
        self.listener.local_addr().map(|a| a.port()).unwrap_or(0)
    }

    /// The page to open in the browser.
    pub fn signin_url(&self) -> &str {
        &self.url
    }

    /// Blocks until the browser comes back (or the timeout). Answers every request.
    pub fn wait(self) -> Result<String, String> {
        let deadline = Instant::now() + SIGNIN_TIMEOUT;
        self.listener.set_nonblocking(true).map_err(|e| e.to_string())?;
        while Instant::now() < deadline {
            match self.listener.accept() {
                Ok((stream, _)) => {
                    if let Some(result) = self.answer(stream) {
                        return result;
                    }
                }
                Err(e) if e.kind() == std::io::ErrorKind::WouldBlock => std::thread::sleep(Duration::from_millis(100)),
                Err(e) => return Err(e.to_string()),
            }
        }
        Err("Sign-in timed out. Try again.".into())
    }

    fn answer(&self, mut stream: TcpStream) -> Option<Result<String, String>> {
        let _ = stream.set_nonblocking(false);
        let reader = DeadlineReader { stream: &stream, deadline: Instant::now() + REQUEST_TIMEOUT };
        let (outcome, origin) = match read_request(reader) {
            Some(req) => (check_request(&req, &self.state, &self.origins), req.origin),
            None => (Outcome::Refused, None),
        };
        // CORS headers only for the website (the accepted request's own origin, which is one of
        // ours), so no other page can read these answers. A refused request gets none.
        let cors = format!(
            "Access-Control-Allow-Origin: {}\r\nAccess-Control-Allow-Methods: POST\r\nAccess-Control-Allow-Headers: Content-Type\r\nAccess-Control-Allow-Private-Network: true\r\nAccess-Control-Max-Age: 60\r\nVary: Origin\r\n",
            origin.unwrap_or_default()
        );
        let (status, cors, body) = match &outcome {
            Outcome::Preflight => ("204 No Content", cors.as_str(), None),
            Outcome::Done(Callback::Token(_)) => ("200 OK", cors.as_str(), Some("You're signed in to Yigly. You can close this tab and go back to writing.")),
            Outcome::Done(Callback::Error(_)) => ("200 OK", cors.as_str(), Some("Sign-in didn't finish. Go back to Yigly and try again.")),
            Outcome::Refused => ("404 Not Found", "", Some("Not found")),
        };
        let html = body
            .map(|b| format!("<!doctype html><meta charset=utf-8><title>Yigly</title><body style=\"font-family:system-ui;padding:48px;text-align:center\"><h2>Yigly</h2><p>{b}</p>"))
            .unwrap_or_default();
        let _ = write!(
            stream,
            "HTTP/1.1 {status}\r\n{cors}Content-Type: text/html; charset=utf-8\r\nContent-Length: {}\r\nCache-Control: no-store\r\nReferrer-Policy: no-referrer\r\nContent-Security-Policy: default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'\r\nConnection: close\r\n\r\n{html}",
            html.len()
        );
        match outcome {
            Outcome::Done(Callback::Token(t)) => Some(Ok(t)),
            Outcome::Done(Callback::Error(e)) => Some(Err(e)),
            Outcome::Preflight | Outcome::Refused => None,
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    const SITE: &str = "https://yigly.example";

    fn post(origin: Option<&str>, body: &str) -> Request {
        Request {
            method: "POST".into(),
            path: "/callback".into(),
            origin: origin.map(str::to_string),
            content_type: Some("application/x-www-form-urlencoded".into()),
            body: body.into(),
        }
    }

    #[test]
    fn accepts_the_token_only_with_our_state() {
        assert_eq!(check_request(&post(Some(SITE), "state=abc&firebaseToken=ey.J0"), "abc", &[SITE]), Outcome::Done(Callback::Token("ey.J0".into())));
        assert_eq!(check_request(&post(Some(SITE), "state=abc&error=cancelled"), "abc", &[SITE]), Outcome::Done(Callback::Error("cancelled".into())));
        assert_eq!(check_request(&post(Some(SITE), "state=other&firebaseToken=t"), "abc", &[SITE]), Outcome::Refused);
        assert_eq!(check_request(&post(Some(SITE), "state=abcd&firebaseToken=t"), "abc", &[SITE]), Outcome::Refused);
        assert_eq!(check_request(&post(Some(SITE), "firebaseToken=t"), "abc", &[SITE]), Outcome::Refused);
        assert_eq!(check_request(&post(Some(SITE), "state=abc"), "abc", &[SITE]), Outcome::Refused);
    }

    #[test]
    fn refuses_other_origins() {
        let body = "state=abc&firebaseToken=t";
        assert_eq!(check_request(&post(None, body), "abc", &[SITE]), Outcome::Refused);
        assert_eq!(check_request(&post(Some("null"), body), "abc", &[SITE]), Outcome::Refused);
        assert_eq!(check_request(&post(Some("https://evil.example"), body), "abc", &[SITE]), Outcome::Refused);
        assert_eq!(check_request(&post(Some("http://yigly.example"), body), "abc", &[SITE]), Outcome::Refused);
    }

    #[test]
    fn never_takes_a_token_from_the_url() {
        let get = Request { method: "GET".into(), path: "/callback?state=abc&firebaseToken=t".into(), origin: Some(SITE.into()), ..Default::default() };
        assert_eq!(check_request(&get, "abc", &[SITE]), Outcome::Refused);
        let mut query = post(Some(SITE), "");
        query.path = "/callback?state=abc&firebaseToken=t".into();
        assert_eq!(check_request(&query, "abc", &[SITE]), Outcome::Refused);
        let mut json = post(Some(SITE), "state=abc&firebaseToken=t");
        json.content_type = Some("application/json".into());
        assert_eq!(check_request(&json, "abc", &[SITE]), Outcome::Refused);
        let mut other = post(Some(SITE), "state=abc&firebaseToken=t");
        other.path = "/favicon.ico".into();
        assert_eq!(check_request(&other, "abc", &[SITE]), Outcome::Refused);
    }

    #[test]
    fn preflight_only_for_the_site() {
        let pre = |origin: &str| Request { method: "OPTIONS".into(), path: "/callback".into(), origin: Some(origin.into()), ..Default::default() };
        assert_eq!(check_request(&pre(SITE), "abc", &[SITE]), Outcome::Preflight);
        assert_eq!(check_request(&pre("https://evil.example"), "abc", &[SITE]), Outcome::Refused);
    }

    #[test]
    fn reads_a_request_with_a_body_and_refuses_oversized_ones() {
        let raw = "POST /callback HTTP/1.1\r\nHost: 127.0.0.1\r\nOrigin: https://yigly.example\r\nContent-Type: application/x-www-form-urlencoded; charset=UTF-8\r\nContent-Length: 25\r\n\r\nstate=abc&firebaseToken=t";
        let req = read_request(raw.as_bytes()).unwrap();
        assert_eq!((req.method.as_str(), req.path.as_str()), ("POST", "/callback"));
        assert_eq!(req.origin.as_deref(), Some(SITE));
        assert_eq!(check_request(&req, "abc", &[SITE]), Outcome::Done(Callback::Token("t".into())));
        let big = format!("POST /callback HTTP/1.1\r\nContent-Length: {}\r\n\r\n", MAX_BODY + 1);
        assert!(read_request(big.as_bytes()).is_none());
        assert!(read_request("POST /callback HTTP/1.1\r\nContent-Length: 10\r\n\r\nshort".as_bytes()).is_none());
    }

    #[test]
    fn origin_of_the_signin_page() {
        assert_eq!(origin_of("https://yigly.app/desktop-signin").as_deref(), Some("https://yigly.app"));
        assert_eq!(origin_of("https://yiglychecker.kharagedition.com/desktop-signin").as_deref(), Some("https://yiglychecker.kharagedition.com"));
        assert_eq!(origin_of("http://localhost:3000/desktop-signin").as_deref(), Some("http://localhost:3000"));
        assert_eq!(origin_of("not a url"), None);
    }

    #[test]
    fn both_website_addresses_may_call_back() {
        let both = ["https://yigly.app", "https://yiglychecker.kharagedition.com"];
        assert_eq!(allowed_origins("https://yigly.app/desktop-signin").unwrap(), both);
        assert_eq!(allowed_origins("https://yiglychecker.kharagedition.com/desktop-signin").unwrap(), [both[1], both[0]]);
        // A dev page (or anything else) gets only its own origin.
        assert_eq!(allowed_origins("http://localhost:3000/desktop-signin").unwrap(), ["http://localhost:3000"]);
        assert_eq!(allowed_origins("https://yigly.app.evil.example/desktop-signin").unwrap(), ["https://yigly.app.evil.example"]);
        assert_eq!(allowed_origins("not a url"), None);

        let list = allowed_origins("https://yigly.app/desktop-signin").unwrap();
        let body = "state=abc&firebaseToken=t";
        for ok in both {
            assert_eq!(check_request(&post(Some(ok), body), "abc", &list), Outcome::Done(Callback::Token("t".into())));
        }
        for bad in ["https://www.yigly.app", "http://yigly.app", "https://yigly.app:8443", "https://yigly.app.evil.example", "https://kharagedition.com"] {
            assert_eq!(check_request(&post(Some(bad), body), "abc", &list), Outcome::Refused, "{bad}");
        }
    }

    #[test]
    fn loopback_answers_the_old_address_with_its_own_cors_origin() {
        let old = "https://yiglychecker.kharagedition.com";
        let lb = Loopback::bind("https://yigly.app/desktop-signin").unwrap();
        let port = lb.port();
        let state = lb.state.clone();
        let waiter = std::thread::spawn(move || lb.wait());
        let pre = send(port, &format!("OPTIONS /callback HTTP/1.1\r\nOrigin: {old}\r\nAccess-Control-Request-Method: POST\r\n\r\n"));
        assert!(pre.starts_with("HTTP/1.1 204") && pre.contains(&format!("Access-Control-Allow-Origin: {old}\r\n")));
        let evil = form_post(port, "https://evil.example", &format!("state={state}&firebaseToken=evil"));
        assert!(evil.starts_with("HTTP/1.1 404") && !evil.contains("Access-Control-Allow-Origin"));
        assert!(form_post(port, old, &format!("state={state}&firebaseToken=tok")).starts_with("HTTP/1.1 200"));
        assert_eq!(waiter.join().unwrap(), Ok("tok".into()));
    }

    fn send(port: u16, raw: &str) -> String {
        let mut s = TcpStream::connect(("127.0.0.1", port)).unwrap();
        s.write_all(raw.as_bytes()).unwrap();
        let mut out = String::new();
        let _ = s.read_to_string(&mut out);
        out
    }

    fn form_post(port: u16, origin: &str, body: &str) -> String {
        send(port, &format!("POST /callback HTTP/1.1\r\nOrigin: {origin}\r\nContent-Type: application/x-www-form-urlencoded\r\nContent-Length: {}\r\n\r\n{body}", body.len()))
    }

    #[test]
    fn loopback_round_trip() {
        let lb = Loopback::bind(&format!("{SITE}/desktop-signin")).unwrap();
        let port = lb.port();
        assert!((PORT_MIN..=PORT_MAX).contains(&port));
        let state = lb.state.clone();
        assert!(lb.signin_url().starts_with(&format!("{SITE}/desktop-signin?port={port}&state={state}")));
        let waiter = std::thread::spawn(move || lb.wait());

        // The old GET hand-off, another origin and a wrong state are answered 404 and ignored.
        let old = send(port, &format!("GET /callback?state={state}&firebaseToken=old HTTP/1.1\r\nOrigin: {SITE}\r\n\r\n"));
        assert!(old.starts_with("HTTP/1.1 404"));
        let evil = form_post(port, "https://evil.example", &format!("state={state}&firebaseToken=evil"));
        assert!(evil.starts_with("HTTP/1.1 404") && !evil.contains("Access-Control-Allow-Origin"));
        assert!(form_post(port, SITE, "state=nope&firebaseToken=evil").starts_with("HTTP/1.1 404"));

        let pre = send(port, &format!("OPTIONS /callback HTTP/1.1\r\nOrigin: {SITE}\r\nAccess-Control-Request-Method: POST\r\n\r\n"));
        assert!(pre.starts_with("HTTP/1.1 204") && pre.contains(&format!("Access-Control-Allow-Origin: {SITE}")));

        assert!(form_post(port, SITE, &format!("state={state}&firebaseToken=tok")).starts_with("HTTP/1.1 200"));
        assert_eq!(waiter.join().unwrap(), Ok("tok".into()));
    }

    #[test]
    fn a_stalled_client_cannot_hold_the_loopback() {
        let lb = Loopback::bind(&format!("{SITE}/desktop-signin")).unwrap();
        let port = lb.port();
        let state = lb.state.clone();
        let started = Instant::now();
        let waiter = std::thread::spawn(move || lb.wait());
        // Trickles a byte at a time and never finishes its request.
        let mut slow = TcpStream::connect(("127.0.0.1", port)).unwrap();
        let trickle = std::thread::spawn(move || {
            for b in b"POST /callback HTTP/1.1\r\nOrigin: x".iter().cycle().take(40) {
                if slow.write_all(&[*b]).is_err() {
                    break;
                }
                std::thread::sleep(Duration::from_millis(200));
            }
        });
        std::thread::sleep(Duration::from_millis(300));
        assert!(form_post(port, SITE, &format!("state={state}&firebaseToken=tok")).starts_with("HTTP/1.1 200"));
        assert_eq!(waiter.join().unwrap(), Ok("tok".into()));
        assert!(started.elapsed() < REQUEST_TIMEOUT + Duration::from_secs(3));
        trickle.join().unwrap();
    }

    /// No other socket may bind the sign-in port on 127.0.0.1 (SO_EXCLUSIVEADDRUSE on Windows;
    /// without it a socket with SO_REUSEADDR can take the port on Windows builds that allow it).
    /// A socket on the wildcard address may still bind it, but the more specific 127.0.0.1
    /// listener keeps getting the callback.
    #[cfg(windows)]
    #[test]
    fn loopback_port_cannot_be_shared() {
        use socket2::{Domain, Socket, Type};
        let lb = Loopback::bind(&format!("{SITE}/desktop-signin")).unwrap();
        let (port, state) = (lb.port(), lb.state.clone());
        let addr: std::net::SocketAddr = ([127, 0, 0, 1], port).into();
        for reuse in [true, false] {
            let thief = Socket::new(Domain::IPV4, Type::STREAM, None).unwrap();
            thief.set_reuse_address(reuse).unwrap();
            assert!(thief.bind(&addr.into()).is_err(), "another socket could bind {addr} (reuse: {reuse})");
        }
        let wildcard: std::net::SocketAddr = ([0, 0, 0, 0], port).into();
        let thief = Socket::new(Domain::IPV4, Type::STREAM, None).unwrap();
        thief.set_reuse_address(true).unwrap();
        if thief.bind(&wildcard.into()).is_ok() {
            thief.listen(1).unwrap();
        }
        let waiter = std::thread::spawn(move || lb.wait());
        assert!(form_post(port, SITE, &format!("state={state}&firebaseToken=tok")).starts_with("HTTP/1.1 200"));
        assert_eq!(waiter.join().unwrap(), Ok("tok".into()));
    }
}
