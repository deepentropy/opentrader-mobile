// The desktop run of the mobile app (`npm run tauri dev`): the same window on this computer, for development.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

fn main() {
    opentrader_mobile_lib::run()
}
