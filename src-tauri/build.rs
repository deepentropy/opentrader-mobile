fn main() {
    // What the build is made of (Settings > About): the nightly build sets these; a local build reads git.
    stamp("OPENTRADER_MOBILE_COMMIT", || git(&["rev-parse", "--short", "HEAD"]));
    stamp("OPENTRADER_COMMIT", || git(&["-C", "../opentrader", "rev-parse", "--short", "HEAD"]));
    stamp("OPENTRADER_MOBILE_BUILD_DATE", || None);
    tauri_build::build()
}

/// Passes `name` to the compiler: the environment's value, else `fallback`'s.
fn stamp(name: &str, fallback: impl FnOnce() -> Option<String>) {
    println!("cargo::rerun-if-env-changed={name}");
    if let Some(value) = std::env::var(name).ok().filter(|v| !v.is_empty()).or_else(fallback) {
        println!("cargo::rustc-env={name}={value}");
    }
}

fn git(args: &[&str]) -> Option<String> {
    let out = std::process::Command::new("git").args(args).output().ok()?;
    let text = String::from_utf8(out.stdout).ok()?;
    let text = text.trim();
    (out.status.success() && !text.is_empty()).then(|| text.to_string())
}
