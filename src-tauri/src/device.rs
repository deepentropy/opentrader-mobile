/*
 * What the core needs from the phone before it connects: a folder for its files, the system's certificates and the
 * address its logos are served under. And what this build is made of, for the About lines.
 */
use tauri::{AppHandle, Manager as _};

/// Once, at start, before the data side starts.
pub fn prepare(app: &AppHandle) {
    let Ok(cache) = app.path().app_cache_dir() else { return };
    let _ = std::fs::create_dir_all(&cache);
    // The app's own cache folder: the core's default is the user's cache folder, which a phone does not have (and on
    // a computer is the desktop app's).
    std::env::set_var("OPENTRADER_CACHE_DIR", cache.join("market-data"));
    #[cfg(target_os = "android")]
    {
        trust_system_certificates(&cache);
        // Android serves a custom scheme as `http://<scheme>.localhost`.
        opentrader_core::data::market_rest::set_icon_proxy_base("http://ticker-icon.localhost/".into());
    }
}

/// Android keeps its certificate authorities one per file, named in a way the app's own OpenSSL does not look up:
/// they are written as one file, which OpenSSL reads (`SSL_CERT_FILE`). Without it no server is trusted.
#[cfg(target_os = "android")]
fn trust_system_certificates(cache: &std::path::Path) {
    // Since Android 14 the system's set is the first folder (updated apart from the system); before, the second.
    const FOLDERS: [&str; 2] = ["/apex/com.android.conscrypt/cacerts", "/system/etc/security/cacerts"];
    const BEGIN: &str = "-----BEGIN CERTIFICATE-----";
    const END: &str = "-----END CERTIFICATE-----";
    let mut bundle = String::new();
    for folder in FOLDERS {
        let Ok(files) = std::fs::read_dir(folder) else { continue };
        for file in files.flatten() {
            let Ok(text) = std::fs::read_to_string(file.path()) else { continue };
            // A file holds the certificate, then its description as text.
            if let (Some(from), Some(to)) = (text.find(BEGIN), text.find(END)) {
                if from < to {
                    bundle.push_str(&text[from..to + END.len()]);
                    bundle.push('\n');
                }
            }
        }
        if !bundle.is_empty() {
            break;
        }
    }
    if bundle.is_empty() {
        eprintln!("[device] no system certificates found: connections will fail");
        return;
    }
    let file = cache.join("system-certificates.pem");
    match std::fs::write(&file, bundle) {
        Ok(()) => std::env::set_var("SSL_CERT_FILE", &file),
        Err(e) => eprintln!("[device] certificates not written: {e}"),
    }
}

/// What this build is made of.
#[derive(Clone, serde::Serialize, specta::Type)]
#[serde(rename_all = "camelCase")]
pub struct BuildInfo {
    /// The app's version.
    pub version: String,
    /// The commit of this repository the build was made from (short), when known.
    pub commit: Option<String>,
    /// The commit of the desktop app's code in the build (short), when known.
    pub opentrader_commit: Option<String>,
    /// The day of the build, `YYYY-MM-DD` (UTC).
    pub date: Option<String>,
}

#[tauri::command]
#[specta::specta]
pub fn app_build_info(app: AppHandle) -> BuildInfo {
    let known = |v: Option<&'static str>| v.filter(|s| !s.is_empty()).map(str::to_string);
    BuildInfo {
        version: app.package_info().version.to_string(),
        commit: known(option_env!("OPENTRADER_MOBILE_COMMIT")),
        opentrader_commit: known(option_env!("OPENTRADER_COMMIT")),
        date: known(option_env!("OPENTRADER_MOBILE_BUILD_DATE")),
    }
}
