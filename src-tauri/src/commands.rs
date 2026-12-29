/*
 * The data commands, with the desktop app's names, arguments and answers (its `src-tauri/src/commands/`): history,
 * live subscriptions, reference data, events and the imported series. The bodies are the core's; the desktop's data
 * plugins have no part here.
 */
use opentrader_core::commands as core;
use opentrader_core::data::market_rest::economics::EconomicCountry;
use opentrader_core::data::market_stream::Tick;
use opentrader_core::data::provider::capabilities::ProviderCapabilities;
use opentrader_core::data::provider::Provider;
use opentrader_core::data::session::SymbolSession;
use opentrader_core::data::types::{
    Candle, DividendEvent, Fundamentals, NewsItem, Snapshot, SplitEvent, SubscribeMsg, SymbolSearchResult, TickerInfo, Timespan, WsHandle,
};
use opentrader_core::history::{self, History};
use opentrader_core::local_series::{self, LocalSeries};
use tauri::{Manager as _, State};

// ── History ──

/// Daily candles of `symbol` over its last `days` sessions; `adjusted` adjusts them for dividends too.
#[tauri::command]
#[specta::specta]
pub async fn get_daily_history(provider: State<'_, Provider>, symbol: String, days: u32, adjusted: bool) -> Result<History, String> {
    Ok(history::get_daily_history(&provider, symbol, days, adjusted).await?)
}

/// Minute candles of `symbol` over the last `days` trading days, in buckets of `interval_min` minutes.
#[tauri::command]
#[specta::specta]
pub async fn get_minute_history(
    provider: State<'_, Provider>,
    symbol: String,
    days: u32,
    interval_min: u32,
    adjusted: bool,
) -> Result<History, String> {
    Ok(history::get_minute_history(&provider, symbol, days, interval_min, adjusted).await?)
}

/// `mult`-second candles of `symbol` over the trailing `days` days.
#[tauri::command]
#[specta::specta]
pub async fn get_second_history(provider: State<'_, Provider>, symbol: String, mult: u32, days: u32, adjusted: bool) -> Result<History, String> {
    Ok(history::get_second_history(&provider, symbol, mult, days, adjusted).await?)
}

/// `mult`-second candles strictly newer than `since_sec` (UNIX seconds).
#[tauri::command]
#[specta::specta]
pub async fn get_second_history_tail(
    provider: State<'_, Provider>,
    symbol: String,
    mult: u32,
    since_sec: f64,
    adjusted: bool,
) -> Result<Vec<Candle>, String> {
    Ok(history::get_second_history_tail(&provider, symbol, mult, since_sec, adjusted).await?)
}

/// One older window of `mult`-`timespan` candles strictly before `before_sec`; empty when there are none.
#[tauri::command]
#[specta::specta]
pub async fn get_aggregates_before(
    provider: State<'_, Provider>,
    symbol: String,
    timespan: Timespan,
    mult: u32,
    before_sec: f64,
    span_days: u32,
    adjusted: bool,
) -> Result<Vec<Candle>, String> {
    Ok(history::get_aggregates_before(&provider, symbol, timespan, mult, before_sec, span_days, adjusted).await?)
}

/// Older daily candles strictly before `before_sec`; empty when there are none.
#[tauri::command]
#[specta::specta]
pub async fn get_daily_history_before(
    provider: State<'_, Provider>,
    symbol: String,
    before_sec: f64,
    span_days: u32,
    adjusted: bool,
) -> Result<Vec<Candle>, String> {
    Ok(history::get_daily_history_before(&provider, symbol, before_sec, span_days, adjusted).await?)
}

/// Ticks asked at most in one request.
const MAX_TICKS: u32 = 100_000;

