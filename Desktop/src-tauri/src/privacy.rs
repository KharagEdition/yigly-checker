//! Where Yigly never reads text: apps on a fixed deny-list (terminals, password managers, remote
//! desktops, system tools), browser windows on banking or payment pages, windows showing a secret
//! file (`.env`, a private key), and fields whose name says they hold a secret (card number,
//! one-time code, PIN) or a terminal. The OS adapters check these before
//! reading a field, so nothing from such a field is read, kept or sent.

/// Executable names (lower case; a trailing `*` matches any rest). The user cannot switch these on.
pub const DENIED_APPS: &[&str] = &[
    // Terminals and shells: commands, tokens and secrets on screen.
    "windowsterminal.exe",
    "openconsole.exe",
    "conhost.exe",
    "cmd.exe",
    "powershell.exe",
    "powershell_ise.exe",
    "pwsh.exe",
    "wsl.exe",
    "wslhost.exe",
    "bash.exe",
    "mintty.exe",
    "putty.exe",
    "kitty.exe",
    "mobaxterm*",
    "termius.exe",
    "alacritty.exe",
    "wezterm*",
    "tabby.exe",
    "hyper.exe",
    "cmder.exe",
    "conemu*",
    "warp.exe",
    // Password managers and authenticators.
    "keepass*",
    "1password*",
    "bitwarden*",
    "lastpass*",
    "dashlane*",
    "enpass*",
    "roboform*",
    "keeper*",
    "nordpass*",
    "proton pass*",
    "protonpass*",
    "passwordsafe*",
    "pwsafe*",
    "authy*",
    "credentialuibroker.exe",
    "consent.exe",
    "logonui.exe",
    // Remote desktops and virtual machines: another computer's whole screen.
    "mstsc.exe",
    "msrdc.exe",
    "msrdcw.exe",
    "wfica32.exe",
    "cdviewer.exe",
    "teamviewer*",
    "anydesk*",
    "vmconnect.exe",
    "vmware*",
    "virtualbox*",
    "virtualboxvm.exe",
    // System tools.
    "regedit.exe",
    "mmc.exe",
];

/// macOS bundle ids (lower case; a trailing `*` matches any rest), the same kinds of app as
/// [DENIED_APPS]. Kept apart from the Windows names (a bundle id never ends in `.exe`), and both
/// tables are checked on every OS so their tests run everywhere.
pub const DENIED_BUNDLES: &[&str] = &[
    // Terminals and shells.
    "com.apple.terminal",
    "com.googlecode.iterm2",
    "dev.warp.warp*",
    "net.kovidgoyal.kitty",
    "org.alacritty",
    "io.alacritty",
    "com.mitchellh.ghostty",
    "com.github.wez.wezterm",
    "co.zeit.hyper",
    "org.tabby",
    "com.termius-dmg.mac",
    "com.panic.prompt*",
    // Password managers, authenticators and the system's own secret prompts.
    "com.1password.*",
    "com.agilebits.onepassword*",
    "com.bitwarden.desktop",
    "org.keepassxc.keepassxc",
    "com.keepassium.*",
    "com.lastpass.*",
    "com.dashlane.*",
    "in.sinew.enpass*",
    "com.nordsec.nordpass*",
    "me.proton.pass*",
    "com.authy.*",
    "com.apple.keychainaccess",
    "com.apple.passwords",
    "com.apple.securityagent",
    "com.apple.loginwindow",
    "com.apple.systempreferences",
    "com.apple.settings*",
    // Remote desktops, screen sharing and virtual machines.
    "com.microsoft.rdc*",
    "com.apple.screensharing",
    "com.teamviewer.*",
    "com.anydesk.*",
    "com.vmware.fusion",
    "com.parallels.*",
    "org.virtualbox.*",
    "com.utmapp.utm",
    "com.citrix.receiver*",
    "com.jumpdesktop.*",
];

/// Browsers, whose window title is checked with [is_sensitive_title].
pub const BROWSERS: &[&str] =
    &["chrome.exe", "msedge.exe", "firefox.exe", "brave.exe", "opera.exe", "vivaldi.exe", "arc.exe", "iexplore.exe", "chromium.exe", "waterfox.exe", "librewolf.exe"];

/// macOS browsers by bundle id (lower case; a trailing `*` matches any rest).
pub const BROWSER_BUNDLES: &[&str] = &[
    "com.apple.safari",
    "com.apple.safaritechnologypreview",
    "com.google.chrome*",
    "org.chromium.chromium",
    "com.microsoft.edgemac*",
    "org.mozilla.firefox*",
    "com.brave.browser*",
    "company.thebrowser.browser",
    "com.operasoftware.opera*",
    "com.vivaldi.vivaldi",
    "app.zen-browser.zen",
    "org.mozilla.librewolf",
];

