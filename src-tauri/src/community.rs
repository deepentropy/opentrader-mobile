/*
 * The account's session token, kept in a file of the app's private folder, which no other app can read. The sign-in
 * itself is the page's (`src/sign-in.ts`).
 */
use std::sync::Mutex;
use tauri::{AppHandle, Manager as _};

/// File of the session token in the app's data folder.
const TOKEN_FILE: &str = "community-session";

/// The token when the file could not be written: the session lasts until the app closes.
static UNSAVED_TOKEN: Mutex<Option<String>> = Mutex::new(None);

fn locked<T>(m: &Mutex<T>) -> std::sync::MutexGuard<'_, T> {
    m.lock().unwrap_or_else(|e| e.into_inner())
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