/// The newest `count` ticks of `symbol` before `before_ms`, or the first `count` from `from_ms` on.
#[tauri::command]
#[specta::specta]
pub async fn get_ticks(symbol: String, before_ms: Option<f64>, from_ms: Option<f64>, count: u32) -> Result<Vec<Tick>, String> {
    opentrader_core::data::market_rest::fetch_ticks(&symbol, before_ms, from_ms, count.clamp(1, MAX_TICKS)).await.map_err(|e| e.to_string())
}

/// Forget the market data kept on the phone (files and memory).
#[tauri::command]
#[specta::specta]
pub async fn clear_cache() -> Result<(), String> {
    Ok(history::clear_cache().await?)
}

// ── Live ──

/// The symbol a chart shows (none: it shows nothing); `pane` names the chart within the window.
#[tauri::command]
#[specta::specta]
pub async fn set_chart_subscription(live: State<'_, WsHandle>, window: tauri::Window, pane: String, symbol: Option<String>) -> Result<(), String> {
    let owner = core::chart_owner(window.label(), &pane);
    Ok(core::subscribe(&live, SubscribeMsg::SetChart { owner, symbol: core::live_symbol(symbol) }).await?)
}

/// The symbol a chart shows on a tick interval (none: no tick chart).
#[tauri::command]
#[specta::specta]
pub async fn watch_ticks(live: State<'_, WsHandle>, window: tauri::Window, pane: String, symbol: Option<String>) -> Result<(), String> {
    let owner = core::chart_owner(window.label(), &pane);
    Ok(core::subscribe(&live, SubscribeMsg::SetTicks { owner, symbol: core::live_symbol(symbol) }).await?)
}

/// The symbols whose quotes the lists show.
#[tauri::command]
#[specta::specta]
pub async fn set_watchlist_subscription(live: State<'_, WsHandle>, window: tauri::Window, symbols: Vec<String>) -> Result<(), String> {
    let owner = window.label().to_string();
    Ok(core::subscribe(&live, SubscribeMsg::SetWatchlist { owner, symbols: core::live_symbols(symbols) }).await?)
}

// ── Reference ──

#[tauri::command]
#[specta::specta]
pub async fn get_ticker_info(provider: State<'_, Provider>, symbol: String) -> Result<TickerInfo, String> {
    Ok(core::ticker_info(&provider, &symbol).await?)
}

/// Trading sessions of a symbol (time zone, regular and extended hours, holidays).
#[tauri::command]
#[specta::specta]
pub async fn get_symbol_session(provider: State<'_, Provider>, symbol: String) -> Result<SymbolSession, String> {
    Ok(core::symbol_session(&provider, &symbol).await?)
}

#[tauri::command]
#[specta::specta]
pub async fn get_ticker_snapshot(provider: State<'_, Provider>, symbol: String) -> Result<Snapshot, String> {
    Ok(core::ticker_snapshot(&provider, &symbol).await?)
}

/// Symbol search; `type_filter` is an optional security type.
#[tauri::command]
#[specta::specta]
pub async fn search_tickers(provider: State<'_, Provider>, query: String, type_filter: Option<String>) -> Result<Vec<SymbolSearchResult>, String> {
    Ok(core::search_tickers(&provider, &query, type_filter.as_deref()).await?)
}

/// The economic series matching `query` within a source agency, a category and / or an economy.
#[tauri::command]
#[specta::specta]
pub async fn search_economic(
    query: String,
    source: Option<String>,
    category: Option<String>,
    country: Option<String>,
) -> Result<Vec<SymbolSearchResult>, String> {
    Ok(core::search_economic(&query, source.as_deref(), category.as_deref(), country.as_deref()))
}

#[tauri::command]
#[specta::specta]
pub async fn economic_countries() -> Result<Vec<EconomicCountry>, String> {
    Ok(core::economic_countries())
}

#[tauri::command]
#[specta::specta]
pub async fn economic_sources() -> Result<Vec<String>, String> {
    Ok(core::economic_sources())
}

// ── Events ──

#[tauri::command]
#[specta::specta]
pub async fn get_dividends(provider: State<'_, Provider>, symbol: String) -> Result<Vec<DividendEvent>, String> {
    Ok(core::dividends(&provider, &symbol).await?)
}

