//! The macOS Accessibility permission: Yigly's own permission window (design/mac §2), the
//! system prompt, and the menu bar's "Allow Accessibility access…" row while it is missing.
//! Without the permission the adapter reads nothing (text_access/macos.rs). Other OSes need no
//! permission: the commands answer "allowed" and nothing is shown.

use tauri::AppHandle;

/// The permission window's label.
pub const PERMISSION: &str = "permission";

/// Whether Yigly may read other apps' text fields now.
pub fn trusted() -> bool {
    #[cfg(target_os = "macos")]
    return crate::text_access::accessibility_trusted();
    #[cfg(not(target_os = "macos"))]
    return true;
}

/// System Settings → Privacy & Security → Accessibility.
#[cfg_attr(not(target_os = "macos"), allow(dead_code))]
const SETTINGS_URL: &str = "x-apple.systempreferences:com.apple.preference.security?Privacy_Accessibility";

/// The menu row's words while access is missing: the row, and the grey line under it.
/// The Tibetan is an AI draft that needs a native speaker's review ("Accessibility" stays English:
/// macOS shows that name).
#[cfg_attr(not(target_os = "macos"), allow(dead_code))]
pub fn needs_access_labels(locale: crate::ui_language::Locale) -> [&'static str; 2] {
    match locale {
        crate::ui_language::Locale::En => ["Allow Accessibility access…", "Yigly can’t see the field you type in until you allow it."],
        crate::ui_language::Locale::Bo => ["Accessibility ཆོག་མཆན་སྤྲོད།…", "ཁྱེད་ཀྱིས་ཆོག་མཆན་མ་སྤྲད་བར་ Yigly ཡིས་ཡི་གེའི་སྒྲོམ་མཐོང་མི་ཐུབ།"],
    }
}

/// Shows the permission window (made on first use). macOS only.
pub fn show_window(handle: &AppHandle) {
    #[cfg(target_os = "macos")]
    {
        use tauri::{Manager, WebviewUrl, WebviewWindowBuilder};
        if let Some(w) = handle.get_webview_window(PERMISSION) {
            let _ = w.show();
            let _ = w.set_focus();
            return;
        }
        let made = WebviewWindowBuilder::new(handle, PERMISSION, WebviewUrl::App("index.html".into()))
            .title("Yigly")
            .inner_size(480.0, 560.0)
            .resizable(false)
            .minimizable(false)
            .maximizable(false)
            .center()
            .focused(true)
            .build();
        match made {
            Ok(w) => {
                let _ = w.set_focus();
            }
            Err(e) => log::warn!("permission window: {e}"),
        }
    }
    #[cfg(not(target_os = "macos"))]
    let _ = handle;
}

fn close_window(handle: &AppHandle) {
    use tauri::Manager;
    if let Some(w) = handle.get_webview_window(PERMISSION) {
        let _ = w.close();
    }
}

#[tauri::command]
pub fn accessibility_status() -> bool {
    trusted()
}

/// "Open System Settings": the system's own prompt (once per app), and the Accessibility list.
#[tauri::command]
pub fn open_accessibility_settings(handle: AppHandle) {
    #[cfg(target_os = "macos")]
    {
        use tauri_plugin_opener::OpenerExt;
        if crate::text_access::prompt_accessibility() {
            return;
        }
        if let Err(e) = handle.opener().open_url(SETTINGS_URL, None::<&str>) {
            log::warn!("open System Settings: {e}");
        }
    }
    #[cfg(not(target_os = "macos"))]
    let _ = handle;
}

/// Access was given: on to Settings (to sign in, or to see Yigly is on).
#[tauri::command]
pub fn permission_done(handle: AppHandle) {
    close_window(&handle);
    crate::show_settings(&handle);
}

/// "Later": the window closes; the menu bar keeps the "Allow Accessibility access…" row.
#[tauri::command]
pub fn permission_later(handle: AppHandle) {
    close_window(&handle);
}

/// Keeps the menu bar's "Allow Accessibility access…" rows in step with the permission (it can be
/// given or taken away in System Settings at any time): checked every 2 s.
#[cfg(target_os = "macos")]
pub fn watch(menu: tauri::menu::Menu<tauri::Wry>, rows: Vec<tauri::menu::MenuItemKind<tauri::Wry>>) {
    std::thread::Builder::new()
        .name("accessibility".into())
        .spawn(move || {
            let mut shown = false;
            loop {
                let missing = !trusted();
                if missing != shown {
                    shown = missing;
                    for (i, row) in rows.iter().enumerate() {
                        let _ = if missing { menu.insert(row, i) } else { menu.remove(row) };
                    }
                    if !missing {
                        log::info!("Accessibility access given");
                    }
                }
                std::thread::sleep(std::time::Duration::from_secs(2));
            }
        })
        .map(|_| ())
        .unwrap_or_else(|e| log::warn!("accessibility watch: {e}"));
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::ui_language::Locale;

    #[test]
    fn the_menu_row_says_it_in_both_languages() {
        for l in [Locale::En, Locale::Bo] {
            assert!(needs_access_labels(l).iter().all(|s| !s.trim().is_empty()));
        }
        assert!(needs_access_labels(Locale::Bo).iter().all(|s| s.chars().any(|c| ('\u{0F00}'..='\u{0FFF}').contains(&c))));
    }

    #[test]
    fn the_settings_link_opens_the_accessibility_list() {
        assert!(SETTINGS_URL.starts_with("x-apple.systempreferences:"));
        assert!(SETTINGS_URL.ends_with("Privacy_Accessibility"));
    }
}
