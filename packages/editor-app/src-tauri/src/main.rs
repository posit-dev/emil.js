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
use std::collections::HashMap;
use tauri::menu::{CheckMenuItem, Menu, MenuItem, PredefinedMenuItem, Submenu};
use tauri::{Emitter, Manager};

mod accelerators;
#[cfg(debug_assertions)]
mod introspection;

use accelerators::accelerator;

// Menu items the frontend owns the state of. The toolbar used to carry these
// actions as buttons that disabled themselves; the native items can't react to
// React state, so the frontend pushes it here instead: `set_menu_enabled`
// (name -> enabled), `set_autosave_checked` (File > Autosave) and
// `set_choice_menu` (the choice submenus below) and `set_menu_checked` (the
// View > canvas toggles). Clicks come back as `editor-*` events, named after
// the item ids below.
struct NativeMenu {
    choices: HashMap<&'static str, ChoiceMenu>,
    autosave: CheckMenuItem<tauri::Wry>,
    toggles: HashMap<&'static str, MenuItem<tauri::Wry>>,
    checks: HashMap<&'static str, CheckMenuItem<tauri::Wry>>,
}

// Choice submenus (issues #362, #167, #352): a submenu that is a pick among a
// small, dynamic set of options. The options live in the frontend, so it pushes
// them here (`set_choice_menu`, by the spec's `name`) whenever they change and
// the submenu is rebuilt. Clicking an entry emits the spec's `event` with the
// entry's index, so the frontend resolves the index against the list it pushed.
// Adding a menu is one `ChoiceMenuSpec` below plus a `choice_menu` call in
// `build_menu`; the rebuild, the empty placeholder and the click routing are
// shared.
struct ChoiceMenuSpec {
    /// What the frontend calls it in `set_choice_menu`.
    name: &'static str,
    title: &'static str,
    /// The app event a click emits, with the entry's index as the payload.
    event: &'static str,
    /// The disabled entry shown while there are no options.
    placeholder: &'static str,
    /// Fixed `(id, label)` items under a separator, shown only while there are
    /// options. The id is the app event a click emits, and picks up the
    /// registry's accelerator for it like any other item.
    footer: &'static [(&'static str, &'static str)],
}

// File > Open Recent: the recent decks. "Clear Recents" is the footer.
const RECENT_MENU: ChoiceMenuSpec = ChoiceMenuSpec {
    name: "recent",
    title: "Open Recent",
    event: "editor-open-recent",
    placeholder: "No Recent Decks",
    footer: &[("editor-clear-recents", "Clear Recents")],
};

// File > Switch Deck: the other `.md` files in the open folder, the current one
// checked (the frontend sends nothing while the folder holds a single deck).
const DECKS_MENU: ChoiceMenuSpec = ChoiceMenuSpec {
    name: "decks",
    title: "Switch Deck",
    event: "editor-switch-deck",
    placeholder: "No Other Decks",
    footer: &[],
};

// View > Grid Step: the grid spacings, the current one checked.
const GRID_STEP_MENU: ChoiceMenuSpec = ChoiceMenuSpec {
    name: "grid-step",
    title: "Grid Step",
    event: "editor-grid-step",
    placeholder: "No Grid Steps",
    footer: &[],
};

// View > Appearance (issue #168): System / Light / Dark for the editor's chrome,
// the current one checked.
const APPEARANCE_MENU: ChoiceMenuSpec = ChoiceMenuSpec {
    name: "appearance",
    title: "Appearance",
    event: "editor-appearance",
    placeholder: "No Appearances",
    footer: &[],
};

struct ChoiceMenu {
    spec: &'static ChoiceMenuSpec,
    submenu: Submenu<tauri::Wry>,
}

// One entry as the frontend sends it. `checked` makes it a checkmark item
// (the current choice); leave it out for a plain item.
#[derive(serde::Deserialize)]
struct ChoiceItem {
    label: String,
    checked: Option<bool>,
}

// The id of an entry: the app event, then its index. `on_menu_event` splits it
// back apart; the placeholder uses `none` so it never parses as an index.
fn choice_item_id(spec: &ChoiceMenuSpec, index: impl std::fmt::Display) -> String {
    format!("{}#{index}", spec.event)
}

