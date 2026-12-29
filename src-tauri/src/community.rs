/*
 * Account sign-in, as in the desktop app (its `src-tauri/src/community.rs`): the app opens the sign-in page in the
 * browser; once signed in, the browser comes back to the app on a loopback address (RFC 8252).
 * `community_auth_listen` opens it on a free port, `community_auth_wait` returns the query the browser brings (the
 * one-time code), which the page trades for a session itself. The page the browser is shown then sends the user
 * back to the app (`RETURN_LINK`, an address the app is registered for).
 *
 * The session token is kept in a file of the app's private folder, which no other app can read.
 */
use std::sync::Mutex;
use std::time::Duration;
use tauri::{AppHandle, Manager as _};
use tokio::io::{AsyncReadExt, AsyncWriteExt};
use tokio::sync::Notify;

/// File of the session token in the app's data folder.
const TOKEN_FILE: &str = "community-session";
/// A sign-in left unfinished in the browser ends after this.
const WAIT: Duration = Duration::from_secs(600);
/// Brings the app back to the front from the browser (the manifest's intent filter).
const RETURN_LINK: &str = "opentrader-mobile://signed-in";

static LISTENER: Mutex<Option<std::net::TcpListener>> = Mutex::new(None);
static CANCEL: Notify = Notify::const_new();
/// The token when the file could not be written: the session lasts until the app closes.
static UNSAVED_TOKEN: Mutex<Option<String>> = Mutex::new(None);

fn locked<T>(m: &Mutex<T>) -> std::sync::MutexGuard<'_, T> {
    m.lock().unwrap_or_else(|e| e.into_inner())
}

/// Opens the loopback address the browser returns to; its port.
#[tauri::command]
#[specta::specta]
pub fn community_auth_listen() -> Result<u16, String> {
    let listener = std::net::TcpListener::bind("127.0.0.1:0").map_err(|e| e.to_string())?;
    listener.set_nonblocking(true).map_err(|e| e.to_string())?;
    let port = listener.local_addr().map_err(|e| e.to_string())?.port();
    *locked(&LISTENER) = Some(listener);
    Ok(port)
}

fn page(ok: bool) -> String {
    let (title, text) = if ok {
        ("Signed in", "You are signed in to OpenTrader. Return to the app to continue.")
    } else {
        ("Sign-in cancelled", "The sign-in did not complete. Return to the app and try again.")
    };
    // The link opens the app; the script follows it at once where the browser allows it without a tap.
    let body = format!(
        "<!doctype html><html><head><meta charset=\"utf-8\"><meta name=\"viewport\" content=\"width=device-width\"><title>{title}</title>\
         <style>body{{font:16px system-ui,sans-serif;background:#131722;color:#d1d4dc;display:flex;align-items:center;justify-content:center;\
         min-height:100vh;margin:0}}main{{max-width:420px;padding:32px;margin:16px;background:#1e222d;border-radius:8px}}\
         h1{{font-size:20px;margin:0 0 12px}}a{{display:inline-block;margin-top:12px;padding:10px 18px;background:#2962ff;color:#fff;\
         border-radius:6px;text-decoration:none}}</style></head><body><main><h1>{title}</h1><p>{text}</p>\
         <a href=\"{RETURN_LINK}\">Return to OpenTrader</a></main><script>location.href=\"{RETURN_LINK}\"</script></body></html>"
    );
    format!("HTTP/1.1 200 OK\r\nContent-Type: text/html; charset=utf-8\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{body}", body.len())
}

/// Waits for the browser on the address `community_auth_listen` opened; the query it brings (`state`, then `code`
/// or `error`).
#[tauri::command]
#[specta::specta]
pub async fn community_auth_wait() -> Result<String, String> {
    let listener = locked(&LISTENER).take().ok_or("no sign-in in progress")?;
    let listener = tokio::net::TcpListener::from_std(listener).map_err(|e| e.to_string())?;
    let receive = async {
        loop {
            let (mut socket, _) = listener.accept().await.map_err(|e| e.to_string())?;
            let mut buf = vec![0u8; 8192];
            let n = match tokio::time::timeout(Duration::from_secs(5), socket.read(&mut buf)).await {
                Ok(Ok(n)) => n,
                _ => continue,
            };
            let head = String::from_utf8_lossy(&buf[..n]);
            let target = head.lines().next().and_then(|l| l.split_whitespace().nth(1)).unwrap_or("");
            if let Some(query) = target.strip_prefix("/community-auth?") {
                let ok = query.split('&').any(|p| p.starts_with("code="));
                let _ = socket.write_all(page(ok).as_bytes()).await;
                let _ = socket.shutdown().await;
                return Ok::<String, String>(query.to_string());
            }
            // The browser's other requests (the tab icon).
            let _ = socket.write_all(b"HTTP/1.1 404 Not Found\r\nContent-Length: 0\r\nConnection: close\r\n\r\n").await;
        }
    };
    tokio::select! {
        r = receive => r,
        _ = tokio::time::sleep(WAIT) => Err("the sign-in took too long".into()),
        _ = CANCEL.notified() => Err("cancelled".into()),
    }
}

/// Ends a sign-in in progress.
#[tauri::command]
#[specta::specta]
pub fn community_auth_cancel() {
    locked(&LISTENER).take();
    CANCEL.notify_waiters();
}

fn token_file(app: &AppHandle) -> Result<std::path::PathBuf, String> {
    Ok(app.path().app_data_dir().map_err(|e| e.to_string())?.join(TOKEN_FILE))
}

/// The saved session token, if any.
#[tauri::command]
#[specta::specta]
pub fn community_token_get(app: AppHandle) -> Option<String> {
    if let Some(token) = locked(&UNSAVED_TOKEN).clone() {
        return Some(token);
    }
    let text = std::fs::read_to_string(token_file(&app).ok()?).ok()?;
    let token = text.trim();
    (!token.is_empty()).then(|| token.to_string())
}

/// Saves the session token (none: signed out). An error: it lasts until the app closes.
#[tauri::command]
#[specta::specta]
pub fn community_token_set(app: AppHandle, token: Option<String>) -> Result<(), String> {
    let file = token_file(&app)?;
    let Some(token) = token else {
        *locked(&UNSAVED_TOKEN) = None;
        return match std::fs::remove_file(&file) {
            Err(e) if e.kind() != std::io::ErrorKind::NotFound => Err(format!("session file: {e}")),
            _ => Ok(()),
        };
    };
    match write_private(&file, &token) {
        Ok(()) => {
            *locked(&UNSAVED_TOKEN) = None;
            Ok(())
        }
        Err(e) => {
            *locked(&UNSAVED_TOKEN) = Some(token);
            Err(format!("session file: {e}"))
        }
    }
}

/// Writes `text` to a file only this app's user may read.
fn write_private(file: &std::path::Path, text: &str) -> std::io::Result<()> {
    if let Some(dir) = file.parent() {
        std::fs::create_dir_all(dir)?;
    }
    let mut options = std::fs::OpenOptions::new();
    options.write(true).create(true).truncate(true);
    #[cfg(unix)]
    {
        use std::os::unix::fs::OpenOptionsExt as _;
        options.mode(0o600);
    }
    use std::io::Write as _;
    options.open(file)?.write_all(text.as_bytes())
}
