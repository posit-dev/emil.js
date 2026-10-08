//! Dev-mode introspection server (issue #253): lets an external process (an
//! AI agent driving `pnpm --filter @emiljs/editor-app tauri dev`) query the
//! running app's navigation/document state and grab screenshots over plain
//! HTTP, instead of the human relaying "what slide are you on" by hand.
//!
//! Compiled only into debug builds (this whole module is behind
//! `#[cfg(debug_assertions)]` in `main.rs`, so `tauri build`'s release profile
//! never links it) and, even then, only starts listening when
//! `EMILJS_EDITOR_INTROSPECT` is set -- so a plain `tauri dev` without an
//! agent attached never opens a socket.
//!
//! State (slide index, source Markdown, ...) lives in React state in the
//! webview, not in this process, so the frontend pushes a copy over via the
//! `report_state` command whenever it changes (`App.tsx`). A slide-only
//! screenshot is the same shape in reverse: the HTTP handler asks the
//! frontend to capture its own `.slide[data-emiljs-current]` DOM node (an
//! `introspect:capture-slide` event) and blocks on a channel until
//! `submit_slide_screenshot` delivers the PNG bytes back, or the request
//! times out. The full-window screenshot needs no frontend involvement at
//! all: it's OS-level pixel capture via `xcap`, keyed off this process's pid.

use std::collections::HashMap;
use std::io::Cursor;
use std::sync::mpsc::{channel, Sender};
use std::sync::{Arc, Mutex};
use std::time::Duration;

use base64::Engine;
use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Emitter, Manager};
use xcap::image::DynamicImage;

const PORT: u16 = 4319;
const SLIDE_SCREENSHOT_TIMEOUT: Duration = Duration::from_secs(5);

/// Mirrors the subset of `App.tsx`'s React state worth exposing to an agent.
/// `camelCase` on the wire (both directions) to match the JS/JSON side.
#[derive(Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct IntrospectionState {
    pub current_index: usize,
    pub slide_count: usize,
    pub present_mode: bool,
    pub current_file: String,
    pub source_markdown: String,
    /// Just the current slide's own Markdown, so a consumer never has to
    /// re-derive "which slide am I on" by splitting `source_markdown` on
    /// `***` itself (fragile and easy to miscount -- that string can also
    /// appear inside a slide's own content with no special meaning there).
    pub current_slide_markdown: String,
    /// Whether the open deck has unsaved changes (issue #145).
    pub dirty: bool,
    /// `clean`, `dirty`, `saving` or `error`: the frontend's `SaveState`.
    pub save_state: String,
}

#[derive(Default)]
struct Shared {
    state: Mutex<IntrospectionState>,
    pending_slide_screenshots: Mutex<HashMap<String, Sender<Vec<u8>>>>,
}

#[tauri::command]
pub fn report_state(app: AppHandle, state: IntrospectionState) {
    if let Some(shared) = app.try_state::<Arc<Shared>>() {
        *shared.state.lock().unwrap() = state;
    }
}

#[tauri::command]
pub fn submit_slide_screenshot(app: AppHandle, request_id: String, png_base64: String) {
    let Some(shared) = app.try_state::<Arc<Shared>>().map(|s| s.inner().clone()) else {
        return;
    };
    let Ok(bytes) = base64::engine::general_purpose::STANDARD.decode(png_base64) else {
        return;
    };
    if let Some(tx) = shared
        .pending_slide_screenshots
        .lock()
        .unwrap()
        .remove(&request_id)
    {
        let _ = tx.send(bytes);
    };
}

/// Starts the introspection HTTP server on a background thread iff
/// `EMILJS_EDITOR_INTROSPECT` is set; a no-op otherwise.
pub fn start(app: &AppHandle) {
    if std::env::var_os("EMILJS_EDITOR_INTROSPECT").is_none() {
        return;
    }

    app.manage(Arc::new(Shared::default()));

    let app = app.clone();
    std::thread::spawn(move || {
        let server = match tiny_http::Server::http(("127.0.0.1", PORT)) {
            Ok(server) => server,
            Err(err) => {
                eprintln!(
                    "emil.js editor: introspection server failed to bind 127.0.0.1:{PORT}: {err}"
                );
                return;
            }
        };
        println!("emil.js editor: dev introspection listening on http://127.0.0.1:{PORT}");

        for request in server.incoming_requests() {
            handle_request(&app, request);
        }
    });
}

