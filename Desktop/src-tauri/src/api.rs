//! Backend client: `POST /v1/grammar/check-v2`, feedback, quota and the token refresh. Same
//! contract as `Web/landing/src/lib/api-client.ts` and the Android repository.

use std::sync::{Arc, Mutex};
use std::time::Duration;

use async_trait::async_trait;
use serde::{Deserialize, Serialize};
use serde_json::Value;

use crate::config;

#[derive(Debug, Clone, Default, Deserialize, PartialEq)]
pub struct Correction {
    #[serde(default)]
    pub error_type: String,
    #[serde(default)]
    pub original: String,
    #[serde(default)]
    pub replacement: String,
    #[serde(default)]
    pub start_index: usize,
    #[serde(default)]
    pub end_index: usize,
    #[serde(default)]
    pub explanation: String,
    #[serde(default)]
    pub confidence: f64,
    /// Corrections of one group are applied together: the personal dictionary drops the whole
    /// group when one of them touches a word (dictionary::keep_flags).
    #[serde(default)]
    pub group_id: Option<String>,
}

#[derive(Debug, Clone, Default, Deserialize, Serialize, PartialEq)]
pub struct AiMeta {
    pub model: Option<String>,
    pub provider: Option<String>,
}

/// A place a Tibetan rule is unsure about (`possibleIssues`): nothing is changed unless the user
/// picks one of `options` (best first; empty = advice only) or keeps the text.
#[derive(Debug, Clone, Deserialize, PartialEq)]
pub struct PossibleIssue {
    #[serde(default)]
    pub error_type: String,
    #[serde(default)]
    pub original: String,
    #[serde(default)]
    pub options: Vec<String>,
    #[serde(default)]
    pub start_index: usize,
    #[serde(default)]
    pub end_index: usize,
    #[serde(default)]
    pub explanation: String,
}

#[derive(Debug, Clone, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct CheckResponse {
    #[serde(default)]
    pub original: String,
    #[serde(default)]
    pub corrections: Vec<Correction>,
    #[serde(default)]
    pub possible_issues: Vec<PossibleIssue>,
    pub honorific_register: Option<String>,
    pub meta: Option<AiMeta>,
    /// A ranged check (selection assist): the range the server used. Absent on a normal check.
    #[serde(default)]
    pub selection: Option<SelectionAnswer>,
    /// "rules": the AI was down and this is the server's rules-only answer (nothing charged).
    #[serde(default)]
    pub fallback: Option<String>,
    /// With `fallback: "rules"` when the rules answered because Premium's fair-use limit is reached
    /// (not because the AI is down): AI is back at `reset_at`.
    #[serde(default)]
    pub fair_use: Option<FairUseAnswer>,
}

/// `data.fairUse` of a rules answer past Premium's fair-use limit (owner's request 2026-11-26).
#[derive(Debug, Clone, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct FairUseAnswer {
    #[serde(default)]
    pub limited: bool,
    /// When AI is back (ISO 8601, UTC).
    #[serde(default)]
    pub reset_at: Option<String>,
}

impl CheckResponse {
    /// When AI is back, if this rules answer came because Premium's fair-use limit is reached.
    pub fn fair_use_until(&self) -> Option<&str> {
        let f = self.fair_use.as_ref()?;
        if f.limited { f.reset_at.as_deref() } else { None }
    }
}

/// `data.selection` of a ranged check: the range actually used (the requested one grown to whole
/// words), its text, and that text with the returned fixes applied. UTF-16 offsets into `original`.
#[derive(Debug, Clone, Deserialize, PartialEq)]
pub struct SelectionAnswer {
    pub start: usize,
    pub end: usize,
    #[serde(default)]
    pub original: String,
    #[serde(default)]
    pub corrected: String,
}

/// A check and the `X-Request-ID` it was sent with (feedback points at it).
#[derive(Debug, Clone, PartialEq)]
pub struct CheckResult {
    pub response: CheckResponse,
    pub request_id: String,
}

/// Shown when an AI action and its one repeat both got no answer: no connection, the connection
/// dropped, or this app's time limit passed.
pub const NETWORK_MESSAGE: &str = "Couldn't reach Yigly. Check your connection and try again.";
/// Shown when an AI action and its one repeat both failed on the server's side: a gateway error
/// (502 / 503 / 504) or one of the `AI_*` codes.
pub const AI_SLOW_MESSAGE: &str = "The AI was slow to answer. Please try again.";
/// The code of [ApiError::bad_answer].
pub const BAD_ANSWER: &str = "BAD_ANSWER";

/// How long an AI action waits before its one repeat after a hiccup ([ApiError::is_transient]).
pub const RETRY_AFTER: Duration = Duration::from_millis(1_500);
/// Up to this many characters an AI action counts as short and gets [SHORT_LIMIT] per try.
pub const SHORT_TEXT_CHARS: usize = 500;
/// The whole-call time limit of one try with a short text: a dead connection or a sleeping server
/// is found out (and tried once more) well before the user gives up.
pub const SHORT_LIMIT: Duration = Duration::from_secs(20);
/// The whole-call time limit of every other call (and of one try with a longer text).
pub const LONG_LIMIT: Duration = Duration::from_secs(60);

/// The time limit of one try of an AI action on `text`.
pub fn attempt_limit(text: &str) -> Duration {
    if text.chars().count() <= SHORT_TEXT_CHARS { SHORT_LIMIT } else { LONG_LIMIT }
}

/// A new `Idempotency-Key`: random (UUID v4), never made from the text. One per user action; the
/// automatic repeat sends the same one, so the server does not charge it twice.
pub fn new_idempotency_key() -> String {
    uuid::Uuid::new_v4().to_string()
}

/// The kind of a hiccup: what the user is told when the repeat fails too.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum FailureKind {
    /// No HTTP answer: no connection, the connection dropped, or this app's time limit.
    Network,
    /// The server answered that the AI failed or was slow: 502 / 503 / 504 or an `AI_*` code.
    AiSlow,
}

/// Runs `attempt` and, after a hiccup ([ApiError::is_transient]), once more after [RETRY_AFTER].
/// Never more than once, never after another error. The caller keeps the Idempotency-Key and the
/// body the same for both tries. A second failure says which kind it was ([ApiError::after_retry]).
pub async fn with_one_retry<T, F, Fut>(mut attempt: F) -> Result<T, ApiError>
where
    F: FnMut() -> Fut,
    Fut: std::future::Future<Output = Result<T, ApiError>>,
{
    match attempt().await {
        Err(e) if e.is_transient() => {
            log::debug!("ai_retry code={:?} status={:?}", e.code, e.status);
            tokio::time::sleep(RETRY_AFTER).await;
            attempt().await.map_err(ApiError::after_retry)
        }
        other => other,
    }
}

