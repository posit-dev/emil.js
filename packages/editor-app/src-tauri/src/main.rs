// Desktop shell entry point (Phase 3). The web app doesn't know Tauri exists
// except through the storage adapter (packages/editor-app/src/storage): this
// process just opens a native window over the built frontend and registers
// the fs/dialog plugins the adapter calls into, no bespoke commands needed.
//
// The one exception is Edit > Undo/Redo (issue #130): the platform's default
// menu binds those to the OS-level `undo:`/`redo:` responder action, which
// asks the webview's *native* edit/undo manager to do something -- but the
// editor never uses `document.execCommand`/a native `contentEditable` undo
// group, so that's always a silent no-op there, even though the identical
// Cmd/Ctrl+Z *keystroke* reaches the DOM as an ordinary `keydown` and is
// handled by `@emiljs/react`'s own history stack (`Deck.tsx`). Menu-item
// clicks never dispatch a `keydown` at all, so the fix has to happen up here:
// replace the two predefined items with custom ones carrying the same
// labels/accelerators, and forward their clicks to the frontend as app
// events, which `UndoRedoControls` listens for and forwards to the same
// `useEmilDeck().undo`/`redo` the keyboard shortcut already calls.
use tauri::menu::{Menu, MenuItem, PredefinedMenuItem, Submenu};
use tauri::{Emitter, Manager};

#[cfg(debug_assertions)]
mod introspection;

// File > Open Recent (issues #167, #352): the list lives in the frontend's
// prefs, so the frontend pushes it here (`set_recent_menu`) whenever it
// changes and the submenu is rebuilt. Clicking an entry emits its index back
// as `editor-open-recent`; "Clear Recents" emits `editor-clear-recents`.
struct RecentMenu(Submenu<tauri::Wry>);

fn rebuild_recent_menu(
    app: &tauri::AppHandle,
    submenu: &Submenu<tauri::Wry>,
    labels: &[String],
) -> tauri::Result<()> {
    for item in submenu.items()? {
        submenu.remove(&item)?;
    }
    if labels.is_empty() {
        submenu.append(&MenuItem::with_id(
            app,
            "editor-recent-none",
            "No Recent Decks",
            false,
            None::<&str>,
        )?)?;
        return Ok(());
    }
    for (i, label) in labels.iter().enumerate() {
        submenu.append(&MenuItem::with_id(
            app,
            format!("editor-recent-{i}"),
            label,
            true,
            None::<&str>,
        )?)?;
    }
    submenu.append(&PredefinedMenuItem::separator(app)?)?;
    submenu.append(&MenuItem::with_id(
        app,
        "editor-clear-recents",
        "Clear Recents",
        true,
        None::<&str>,
    )?)?;
    Ok(())
}

#[tauri::command]
fn set_recent_menu(
    app: tauri::AppHandle,
    recent: tauri::State<RecentMenu>,
    labels: Vec<String>,
) -> Result<(), String> {
    rebuild_recent_menu(&app, &recent.0, &labels).map_err(|e| e.to_string())
}