fn rebuild_choice_menu(
    app: &tauri::AppHandle,
    menu: &ChoiceMenu,
    items: &[ChoiceItem],
) -> tauri::Result<()> {
    let ChoiceMenu { spec, submenu } = menu;
    for item in submenu.items()? {
        submenu.remove(&item)?;
    }
    if items.is_empty() {
        submenu.append(&MenuItem::with_id(
            app,
            choice_item_id(spec, "none"),
            spec.placeholder,
            false,
            None::<&str>,
        )?)?;
        return Ok(());
    }
    for (i, item) in items.iter().enumerate() {
        let id = choice_item_id(spec, i);
        match item.checked {
            Some(checked) => submenu.append(&CheckMenuItem::with_id(
                app,
                id,
                &item.label,
                true,
                checked,
                None::<&str>,
            )?)?,
            None => submenu.append(&MenuItem::with_id(
                app,
                id,
                &item.label,
                true,
                None::<&str>,
            )?)?,
        }
    }
    if !spec.footer.is_empty() {
        submenu.append(&PredefinedMenuItem::separator(app)?)?;
        for (id, label) in spec.footer {
            submenu.append(&menu_item(app, id, label)?)?;
        }
    }
    Ok(())
}

fn choice_menu(app: &tauri::AppHandle, spec: &'static ChoiceMenuSpec) -> tauri::Result<ChoiceMenu> {
    let menu = ChoiceMenu {
        spec,
        submenu: Submenu::with_id(app, format!("{}-menu", spec.event), spec.title, true)?,
    };
    rebuild_choice_menu(app, &menu, &[])?;
    Ok(menu)
}

#[tauri::command]
fn set_choice_menu(
    app: tauri::AppHandle,
    menu: tauri::State<NativeMenu>,
    name: String,
    items: Vec<ChoiceItem>,
) -> Result<(), String> {
    let choice = menu
        .choices
        .get(name.as_str())
        .ok_or_else(|| format!("no choice menu named {name}"))?;
    rebuild_choice_menu(&app, choice, &items).map_err(|e| e.to_string())
}

// File > Export PDF (issue #146). The webview has no Node, so the PDF is made by
// `scripts/export-pdf.mjs`, which calls `@emiljs/cli`'s `exportDeck()`. It needs
// `node` (and a Chrome, which the CLI discovers) on the user's machine. The
// script is found through `EMILJS_EXPORT_SCRIPT`, else next to this crate (a
// checkout running `tauri dev`). Writes the PDF to `out_path`.
#[tauri::command]
async fn export_pdf(deck_path: String, out_path: String) -> Result<(), String> {
    let script = match std::env::var_os("EMILJS_EXPORT_SCRIPT") {
        Some(p) => std::path::PathBuf::from(p),
        None => std::path::Path::new(env!("CARGO_MANIFEST_DIR"))
            .join("../scripts/export-pdf.mjs"),
    };
    if !script.is_file() {
        return Err(format!(
            "PDF export needs the emil.js export script, which was not found at {}. Set EMILJS_EXPORT_SCRIPT to its path.",
            script.display()
        ));
    }
    let output = tauri::async_runtime::spawn_blocking(move || {
        std::process::Command::new("node")
            .arg(&script)
            .arg(&deck_path)
            .arg(&out_path)
            .output()
    })
    .await
    .map_err(|e| e.to_string())?
    .map_err(|e| {
        if e.kind() == std::io::ErrorKind::NotFound {
            "PDF export needs Node.js (version 24 or newer) on your PATH".to_string()
        } else {
            e.to_string()
        }
    })?;
    if !output.status.success() {
        let msg = String::from_utf8_lossy(&output.stderr).trim().to_string();
        return Err(if msg.is_empty() { "PDF export failed".to_string() } else { msg });
    }
    Ok(())
}

#[tauri::command]
fn set_menu_enabled(
    menu: tauri::State<NativeMenu>,
    items: HashMap<String, bool>,
) -> Result<(), String> {
    for (name, enabled) in items {
        if let Some(item) = menu.toggles.get(name.as_str()) {
            item.set_enabled(enabled).map_err(|e| e.to_string())?;
        }
    }
    Ok(())
}

// Push the checkmark of the View > canvas toggles (name -> checked). Clicking a
// check item flips it natively, but the frontend owns the setting, so it sends
// the real state back after every change (and on startup, for the saved one).
#[tauri::command]
fn set_menu_checked(
    menu: tauri::State<NativeMenu>,
    items: HashMap<String, bool>,
) -> Result<(), String> {
    for (name, checked) in items {
        if let Some(item) = menu.checks.get(name.as_str()) {
            item.set_checked(checked).map_err(|e| e.to_string())?;
        }
    }
    Ok(())
}

#[tauri::command]
fn set_autosave_checked(menu: tauri::State<NativeMenu>, checked: bool) -> Result<(), String> {
    menu.autosave
        .set_checked(checked)
        .map_err(|e| e.to_string())
}