/// A failed call, with the backend's error code (for example `WORD_LIMIT_REACHED`).
#[derive(Debug, Clone, Serialize, PartialEq)]
pub struct ApiError {
    pub message: String,
    pub code: Option<String>,
    pub status: Option<u16>,
    pub details: Option<Value>,
}

impl ApiError {
    pub fn network(message: impl Into<String>) -> Self {
        ApiError { message: message.into(), code: None, status: None, details: None }
    }

    /// The server refused a Premium feature (selection assist, Humanize) for this plan.
    pub fn is_premium_required(&self) -> bool {
        self.code.as_deref() == Some("PREMIUM_REQUIRED")
    }

    /// The plan refused the check: text too long, or out of words for this period.
    pub fn is_plan_limit(&self) -> bool {
        matches!(self.code.as_deref(), Some("TEXT_TOO_LONG_FOR_PLAN") | Some("WORD_LIMIT_REACHED"))
    }

    /// An answer that is not what Yigly expects (unreadable JSON, no version in it). Asking again
    /// is not likely to help, so it is never repeated by itself.
    pub fn bad_answer(message: impl Into<String>) -> Self {
        ApiError { message: message.into(), code: Some(BAD_ANSWER.into()), status: None, details: None }
    }

    /// What kind of hiccup this is, if it is one (see [FailureKind]). Quota, auth, plan and
    /// validation errors, and a bad answer, are none.
    pub fn failure_kind(&self) -> Option<FailureKind> {
        match self.code.as_deref() {
            Some("AI_PROVIDER_ERROR" | "AI_INVALID_RESPONSE" | "AI_UNAVAILABLE" | "AI_TIMEOUT") => Some(FailureKind::AiSlow),
            Some("REQUEST_FAILED") | None => match self.status {
                None => Some(FailureKind::Network),
                Some(502..=504) => Some(FailureKind::AiSlow),
                Some(_) => None,
            },
            _ => None,
        }
    }

    /// A hiccup on the server's or the network's side, not the user's text or plan: the AI provider
    /// failed or was slow (`AI_PROVIDER_ERROR`, `AI_INVALID_RESPONSE`, `AI_UNAVAILABLE`,
    /// `AI_TIMEOUT`), a gateway error (502 / 503 / 504), no connection, a dropped connection or this
    /// app's time limit. The same request usually works a moment later. Quota, auth and plan errors
    /// are not transient.
    pub fn is_transient(&self) -> bool {
        self.failure_kind().is_some()
    }

    /// The error as shown once the one repeat failed too: a hiccup says which kind it was
    /// ([NETWORK_MESSAGE] or [AI_SLOW_MESSAGE]); code and status stay. Anything else as it is.
    pub fn after_retry(self) -> Self {
        match self.failure_kind() {
            Some(FailureKind::Network) => ApiError { message: NETWORK_MESSAGE.into(), ..self },
            Some(FailureKind::AiSlow) => ApiError { message: AI_SLOW_MESSAGE.into(), ..self },
            None => self,
        }
    }

    /// `{ success: false, error: { code, message, details } }`, or a bare `{ message }`.
    pub fn from_body(status: u16, body: &str) -> Self {
        let json: Value = serde_json::from_str(body).unwrap_or(Value::Null);
        let err = json.get("error").cloned().unwrap_or(Value::Null);
        let message = err
            .get("message")
            .or_else(|| json.get("message"))
            .and_then(Value::as_str)
            .unwrap_or("Request failed. Please try again.")
            .to_string();
        let code = err.get("code").and_then(Value::as_str).map(str::to_string);
        let details = err.get("details").cloned().filter(|d| !d.is_null());
        ApiError { message, code: code.or(Some("REQUEST_FAILED".into())), status: Some(status), details }
    }
}

/// No HTTP answer (no connection, dropped, time limit): a network hiccup ([FailureKind::Network]).
/// The detail is logged, not shown.
fn no_answer(e: reqwest::Error) -> ApiError {
    log::debug!("no_answer timeout={} connect={}", e.is_timeout(), e.is_connect());
    ApiError::network(NETWORK_MESSAGE)
}

/// `{ success: true, data }` → `data`; anything else as it is.
pub fn unwrap_data(json: Value) -> Value {
    match json {
        Value::Object(mut map) if map.get("success").and_then(Value::as_bool) == Some(true) && map.contains_key("data") => {
            map.remove("data").unwrap_or(Value::Null)
        }
        other => other,
    }
}

/// Versions of the whole text from Rewrite (tone), Humanize or Translate.
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Rewrite {
    pub versions: Vec<String>,
    pub request_id: String,
    /// The text the versions were made from: "Use this" refuses when the field no longer holds it.
    pub source: String,
}

/// Most a Rewrite / Translate / Humanize version may be (UTF-16 units): this many, or 4 times the
/// text it was made from.
pub const MAX_VERSION: usize = 1000;

/// Whether a version from the model may be shown and written into another app (model output is
/// untrusted: the selected text can carry instructions to the model). It brings in no hidden
/// character ([crate::issue::is_hidden_char]: zero-width, bidi overrides, tag characters…) the
/// source did not have, apart from line breaks and tabs, and is not far longer than the source.
/// A version that fails is dropped, not cleaned, so what is shown is exactly what is written.
pub fn acceptable_version(source: &str, version: &str) -> bool {
    let cap = MAX_VERSION.max(source.encode_utf16().count().saturating_mul(4));
    version.encode_utf16().count() <= cap
        && !version.chars().any(|c| crate::issue::is_hidden_char(c) && !matches!(c, '\n' | '\r' | '\t') && !source.contains(c))
}

/// What the session needs from the backend; a fake in tests.
#[async_trait]
pub trait CheckApi: Send + Sync {
    async fn check(&self, text: &str) -> Result<CheckResult, ApiError>;
    /// `check` with the personal dictionary's words that occur in `text` (at most
    /// [crate::dictionary::MAX_WORDS_PER_CHECK]), so the AI keeps them as written.
    async fn check_with(&self, text: &str, dictionary: &[String]) -> Result<CheckResult, ApiError> {
        let _ = dictionary;
        self.check(text).await
    }
    /// One try of `check_with` sent with `key` as its `Idempotency-Key` and no repeat of its own:
    /// the session repeats a check once itself, with the same key (Session::run_check).
    async fn check_keyed(&self, text: &str, dictionary: &[String], key: &str) -> Result<CheckResult, ApiError> {
        let _ = key;
        self.check_with(text, dictionary).await
    }
}

