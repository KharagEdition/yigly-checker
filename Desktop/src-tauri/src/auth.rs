//! Sign-in through the system browser with a loopback redirect, and the refresh token in the OS
//! credential store (Windows Credential Manager, macOS Keychain, Secret Service on Linux).
//!
//! 1. The app listens on 127.0.0.1:<random port> and opens
//!    `<YIGLY_SIGNIN_URL>?port=<port>&state=<random>` in the default browser.
//! 2. That website page signs in with Firebase (Google or email, as on the web) and redirects to
//!    `http://127.0.0.1:<port>/callback?state=<state>&firebaseToken=<Firebase ID token>`.
//! 3. The app checks `state`, and exchanges the token at `POST /v1/auth/login` (same as mobile).

use std::io::{BufRead, BufReader, Write};
use std::net::{TcpListener, TcpStream};
use std::time::{Duration, Instant};

const KEYRING_SERVICE: &str = "com.kharagedition.yigly.desktop";
const KEYRING_USER: &str = "refresh-token";
/// How long the browser has to come back.
pub const SIGNIN_TIMEOUT: Duration = Duration::from_secs(300);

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

/// Reads `/callback?state=..&firebaseToken=..` (or `&error=..`). None for other requests
/// (favicon) and for a wrong `state`, which are ignored.
pub fn parse_callback(request_line: &str, expected_state: &str) -> Option<Callback> {
    let path = request_line.split_whitespace().nth(1)?;
    let url = url::Url::parse(&format!("http://127.0.0.1{path}")).ok()?;
    if url.path() != "/callback" {
        return None;
    }
    let get = |k: &str| url.query_pairs().find(|(key, _)| key == k).map(|(_, v)| v.into_owned());
    if get("state").as_deref() != Some(expected_state) {
        return None;
    }
    if let Some(err) = get("error") {
        return Some(Callback::Error(err));
    }
    get("firebaseToken").filter(|t| !t.is_empty()).map(Callback::Token)
}

pub struct Loopback {
    listener: TcpListener,
    pub state: String,
}

impl Loopback {
    pub fn bind() -> std::io::Result<Self> {
        let listener = TcpListener::bind("127.0.0.1:0")?;
        Ok(Loopback { listener, state: uuid::Uuid::new_v4().simple().to_string() })
    }

    pub fn port(&self) -> u16 {
        self.listener.local_addr().map(|a| a.port()).unwrap_or(0)
    }

    pub fn signin_url(&self, base: &str) -> String {
        let mut url = url::Url::parse(base).expect("sign-in url");
        url.query_pairs_mut().append_pair("port", &self.port().to_string()).append_pair("state", &self.state).append_pair("client", "desktop");
        url.to_string()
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
        let _ = stream.set_read_timeout(Some(Duration::from_secs(5)));
        let mut line = String::new();
        BufReader::new(&stream).read_line(&mut line).ok()?;
        let result = parse_callback(&line, &self.state);
        let (status, body) = match &result {
            Some(Callback::Token(_)) => ("200 OK", "You're signed in to Yigly. You can close this tab and go back to writing."),
            Some(Callback::Error(_)) => ("200 OK", "Sign-in didn't finish. Go back to Yigly and try again."),
            None => ("404 Not Found", "Not found"),
        };
        let html = format!(
            "<!doctype html><meta charset=utf-8><title>Yigly</title><body style=\"font-family:system-ui;padding:48px;text-align:center\"><h2>Yigly</h2><p>{body}</p>"
        );
        let _ = write!(stream, "HTTP/1.1 {status}\r\nContent-Type: text/html; charset=utf-8\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{html}", html.len());
        match result? {
            Callback::Token(t) => Some(Ok(t)),
            Callback::Error(e) => Some(Err(e)),
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn reads_the_token_with_the_right_state() {
        let line = "GET /callback?state=abc&firebaseToken=ey.J0 HTTP/1.1";
        assert_eq!(parse_callback(line, "abc"), Some(Callback::Token("ey.J0".into())));
        assert_eq!(parse_callback(line, "other"), None);
        assert_eq!(parse_callback("GET /favicon.ico HTTP/1.1", "abc"), None);
        assert_eq!(parse_callback("GET /callback?state=abc&error=cancelled HTTP/1.1", "abc"), Some(Callback::Error("cancelled".into())));
    }

    #[test]
    fn loopback_round_trip() {
        let lb = Loopback::bind().unwrap();
        let port = lb.port();
        let state = lb.state.clone();
        assert!(lb.signin_url("https://example.com/desktop-signin").contains(&format!("port={port}")));
        let waiter = std::thread::spawn(move || lb.wait());
        let mut s = TcpStream::connect(("127.0.0.1", port)).unwrap();
        write!(s, "GET /callback?state={state}&firebaseToken=tok HTTP/1.1\r\nHost: x\r\n\r\n").unwrap();
        assert_eq!(waiter.join().unwrap(), Ok("tok".into()));
    }
}
