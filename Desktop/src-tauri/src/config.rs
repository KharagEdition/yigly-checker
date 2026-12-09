//! Endpoints. Debug builds take them from the environment or Desktop/.env (baked by build.rs).
//! Release builds ignore the environment at run time, never bake .env, never enable dev sign-in,
//! and accept a build-time endpoint only if it is https on a public host.

const DEFAULT_API: &str = "https://yiglychecker-api-db06ea020fe1.herokuapp.com";
const DEFAULT_SIGNIN: &str = "https://yiglychecker.kharagedition.com/desktop-signin";

const RELEASE: bool = !cfg!(debug_assertions);

fn clean(v: &str) -> String {
    v.trim().trim_end_matches('/').to_string()
}

/// Whether a release build may talk to `url`: https, and not a local or private host.
pub fn release_endpoint_ok(url: &str) -> bool {
    let Ok(u) = url::Url::parse(url.trim()) else { return false };
    if u.scheme() != "https" {
        return false;
    }
    match u.host() {
        Some(url::Host::Domain(d)) => {
            let d = d.to_ascii_lowercase();
            d != "localhost" && ![".localhost", ".local", ".test", ".internal", ".lan"].iter().any(|s| d.ends_with(s))
        }
        Some(url::Host::Ipv4(ip)) => {
            let [a, b, ..] = ip.octets();
            // 0.0.0.0/8 and the shared (carrier-grade NAT) 100.64.0.0/10 are not public either.
            !(ip.is_loopback() || ip.is_private() || ip.is_link_local() || a == 0 || (a == 100 && (b & 0xC0) == 64))
        }
        Some(url::Host::Ipv6(ip)) => {
            let first = ip.segments()[0];
            // Unique-local fc00::/7 and link-local fe80::/10.
            !(ip.is_loopback() || ip.is_unspecified() || (first & 0xFE00) == 0xFC00 || (first & 0xFFC0) == 0xFE80)
        }
        None => false,
    }
}

/// The endpoint to use: in debug the run-time value, then the baked one, then the default; in
/// release only a baked value that passes [release_endpoint_ok], else the default.
fn choose(runtime: Option<String>, baked: Option<&str>, default: &str, release: bool) -> String {
    if release {
        return clean(baked.filter(|b| release_endpoint_ok(b)).unwrap_or(default));
    }
    runtime
        .filter(|v| !v.trim().is_empty())
        .or_else(|| baked.map(str::to_string))
        .map(|v| clean(&v))
        .unwrap_or_else(|| clean(default))
}

fn runtime(name: &str) -> Option<String> {
    if RELEASE {
        None
    } else {
        std::env::var(name).ok()
    }
}

pub fn api_base_url() -> String {
    choose(runtime("YIGLY_API_BASE_URL"), option_env!("YIGLY_API_BASE_URL"), DEFAULT_API, RELEASE)
}

pub fn signin_url() -> String {
    choose(runtime("YIGLY_SIGNIN_URL"), option_env!("YIGLY_SIGNIN_URL"), DEFAULT_SIGNIN, RELEASE)
}

/// "Dev sign-in" against a local backend's `/dev/token`. Never in a release build.
pub fn dev_signin() -> bool {
    !RELEASE && choose(runtime("YIGLY_DEV_SIGNIN"), option_env!("YIGLY_DEV_SIGNIN"), "", false) == "1"
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn debug_takes_runtime_then_baked_then_default() {
        assert_eq!(choose(Some("http://127.0.0.1:3000/".into()), Some("https://b.example"), DEFAULT_API, false), "http://127.0.0.1:3000");
        assert_eq!(choose(Some("  ".into()), Some("https://b.example"), DEFAULT_API, false), "https://b.example");
        assert_eq!(choose(None, None, DEFAULT_API, false), DEFAULT_API);
    }

    #[test]
    fn release_ignores_runtime_overrides() {
        assert_eq!(choose(Some("https://evil.example".into()), None, DEFAULT_API, true), DEFAULT_API);
    }

    #[test]
    fn release_refuses_plain_http_and_local_endpoints() {
        for bad in ["http://api.example.com", "https://localhost:3000", "https://127.0.0.1", "https://10.0.0.2", "https://192.168.1.4", "https://dev.test", "https://[::1]", "https://[fd00::1]", "https://[fe80::1]", "https://100.64.0.1", "https://0.1.2.3", "not a url"] {
            assert!(!release_endpoint_ok(bad), "{bad}");
            assert_eq!(choose(None, Some(bad), DEFAULT_API, true), DEFAULT_API, "{bad}");
        }
        assert!(release_endpoint_ok(DEFAULT_API));
        assert!(release_endpoint_ok(DEFAULT_SIGNIN));
        assert_eq!(choose(None, Some("https://staging.example.com/"), DEFAULT_API, true), "https://staging.example.com");
    }
}
