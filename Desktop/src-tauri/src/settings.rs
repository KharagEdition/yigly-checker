//! User settings, kept as JSON in the app's config folder. Tokens are not here (see auth.rs).

use std::path::{Path, PathBuf};
use std::sync::Mutex;

use serde::{Deserialize, Serialize};

/// Apps listed in Settings → Apps (most recent first).
const MAX_SEEN_APPS: usize = 30;

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct SeenApp {
    pub id: String,
    pub title: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct UserInfo {
    pub uid: String,
    pub email: String,
    pub name: String,
}

/// Where the pill sits after the user dragged it: against the left or right edge of the screen,
/// `y` of the way down (0 = top, 1 = bottom), like Grammarly's side button.
#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct PillDock {
    pub right: bool,
    pub y: f64,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase", default)]
pub struct Settings {
    /// Off: Yigly is paused everywhere (tray → Pause).
    pub enabled: bool,
    /// Check (send the field's text) 5 s after typing stops; off: only when the pill is
    /// clicked. Off until the user turns it on.
    pub auto_check: bool,
    /// Executable names where Yigly stays hidden.
    pub disabled_apps: Vec<String>,
    pub seen_apps: Vec<SeenApp>,
    pub user: Option<UserInfo>,
    /// Random id sent with feedback (same idea as the web's anonId).
    pub anon_id: String,
    /// None: the pill follows the text field. Set once the user drags it to a screen edge.
    pub pill_dock: Option<PillDock>,
    /// Selection assist: the popup also closes on a click outside it and the selection (off: only
    /// ✕ and Escape close it). Missing in files from before selection assist: off.
    #[serde(default)]
    pub close_selection_popup_on_outside_click: bool,
    /// The app's language: "auto" (the Windows display language), "en" or "bo" (ui_language.rs).
    /// Missing in older files: "auto".
    pub ui_language: String,
    /// Settings format. Below 1: written before auto-check became opt-in, so it is turned off once.
    /// A file without it is from before versions: 0, not the new default.
    #[serde(default)]
    pub version: u32,
}

/// The current [Settings::version].
const VERSION: u32 = 1;

impl Default for Settings {
    fn default() -> Self {
        Settings {
            enabled: true,
            auto_check: false,
            disabled_apps: vec![],
            seen_apps: vec![],
            user: None,
            anon_id: uuid::Uuid::new_v4().to_string(),
            pill_dock: None,
            close_selection_popup_on_outside_click: false,
            ui_language: "auto".into(),
            version: VERSION,
        }
    }
}

impl Settings {
    /// Apps on the privacy deny-list are never enabled.
    pub fn is_app_enabled(&self, id: &str) -> bool {
        self.enabled && !crate::privacy::is_denied_app(id) && !self.disabled_apps.iter().any(|a| a.eq_ignore_ascii_case(id))
    }

    pub fn set_app_enabled(&mut self, id: &str, on: bool) {
        self.disabled_apps.retain(|a| !a.eq_ignore_ascii_case(id));
        if !on {
            self.disabled_apps.push(id.to_lowercase());
        }
    }

    /// Remembers an app for the list in Settings. True when the list changed.
    pub fn note_app(&mut self, id: &str, title: &str) -> bool {
        if id.is_empty() {
            return false;
        }
        if self.seen_apps.first().is_some_and(|a| a.id == id) {
            return false;
        }
        self.seen_apps.retain(|a| a.id != id);
        self.seen_apps.insert(0, SeenApp { id: id.into(), title: title.chars().take(80).collect() });
        self.seen_apps.truncate(MAX_SEEN_APPS);
        true
    }

    pub fn load(path: &PathBuf) -> Settings {
        let mut s: Settings = std::fs::read_to_string(path).ok().and_then(|s| serde_json::from_str(&s).ok()).unwrap_or_default();
        if s.version < VERSION {
            // Checking while typing sends text without a click: earlier builds had it on by default.
            s.auto_check = false;
            s.version = VERSION;
        }
        s
    }

    /// Writes the file atomically: a temporary file next to it, then a rename over it, so a crash
    /// or a second write mid-way never leaves a cut-off file (which loads as the defaults and
    /// would reset the privacy choices: switched-off apps, check while typing).
    pub fn save(&self, path: &Path) {
        if let Err(e) = self.try_save(path) {
            log::warn!("could not save settings: {e}");
        }
    }

    fn try_save(&self, path: &Path) -> std::io::Result<()> {
        use std::io::Write;
        if let Some(dir) = path.parent() {
            std::fs::create_dir_all(dir)?;
        }
        let json = serde_json::to_string_pretty(self).map_err(std::io::Error::other)?;
        let tmp = path.with_extension("json.tmp");
        {
            let mut f = std::fs::File::create(&tmp)?;
            f.write_all(json.as_bytes())?;
            f.sync_all()?;
        }
        // Replaces the old file in one step (MoveFileEx with REPLACE_EXISTING on Windows).
        std::fs::rename(&tmp, path).inspect_err(|_| {
            let _ = std::fs::remove_file(&tmp);
        })
    }
}

/// Changes the settings and saves them under one lock: the file always gets the latest version.
/// (Copying them, unlocking and then saving let two changes race, and the older copy could be
/// written last, losing the newer change.) Returns the settings as saved.
pub fn update(settings: &Mutex<Settings>, path: &Path, change: impl FnOnce(&mut Settings)) -> Settings {
    let mut s = settings.lock().unwrap();
    change(&mut s);
    s.save(path);
    s.clone()
}

/// Whether the tray's "Pause Yigly" item shows a check mark.
pub fn paused(s: &Settings) -> bool {
    !s.enabled
}

/// Who is signed in, as the menu bar shows it: the account's name, else its email.
pub fn user_label(s: &Settings) -> Option<String> {
    s.user.as_ref().map(|u| if u.name.trim().is_empty() { u.email.clone() } else { u.name.clone() })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_menu_bar_names_the_user_by_name_else_email() {
        let mut s = Settings::default();
        assert_eq!(user_label(&s), None);
        s.user = Some(UserInfo { uid: "u".into(), email: "pema@example.com".into(), name: "Pema".into() });
        assert_eq!(user_label(&s).as_deref(), Some("Pema"));
        s.user = Some(UserInfo { uid: "u".into(), email: "pema@example.com".into(), name: " ".into() });
        assert_eq!(user_label(&s).as_deref(), Some("pema@example.com"));
    }

    #[test]
    fn per_app_switch() {
        let mut s = Settings::default();
        assert!(s.is_app_enabled("slack.exe"));
        s.set_app_enabled("Slack.exe", false);
        assert!(!s.is_app_enabled("slack.exe"));
        s.set_app_enabled("slack.exe", true);
        assert!(s.is_app_enabled("slack.exe"));
        s.enabled = false;
        assert!(!s.is_app_enabled("notepad.exe"));
    }

    #[test]
    fn nothing_is_sent_while_typing_until_the_user_opts_in() {
        assert!(!Settings::default().auto_check);
    }

    #[test]
    fn default_denylist_blocks_terminals_and_password_managers() {
        let mut s = Settings::default();
        assert!(!s.is_app_enabled("windowsterminal.exe"));
        assert!(!s.is_app_enabled("KeePassXC.exe"));
        s.set_app_enabled("windowsterminal.exe", true);
        assert!(!s.is_app_enabled("windowsterminal.exe"));
    }

    #[test]
    fn seen_apps_most_recent_first() {
        let mut s = Settings::default();
        assert!(s.note_app("a.exe", "A"));
        assert!(s.note_app("b.exe", "B"));
        assert!(!s.note_app("b.exe", "B"));
        assert!(s.note_app("a.exe", "A"));
        assert_eq!(s.seen_apps.iter().map(|a| a.id.as_str()).collect::<Vec<_>>(), vec!["a.exe", "b.exe"]);
    }

    fn temp_path() -> (PathBuf, PathBuf) {
        let dir = std::env::temp_dir().join(format!("yigly-test-{}", uuid::Uuid::new_v4()));
        let path = dir.join("settings.json");
        (dir, path)
    }

    #[test]
    fn saving_replaces_the_file_whole_and_leaves_no_temporary_file() {
        let (dir, path) = temp_path();
        let mut s = Settings::default();
        s.disabled_apps = (0..200).map(|n| format!("app{n}.exe")).collect();
        s.save(&path);
        // A shorter version replaces a longer one completely (no tail of the old file left).
        let short = Settings::default();
        short.save(&path);
        assert_eq!(Settings::load(&path), short);
        assert!(!path.with_extension("json.tmp").exists());
        let _ = std::fs::remove_dir_all(dir);
    }

    #[test]
    fn concurrent_changes_are_all_saved() {
        // DSK-A-10: changes from several threads (Settings window, tray, the poll noting an app)
        // must never be overwritten by an older copy.
        let (dir, path) = temp_path();
        let store = std::sync::Arc::new(Mutex::new(Settings::default()));
        let threads: Vec<_> = (0..8)
            .map(|n| {
                let (store, path) = (store.clone(), path.clone());
                std::thread::spawn(move || {
                    for k in 0..10 {
                        update(&store, &path, |s| s.set_app_enabled(&format!("app{n}-{k}.exe"), false));
                    }
                })
            })
            .collect();
        for t in threads {
            t.join().unwrap();
        }
        let saved = Settings::load(&path);
        assert_eq!(saved.disabled_apps.len(), 80, "every switched-off app is in the file");
        assert_eq!(saved, *store.lock().unwrap());
        let _ = std::fs::remove_dir_all(dir);
    }

    #[test]
    fn the_tray_check_mark_follows_the_setting() {
        // DSK-A-11: "Show the Yigly pill" off in Settings is "Pause Yigly" ticked in the tray.
        let mut s = Settings::default();
        assert!(!paused(&s));
        s.enabled = false;
        assert!(paused(&s));
    }

    #[test]
    fn the_selection_popup_closes_on_an_outside_click_only_when_asked() {
        let (dir, path) = temp_path();
        std::fs::create_dir_all(&dir).unwrap();
        assert!(!Settings::default().close_selection_popup_on_outside_click, "off by default");
        // A file from before selection assist has no such field: off, and everything else kept.
        std::fs::write(&path, r#"{"autoCheck":true,"disabledApps":["word.exe"],"version":1}"#).unwrap();
        let old = Settings::load(&path);
        assert!(!old.close_selection_popup_on_outside_click);
        assert!(old.auto_check && old.disabled_apps == vec!["word.exe"]);
        // Present: read, and written back under the name the windows use.
        std::fs::write(&path, r#"{"closeSelectionPopupOnOutsideClick":true,"version":1}"#).unwrap();
        let on = Settings::load(&path);
        assert!(on.close_selection_popup_on_outside_click);
        let json = serde_json::to_value(&on).unwrap();
        assert_eq!(json["closeSelectionPopupOnOutsideClick"], true);
        on.save(&path);
        assert_eq!(Settings::load(&path), on);
        // A wrong type does not lose the other settings' file silently: it loads as defaults, as
        // any unreadable file does (and the field is off).
        std::fs::write(&path, r#"{"closeSelectionPopupOnOutsideClick":"yes"}"#).unwrap();
        assert!(!Settings::load(&path).close_selection_popup_on_outside_click);
        let _ = std::fs::remove_dir_all(dir);
    }

    #[test]
    fn round_trips_and_tolerates_missing_fields() {
        let dir = std::env::temp_dir().join(format!("yigly-test-{}", uuid::Uuid::new_v4()));
        let path = dir.join("settings.json");
        let mut s = Settings::default();
        s.set_app_enabled("word.exe", false);
        s.save(&path);
        assert_eq!(Settings::load(&path), s);
        std::fs::write(&path, r#"{"autoCheck":true,"version":1}"#).unwrap();
        let partial = Settings::load(&path);
        assert!(partial.auto_check);
        // A file from before auto-check was opt-in: it is turned off once.
        std::fs::write(&path, r#"{"autoCheck":true,"disabledApps":["word.exe"]}"#).unwrap();
        let old = Settings::load(&path);
        assert!(!old.auto_check && old.version == VERSION && old.disabled_apps == vec!["word.exe"]);
        assert!(partial.enabled);
        let _ = std::fs::remove_dir_all(dir);
    }

    #[test]
    fn app_language_defaults_to_auto_and_is_kept() {
        let dir = std::env::temp_dir().join(format!("yigly-test-{}", uuid::Uuid::new_v4()));
        let path = dir.join("settings.json");
        std::fs::create_dir_all(&dir).unwrap();
        // A file from before the App language setting: it follows Windows.
        std::fs::write(&path, r#"{"autoCheck":true,"version":1}"#).unwrap();
        assert_eq!(Settings::load(&path).ui_language, "auto");
        let mut s = Settings::load(&path);
        s.ui_language = "bo".into();
        s.save(&path);
        assert_eq!(Settings::load(&path).ui_language, "bo");
        assert!(std::fs::read_to_string(&path).unwrap().contains("\"uiLanguage\": \"bo\""));
        let _ = std::fs::remove_dir_all(dir);
    }
}