/// Words in a browser window title that mean a bank or payment page.
const SENSITIVE_TITLE_WORDS: &[&str] = &["bank", "banking", "netbank", "onlinebanking", "paypal", "payment", "payments", "checkout", "wallet", "brokerage"];

/// Parts of a field's name or id that mean it holds a secret. Short ones must be a whole word.
const SECRET_FIELD_WORDS: &[&str] = &["terminal", "otp", "totp", "pin", "cvv", "cvc", "csc", "ssn", "iban", "pwd", "passwd", "2fa", "mfa", "tan"];
const SECRET_FIELD_PARTS: &[&str] = &[
    "password",
    "passwort",
    "passcode",
    "passphrase",
    "cardnumber",
    "creditcard",
    "ccnumber",
    "ccnum",
    "cardnum",
    "securitycode",
    "verificationcode",
    "onetime",
    "authcode",
    "accountnumber",
    "routingnumber",
    "sortcode",
    "socialsecurity",
    "apikey",
    "privatekey",
    "secretkey",
    "seedphrase",
    "recoveryphrase",
];

fn matches_pattern(id: &str, pattern: &str) -> bool {
    match pattern.strip_suffix('*') {
        Some(prefix) => id.starts_with(prefix),
        None => id == pattern,
    }
}

/// Whether Yigly must never read fields in this app.
pub fn is_denied_app(id: &str) -> bool {
    let id = id.trim().to_lowercase();
    DENIED_APPS.iter().chain(DENIED_BUNDLES).any(|p| matches_pattern(&id, p))
}

pub fn is_browser(id: &str) -> bool {
    let id = id.trim().to_lowercase();
    BROWSERS.iter().any(|b| *b == id) || BROWSER_BUNDLES.iter().any(|p| matches_pattern(&id, p))
}

/// Lower-case words of `s`; with `camel`, also split where a lower-case letter meets an
/// upper-case one (`cardNumber` → `card`, `number`).
fn words(s: &str, camel: bool) -> Vec<String> {
    let mut out = vec![];
    let mut cur = String::new();
    let mut prev_lower = false;
    for c in s.chars() {
        if c.is_alphanumeric() {
            if camel && c.is_uppercase() && prev_lower && !cur.is_empty() {
                out.push(std::mem::take(&mut cur));
            }
            prev_lower = c.is_lowercase() || c.is_ascii_digit();
            cur.extend(c.to_lowercase());
        } else {
            prev_lower = false;
            if !cur.is_empty() {
                out.push(std::mem::take(&mut cur));
            }
        }
    }
    if !cur.is_empty() {
        out.push(cur);
    }
    out
}

/// Whether a browser window title names a bank or payment page.
pub fn is_sensitive_title(title: &str) -> bool {
    words(title, false).iter().any(|w| SENSITIVE_TITLE_WORDS.contains(&w.as_str()))
}

/// File names that hold secrets, as an editor shows them in its window title.
const SECRET_FILE_NAMES: &[&str] = &["id_rsa", "id_dsa", "id_ecdsa", "id_ed25519", ".npmrc", ".netrc", ".pgpass", ".git-credentials", "credentials.json", "kubeconfig"];
const SECRET_FILE_EXTENSIONS: &[&str] = &[".env", ".pem", ".key", ".pfx", ".p12", ".kdbx", ".ppk"];

/// Whether a window title shows a secret file (`.env`, `prod.env`, `.env.local`, `id_rsa`, `x.pem`).
pub fn is_secret_file_title(title: &str) -> bool {
    title
        .split(|c: char| !(c.is_alphanumeric() || matches!(c, '.' | '_' | '-')))
        .map(str::to_lowercase)
        .any(|t| SECRET_FILE_NAMES.contains(&t.as_str()) || t.starts_with(".env.") || SECRET_FILE_EXTENSIONS.iter().any(|e| t.ends_with(e)))
}

/// Whether the window of app `id` with this title must not be read: a bank or payment page in a
/// browser, or a secret file in any app.
pub fn is_sensitive_window(id: &str, title: &str) -> bool {
    (is_browser(id) && is_sensitive_title(title)) || is_secret_file_title(title)
}