// An enabled menu item whose accelerator comes from the editor's shortcut
// registry (issue #373, `accelerators.rs`, generated from
// `src/shortcuts/registry.ts`), so the menu and the frontend cannot disagree.
fn menu_item(
    app: &tauri::AppHandle,
    id: &str,
    label: impl AsRef<str>,
) -> tauri::Result<MenuItem<tauri::Wry>> {
    MenuItem::with_id(app, id, label, true, accelerator(id))
}

fn build_menu(app: &tauri::AppHandle) -> tauri::Result<(Menu<tauri::Wry>, NativeMenu)> {
    // Items whose enabled state the frontend drives (`set_menu_enabled`).
    let mut toggles: HashMap<&'static str, MenuItem<tauri::Wry>> = HashMap::new();
    let mut toggle = |id: &'static str, label: &str| -> tauri::Result<MenuItem<tauri::Wry>> {
        let item = menu_item(app, id, label)?;
        toggles.insert(id, item.clone());
        Ok(item)
    };

    // Checkmark items whose state the frontend drives (`set_menu_checked`). The
    // initial state matches `DEFAULT_VIEW_SETTINGS`; the frontend pushes the
    // saved one on startup.
    let mut checks: HashMap<&'static str, CheckMenuItem<tauri::Wry>> = HashMap::new();
    let mut check = |id: &'static str,
                     label: &str,
                     checked: bool|
     -> tauri::Result<CheckMenuItem<tauri::Wry>> {
        let item = CheckMenuItem::with_id(app, id, label, true, checked, accelerator(id))?;
        checks.insert(id, item.clone());
        Ok(item)
    };

    let undo = toggle("editor-undo", "Undo")?;
    let redo = toggle("editor-redo", "Redo")?;
    let deselect = toggle("editor-deselect", "Deselect")?;
    let reset_position = toggle("editor-reset-position", "Reset Position")?;
    let zoom_in = toggle("editor-zoom-in", "Zoom In")?;
    let zoom_out = toggle("editor-zoom-out", "Zoom Out")?;
    let prev_slide = toggle("editor-prev-slide", "Previous Slide")?;
    let next_slide = toggle("editor-next-slide", "Next Slide")?;
    let save = toggle("editor-save", "Save")?;
    let export_zip = toggle("editor-export-zip", "Export Zip...")?;
    let export_pdf = toggle("editor-export-pdf", "Export PDF...")?;
    let check_assets = toggle("editor-check-assets", "Check Assets...")?;
    let clear_guides = toggle("editor-view-clear-guides", "Clear Guides")?;
    // Unlike Check Assets it needs no folder: it measures the open deck.
    let check_overflow = menu_item(app, "editor-check-overflow", "Check Overflow...")?;

    let show_rulers = check("editor-view-rulers", "Show Rulers", false)?;
    let show_grid = check("editor-view-grid", "Show Grid", false)?;
    let snap_to_grid = check("editor-view-snap-to-grid", "Snap to Grid", false)?;
    let show_guides = check("editor-view-guides", "Show Guides", true)?;
    let smart_guides = check("editor-view-smart-guides", "Smart Guides", true)?;

    let zoom_reset = menu_item(app, "editor-zoom-reset", "Actual Size")?;
    let view_source = menu_item(app, "editor-view-source", "View Source")?;
    let shortcuts = menu_item(app, "editor-shortcuts", "Keyboard Shortcuts")?;
    let find = menu_item(app, "editor-find", "Find...")?;
    let find_replace = menu_item(app, "editor-find-replace", "Find and Replace...")?;
    let present = menu_item(app, "editor-present", "Present")?;
    let show_slides = menu_item(app, "editor-sidebar-slides", "Show Slides")?;
    let show_elements = menu_item(app, "editor-sidebar-elements", "Show Elements")?;
    let toggle_sidebar = menu_item(app, "editor-toggle-sidebar", "Toggle Sidebar")?;
    let autosave =
        CheckMenuItem::with_id(app, "editor-autosave", "Autosave", true, true, None::<&str>)?;
    let recent_menu = choice_menu(app, &RECENT_MENU)?;
    let deck_menu = choice_menu(app, &DECKS_MENU)?;
    let grid_step_menu = choice_menu(app, &GRID_STEP_MENU)?;
    let appearance_menu = choice_menu(app, &APPEARANCE_MENU)?;

    // File > New Deck / Open Folder / Save / Save As (issues #352, #351): like undo/redo above, clicks are
    // forwarded to the frontend as app events (`App.tsx` listens for them),
    // which also makes Cmd/Ctrl+O and Cmd/Ctrl+S work on desktop.
    let open_folder = menu_item(app, "editor-open-folder", "Open Folder...")?;
    let save_as = menu_item(app, "editor-save-as", "Save As...")?;
    let new_deck = menu_item(app, "editor-new-deck", "New Deck...")?;

    // Quit (issue #322): the predefined item exits the process directly, which
    // never raises a window close request, so the frontend's unsaved-changes
    // guard (`closeGuard.ts`) would be skipped. This replacement closes the
    // main window instead (see `on_menu_event`), which does raise one; closing
    // the last window then ends the app as usual.
    let quit = menu_item(
        app,
        "editor-quit",
        format!("Quit {}", app.package_info().name),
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

    // File > Export Zip / Import Zip (issue #114).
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
            &recent_menu.submenu,
            &deck_menu.submenu,
            &PredefinedMenuItem::separator(app)?,
            &save,
            &save_as,
            &autosave,
            &PredefinedMenuItem::separator(app)?,
            &export_pdf,
            &export_zip,
            &import_zip,
            &PredefinedMenuItem::separator(app)?,
            &check_assets,
            &check_overflow,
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
            &PredefinedMenuItem::separator(app)?,
            &find,
            &find_replace,
            &PredefinedMenuItem::separator(app)?,
            &deselect,
            &reset_position,
        ],
    )?;

    let view_menu = Submenu::with_items(
        app,
        "View",
        true,
        &[
            &zoom_in,
            &zoom_out,
            &zoom_reset,
            &PredefinedMenuItem::separator(app)?,
            &show_slides,
            &show_elements,
            &toggle_sidebar,
            &PredefinedMenuItem::separator(app)?,
            &show_rulers,
            &show_grid,
            &snap_to_grid,
            &grid_step_menu.submenu,
            &show_guides,
            &smart_guides,
            &clear_guides,
            &PredefinedMenuItem::separator(app)?,
            &view_source,
            &present,
            &PredefinedMenuItem::separator(app)?,
            &appearance_menu.submenu,
            &shortcuts,
        ],
    )?;

    let slide_menu = Submenu::with_items(app, "Slide", true, &[&prev_slide, &next_slide])?;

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

    let menu = Menu::with_items(
        app,
        &[
            &app_menu,
            &file_menu,
            &edit_menu,
            &view_menu,
            &slide_menu,
            &window_menu,
        ],
    )?;
    Ok((
        menu,
        NativeMenu {
            choices: HashMap::from([
                (RECENT_MENU.name, recent_menu),
                (DECKS_MENU.name, deck_menu),
                (GRID_STEP_MENU.name, grid_step_menu),
                (APPEARANCE_MENU.name, appearance_menu),
            ]),
            autosave,
            toggles,
            checks,
        },
    ))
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