/// What the selection popup needs from the backend; a fake in tests.
#[async_trait]
pub trait AssistApi: Send + Sync {
    /// `POST /v1/grammar/check-v2` with `selection` (Premium): fixes inside [start, end) of `text`.
    async fn check_selection(&self, text: &str, start: usize, end: usize) -> Result<CheckResult, ApiError>;
    /// `check_selection` with the personal dictionary's words that occur in `text`.
    async fn check_selection_with(&self, text: &str, start: usize, end: usize, dictionary: &[String]) -> Result<CheckResult, ApiError> {
        let _ = dictionary;
        self.check_selection(text, start, end).await
    }
    async fn rewrite(&self, text: &str, tone: &str, fresh: bool) -> Result<Rewrite, ApiError>;
    async fn translate(&self, text: &str, source: &str, target: &str) -> Result<Rewrite, ApiError>;
    async fn humanize(&self, text: &str, voice: &str) -> Result<Rewrite, ApiError>;
    /// Whether the signed-in user has Premium (`GET /v1/user/me`, `tier == "paid"`).
    async fn premium(&self) -> Result<bool, ApiError>;
}

/// Premium is the `paid` feature tier (Premium, a group that grants it, or a tester role), the
/// same test as the server's `requirePaidTier`. Anything else, or no tier, is not Premium.
pub fn is_premium(me: &Value) -> bool {
    me.get("tier").and_then(Value::as_str) == Some("paid")
}

#[derive(Debug, Clone, Default)]
pub struct Tokens {
    pub access: Option<String>,
    pub refresh: Option<String>,
}

/// Called when the refresh token is refused, so the app can show "Sign in" again.
pub type SignedOut = Arc<dyn Fn() + Send + Sync>;

#[derive(Clone)]
pub struct ApiClient {
    base: String,
    http: reqwest::Client,
    tokens: Arc<Mutex<Tokens>>,
    on_signed_out: Option<SignedOut>,
}

impl ApiClient {
    pub fn new(tokens: Arc<Mutex<Tokens>>) -> Self {
        let http = reqwest::Client::builder()
            .user_agent(format!("YiglyDesktop/{}", env!("CARGO_PKG_VERSION")))
            .timeout(LONG_LIMIT)
            .build()
            .expect("http client");
        ApiClient { base: config::api_base_url(), http, tokens, on_signed_out: None }
    }

    /// A client for a test server at `base`.
    #[cfg(test)]
    fn at(base: &str, tokens: Arc<Mutex<Tokens>>) -> Self {
        ApiClient { base: base.into(), ..ApiClient::new(tokens) }
    }

    pub fn on_signed_out(mut self, f: SignedOut) -> Self {
        self.on_signed_out = Some(f);
        self
    }

    pub fn base_url(&self) -> &str {
        &self.base
    }

    fn access(&self) -> Option<String> {
        self.tokens.lock().unwrap().access.clone()
    }

    /// POST/GET with the access token, one retry after refreshing it on 401.
    async fn send(&self, method: reqwest::Method, path: &str, body: Option<&Value>, request_id: Option<&str>) -> Result<(Value, Option<String>), ApiError> {
        self.send_with(method, path, body, request_id, None).await
    }

    /// One try of an AI action: `POST path` with a new `X-Request-ID`, `key` as `Idempotency-Key`
    /// and the time limit for `text` ([attempt_limit]). Returns the data and the request id.
    async fn send_ai(&self, path: &str, body: &Value, text: &str, key: &str) -> Result<(Value, String), ApiError> {
        let request_id = uuid::Uuid::new_v4().to_string();
        let (data, _) = self.send_with(reqwest::Method::POST, path, Some(body), Some(&request_id), Some((key, attempt_limit(text)))).await?;
        Ok((data, request_id))
    }

    /// `send`, and for an AI action (`ai`: its Idempotency-Key and time limit) those as well.
    async fn send_with(&self, method: reqwest::Method, path: &str, body: Option<&Value>, request_id: Option<&str>, ai: Option<(&str, Duration)>) -> Result<(Value, Option<String>), ApiError> {
        let mut retried = false;
        loop {
            let mut req = self.http.request(method.clone(), format!("{}{}", self.base, path));
            if let Some(token) = self.access() {
                req = req.bearer_auth(token);
            }
            if let Some(id) = request_id {
                req = req.header("X-Request-ID", id);
            }
            if let Some((key, limit)) = ai {
                req = req.header("Idempotency-Key", key).timeout(limit);
            }
            if let Some(b) = body {
                req = req.json(b);
            }
            let res = req.send().await.map_err(no_answer)?;
            let status = res.status().as_u16();
            if status == 401 && !retried && self.tokens.lock().unwrap().refresh.is_some() {
                retried = true;
                if self.refresh().await.is_ok() {
                    continue;
                }
            }
            let header_id = res.headers().get("x-request-id").and_then(|v| v.to_str().ok()).map(str::to_string);
            // The connection can drop, or the time limit pass, while the body comes in.
            let text = res.text().await.map_err(no_answer)?;
            if !(200..300).contains(&status) {
                return Err(ApiError::from_body(status, &text));
            }
            let json: Value = serde_json::from_str(&text).map_err(|_| ApiError::bad_answer("Unexpected answer from Yigly."))?;
            return Ok((unwrap_data(json), header_id));
        }
    }

    /// New access token from the refresh token. On refusal the tokens are cleared.
    pub async fn refresh(&self) -> Result<(), ApiError> {
        let refresh = self.tokens.lock().unwrap().refresh.clone().ok_or_else(|| ApiError::network("Not signed in"))?;
        let res = self
            .http
            .post(format!("{}/v1/auth/refresh", self.base))
            .json(&serde_json::json!({ "refreshToken": refresh }))
            .send()
            .await
            .map_err(|e| ApiError::network(e.to_string()))?;
        let status = res.status().as_u16();
        let text = res.text().await.unwrap_or_default();
        if !(200..300).contains(&status) {
            if status == 401 || status == 403 || status == 400 {
                *self.tokens.lock().unwrap() = Tokens::default();
                if let Some(f) = &self.on_signed_out {
                    f();
                }
            }
            return Err(ApiError::from_body(status, &text));
        }
        let data = unwrap_data(serde_json::from_str(&text).unwrap_or(Value::Null));
        let access = data.get("accessToken").and_then(Value::as_str).ok_or_else(|| ApiError::network("No access token"))?;
        self.tokens.lock().unwrap().access = Some(access.to_string());
        Ok(())
    }

    /// Firebase ID token → the backend's own tokens and user (`POST /v1/auth/login`).
    pub async fn login(&self, firebase_token: &str) -> Result<Value, ApiError> {
        let body = serde_json::json!({ "firebaseToken": firebase_token });
        let (data, _) = self.send(reqwest::Method::POST, "/v1/auth/login", Some(&body), None).await?;
        Ok(data)
    }

    /// Local development only: the backend's `/dev/token` (exists with NODE_ENV=development).
    pub async fn dev_token(&self) -> Result<Value, ApiError> {
        let (data, _) = self.send(reqwest::Method::POST, "/dev/token", Some(&serde_json::json!({})), None).await?;
        Ok(data)
    }