/// Whether a field's accessible name or id says it holds a secret.
pub fn is_sensitive_field(name: &str, automation_id: &str) -> bool {
    [name, automation_id].iter().any(|s| {
        let w = words(s, true);
        let joined: String = w.concat();
        w.iter().any(|x| SECRET_FIELD_WORDS.contains(&x.as_str())) || SECRET_FIELD_PARTS.iter().any(|p| joined.contains(p))
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn terminals_password_managers_and_remote_desktops_are_denied() {
        for id in ["WindowsTerminal.exe", "pwsh.exe", "cmd.exe", "KeePassXC.exe", "1Password.exe", "Bitwarden.exe", "mstsc.exe", "vmware-vmx.exe"] {
            assert!(is_denied_app(id), "{id}");
        }
        for id in ["winword.exe", "notepad.exe", "slack.exe", "chrome.exe", "code.exe", ""] {
            assert!(!is_denied_app(id), "{id}");
        }
    }

    #[test]
    fn mac_terminals_password_managers_and_remote_desktops_are_denied() {
        for id in [
            "com.apple.Terminal",
            "com.googlecode.iterm2",
            "dev.warp.Warp-Stable",
            "com.mitchellh.ghostty",
            "com.1password.1password",
            "com.bitwarden.desktop",
            "org.keepassxc.keepassxc",
            "com.apple.keychainaccess",
            "com.apple.Passwords",
            "com.apple.SecurityAgent",
            "com.apple.systempreferences",
            "com.microsoft.rdc.macos",
            "com.apple.ScreenSharing",
            "com.vmware.fusion",
            "com.parallels.desktop.console",
        ] {
            assert!(is_denied_app(id), "{id}");
        }
        for id in ["com.apple.TextEdit", "com.apple.Notes", "com.apple.mail", "com.tinyspeck.slackmacgap", "com.google.Chrome", "com.apple.Safari", "com.microsoft.VSCode"] {
            assert!(!is_denied_app(id), "{id}");
        }
    }

    #[test]
    fn mac_browsers_are_known_by_bundle_id() {
        for id in ["com.apple.Safari", "com.google.Chrome", "com.google.Chrome.canary", "com.microsoft.edgemac", "org.mozilla.firefox", "com.brave.Browser", "company.thebrowser.Browser"] {
            assert!(is_browser(id), "{id}");
        }
        for id in ["com.apple.TextEdit", "com.google.drivefs", "com.apple.safari.extension"] {
            assert!(!is_browser(id), "{id}");
        }
        assert!(is_sensitive_window("com.apple.Safari", "Online Banking – Example Bank"));
        assert!(!is_sensitive_window("com.apple.Notes", "Online Banking notes"));
    }

    #[test]
    fn bank_and_payment_pages_in_a_browser_are_sensitive() {
        assert!(is_browser("Chrome.exe"));
        assert!(!is_browser("winword.exe"));
        assert!(is_sensitive_title("Online Banking | Example Bank - Google Chrome"));
        assert!(is_sensitive_title("Checkout - Shop - Microsoft Edge"));
        assert!(is_sensitive_title("PayPal: Send money"));
        assert!(!is_sensitive_title("Inbox (3) - Gmail - Google Chrome"));
        assert!(!is_sensitive_title("Bankruptcy law notes - Google Docs"));
    }

    #[test]
    fn secret_files_in_an_editor_are_sensitive() {
        for t in [".env - yigly - Visual Studio Code", "● prod.env - api", ".env.local - Notepad++", "id_rsa - Notepad", "server.pem — Sublime Text"] {
            assert!(is_secret_file_title(t), "{t}");
            assert!(is_sensitive_window("code.exe", t), "{t}");
        }
        for t in ["notes.txt - Notepad", "environment.md - Visual Studio Code", "Document1 - Word", "keyboard layout - Settings"] {
            assert!(!is_secret_file_title(t), "{t}");
        }
        assert!(is_sensitive_window("chrome.exe", "Online Banking - Google Chrome"));
        assert!(!is_sensitive_window("winword.exe", "Online Banking notes - Word"));
    }

    #[test]
    fn secret_fields_are_recognised_by_name_or_id() {
        for (name, id) in [
            ("Card number", ""),
            ("", "cc-number"),
            ("", "cardNumber"),
            ("One-time code", ""),
            ("Enter OTP", ""),
            ("PIN", ""),
            ("Security code (CVV)", ""),
            ("IBAN", ""),
            ("", "new_password_confirm"),
            ("API key", ""),
            ("Terminal 1, bash", ""),
        ] {
            assert!(is_sensitive_field(name, id), "{name:?} {id:?}");
        }
        for (name, id) in [("Message", "compose"), ("Pinned notes", ""), ("Spinner", "spin"), ("Footprint", ""), ("Subject", "subject"), ("", "")] {
            assert!(!is_sensitive_field(name, id), "{name:?} {id:?}");
        }
    }
}
