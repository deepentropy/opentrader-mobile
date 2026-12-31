/*
 * OpenTrader for Android.
 *
 * The data side is the desktop app's (`opentrader-core`, from the `opentrader` submodule), and the commands below
 * keep the desktop's names and signatures: the frontend reuses the desktop's data modules (datafeed, watchlists,
 * account sync), which call them through the generated bindings (`src/bindings.gen.ts`). A command the phone has no
 * use for is not listed; the frontend's own stand-ins cover the few the shared modules still name (`src/bindings.ts`).
 */
mod commands;
mod community;
mod device;
mod service;

use opentrader_core::data::provider;
use opentrader_core::data::types;
use opentrader_core::host::{Host, HostRef};
use std::sync::Arc;
use tauri::{Emitter, Manager};
use tauri_specta::{collect_commands, collect_events, Builder};

/// The commands and events of the app. Shared by `run()` and the bindings export, so the generated file always
/// matches what the app answers.
fn specta_builder() -> Builder<tauri::Wry> {
    Builder::<tauri::Wry>::new()
        .commands(collect_commands![
            community::community_token_get,
            community::community_token_set,
            commands::get_daily_history,
            commands::get_minute_history,
            commands::get_second_history,
            commands::get_second_history_tail,
            commands::get_aggregates_before,
            commands::get_daily_history_before,
            commands::get_ticks,
            commands::clear_cache,
            commands::set_chart_subscription,
            commands::set_watchlist_subscription,
            commands::watch_ticks,
            commands::get_ticker_info,
            commands::get_symbol_session,
            commands::get_ticker_snapshot,
            commands::search_tickers,
            commands::search_economic,
            commands::economic_sources,
            commands::economic_countries,
            commands::get_dividends,
            commands::get_splits,
            commands::get_latest_news,
            commands::get_fundamentals,
            commands::get_data_provider,
            commands::get_provider_capabilities,
            commands::server_clock,
            commands::local_series_list,
            commands::local_series_save,
            commands::local_series_read,
            commands::local_series_delete,
            commands::local_series_rename,
            device::app_build_info,
            service::service_status,
        ])
        .events(collect_events![
            types::ChartAggregate,
            types::TradeTick,
            types::SecondAggregate,
            types::ChartTrade,
            types::MarketTier,
            types::LiveTicks,
            types::ChartQuote,
            provider::capabilities::ProviderCapabilities,
            commands::ServerClockChanged,
            service::ServiceStatus,
        ])
}

/// The core's events go to the page.
struct MobileHost(tauri::AppHandle);

impl Host for MobileHost {
    fn emit_value(&self, name: &'static str, payload: serde_json::Value) {
        if let Err(e) = self.0.emit(name, payload) {
            eprintln!("[host] emit {name} failed: {e}");
        }
    }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let builder = specta_builder();
    opentrader_core::data::gateway::set_client_name("OpenTrader-Android");
    let provider = provider::build();
    let provider_icon = provider.clone();

    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_store::Builder::new().build())
        // `ticker-icon`: the page asks for a logo by its address without the token; the token is added here.
        .register_asynchronous_uri_scheme_protocol("ticker-icon", move |_ctx, request, responder| {
            let encoded = request.uri().path().trim_start_matches('/').to_string();
            let provider = provider_icon.clone();
            tauri::async_runtime::spawn(async move {
                responder.respond(icon_response(provider.icon(&encoded).await));
            });
        })
        .invoke_handler(builder.invoke_handler())
        .setup(move |app| {
            builder.mount_events(app);
            // Where the core keeps its files and finds the system's certificates, before anything connects.
            device::prepare(app.handle());
            opentrader_core::rt::set_handle(tauri::async_runtime::handle().inner().clone());
            let host: HostRef = Arc::new(MobileHost(app.handle().clone()));
            let token_file = app.path().app_local_data_dir()?.join("gateway-install.json");
            app.manage(opentrader_core::start(&host, &provider, token_file));
            app.manage(provider);
            commands::init_server_clock(app.handle());
            service::init(app.handle());
            Ok(())
        })
        .build(tauri::generate_context!())
        .expect("error while running the app")
        .run(|_app, event| {
            // The plugins had this event first: the saved state is on disk.
            if let tauri::RunEvent::Exit = event {
                leave();
            }
        });
}

/// Ends the process at once. The shell's own end (`exit`) destroys the C++ libraries' globals while the WebView's
/// threads still use them, and Android reported a crash at some closings ("pthread_mutex_lock called on a destroyed
/// mutex").
#[cfg(target_os = "android")]
fn leave() {
    extern "C" {
        fn _exit(code: i32) -> !;
    }
    // SAFETY: ends the process without running anything else of it.
    unsafe { _exit(0) }
}
#[cfg(not(target_os = "android"))]
fn leave() {}

/// The `ticker-icon` answer: the logo with its content type, or the error as text.
fn icon_response<E: std::fmt::Display>(answer: Result<(Vec<u8>, String), E>) -> tauri::http::Response<Vec<u8>> {
    use tauri::http::{header::CONTENT_TYPE, HeaderValue, Response, StatusCode};
    let text = HeaderValue::from_static("text/plain");
    let (status, body, content_type) = match answer {
        Ok((bytes, ct)) => match HeaderValue::from_str(&ct) {
            Ok(ct) => (StatusCode::OK, bytes, ct),
            Err(_) => (StatusCode::BAD_GATEWAY, format!("icon: unreadable content type {ct:?}").into_bytes(), text),
        },
        Err(e) => (StatusCode::BAD_GATEWAY, e.to_string().into_bytes(), text),
    };
    let mut response = Response::new(body);
    *response.status_mut() = status;
    response.headers_mut().insert(CONTENT_TYPE, content_type);
    response
}

#[cfg(test)]
mod tests {
    use super::specta_builder;

    /// Writes `src/bindings.gen.ts` from the command set: `cargo test export_bindings`.
    #[test]
    fn export_bindings() {
        specta_builder().export(specta_typescript::Typescript::default(), "../src/bindings.gen.ts").expect("export bindings");
    }

    /// The core's event names are the ones the generated bindings listen to.
    #[test]
    fn event_names_match_bindings() {
        fn same<E: opentrader_core::host::Event + tauri_specta::Event>() {
            assert_eq!(<E as opentrader_core::host::Event>::NAME, <E as tauri_specta::Event>::NAME);
        }
        same::<super::types::ChartAggregate>();
        same::<super::types::SecondAggregate>();
        same::<super::types::ChartTrade>();
        same::<super::types::TradeTick>();
        same::<super::types::MarketTier>();
        same::<super::types::LiveTicks>();
        same::<super::types::ChartQuote>();
        same::<super::provider::capabilities::ProviderCapabilities>();
    }
}
