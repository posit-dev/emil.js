// Desktop shell entry point (Phase 3). The web app doesn't know Tauri exists
// except through the storage adapter (packages/editor-app/src/storage): this
// process just opens a native window over the built frontend and registers
// the fs/dialog plugins the adapter calls into, no bespoke commands needed.
fn main() {
    tauri::Builder::default()
        .plugin(tauri_plugin_fs::init())
        .plugin(tauri_plugin_dialog::init())
        .run(tauri::generate_context!())
        .expect("error while running the emil.js editor app");
}
