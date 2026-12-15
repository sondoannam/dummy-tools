//! The Tauri shell around `dummie rpc`.
//!
//! The pages never touch files or start programs themselves. They ask the core through
//! the `rpc` command, and the shell does the few things only it can: open a terminal,
//! show a file, and run the menu bar popover.

mod env;
mod sidecar;
mod terminal;

use std::sync::Arc;

use serde_json::Value;
use tauri::menu::{MenuBuilder, MenuItemBuilder};
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use tauri::{AppHandle, Manager, RunEvent, State, WindowEvent};
use tauri_plugin_opener::OpenerExt;
use tauri_plugin_positioner::{Position, WindowExt};

use sidecar::{Core, RpcError};

/// The PATH worked out at start, for the core and for terminals.
struct SearchPath(String);

#[tauri::command]
async fn rpc(
    core: State<'_, Arc<Core>>,
    method: String,
    params: Option<Value>,
) -> Result<Value, RpcError> {
    core.call(&method, params.unwrap_or(Value::Null)).await
}

#[tauri::command]
fn open_terminal(
    request: terminal::TerminalRequest,
    path: State<'_, SearchPath>,
) -> Result<(), String> {
    terminal::open(&request, &path.0)
}

#[tauri::command]
fn terminals(path: State<'_, SearchPath>) -> Vec<terminal::TerminalChoice> {
    terminal::available(&path.0)
}

#[tauri::command]
fn reveal(app: AppHandle, path: String) -> Result<(), String> {
    app.opener()
        .reveal_item_in_dir(&path)
        .map_err(|e| e.to_string())
}

#[tauri::command]
fn show_main_window(app: AppHandle) {
    show_main(&app);
}

fn show_main(app: &AppHandle) {
    if let Some(tray) = app.get_webview_window("tray") {
        let _ = tray.hide();
    }
    if let Some(main) = app.get_webview_window("main") {
        let _ = main.unminimize();
        let _ = main.show();
        let _ = main.set_focus();
    }
}

fn toggle_popover(app: &AppHandle) {
    let Some(popover) = app.get_webview_window("tray") else {
        return;
    };
    if popover.is_visible().unwrap_or(false) {
        let _ = popover.hide();
        return;
    }
    // Next to the icon where the system reports where it is (macOS, Windows);
    // a corner of the screen otherwise.
    if popover.move_window(Position::TrayCenter).is_err() {
        let _ = popover.move_window(Position::TopRight);
    }
    let _ = popover.show();
    let _ = popover.set_focus();
}

fn tray(app: &AppHandle) -> tauri::Result<()> {
    let open = MenuItemBuilder::with_id("open", "Open dummie").build(app)?;
    let usage = MenuItemBuilder::with_id("usage", "Show usage").build(app)?;
    let quit = MenuItemBuilder::with_id("quit", "Quit dummie").build(app)?;
    let menu = MenuBuilder::new(app)
        .items(&[&open, &usage])
        .separator()
        .item(&quit)
        .build()?;

    let mut builder = TrayIconBuilder::with_id("main")
        .tooltip("dummie")
        .menu(&menu)
        // The left click opens the popover; the menu is on the right click.
        // Linux tray hosts send no clicks, so there the menu is all there is.
        .show_menu_on_left_click(cfg!(target_os = "linux"))
        .on_menu_event(|app, event| match event.id().as_ref() {
            "open" => show_main(app),
            "usage" => toggle_popover(app),
            "quit" => app.exit(0),
            _ => {}
        })
        .on_tray_icon_event(|tray, event| {
            tauri_plugin_positioner::on_tray_event(tray.app_handle(), &event);
            if let TrayIconEvent::Click {
                button: MouseButton::Left,
                button_state: MouseButtonState::Up,
                ..
            } = event
            {
                toggle_popover(tray.app_handle());
            }
        });
    if let Some(icon) = app.default_window_icon() {
        builder = builder.icon(icon.clone());
    }
    builder.build(app)?;
    Ok(())
}

/// `DUMMIE_SMOKE=1`: ask the core a few things, print the answers, and quit.
/// CI runs the built app this way to check that the sidecar starts and answers.
fn smoke(app: AppHandle, core: Arc<Core>) {
    tauri::async_runtime::spawn(async move {
        let cwd = std::env::current_dir().unwrap_or_default();
        let calls = [
            ("app.hello", serde_json::json!({ "client": "smoke" })),
            ("claude.store", serde_json::json!({})),
            ("claude.setup.matrix", serde_json::json!({})),
            ("claude.profiles.extra", serde_json::json!({})),
            (
                "claude.sessions.list",
                serde_json::json!({ "search": "smoke", "limit": 1 }),
            ),
            ("app.watch", serde_json::json!({})),
            ("usage.list", serde_json::json!({})),
            (
                "strucview.tree",
                serde_json::json!({ "dir": cwd, "level": 1 }),
            ),
            ("no.such", serde_json::json!({})),
        ];
        let mut ok = true;
        for (method, params) in calls {
            match core.call(method, params).await {
                Ok(result) => println!("{method}: {result}"),
                Err(error) => {
                    println!("{method}: error {} {}", error.code, error.message);
                    ok &= method == "no.such" && error.code == -32601;
                }
            }
        }
        app.exit(if ok { 0 } else { 1 });
    });
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let core = Arc::new(Core::default());

    let app = tauri::Builder::default()
        .plugin(tauri_plugin_shell::init())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_positioner::init())
        .manage(Arc::clone(&core))
        .setup(|app| {
            let handle = app.handle().clone();
            let core = Arc::clone(app.state::<Arc<Core>>().inner());
            // Asking the login shell can take a moment; the window shows meanwhile and
            // the first calls wait for the core.
            let path = env::resolved_path();
            app.manage(SearchPath(path.clone()));
            core.supervise(
                handle.clone(),
                vec![
                    ("PATH".into(), path),
                    ("DUMMIE_CLIENT".into(), "desktop".into()),
                ],
            );
            tray(&handle)?;
            if std::env::var_os("DUMMIE_SMOKE").is_some() {
                smoke(handle, core);
            }
            Ok(())
        })
        .on_window_event(|window, event| {
            // The popover goes away when it loses focus, like a menu.
            if window.label() == "tray" {
                if let WindowEvent::Focused(false) = event {
                    let _ = window.hide();
                }
            }
        })
        .invoke_handler(tauri::generate_handler![
            rpc,
            open_terminal,
            terminals,
            reveal,
            show_main_window
        ])
        .build(tauri::generate_context!())
        .expect("error while building the dummie app");

    app.run(move |_, event| {
        if let RunEvent::Exit = event {
            core.stop();
        }
    });
}
