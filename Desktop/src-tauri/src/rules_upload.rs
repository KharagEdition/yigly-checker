//! Rules results upload (owner decision 2026-12-02; shared/basic-check/rules-upload.ts has the
//! contract). The hidden rules window decides WHAT to send and WHEN (the shared uploader: the final
//! text of a field once it settles, only paragraphs not sent before, nothing when offline or signed
//! out, never queued). This side only sends it, with the user's token, which never enters a webview:
//! `POST /v1/rules/results`.
//!
//! The last guard is here: an item is sent only for a field Yigly would check right now. Its app
//! must still be on (not paused, not switched off in Settings, not on the deny-list); a field the
//! adapter never read (password fields, denied apps, bank pages) has no id, so nothing from it can
//! be named. A failed request is dropped (no retry).

use std::collections::hash_map::RandomState;
use std::collections::VecDeque;
use std::hash::BuildHasher;
use std::sync::OnceLock;

use serde::{Deserialize, Serialize};
use serde_json::Value;

use crate::settings::Settings;

/// Items per request (the server refuses more).
pub const MAX_ITEMS: usize = 20;
/// Fields remembered with their app.
const MAX_FIELDS: usize = 50;

#[derive(Debug, Clone, PartialEq, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct UploadFix {
    pub start: u32,
    pub end: u32,
    pub original: String,
    pub replacement: String,
    pub rule_id: Option<String>,
    pub error_type: String,
    pub kind: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub options: Option<Vec<String>>,
}

#[derive(Debug, Clone, PartialEq, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct UploadItem {
    pub text: String,
    pub language: String,
    pub engine: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub engine_version: Option<String>,
    /// Required here: the item must name the field it came from (see [FieldApps]).
    pub field_id: String,
    pub trigger: String,
    pub fixes: Vec<UploadFix>,
}

/// The id the rules window gets for a field (`View.fieldId`): a hash of the adapter's field key with
/// a salt made fresh each run, so it is opaque, never names the app or the field, and does not link
/// one run to the next. `[A-Za-z0-9_-]{1,64}` as the contract asks.
pub fn field_id(key: &str) -> String {
    static SALT: OnceLock<RandomState> = OnceLock::new();
    format!("f{:016x}", SALT.get_or_init(RandomState::new).hash_one(key))
}

/// The app of each field read lately, by [field_id]: the upload asks whether that app is still on.
#[derive(Default)]
pub struct FieldApps(VecDeque<(String, String)>);

impl FieldApps {
    /// The adapter read field `id` in app `app_id` (only fields Yigly is on for are read).
    pub fn note(&mut self, id: &str, app_id: &str) {
        self.0.retain(|(f, _)| f != id);
        self.0.push_front((id.to_string(), app_id.to_string()));
        self.0.truncate(MAX_FIELDS);
    }

    pub fn app_of(&self, id: &str) -> Option<&str> {
        self.0.iter().find(|(f, _)| f == id).map(|(_, a)| a.as_str())
    }
}

/// The items Yigly may send now: signed in, and each item's field is one the adapter read in an app
/// that is still on (the global pause, the per-app switch and the deny-list are all in
/// [Settings::is_app_enabled]). At most [MAX_ITEMS].
pub fn allowed(items: Vec<UploadItem>, signed_in: bool, fields: &FieldApps, settings: &Settings) -> Vec<UploadItem> {
    if !signed_in {
        return vec![];
    }
    items
        .into_iter()
        .filter(|it| fields.app_of(&it.field_id).is_some_and(|app| settings.is_app_enabled(app)))
        .take(MAX_ITEMS)
        .collect()
}