fn build_menu(app: &tauri::AppHandle) -> tauri::Result<(Menu<tauri::Wry>, Submenu<tauri::Wry>)> {
    let undo = MenuItem::with_id(app, "editor-undo", "Undo", true, Some("CmdOrCtrl+Z"))?;
    let redo = MenuItem::with_id(app, "editor-redo", "Redo", true, Some("CmdOrCtrl+Shift+Z"))?;

    // File > New Deck / Open Folder / Save / Save As (issues #352, #351): like undo/redo above, clicks are
    // forwarded to the frontend as app events (`App.tsx` listens for them),
    // which also makes Cmd/Ctrl+O and Cmd/Ctrl+S work on desktop.
    let open_folder = MenuItem::with_id(
        app,
        "editor-open-folder",
        "Open Folder...",
        true,
        Some("CmdOrCtrl+O"),
    )?;
    let save = MenuItem::with_id(app, "editor-save", "Save", true, Some("CmdOrCtrl+S"))?;
    let save_as = MenuItem::with_id(
        app,
        "editor-save-as",
        "Save As...",
        true,
        Some("CmdOrCtrl+Shift+S"),
    )?;
    let new_deck = MenuItem::with_id(
        app,
        "editor-new-deck",
        "New Deck...",
        true,
        Some("CmdOrCtrl+N"),
    )?;

    // Quit (issue #322): the predefined item exits the process directly, which
    // never raises a window close request, so the frontend's unsaved-changes
    // guard (`closeGuard.ts`) would be skipped. This replacement closes the
    // main window instead (see `on_menu_event`), which does raise one; closing
    // the last window then ends the app as usual.
    let quit = MenuItem::with_id(
        app,
        "editor-quit",
        format!("Quit {}", app.package_info().name),
        true,
        Some("CmdOrCtrl+Q"),
    )?;

    let app_menu = Submenu::with_items(
        app,
        app.package_info().name.clone(),
        true,
        &[
            &PredefinedMenuItem::about(app, None, None)?,
            &PredefinedMenuItem::separator(app)?,
            &PredefinedMenuItem::services(app, None)?,
            &PredefinedMenuItem::separator(app)?,
            &PredefinedMenuItem::hide(app, None)?,
            &PredefinedMenuItem::hide_others(app, None)?,
            &PredefinedMenuItem::show_all(app, None)?,
            &PredefinedMenuItem::separator(app)?,
            &quit,
        ],
    )?;

    let recent_menu = Submenu::with_id(app, "editor-recent-menu", "Open Recent", true)?;
    rebuild_recent_menu(app, &recent_menu, &[])?;

    // File > Export Zip / Import Zip (issue #114).
    let export_zip = MenuItem::with_id(
        app,
        "editor-export-zip",
        "Export Zip...",
        true,
        None::<&str>,
    )?;
    let import_zip = MenuItem::with_id(
        app,
        "editor-import-zip",
        "Import Zip...",
        true,
        None::<&str>,
    )?;

    let file_menu = Submenu::with_items(
        app,
        "File",
        true,
        &[
            &new_deck,
            &open_folder,
            &recent_menu,
            &save,
            &save_as,
            &PredefinedMenuItem::separator(app)?,
            &export_zip,
            &import_zip,
        ],
    )?;

    let edit_menu = Submenu::with_items(
        app,
        "Edit",
        true,
        &[
            &undo,
            &redo,
            &PredefinedMenuItem::separator(app)?,
            &PredefinedMenuItem::cut(app, None)?,
            &PredefinedMenuItem::copy(app, None)?,
            &PredefinedMenuItem::paste(app, None)?,
            &PredefinedMenuItem::select_all(app, None)?,
        ],
    )?;

    let window_menu = Submenu::with_items(
        app,
        "Window",
        true,
        &[
            &PredefinedMenuItem::minimize(app, None)?,
            &PredefinedMenuItem::maximize(app, None)?,
            &PredefinedMenuItem::separator(app)?,
            &PredefinedMenuItem::close_window(app, None)?,
        ],
    )?;

    let menu = Menu::with_items(app, &[&app_menu, &file_menu, &edit_menu, &window_menu])?;
    Ok((menu, recent_menu))
}

// Opening a deck from the OS (issue #354): a path handed to the app (Open With,
// a double-clicked associated file, a command-line argument). Before the
// frontend has said it is listening (`take_pending_open`, called once on
// startup) the path is held, since an event emitted then would be lost; after
// that it is emitted as `editor-open-path`.
#[derive(Default)]
struct OpenState {
    ready: bool,
    pending: Option<String>,
}

#[derive(Default)]
struct OpenRequests(std::sync::Mutex<OpenState>);