// The file or folder a launch's command line asks to open (Windows and Linux):
// the first argument that is not a flag and exists. `args` is the whole argv,
// program name first. `cwd` is the working directory of the launching process,
// which relative paths resolve against; a second launch (issue #364) runs
// somewhere other than the instance that receives its arguments.
#[cfg_attr(target_os = "macos", allow(dead_code))]
fn path_from_args(args: &[String], cwd: Option<&std::path::Path>) -> Option<String> {
    args.iter()
        .skip(1)
        .filter(|arg| !arg.starts_with('-'))
        .find_map(|arg| {
            let path = match cwd {
                Some(cwd) => cwd.join(arg),
                None => std::path::PathBuf::from(arg),
            };
            path.exists().then(|| path.to_string_lossy().into_owned())
        })
}

fn main() {
    let builder = tauri::Builder::default();

    // Windows and Linux start a new process for every Open With, so a second
    // launch hands its arguments to the running window and exits (issue #364).
    // macOS routes this through `RunEvent::Opened` instead. The plugin has to
    // be registered before the others.
    #[cfg(not(target_os = "macos"))]
    let builder = builder.plugin(tauri_plugin_single_instance::init(|app, args, cwd| {
        if let Some(path) = path_from_args(&args, Some(std::path::Path::new(&cwd))) {
            request_open(app, path);
        }
        if let Some(window) = app.get_webview_window("main") {
            let _ = window.unminimize();
            let _ = window.set_focus();
        }
    }));

    let builder = builder
        .manage(OpenRequests::default())
        .plugin(tauri_plugin_fs::init())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_store::Builder::new().build())
        // Remembers the window's size and position between launches (issue #353).
        .plugin(tauri_plugin_window_state::Builder::default().build());

    #[cfg(debug_assertions)]
    let builder = builder.invoke_handler(tauri::generate_handler![
        set_choice_menu,
        set_menu_enabled,
        export_pdf,
        set_menu_checked,
        set_autosave_checked,
        take_pending_open,
        introspection::report_state,
        introspection::submit_slide_screenshot,
    ]);
    #[cfg(not(debug_assertions))]
    let builder = builder.invoke_handler(tauri::generate_handler![
        set_choice_menu,
        set_menu_enabled,
        export_pdf,
        set_menu_checked,
        set_autosave_checked,
        take_pending_open
    ]);

    builder
        .setup(|app| {
            let (menu, native) = build_menu(app.handle())?;
            app.set_menu(menu)?;
            app.manage(native);
            // Windows and Linux pass the file or folder to open as an argument
            // (the file manager's Open With, or `emil-js-editor path/to/deck`).
            #[cfg(not(target_os = "macos"))]
            if let Some(path) = path_from_args(&std::env::args().collect::<Vec<_>>(), None) {
                request_open(app.handle(), path);
            }
            #[cfg(debug_assertions)]
            introspection::start(app.handle());
            Ok(())
        })
        .on_menu_event(|app, event| {
            let id = event.id().as_ref();
            if let Some((event, index)) = id.split_once('#') {
                // A choice menu entry (`choice_item_id`): the event it belongs
                // to, with its index. The disabled placeholder has none.
                if let Ok(index) = index.parse::<usize>() {
                    let _ = app.emit(event, index);
                }
            } else if id == "editor-quit" {
                // Raises a close request the frontend can veto; with no
                // window left to ask, just exit.
                match app.get_webview_window("main") {
                    Some(window) => {
                        let _ = window.close();
                    }
                    None => app.exit(0),
                }
            } else if id.starts_with("editor-") {
                // Every other item's id is the app event the frontend listens for.
                let _ = app.emit(id, ());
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

#[cfg(test)]
mod tests {
    use super::*;
    use std::path::Path;

    fn argv(args: &[&str]) -> Vec<String> {
        args.iter().map(|arg| arg.to_string()).collect()
    }

    // A scratch folder holding `deck/deck.md`, removed when dropped.
    struct Scratch(std::path::PathBuf);

    impl Scratch {
        fn new(name: &str) -> Self {
            let root = std::env::temp_dir().join(format!("emiljs-{name}-{}", std::process::id()));
            std::fs::create_dir_all(root.join("deck")).unwrap();
            std::fs::write(root.join("deck").join("deck.md"), "# Title").unwrap();
            Scratch(root)
        }
    }

    impl Drop for Scratch {
        fn drop(&mut self) {
            let _ = std::fs::remove_dir_all(&self.0);
        }
    }

    #[test]
    fn path_from_args_takes_the_first_existing_non_flag_argument() {
        let scratch = Scratch::new("args-first");
        let deck = scratch.0.join("deck").join("deck.md");
        let deck = deck.to_string_lossy();
        let args = argv(&["editor", "--flag", "/no/such/path", &deck, "/"]);
        assert_eq!(path_from_args(&args, None), Some(deck.into_owned()));
    }

    #[test]
    fn path_from_args_skips_the_program_name() {
        let scratch = Scratch::new("args-program");
        let folder = scratch.0.join("deck").to_string_lossy().into_owned();
        // argv[0] exists too, but it is the program, not a deck to open.
        assert_eq!(path_from_args(&argv(&[&folder]), None), None);
    }

    #[test]
    fn path_from_args_is_none_without_a_usable_argument() {
        assert_eq!(path_from_args(&argv(&["editor"]), None), None);
        assert_eq!(
            path_from_args(&argv(&["editor", "--verbose", "/no/such/path"]), None),
            None
        );
    }

    #[test]
    fn path_from_args_resolves_relative_paths_against_the_launch_directory() {
        let scratch = Scratch::new("args-relative");
        let expected = scratch.0.join("deck").to_string_lossy().into_owned();
        let args = argv(&["editor", "deck"]);
        assert_eq!(path_from_args(&args, Some(&scratch.0)), Some(expected));
        // Without the launch directory the same argument does not exist here.
        assert_eq!(path_from_args(&args, Some(Path::new("/no/such/dir"))), None);
    }

    #[test]
    fn path_from_args_keeps_absolute_paths_whatever_the_launch_directory() {
        let scratch = Scratch::new("args-absolute");
        let deck = scratch.0.join("deck").to_string_lossy().into_owned();
        let args = argv(&["editor", &deck]);
        assert_eq!(
            path_from_args(&args, Some(Path::new("/elsewhere"))),
            Some(deck)
        );
    }
}