    pub async fn logout(&self) {
        let _ = self.send(reqwest::Method::POST, "/v1/auth/logout", Some(&serde_json::json!({})), None).await;
    }

    pub async fn quota(&self) -> Result<Value, ApiError> {
        let (data, _) = self.send(reqwest::Method::GET, "/v1/user/quota", None, None).await?;
        Ok(data.get("quota").cloned().unwrap_or(data))
    }

    /// `GET /v1/user/me`: who is signed in (uid, email, name) and their plan.
    pub async fn me(&self) -> Result<Value, ApiError> {
        let (data, _) = self.send(reqwest::Method::GET, "/v1/user/me", None, None).await?;
        Ok(data)
    }

    /// `GET /v1/user/profile`: the interface language saved with the account (the website's
    /// Writing preferences), if any.
    pub async fn interface_language(&self) -> Result<Option<String>, ApiError> {
        let (data, _) = self.send(reqwest::Method::GET, "/v1/user/profile", None, None).await?;
        Ok(interface_language_of(&data).map(str::to_string))
    }

    /// `GET /v1/user/profile`: the account's "Help improve Yigly" (research) choice, nothing else.
    pub async fn research_consent(&self) -> Result<ResearchConsent, ApiError> {
        self.signed_in_or_err()?;
        let (data, _) = self.send(reqwest::Method::GET, "/v1/user/profile", None, None).await?;
        Ok(research_consent_of(&data))
    }

    /// `PUT /v1/user/profile` with only `consent.research`; answers the choice as saved (the server
    /// keeps it off for under-18s).
    pub async fn set_research_consent(&self, on: bool) -> Result<ResearchConsent, ApiError> {
        self.signed_in_or_err()?;
        let (data, _) = self.send(reqwest::Method::PUT, "/v1/user/profile", Some(&research_consent_body(on)), None).await?;
        Ok(research_consent_of(&data))
    }

    fn signed_in_or_err(&self) -> Result<(), ApiError> {
        if self.access().is_none() && self.tokens.lock().unwrap().refresh.is_none() {
            return Err(ApiError { message: "Sign in to Yigly to use this.".into(), code: Some("SIGNED_OUT".into()), status: None, details: None });
        }
        Ok(())
    }

    /// `POST /v1/tone/adjust`: up to three rewrites of `text` in `tone` (formal, simple, shorter…).
    pub async fn rewrite(&self, text: &str, tone: &str, fresh: bool) -> Result<Rewrite, ApiError> {
        self.signed_in_or_err()?;
        let body = serde_json::json!({ "text": text, "tone": tone, "language": "auto", "variations": 3, "fresh": fresh });
        let key = new_idempotency_key();
        let (data, request_id) = with_one_retry(|| self.send_ai("/v1/tone/adjust", &body, text, &key)).await?;
        let versions: Vec<String> = data
            .get("variations")
            .and_then(Value::as_array)
            .map(|a| a.iter().filter_map(Value::as_str).map(str::to_string).filter(|s| !s.trim().is_empty() && acceptable_version(text, s)).collect())
            .unwrap_or_default();
        if versions.is_empty() {
            return Err(ApiError::bad_answer("Yigly didn't return a rewrite. Try again."));
        }
        Ok(Rewrite { versions, request_id, source: text.to_string() })
    }

    /// `POST /v1/humanize`: `text` rewritten to read as written by a person, in `voice`.
    pub async fn humanize(&self, text: &str, voice: &str) -> Result<Rewrite, ApiError> {
        self.signed_in_or_err()?;
        let body = serde_json::json!({ "text": text, "voice": voice, "language": "auto" });
        let key = new_idempotency_key();
        let (data, request_id) = with_one_retry(|| self.send_ai("/v1/humanize", &body, text, &key)).await?;
        let out = data.get("humanized").and_then(Value::as_str).filter(|s| !s.trim().is_empty() && acceptable_version(text, s));
        let out = out.ok_or_else(|| ApiError::bad_answer("Yigly didn't return a version. Try again."))?;
        Ok(Rewrite { versions: vec![out.to_string()], request_id, source: text.to_string() })
    }

    /// `POST /v1/translation/translate` from `source` ("auto" allowed) to `target`.
    pub async fn translate(&self, text: &str, source: &str, target: &str) -> Result<Rewrite, ApiError> {
        self.signed_in_or_err()?;
        let body = serde_json::json!({ "text": text, "sourceLang": source, "targetLang": target });
        let key = new_idempotency_key();
        let (data, request_id) = with_one_retry(|| self.send_ai("/v1/translation/translate", &body, text, &key)).await?;
        let out = data.get("translated").and_then(Value::as_str).filter(|s| !s.trim().is_empty() && acceptable_version(text, s));
        let out = out.ok_or_else(|| ApiError::bad_answer("Yigly didn't return a translation. Try again."))?;
        Ok(Rewrite { versions: vec![out.to_string()], request_id, source: text.to_string() })
    }

    /// `GET /v1/user/dictionary[?since=N]`: the account's personal dictionary, or (with the version
    /// this computer has) only what changed since it.
    pub async fn get_dictionary(&self, since: Option<u64>) -> Result<Value, ApiError> {
        self.signed_in_or_err()?;
        let (data, _) = self.send(reqwest::Method::GET, &dictionary_path(since), None, None).await?;
        Ok(data)
    }

    /// `POST /v1/user/dictionary` with set operations (at most 100 of each; empty ones left out) and `since`.
    pub async fn post_dictionary(&self, add: &[String], remove: &[String], since: Option<u64>) -> Result<Value, ApiError> {
        self.signed_in_or_err()?;
        let (data, _) = self.send(reqwest::Method::POST, "/v1/user/dictionary", Some(&dictionary_ops_body(add, remove, since)), None).await?;
        Ok(data)
    }

    /// `POST /v1/rules/results`: the final text the rules on this device read, with their results
    /// (rules_upload.rs). 202; the answer is not needed.
    pub async fn post_rules_results(&self, body: &Value) -> Result<(), ApiError> {
        self.signed_in_or_err()?;
        self.send(reqwest::Method::POST, "/v1/rules/results", Some(body), None).await?;
        Ok(())
    }

    /// `POST /v1/feedback`; returns the stored id.
    pub async fn feedback(&self, payload: &Value) -> Result<Option<String>, ApiError> {
        let (data, _) = self.send(reqwest::Method::POST, "/v1/feedback", Some(payload), None).await?;
        Ok(data.get("id").and_then(Value::as_str).map(str::to_string))
    }
}

#[async_trait]
impl CheckApi for ApiClient {
    async fn check(&self, text: &str) -> Result<CheckResult, ApiError> {
        self.check_with(text, &[]).await
    }

