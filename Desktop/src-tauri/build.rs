fn main() {
    // Bake the API and sign-in URLs from Desktop/.env (if present) into the binary as defaults.
    if let Ok(env) = std::fs::read_to_string("../.env") {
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
    tauri_build::build()
}