fn handle_request(app: &AppHandle, request: tiny_http::Request) {
    let shared = app.state::<Arc<Shared>>().inner().clone();
    match request.url() {
        "/state" => {
            let body = {
                let state = shared.state.lock().unwrap();
                serde_json::to_string(&*state).unwrap_or_else(|_| "{}".into())
            };
            respond_json(request, body);
        }
        "/screenshot/slide" => match capture_slide(app, &shared) {
            Some(png) => respond_png(request, png),
            None => respond_error(request, 504, "slide screenshot timed out"),
        },
        "/screenshot/window" => match capture_window(app) {
            Some(png) => respond_png(request, png),
            None => respond_error(request, 500, "window screenshot failed"),
        },
        _ => respond_error(request, 404, "not found"),
    }
}

fn respond_json(request: tiny_http::Request, body: String) {
    let header =
        tiny_http::Header::from_bytes(&b"Content-Type"[..], &b"application/json"[..]).unwrap();
    let _ = request.respond(tiny_http::Response::from_string(body).with_header(header));
}

fn respond_png(request: tiny_http::Request, bytes: Vec<u8>) {
    let header = tiny_http::Header::from_bytes(&b"Content-Type"[..], &b"image/png"[..]).unwrap();
    let _ = request.respond(tiny_http::Response::from_data(bytes).with_header(header));
}

fn respond_error(request: tiny_http::Request, status: u16, message: &str) {
    let _ = request.respond(
        tiny_http::Response::from_string(message).with_status_code(status),
    );
}

/// Round-trips through the frontend: ask it to capture the active slide's DOM
/// node and wait (with a timeout) for `submit_slide_screenshot` to deliver it.
fn capture_slide(app: &AppHandle, shared: &Shared) -> Option<Vec<u8>> {
    let request_id = format!("{}-{:?}", std::process::id(), std::time::Instant::now());
    let (tx, rx) = channel();
    shared
        .pending_slide_screenshots
        .lock()
        .unwrap()
        .insert(request_id.clone(), tx);

    let _ = app.emit("introspect:capture-slide", &request_id);
    let result = rx.recv_timeout(SLIDE_SCREENSHOT_TIMEOUT).ok();

    shared
        .pending_slide_screenshots
        .lock()
        .unwrap()
        .remove(&request_id);
    result
}

/// Pure OS-level pixel capture of the app's own window, matched by this
/// process's pid (there is exactly one window, "main", per `tauri.conf.json`).
fn capture_window(_app: &AppHandle) -> Option<Vec<u8>> {
    let pid = std::process::id();
    let windows = xcap::Window::all().ok()?;
    let window = windows.into_iter().find(|w| w.pid().ok() == Some(pid))?;
    let image = window.capture_image().ok()?;
    let mut bytes = Vec::new();
    DynamicImage::ImageRgba8(image)
        .write_to(&mut Cursor::new(&mut bytes), xcap::image::ImageFormat::Png)
        .ok()?;
    Some(bytes)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn state_round_trips_as_camel_case_json() {
        let state = IntrospectionState {
            current_index: 2,
            slide_count: 5,
            present_mode: true,
            current_file: "deck.md".into(),
            source_markdown: "# Title\n\n---\n\nSecond slide".into(),
            current_slide_markdown: "Second slide".into(),
            dirty: true,
            save_state: "dirty".into(),
        };

        let json = serde_json::to_string(&state).unwrap();
        assert!(json.contains("\"currentIndex\":2"));
        assert!(json.contains("\"dirty\":true"));
        assert!(json.contains("\"saveState\":\"dirty\""));
        assert!(json.contains("\"sourceMarkdown\""));
        assert!(json.contains("\"currentSlideMarkdown\""));

        let round_tripped: IntrospectionState = serde_json::from_str(&json).unwrap();
        assert_eq!(round_tripped.current_index, state.current_index);
        assert_eq!(round_tripped.slide_count, state.slide_count);
        assert_eq!(round_tripped.present_mode, state.present_mode);
        assert_eq!(round_tripped.current_file, state.current_file);
        assert_eq!(round_tripped.source_markdown, state.source_markdown);
        assert_eq!(
            round_tripped.current_slide_markdown,
            state.current_slide_markdown
        );
        assert_eq!(round_tripped.dirty, state.dirty);
        assert_eq!(round_tripped.save_state, state.save_state);
    }
}