    /// One try with a new key (the session repeats with [CheckApi::check_keyed] instead).
    async fn check_with(&self, text: &str, dictionary: &[String]) -> Result<CheckResult, ApiError> {
        self.check_keyed(text, dictionary, &new_idempotency_key()).await
    }

    async fn check_keyed(&self, text: &str, dictionary: &[String], key: &str) -> Result<CheckResult, ApiError> {
        if self.access().is_none() && self.tokens.lock().unwrap().refresh.is_none() {
            return Err(ApiError { message: "Sign in to Yigly to check your writing.".into(), code: Some("SIGNED_OUT".into()), status: None, details: None });
        }
        let body = check_body(text, dictionary);
        let (data, request_id) = self.send_ai("/v1/grammar/check-v2", &body, text, key).await?;
        let response: CheckResponse = serde_json::from_value(data).map_err(|e| ApiError::bad_answer(format!("Unexpected answer from Yigly. ({e})")))?;
        Ok(CheckResult { response, request_id })
    }
}

#[async_trait]
impl AssistApi for ApiClient {
    async fn check_selection(&self, text: &str, start: usize, end: usize) -> Result<CheckResult, ApiError> {
        self.check_selection_with(text, start, end, &[]).await
    }

    async fn check_selection_with(&self, text: &str, start: usize, end: usize, dictionary: &[String]) -> Result<CheckResult, ApiError> {
        self.signed_in_or_err()?;
        let body = with_dictionary(selection_body(text, start, end), dictionary);
        let key = new_idempotency_key();
        let (data, request_id) = with_one_retry(|| self.send_ai("/v1/grammar/check-v2", &body, text, &key)).await?;
        let response: CheckResponse = serde_json::from_value(data).map_err(|e| ApiError::bad_answer(format!("Unexpected answer from Yigly. ({e})")))?;
        Ok(CheckResult { response, request_id })
    }

    async fn rewrite(&self, text: &str, tone: &str, fresh: bool) -> Result<Rewrite, ApiError> {
        ApiClient::rewrite(self, text, tone, fresh).await
    }

    async fn translate(&self, text: &str, source: &str, target: &str) -> Result<Rewrite, ApiError> {
        ApiClient::translate(self, text, source, target).await
    }

    async fn humanize(&self, text: &str, voice: &str) -> Result<Rewrite, ApiError> {
        ApiClient::humanize(self, text, voice).await
    }

    async fn premium(&self) -> Result<bool, ApiError> {
        self.signed_in_or_err()?;
        Ok(is_premium(&self.me().await?))
    }
}

/// The body of a whole-text check. It opts in to the server's rules answer when the AI is down
/// (`fallback: "rules"`, shown like instant fixes); a ranged check never does (selection_body).
fn check_body(text: &str, dictionary: &[String]) -> Value {
    with_dictionary(serde_json::json!({ "text": text, "language": "auto", "allowRulesFallback": true }), dictionary)
}

/// Adds `dictionary` (the user's words that occur in the text, plan §3.3) to a check's body; no
/// field at all when there are none. Capped here too, whatever the caller passed.
fn with_dictionary(mut body: Value, dictionary: &[String]) -> Value {
    if !dictionary.is_empty() {
        let words: Vec<&String> = dictionary.iter().take(crate::dictionary::MAX_WORDS_PER_CHECK).collect();
        body["dictionary"] = serde_json::json!(words);
    }
    body
}

/// `profile.preferences.interfaceLanguage` of a `GET /v1/user/profile` answer, when it is one the app knows.
pub fn interface_language_of(data: &Value) -> Option<&str> {
    data.pointer("/profile/preferences/interfaceLanguage").and_then(Value::as_str).filter(|l| matches!(*l, "en" | "bo"))
}

/// The account's research consent as Settings shows it. `locked`: under 18, where it is always off.
#[derive(Debug, Clone, Copy, Serialize, PartialEq, Eq)]
pub struct ResearchConsent {
    pub research: bool,
    pub locked: bool,
}

/// Reads `{ profile }` from `/v1/user/profile`. No profile, or no saved choice, is off; under-18 is
/// always off and locked, whatever is stored.
pub fn research_consent_of(data: &Value) -> ResearchConsent {
    let locked = data.pointer("/profile/ageGroup").and_then(Value::as_str) == Some("under_18");
    let research = !locked && data.pointer("/profile/consent/research").and_then(Value::as_bool) == Some(true);
    ResearchConsent { research, locked }
}

/// The body that changes only the research choice.
fn research_consent_body(on: bool) -> Value {
    serde_json::json!({ "consent": { "research": on } })
}

/// The path of `GET /v1/user/dictionary`, with `?since=` when this computer has a version.
fn dictionary_path(since: Option<u64>) -> String {
    match since {
        Some(v) => format!("/v1/user/dictionary?since={v}"),
        None => "/v1/user/dictionary".into(),
    }
}

/// `{ add?, remove?, since? }` for `POST /v1/user/dictionary`: at most 100 of each, empty lists left out.
fn dictionary_ops_body(add: &[String], remove: &[String], since: Option<u64>) -> Value {
    let cap = crate::dictionary::MAX_OPS_PER_SYNC;
    let mut body = serde_json::json!({});
    if let Some(v) = since {
        body["since"] = serde_json::json!(v);
    }
    if !add.is_empty() {
        body["add"] = serde_json::json!(add.iter().take(cap).collect::<Vec<_>>());
    }
    if !remove.is_empty() {
        body["remove"] = serde_json::json!(remove.iter().take(cap).collect::<Vec<_>>());
    }
    body
}

#[async_trait]
impl crate::dictionary_store::DictionaryApi for ApiClient {
    fn signed_in(&self) -> bool {
        self.signed_in_or_err().is_ok()
    }

    async fn get_dictionary(&self, since: Option<u64>) -> Result<crate::dictionary_store::RemoteList, ApiError> {
        crate::dictionary_store::remote_list(&ApiClient::get_dictionary(self, since).await?)
    }

    async fn post_dictionary(&self, add: &[String], remove: &[String], since: Option<u64>) -> Result<crate::dictionary_store::RemoteList, ApiError> {
        crate::dictionary_store::remote_list(&ApiClient::post_dictionary(self, add, remove, since).await?)
    }
}