fn request_open(app: &tauri::AppHandle, path: String) {
    let state = app.state::<OpenRequests>();
    let mut state = state.0.lock().unwrap();
    if state.ready {
        let _ = app.emit("editor-open-path", path);
    } else {
        state.pending = Some(path);
    }
}

#[tauri::command]
fn take_pending_open(requests: tauri::State<OpenRequests>) -> Option<String> {
    let mut state = requests.0.lock().unwrap();
    state.ready = true;
    state.pending.take()
}

fn main() {
    let builder = tauri::Builder::default()
        .manage(OpenRequests::default())
        .plugin(tauri_plugin_fs::init())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_store::Builder::new().build())
        // Remembers the window's size and position between launches (issue #353).
        .plugin(tauri_plugin_window_state::Builder::default().build());

    #[cfg(debug_assertions)]
    let builder = builder.invoke_handler(tauri::generate_handler![
        set_recent_menu,
        take_pending_open,
        introspection::report_state,
        introspection::submit_slide_screenshot,
    ]);
    #[cfg(not(debug_assertions))]
    let builder =
        builder.invoke_handler(tauri::generate_handler![set_recent_menu, take_pending_open]);

    builder
        .setup(|app| {
            let (menu, recent_menu) = build_menu(app.handle())?;
            app.set_menu(menu)?;
            app.manage(RecentMenu(recent_menu));
            // Windows and Linux pass the file or folder to open as an argument
            // (the file manager's Open With, or `emil-js-editor path/to/deck`).
            #[cfg(not(target_os = "macos"))]
            if let Some(path) = std::env::args()
                .skip(1)
                .find(|arg| !arg.starts_with('-') && std::path::Path::new(arg).exists())
            {
                request_open(app.handle(), path);
            }
            #[cfg(debug_assertions)]
            introspection::start(app.handle());
            Ok(())
        })
        .on_menu_event(|app, event| {
            if event.id() == "editor-undo" {
                let _ = app.emit("editor-undo", ());
            } else if event.id() == "editor-redo" {
                let _ = app.emit("editor-redo", ());
            } else if event.id() == "editor-open-folder" {
                let _ = app.emit("editor-open-folder", ());
            } else if event.id() == "editor-save" {
                let _ = app.emit("editor-save", ());
            } else if event.id() == "editor-save-as" {
                let _ = app.emit("editor-save-as", ());
            } else if event.id() == "editor-new-deck" {
                let _ = app.emit("editor-new-deck", ());
            } else if event.id() == "editor-export-zip" {
                let _ = app.emit("editor-export-zip", ());
            } else if event.id() == "editor-import-zip" {
                let _ = app.emit("editor-import-zip", ());
            } else if event.id() == "editor-clear-recents" {
                let _ = app.emit("editor-clear-recents", ());
            } else if let Some(index) = event
                .id()
                .as_ref()
                .strip_prefix("editor-recent-")
                .and_then(|n| n.parse::<usize>().ok())
            {
                let _ = app.emit("editor-open-recent", index);
            } else if event.id() == "editor-quit" {
                // Raises a close request the frontend can veto; with no
                // window left to ask, just exit.
                match app.get_webview_window("main") {
                    Some(window) => {
                        let _ = window.close();
                    }
                    None => app.exit(0),
                }
            }
        })
        .build(tauri::generate_context!())
        .expect("error while building the emil.js editor app")
        .run(|app, event| {
            // macOS delivers Open With, a double-clicked associated file, and a
            // file or folder dropped on the dock icon as `Opened`.
            #[cfg(any(target_os = "macos", target_os = "ios"))]
            if let tauri::RunEvent::Opened { urls } = &event {
                if let Some(path) = urls.iter().find_map(|url| url.to_file_path().ok()) {
                    request_open(app, path.to_string_lossy().into_owned());
                }
            }
            #[cfg(not(any(target_os = "macos", target_os = "ios")))]
            let _ = (app, event);
        });
}