/// The request body: platform and version come from this side, not from the webview.
pub fn body(items: &[UploadItem]) -> Value {
    serde_json::json!({
        "platform": "desktop",
        "appVersion": env!("CARGO_PKG_VERSION"),
        "items": items,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    fn item(field: &str) -> UploadItem {
        serde_json::from_value(serde_json::json!({
            "text": "i wnat to go",
            "language": "en",
            "engine": "harper",
            "fieldId": field,
            "trigger": "idle",
            "fixes": [{ "start": 2, "end": 6, "original": "wnat", "replacement": "want", "ruleId": null, "errorType": "spelling", "kind": "fix" }],
        }))
        .unwrap()
    }

    fn fields() -> FieldApps {
        let mut f = FieldApps::default();
        f.note("fa", "notepad.exe");
        f.note("fb", "winword.exe");
        f
    }

    #[test]
    fn a_field_id_is_opaque_and_stable_within_a_run() {
        let key = "notepad.exe|Untitled - Notepad|Edit";
        let id = field_id(key);
        assert_eq!(id, field_id(key));
        assert_ne!(id, field_id("winword.exe|Doc|Body"));
        assert!(!id.contains("notepad"));
        assert!(id.len() <= 64 && id.chars().all(|c| c.is_ascii_alphanumeric() || c == '_' || c == '-'), "{id}");
    }

    #[test]
    fn sends_nothing_signed_out() {
        assert!(allowed(vec![item("fa")], false, &fields(), &Settings::default()).is_empty());
    }

    #[test]
    fn sends_items_of_fields_in_apps_yigly_checks() {
        let s = Settings::default();
        assert_eq!(allowed(vec![item("fa"), item("fb")], true, &fields(), &s).len(), 2);
    }

    #[test]
    fn sends_nothing_for_an_app_switched_off_or_while_paused() {
        // The user switched Word off after typing there: its pending text is not sent.
        let mut s = Settings::default();
        s.set_app_enabled("winword.exe", false);
        let kept = allowed(vec![item("fa"), item("fb")], true, &fields(), &s);
        assert_eq!(kept.iter().map(|i| i.field_id.as_str()).collect::<Vec<_>>(), vec!["fa"]);
        let paused = Settings { enabled: false, ..Settings::default() };
        assert!(allowed(vec![item("fa"), item("fb")], true, &fields(), &paused).is_empty());
    }

    #[test]
    fn sends_nothing_for_a_field_yigly_never_read() {
        // Password fields, denied apps and bank pages are never read, so they never get an id here;
        // an id the core does not know (or a denied app's) is refused.
        let mut f = fields();
        f.note("fx", "keepass.exe");
        assert!(allowed(vec![item("unknown"), item("fx")], true, &f, &Settings::default()).is_empty());
    }

    #[test]
    fn an_item_without_a_field_id_is_refused_by_its_shape() {
        let mut v = serde_json::to_value(item("fa")).unwrap();
        v.as_object_mut().unwrap().remove("fieldId");
        assert!(serde_json::from_value::<UploadItem>(v).is_err());
    }

    #[test]
    fn at_most_twenty_items_go_in_one_request() {
        let items = vec![item("fa"); 25];
        assert_eq!(allowed(items, true, &fields(), &Settings::default()).len(), MAX_ITEMS);
    }

    #[test]
    fn the_body_is_the_contracts_shape_with_this_apps_platform() {
        let b = body(&[item("fa")]);
        assert_eq!(b["platform"], "desktop");
        assert_eq!(b["appVersion"], env!("CARGO_PKG_VERSION"));
        assert_eq!(b["items"][0]["fieldId"], "fa");
        assert_eq!(b["items"][0]["fixes"][0]["ruleId"], Value::Null, "ruleId is sent as null, not left out");
        assert!(b["items"][0].get("engineVersion").is_none());
        assert!(b["items"][0]["fixes"][0].get("options").is_none());
    }

    #[test]
    fn the_field_list_stays_small() {
        let mut f = FieldApps::default();
        for i in 0..(MAX_FIELDS + 10) {
            f.note(&format!("f{i}"), "notepad.exe");
        }
        assert!(f.app_of("f0").is_none());
        assert_eq!(f.app_of(&format!("f{}", MAX_FIELDS + 9)), Some("notepad.exe"));
    }
}
