//! Build-time defaults (from Desktop/.env via build.rs), overridable by environment variables.

const DEFAULT_API: &str = "https://yiglychecker-api-db06ea020fe1.herokuapp.com";
const DEFAULT_SIGNIN: &str = "https://yiglychecker.kharagedition.com/desktop-signin";

fn setting(name: &str, baked: Option<&'static str>, default: &str) -> String {
    std::env::var(name)
        .ok()
        .filter(|v| !v.trim().is_empty())
        .or_else(|| baked.map(str::to_string))
        .unwrap_or_else(|| default.to_string())
        .trim()
        .trim_end_matches('/')
        .to_string()
}

pub fn api_base_url() -> String {
    setting("YIGLY_API_BASE_URL", option_env!("YIGLY_API_BASE_URL"), DEFAULT_API)
}

pub fn signin_url() -> String {
    setting("YIGLY_SIGNIN_URL", option_env!("YIGLY_SIGNIN_URL"), DEFAULT_SIGNIN)
}

/// "Dev sign-in" against a local backend's `/dev/token`.
pub fn dev_signin() -> bool {
    setting("YIGLY_DEV_SIGNIN", option_env!("YIGLY_DEV_SIGNIN"), "") == "1"
}