#[tauri::command]
#[specta::specta]
pub async fn get_splits(provider: State<'_, Provider>, symbol: String) -> Result<Vec<SplitEvent>, String> {
    Ok(core::splits(&provider, &symbol).await?)
}

#[tauri::command]
#[specta::specta]
pub async fn get_latest_news(provider: State<'_, Provider>, symbol: String, limit: u32) -> Result<Vec<NewsItem>, String> {
    Ok(core::latest_news(&provider, &symbol, limit).await)
}

#[tauri::command]
#[specta::specta]
pub async fn get_fundamentals(provider: State<'_, Provider>, symbol: String) -> Result<Fundamentals, String> {
    Ok(core::fundamentals(&provider, &symbol).await?)
}

// ── Provider and clock ──

#[tauri::command]
#[specta::specta]
pub fn get_data_provider(provider: State<'_, Provider>) -> String {
    core::data_provider(&provider)
}

/// What the provider serves: its capabilities and the last probed entitlements.
#[tauri::command]
#[specta::specta]
pub fn get_provider_capabilities(provider: State<'_, Provider>) -> ProviderCapabilities {
    core::provider_capabilities(&provider)
}

/// The server clock, see `opentrader_core::clock`.
#[tauri::command]
#[specta::specta]
pub fn server_clock() -> opentrader_core::clock::Reading {
    core::server_clock()
}

/// The server clock moved by a second or more: the page reads it again.
#[derive(Clone, serde::Serialize, serde::Deserialize, specta::Type, tauri_specta::Event)]
#[serde(rename_all = "camelCase")]
pub struct ServerClockChanged {
    /// How far the phone's clock is behind the server's, in milliseconds.
    pub offset: f64,
}

/// Tell the page when the server clock moves.
pub fn init_server_clock(app: &tauri::AppHandle) {
    use tauri_specta::Event as _;
    let app = app.clone();
    opentrader_core::clock::on_change(move || {
        let _ = ServerClockChanged { offset: opentrader_core::clock::reading().offset }.emit(&app);
    });
}

// ── Imported series ──
// The phone imports none; the shared modules list them at start, and an account may name one.

fn series_dir(app: &tauri::AppHandle) -> Result<std::path::PathBuf, String> {
    Ok(app.path().app_data_dir().map_err(|e| e.to_string())?.join("local-series"))
}

#[tauri::command]
#[specta::specta]
pub fn local_series_list(app: tauri::AppHandle) -> Result<Vec<LocalSeries>, String> {
    Ok(local_series::list(&series_dir(&app)?)?)
}

#[tauri::command]
#[specta::specta]
pub async fn local_series_save(app: tauri::AppHandle, meta: LocalSeries, rows: Vec<f64>) -> Result<(), String> {
    let dir = series_dir(&app)?;
    let saved = tauri::async_runtime::spawn_blocking(move || local_series::save(&dir, &meta, &rows)).await;
    Ok(saved.map_err(|e| e.to_string())??)
}

#[tauri::command]
#[specta::specta]
pub async fn local_series_read(app: tauri::AppHandle, name: String, base: String) -> Result<Vec<f64>, String> {
    let dir = series_dir(&app)?;
    let bars = tauri::async_runtime::spawn_blocking(move || local_series::read(&dir, &name, &base)).await;
    Ok(bars.map_err(|e| e.to_string())??)
}

#[tauri::command]
#[specta::specta]
pub fn local_series_delete(app: tauri::AppHandle, name: String, base: Option<String>) -> Result<(), String> {
    Ok(local_series::delete(&series_dir(&app)?, &name, base.as_deref())?)
}

#[tauri::command]
#[specta::specta]
pub fn local_series_rename(app: tauri::AppHandle, from: String, to: String) -> Result<(), String> {
    Ok(local_series::rename(&series_dir(&app)?, &from, &to)?)
}
