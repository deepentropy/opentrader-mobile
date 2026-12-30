/*
 * Whether the market data server serves this copy, as in the desktop app (its `src-tauri/src/app_update`): it may no
 * longer serve this version, or have disabled this install (a revoked token). The page then says so
 * (src/service.ts) instead of leaving the charts empty.
 */
use opentrader_core::data::{gateway, install_token};
use tauri_specta::Event as _;

#[derive(Clone, PartialEq, serde::Serialize, serde::Deserialize, specta::Type, tauri_specta::Event)]
#[serde(rename_all = "camelCase")]
pub struct ServiceStatus {
    /// The server no longer serves this version: only an update brings the market data back.
    pub update_required: bool,
    /// The code to quote to support when the server disabled this copy.
    pub disabled: Option<String>,
}

#[tauri::command]
#[specta::specta]
pub fn service_status() -> ServiceStatus {
    ServiceStatus { update_required: *gateway::update_required().borrow(), disabled: install_token::disabled().borrow().clone() }
}

/// Tells the page each time the server's answer changes.
pub fn init(app: &tauri::AppHandle) {
    let app = app.clone();
    tauri::async_runtime::spawn(async move {
        let (mut required, mut disabled) = (gateway::update_required(), install_token::disabled());
        // Both live as long as the process: their senders are never dropped.
        while tokio::select! { r = required.changed() => r.is_ok(), r = disabled.changed() => r.is_ok() } {
            let _ = service_status().emit(&app);
        }
    });
}
