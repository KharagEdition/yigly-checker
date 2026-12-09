const KEYS: [&str; 3] = ["YIGLY_API_BASE_URL", "YIGLY_SIGNIN_URL", "YIGLY_DEV_SIGNIN"];

fn main() {
    let release = std::env::var("PROFILE").as_deref() == Ok("release");
    if release {
        // Release builds never take Desktop/.env (dev sign-in, a local http API). An endpoint set in
        // the build environment must be https; config.rs also refuses local hosts at run time.
        if std::path::Path::new("../.env").exists() {
            println!("cargo:warning=Desktop/.env is ignored in release builds");
        }
        if std::env::var("YIGLY_DEV_SIGNIN").is_ok_and(|v| !v.trim().is_empty()) {
            panic!("YIGLY_DEV_SIGNIN must not be set for a release build");
        }
        for key in ["YIGLY_API_BASE_URL", "YIGLY_SIGNIN_URL"] {
            if let Ok(v) = std::env::var(key) {
                if !v.trim().is_empty() && !v.trim().starts_with("https://") {
                    panic!("{key} must be an https:// URL for a release build");
                }
            }
        }
    } else if let Ok(env) = std::fs::read_to_string("../.env") {
        // Bake the API and sign-in URLs from Desktop/.env (if present) into debug builds as defaults.
        for line in env.lines() {
            let line = line.trim();
            if line.starts_with('#') {
                continue;
            }
            if let Some((key, value)) = line.split_once('=') {
                let key = key.trim();
                if key.starts_with("YIGLY_") {
                    println!("cargo:rustc-env={}={}", key, value.trim());
                }
            }
        }
    }
    println!("cargo:rerun-if-changed=../.env");
    for key in KEYS {
        println!("cargo:rerun-if-env-changed={key}");
    }
    tauri_build::build()
}