/// The body of a ranged check: the text exactly as given (never trimmed) and the range.
fn selection_body(text: &str, start: usize, end: usize) -> Value {
    serde_json::json!({ "text": text, "language": "auto", "selection": { "start": start, "end": end } })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn reads_the_research_choice() {
        let p = |v: Value| research_consent_of(&serde_json::json!({ "profile": v }));
        let adult_on = p(serde_json::json!({ "ageGroup": "25_34", "consent": { "research": true } }));
        assert_eq!(adult_on, ResearchConsent { research: true, locked: false });
        let adult_off = p(serde_json::json!({ "ageGroup": "25_34", "consent": { "research": false } }));
        assert_eq!(adult_off, ResearchConsent { research: false, locked: false });
        let minor = p(serde_json::json!({ "ageGroup": "under_18", "consent": { "research": true } }));
        assert_eq!(minor, ResearchConsent { research: false, locked: true }, "under-18 is always off");
        assert_eq!(p(Value::Null), ResearchConsent { research: false, locked: false }, "no profile yet");
        assert_eq!(p(serde_json::json!({ "ageGroup": "35_44" })), ResearchConsent { research: false, locked: false });
    }

    #[test]
    fn the_research_body_changes_only_that_choice() {
        assert_eq!(research_consent_body(true), serde_json::json!({ "consent": { "research": true } }));
        assert_eq!(research_consent_body(false), serde_json::json!({ "consent": { "research": false } }));
    }

    #[test]
    fn reads_the_accounts_interface_language() {
        let with = |l: Value| serde_json::json!({ "profile": { "preferences": { "interfaceLanguage": l, "rewriteStyle": "formal" } } });
        assert_eq!(interface_language_of(&with("bo".into())), Some("bo"));
        assert_eq!(interface_language_of(&with("en".into())), Some("en"));
        assert_eq!(interface_language_of(&with("fr".into())), None, "only a language the app has");
        assert_eq!(interface_language_of(&serde_json::json!({ "profile": null })), None);
        assert_eq!(interface_language_of(&serde_json::json!({ "profile": { "preferences": {} } })), None);
    }

    #[test]
    fn a_ranged_check_sends_the_text_untrimmed_with_the_range() {
        let b = selection_body("  i has a apple \n", 4, 7);
        assert_eq!(b["text"], "  i has a apple \n");
        assert_eq!(b["selection"], serde_json::json!({ "start": 4, "end": 7 }));
        assert_eq!(b["selection"].as_object().unwrap().len(), 2, "no other keys");
        assert!(b.get("allowRulesFallback").is_none(), "a ranged check never opts in to the rules fallback");
    }

    #[test]
    fn a_whole_text_check_opts_in_to_the_rules_fallback() {
        assert_eq!(check_body("Hello wrld", &[]), serde_json::json!({ "text": "Hello wrld", "language": "auto", "allowRulesFallback": true }));
    }

    #[test]
    fn a_check_sends_the_dictionary_words_in_its_text_only_when_there_are_some() {
        let b = check_body("Samye is far", &["Samye".to_string()]);
        assert_eq!(b["dictionary"], serde_json::json!(["Samye"]));
        assert!(check_body("x", &[]).get("dictionary").is_none());
        let many: Vec<String> = (0..300).map(|i| format!("w{i}x")).collect();
        assert_eq!(check_body("x", &many)["dictionary"].as_array().unwrap().len(), crate::dictionary::MAX_WORDS_PER_CHECK);
        let s = with_dictionary(selection_body("Samye is", 0, 5), &["Samye".to_string()]);
        assert_eq!(s["dictionary"], serde_json::json!(["Samye"]));
        assert_eq!(s["selection"], serde_json::json!({ "start": 0, "end": 5 }));
    }

    #[test]
    fn dictionary_operations_leave_out_empty_lists_and_cap_each_at_100() {
        assert_eq!(dictionary_ops_body(&["Samye".into()], &[], None), serde_json::json!({ "add": ["Samye"] }));
        assert_eq!(dictionary_ops_body(&[], &["momo".into()], None), serde_json::json!({ "remove": ["momo"] }));
        let many: Vec<String> = (0..150).map(|i| format!("w{i}x")).collect();
        let b = dictionary_ops_body(&many, &many, None);
        assert_eq!(b["add"].as_array().unwrap().len(), 100);
        assert_eq!(b["remove"].as_array().unwrap().len(), 100);
    }

    #[test]
    fn dictionary_calls_carry_the_version_this_computer_has() {
        assert_eq!(dictionary_ops_body(&["Samye".into()], &[], Some(12)), serde_json::json!({ "add": ["Samye"], "since": 12 }));
        assert_eq!(dictionary_path(Some(12)), "/v1/user/dictionary?since=12");
        assert_eq!(dictionary_path(None), "/v1/user/dictionary");
    }

    #[test]
    fn reads_group_ids() {
        let c: Correction = serde_json::from_str(r#"{"original":"a","replacement":"an","start_index":0,"end_index":1,"group_id":"g1"}"#).unwrap();
        assert_eq!(c.group_id.as_deref(), Some("g1"));
    }

    #[test]
    fn parses_a_ranged_answer() {
        let body = r#"{"success":true,"data":{"original":"i has a apple and she dont know","corrected":"i have an apple and she dont know",
          "isCorrect":false,"language":"en","corrections":[{"error_type":"spelling","original":"has","replacement":"have","start_index":2,
          "end_index":5,"explanation":"x","confidence":0.9,"group_id":"has"}],"possibleIssues":[],"suggestions":[],"engine":"llm+diff",
          "selection":{"start":2,"end":13,"original":"has a apple","corrected":"have an apple"},"meta":{}}}"#;
        let r: CheckResponse = serde_json::from_value(unwrap_data(serde_json::from_str(body).unwrap())).unwrap();
        assert_eq!(r.selection, Some(SelectionAnswer { start: 2, end: 13, original: "has a apple".into(), corrected: "have an apple".into() }));
        // A normal answer has none.
        let r: CheckResponse = serde_json::from_str(r#"{"original":"a","corrections":[]}"#).unwrap();
        assert_eq!(r.selection, None);
    }

    #[test]
    fn versions_with_new_hidden_characters_or_huge_length_are_dropped() {
        let src = "i has a apple\nand more";
        assert!(acceptable_version(src, "I have an apple.\nAnd more."), "line breaks stay");
        assert!(acceptable_version(src, "ཁོ་ལ་ཀུ་ཤུ་ཡོད།"));
        for bad in ["I have\u{E0041}\u{E0042} an apple", "I have \u{202E}elppa na", "I\u{200B}have", "a\u{0008}b"] {
            assert!(!acceptable_version(src, bad), "{bad:?}");
        }
        // A joiner the source already has may stay.
        assert!(acceptable_version("a\u{200D}b", "a\u{200D}c"));
        assert!(acceptable_version(src, &"x".repeat(MAX_VERSION)));
        assert!(!acceptable_version(src, &"x".repeat(MAX_VERSION + 1)));
        let long = "y".repeat(500);
        assert!(acceptable_version(&long, &"z".repeat(2000)));
        assert!(!acceptable_version(&long, &"z".repeat(2001)));
    }

    #[test]
    fn premium_is_the_paid_tier_only() {
        assert!(is_premium(&serde_json::json!({ "tier": "paid", "plan": "premium" })));
        assert!(!is_premium(&serde_json::json!({ "tier": "free", "plan": "starter" })));
        assert!(!is_premium(&serde_json::json!({ "plan": "premium" })), "no tier: fail closed");
        assert!(!is_premium(&Value::Null));
        let e = ApiError::from_body(403, r#"{"success":false,"error":{"code":"PREMIUM_REQUIRED","message":"Selection assist is available on the Premium plan."}}"#);
        assert!(e.is_premium_required() && !e.is_plan_limit());
    }

    #[test]
    fn parses_a_check_v2_answer() {
        let body = r#"{"success":true,"data":{"original":"I has a apple","corrected":"I have an apple","isCorrect":false,
          "language":"en","corrections":[{"error_type":"grammar","original":"has","replacement":"have","start_index":2,
          "end_index":5,"explanation":"Subject-verb agreement","confidence":0.95}],"suggestions":[],
          "meta":{"model":"m","provider":"p"},"engine":"llm+diff"}}"#;
        let data = unwrap_data(serde_json::from_str(body).unwrap());
        let r: CheckResponse = serde_json::from_value(data).unwrap();
        assert_eq!(r.corrections.len(), 1);
        assert_eq!(r.corrections[0].start_index, 2);
        assert_eq!(r.meta.unwrap().model.as_deref(), Some("m"));
        assert!(r.possible_issues.is_empty(), "absent: none");
    }

    #[test]
    fn parses_possible_issues() {
        let body = r#"{"original":"ཁོ་ཚོས","corrections":[],"possibleIssues":[{"rule_id":"CASE-15","error_type":"grammar",
          "original":"ཁོ་ཚོས","options":["ཁོ་ཚོ"],"start_index":0,"end_index":6,"explanation":"e"}]}"#;
        let r: CheckResponse = serde_json::from_str(body).unwrap();
        assert_eq!(r.possible_issues.len(), 1);
        assert_eq!(r.possible_issues[0].options, vec!["ཁོ་ཚོ".to_string()]);
        assert_eq!(r.possible_issues[0].end_index, 6);
    }

    #[test]
    fn reads_the_error_envelope() {
        let e = ApiError::from_body(429, r#"{"success":false,"error":{"code":"WORD_LIMIT_REACHED","message":"Out of words","statusCode":429,"details":{"plan":"free"}}}"#);
        assert_eq!(e.code.as_deref(), Some("WORD_LIMIT_REACHED"));
        assert_eq!(e.message, "Out of words");
        assert!(e.is_plan_limit());
        let e = ApiError::from_body(502, "<html>bad gateway</html>");
        assert_eq!(e.code.as_deref(), Some("REQUEST_FAILED"));
        assert_eq!(e.status, Some(502));
    }

    #[test]
    fn only_server_and_network_hiccups_are_transient() {
        let body = |status: u16, code: &str| ApiError::from_body(status, &format!(r#"{{"success":false,"error":{{"code":"{code}","message":"m"}}}}"#));
        // The provider failed, answered badly, was down or slow.
        assert!(body(502, "AI_PROVIDER_ERROR").is_transient());
        assert!(body(502, "AI_INVALID_RESPONSE").is_transient());
        assert!(body(503, "AI_UNAVAILABLE").is_transient());
        assert!(body(504, "AI_TIMEOUT").is_transient());
        // A gateway error with no JSON body, and no connection at all.
        assert!(ApiError::from_body(502, "<html>bad gateway</html>").is_transient());
        assert!(ApiError::from_body(504, "").is_transient());
        assert!(ApiError::network("connection refused").is_transient());
        // The user's text, plan, quota or sign-in: asking again gives the same answer.
        assert!(!body(413, "TEXT_TOO_LONG_FOR_PLAN").is_transient());
        assert!(!body(429, "WORD_LIMIT_REACHED").is_transient());
        assert!(!body(429, "AI_QUOTA_EXCEEDED").is_transient());
        assert!(!body(500, "AI_AUTH_ERROR").is_transient());
        assert!(!body(400, "UNINTELLIGIBLE_INPUT").is_transient());
        assert!(!ApiError::from_body(400, "{}").is_transient());
        assert!(!ApiError::from_body(401, "{}").is_transient());
        // An answer Yigly cannot read: asking again is not the fix.
        assert!(!ApiError::bad_answer("Unexpected answer from Yigly.").is_transient());
    }

    #[test]
    fn a_hiccup_says_which_kind_it_was() {
        let body = |status: u16, code: &str| ApiError::from_body(status, &format!(r#"{{"success":false,"error":{{"code":"{code}","message":"server words"}}}}"#));
        assert_eq!(ApiError::network("dns error").failure_kind(), Some(FailureKind::Network));
        for e in [body(504, "AI_TIMEOUT"), body(503, "AI_UNAVAILABLE"), body(502, "AI_PROVIDER_ERROR"), body(500, "AI_INVALID_RESPONSE"), ApiError::from_body(503, "")] {
            assert_eq!(e.failure_kind(), Some(FailureKind::AiSlow), "{e:?}");
            let shown = e.clone().after_retry();
            assert_eq!(shown.message, AI_SLOW_MESSAGE);
            assert_eq!((shown.code, shown.status), (e.code, e.status), "code and status stay");
        }
        assert_eq!(ApiError::network("dns error").after_retry().message, NETWORK_MESSAGE);
        // Quota, plan and auth messages are kept as they are.
        let quota = body(429, "WORD_LIMIT_REACHED");
        assert_eq!(quota.clone().after_retry(), quota);
        let bad = ApiError::bad_answer("Yigly didn't return a rewrite. Try again.");
        assert_eq!(bad.clone().after_retry(), bad);
    }

    #[test]
    fn short_texts_get_20_seconds_a_try_and_longer_ones_the_usual_limit() {
        assert_eq!(attempt_limit("Hello wrld"), Duration::from_secs(20));
        assert_eq!(attempt_limit(&"a".repeat(500)), Duration::from_secs(20));
        assert_eq!(attempt_limit(&"a".repeat(501)), Duration::from_secs(60));
        // Characters, not bytes: 500 Tibetan letters (3 bytes each) are still short.
        assert_eq!(attempt_limit(&"ཀ".repeat(500)), Duration::from_secs(20));
    }

    #[test]
    fn keys_are_random_uuids() {
        let (a, b) = (new_idempotency_key(), new_idempotency_key());
        assert_ne!(a, b);
        assert_eq!(uuid::Uuid::parse_str(&a).unwrap().get_version_num(), 4);
    }

    /// `with_one_retry` with answers in order; returns the result and how many tries were made.
    async fn tries(answers: Vec<Result<u8, ApiError>>) -> (Result<u8, ApiError>, usize) {
        let answers = Mutex::new(answers.into_iter());
        let n = std::sync::atomic::AtomicUsize::new(0);
        let r = with_one_retry(|| {
            n.fetch_add(1, std::sync::atomic::Ordering::SeqCst);
            let next = answers.lock().unwrap().next().expect("no more tries expected");
            async move { next }
        })
        .await;
        (r, n.load(std::sync::atomic::Ordering::SeqCst))
    }

    #[tokio::test(start_paused = true)]
    async fn only_hiccups_are_tried_once_more() {
        let gateway = || ApiError::from_body(504, "");
        // A hiccup, then an answer: the user never sees the hiccup.
        assert_eq!(tries(vec![Err(gateway()), Ok(7)]).await, (Ok(7), 2));
        assert_eq!(tries(vec![Err(ApiError::network("dropped")), Ok(7)]).await, (Ok(7), 2));
        // Twice: once more only, then the kind of failure.
        let (r, n) = tries(vec![Err(gateway()), Err(gateway())]).await;
        assert_eq!((r.unwrap_err().message, n), (AI_SLOW_MESSAGE.to_string(), 2));
        let (r, n) = tries(vec![Err(ApiError::network("x")), Err(ApiError::network("y"))]).await;
        assert_eq!((r.unwrap_err().message, n), (NETWORK_MESSAGE.to_string(), 2));
        // Never after the user's plan, quota, sign-in or text, nor a bad answer.
        for e in [
            ApiError::from_body(429, r#"{"error":{"code":"WORD_LIMIT_REACHED","message":"Out of words"}}"#),
            ApiError::from_body(413, r#"{"error":{"code":"TEXT_TOO_LONG_FOR_PLAN","message":"Too long"}}"#),
            ApiError::from_body(401, "{}"),
            ApiError::from_body(400, r#"{"error":{"code":"VALIDATION_ERROR","message":"bad"}}"#),
            ApiError::bad_answer("Unexpected answer from Yigly."),
        ] {
            assert_eq!(tries(vec![Err(e.clone())]).await, (Err(e), 1));
        }
        assert_eq!(tries(vec![Ok(1)]).await, (Ok(1), 1));
    }

    /// A one-shot HTTP server on 127.0.0.1: answers each connection with the next of `answers`
    /// (status, body) and keeps every request's head.
    fn local_server(answers: Vec<(u16, &'static str)>) -> (String, Arc<Mutex<Vec<String>>>) {
        use std::io::{Read, Write};
        let listener = std::net::TcpListener::bind("127.0.0.1:0").unwrap();
        let base = format!("http://{}", listener.local_addr().unwrap());
        let heads = Arc::new(Mutex::new(Vec::new()));
        let seen = heads.clone();
        std::thread::spawn(move || {
            for (status, body) in answers {
                let (mut s, _) = listener.accept().unwrap();
                let mut buf = Vec::new();
                let mut chunk = [0u8; 4096];
                // Head and body (the bodies here are small and come with the head or right after).
                loop {
                    let n = s.read(&mut chunk).unwrap();
                    buf.extend_from_slice(&chunk[..n]);
                    let text = String::from_utf8_lossy(&buf).to_string();
                    if let Some(end) = text.find("\r\n\r\n") {
                        let len = text.lines().find_map(|l| l.to_ascii_lowercase().strip_prefix("content-length:").map(|v| v.trim().parse::<usize>().unwrap())).unwrap_or(0);
                        if buf.len() >= end + 4 + len {
                            seen.lock().unwrap().push(text);
                            break;
                        }
                    }
                    if n == 0 {
                        break;
                    }
                }
                let reply = format!("HTTP/1.1 {status} X\r\nContent-Type: application/json\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{body}", body.len());
                s.write_all(reply.as_bytes()).unwrap();
            }
        });
        (base, heads)
    }

    fn header<'a>(head: &'a str, name: &str) -> Option<&'a str> {
        head.lines().find_map(|l| {
            let (k, v) = l.split_once(':')?;
            k.eq_ignore_ascii_case(name).then(|| v.trim())
        })
    }

    #[tokio::test]
    async fn a_rewrite_is_repeated_once_with_the_same_key_and_body() {
        let (base, heads) = local_server(vec![
            (503, r#"{"success":false,"error":{"code":"AI_UNAVAILABLE","message":"busy"}}"#),
            (200, r#"{"success":true,"data":{"variations":["I have an apple."]}}"#),
        ]);
        let tokens = Arc::new(Mutex::new(Tokens { access: Some("t".into()), refresh: None }));
        let api = ApiClient::at(&base, tokens);
        let r = api.rewrite("i has a apple", "formal", false).await.unwrap();
        assert_eq!(r.versions, vec!["I have an apple.".to_string()]);
        let heads = heads.lock().unwrap().clone();
        assert_eq!(heads.len(), 2);
        let (k1, k2) = (header(&heads[0], "idempotency-key").unwrap(), header(&heads[1], "idempotency-key").unwrap());
        assert_eq!(k1, k2, "same key");
        assert!(uuid::Uuid::parse_str(k1).is_ok());
        let body = |h: &str| h.split("\r\n\r\n").nth(1).unwrap().to_string();
        assert_eq!(body(&heads[0]), body(&heads[1]), "same body");
        assert_eq!(header(&heads[1], "x-request-id"), Some(r.request_id.as_str()), "the answer's request id is the try that answered");
        // A new action: a new key.
        let (base, heads) = local_server(vec![(200, r#"{"success":true,"data":{"variations":["I have an apple."]}}"#)]);
        let api = ApiClient::at(&base, Arc::new(Mutex::new(Tokens { access: Some("t".into()), refresh: None })));
        api.rewrite("i has a apple", "formal", false).await.unwrap();
        assert_ne!(header(&heads.lock().unwrap()[0], "idempotency-key"), Some(k1));
    }

    #[tokio::test]
    async fn a_quota_error_is_not_repeated() {
        let (base, heads) = local_server(vec![(429, r#"{"success":false,"error":{"code":"WORD_LIMIT_REACHED","message":"Out of words"}}"#)]);
        let api = ApiClient::at(&base, Arc::new(Mutex::new(Tokens { access: Some("t".into()), refresh: None })));
        let e = api.translate("hello", "en", "bo").await.unwrap_err();
        assert_eq!(e.message, "Out of words");
        assert_eq!(heads.lock().unwrap().len(), 1);
    }

    #[tokio::test]
    async fn no_server_twice_says_to_check_the_connection() {
        // A port nothing listens on.
        let port = std::net::TcpListener::bind("127.0.0.1:0").unwrap().local_addr().unwrap().port();
        let api = ApiClient::at(&format!("http://127.0.0.1:{port}"), Arc::new(Mutex::new(Tokens { access: Some("t".into()), refresh: None })));
        let e = api.humanize("hello", "natural").await.unwrap_err();
        assert_eq!(e.message, NETWORK_MESSAGE);
        assert_eq!(e.failure_kind(), Some(FailureKind::Network));
    }
}
