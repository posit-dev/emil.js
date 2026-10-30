// Generated from `src/shortcuts/registry.ts` (issue #373): do not edit by hand.
// Regenerate with
//   UPDATE_ACCELERATORS=1 pnpm --filter @emiljs/editor-app exec vitest run test/nativeAccelerators.test.ts
// `nativeAccelerators.test.ts` fails when this file is stale.

/// The accelerator for the native menu item `id`, or `None` when it has none.
pub fn accelerator(id: &str) -> Option<&'static str> {
    Some(match id {
        "editor-shortcuts" => "CmdOrCtrl+/",
        "editor-new-deck" => "CmdOrCtrl+N",
        "editor-open-folder" => "CmdOrCtrl+O",
        "editor-save" => "CmdOrCtrl+S",
        "editor-save-as" => "CmdOrCtrl+Shift+S",
        "editor-undo" => "CmdOrCtrl+Z",
        "editor-redo" => "CmdOrCtrl+Shift+Z",
        "editor-find" => "CmdOrCtrl+F",
        "editor-find-replace" => "CmdOrCtrl+Alt+F",
        "editor-view-source" => "CmdOrCtrl+U",
        "editor-present" => "CmdOrCtrl+Shift+Enter",
        "editor-quit" => "CmdOrCtrl+Q",
        "editor-prev-slide" => "CmdOrCtrl+Alt+Left",
        "editor-next-slide" => "CmdOrCtrl+Alt+Right",
        "editor-deselect" => "CmdOrCtrl+Shift+A",
        "editor-zoom-in" => "CmdOrCtrl+=",
        "editor-zoom-out" => "CmdOrCtrl+-",
        "editor-zoom-reset" => "CmdOrCtrl+0",
        "editor-sidebar-slides" => "CmdOrCtrl+1",
        "editor-sidebar-elements" => "CmdOrCtrl+2",
        "editor-toggle-sidebar" => "CmdOrCtrl+\\",
        "editor-view-rulers" => "CmdOrCtrl+.",
        "editor-view-grid" => "CmdOrCtrl+'",
        "editor-view-snap-to-grid" => "CmdOrCtrl+Shift+'",
        "editor-view-guides" => "CmdOrCtrl+;",
        "editor-view-smart-guides" => "CmdOrCtrl+Shift+;",
        "editor-view-clear-guides" => "CmdOrCtrl+Shift+.",
        _ => return None,
    })
}
