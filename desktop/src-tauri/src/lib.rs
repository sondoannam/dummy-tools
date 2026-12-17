//! The Tauri shell around `dummie rpc`.
//!
//! The pages never touch files or start programs themselves. They ask the core through
//! the `rpc` command, and the shell does the few things only it can: open a terminal,
//! show a file, and run the menu bar popover.

mod env;
mod picture;
mod pty;
mod shell;
mod sidecar;
mod terminal;
mod update;

use std::sync::Arc;

use serde_json::Value;
use tauri::menu::{Menu, MenuBuilder, MenuItemBuilder};
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use tauri::{AppHandle, Manager, RunEvent, State, WindowEvent, Wry};
use tauri_plugin_autostart::{MacosLauncher, ManagerExt};
use tauri_plugin_notification::NotificationExt;
use tauri_plugin_opener::OpenerExt;
use tauri_plugin_positioner::{Position, WindowExt};

use pty::{PtyEvent, Ptys};
use sidecar::{Core, RpcError};
use tauri::ipc::Channel;

/// The argument the login item starts the app with, so it opens in the menu bar only.
const HIDDEN: &str = "--hidden";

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
fn pty_open(
    request: terminal::TerminalRequest,
    cols: u16,
    rows: u16,
    on_event: Channel<PtyEvent>,
    ptys: State<'_, Arc<Ptys>>,
    path: State<'_, SearchPath>,
) -> Result<u32, String> {
    ptys.open(&request, &path.0, cols, rows, on_event)
}

#[tauri::command]
fn pty_write(id: u32, data: String, ptys: State<'_, Arc<Ptys>>) -> Result<(), String> {
    ptys.write(id, &data)
}

#[tauri::command]
fn pty_resize(id: u32, cols: u16, rows: u16, ptys: State<'_, Arc<Ptys>>) -> Result<(), String> {
    ptys.resize(id, cols, rows)
}

#[tauri::command]
fn pty_kill(id: u32, ptys: State<'_, Arc<Ptys>>) {
    ptys.kill(id);
}

/// Snap's "Use my wallpaper": the desktop picture's bytes.
#[tauri::command]
async fn desktop_wallpaper() -> Result<picture::Wallpaper, String> {
    tauri::async_runtime::spawn_blocking(picture::wallpaper)
        .await
        .map_err(|e| e.to_string())?
}

/// Snap's Save: the person picks the place in the system dialog; `None` when cancelled.
#[tauri::command]
async fn save_picture(
    app: AppHandle,
    name: String,
    base64: String,
) -> Result<Option<String>, String> {
    picture::save(app, name, base64).await
}

/// Snap's "Paste your clipboard": the clipboard's text, empty when there is none. Only the
/// main window may ask, and the read runs off the main thread: on Linux, reading text the
/// app's own webview copied can wait on the main thread and freeze the app.
#[tauri::command]
async fn clipboard_text(app: AppHandle, window: tauri::Window) -> Result<String, String> {
    if window.label() != "main" {
        return Err("Only the main window reads the clipboard.".into());
    }
    tauri::async_runtime::spawn_blocking(move || picture::clipboard_text(&app))
        .await
        .map_err(|e| e.to_string())
}

/// Snap's "Copy image": a PNG onto the clipboard.
#[tauri::command]
async fn copy_picture(app: AppHandle, base64: String) -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(move || picture::copy_png(&app, &base64))
        .await
        .map_err(|e| e.to_string())?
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

/// claude.ai's connectors page. Fixed here, so the page cannot ask the shell to open
/// anything else through this command.
const CONNECTORS_PAGE: &str = "https://claude.ai/settings/connectors";

#[tauri::command]
fn open_connectors_page(app: AppHandle) -> Result<(), String> {
    app.opener()
        .open_url(CONNECTORS_PAGE, None::<&str>)
        .map_err(|e| e.to_string())
}

#[tauri::command]
fn show_main_window(app: AppHandle) {
    show_main(&app);
}

#[tauri::command]
fn quit_app(app: AppHandle) {
    app.exit(0);
}

#[tauri::command]
async fn update_check(app: AppHandle) -> Result<update::UpdateView, String> {
    update::check(&app).await
}

/// Install the update the last check found, then start the new version.
#[tauri::command]
async fn update_install(
    app: AppHandle,
    ptys: State<'_, Arc<Ptys>>,
    core: State<'_, Arc<Core>>,
) -> Result<(), String> {
    update::install(&app).await?;
    // Windows installers end the app themselves; elsewhere restart it here, closing
    // the tabs and the core first as Quit would.
    ptys.kill_all();
    core.stop();
    app.restart()
}

#[derive(serde::Serialize)]
#[serde(rename_all = "camelCase")]
struct ShellView {
    menu_bar_only: bool,
    start_at_login: bool,
}

#[tauri::command]
fn shell_settings(app: AppHandle) -> ShellView {
    ShellView {
        menu_bar_only: shell::load(&app).menu_bar_only,
        start_at_login: app.autolaunch().is_enabled().unwrap_or(false),
    }
}

#[tauri::command]
fn set_menu_bar_only(app: AppHandle, on: bool) -> Result<(), String> {
    let settings = shell::ShellSettings { menu_bar_only: on };
    shell::save(&app, &settings)?;
    shell::apply(&app, &settings);
    Ok(())
}

#[tauri::command]
fn set_start_at_login(app: AppHandle, on: bool) -> Result<bool, String> {
    let launcher = app.autolaunch();
    let done = if on {
        launcher.enable()
    } else {
        launcher.disable()
    };
    done.map_err(|e| e.to_string())?;
    launcher.is_enabled().map_err(|e| e.to_string())
}

#[tauri::command]
fn notify(app: AppHandle, title: String, body: String) -> Result<(), String> {
    app.notification()
        .builder()
        .title(title)
        .body(body)
        .show()
        .map_err(|e| e.to_string())
}

/// Put glass behind the calling window, or take it away: Liquid Glass on macOS 26,
/// vibrancy before that, nothing elsewhere. The page decides which parts let it through.
#[tauri::command]
fn set_glass(window: tauri::WebviewWindow, on: bool) -> Result<(), String> {
    #[cfg(target_os = "macos")]
    {
        use tauri_plugin_liquid_glass::{GlassMaterialVariant, LiquidGlassConfig, LiquidGlassExt};
        let popover = window.label() == "tray";
        let config = LiquidGlassConfig {
            enabled: on,
            // The popover is a floating panel with rounded corners; the main window is not
            corner_radius: if popover { 12.0 } else { 0.0 },
            variant: if popover {
                GlassMaterialVariant::Regular
            } else {
                GlassMaterialVariant::Sidebar
            },
            ..Default::default()
        };
        window
            .app_handle()
            .liquid_glass()
            .set_effect(&window, config)
            .map_err(|e| e.to_string())
    }
    #[cfg(not(target_os = "macos"))]
    {
        let _ = (window, on);
        Ok(())
    }
}

/// The app icon's looks, as the Settings screen names them.
fn app_icon_png(name: &str) -> Option<&'static [u8]> {
    match name {
        "marker" => Some(include_bytes!("../icons/appearance/marker.png")),
        "badge" => Some(include_bytes!("../icons/appearance/badge.png")),
        "hand" => Some(include_bytes!("../icons/appearance/hand.png")),
        _ => None,
    }
}

/// Show another look of the app icon while the app runs: the Dock icon on macOS,
/// the windows' (and the tray's) icon elsewhere. The bundle's own icon stays as built.
#[tauri::command]
fn set_app_icon(app: AppHandle, name: String) -> Result<(), String> {
    let png = app_icon_png(&name).ok_or_else(|| format!("no app icon named {name}"))?;
    #[cfg(target_os = "macos")]
    {
        let (done, wait) = std::sync::mpsc::channel();
        app.run_on_main_thread(move || {
            let _ = done.send(set_dock_icon(png));
        })
        .map_err(|e| e.to_string())?;
        wait.recv().map_err(|e| e.to_string())?
    }
    #[cfg(not(target_os = "macos"))]
    {
        let image = tauri::image::Image::from_bytes(png).map_err(|e| e.to_string())?;
        for window in app.webview_windows().values() {
            window.set_icon(image.clone()).map_err(|e| e.to_string())?;
        }
        if let Some(tray) = app.tray_by_id("main") {
            tray.set_icon(Some(image)).map_err(|e| e.to_string())?;
        }
        Ok(())
    }
}

#[cfg(target_os = "macos")]
fn set_dock_icon(png: &'static [u8]) -> Result<(), String> {
    use objc2::AllocAnyThread;
    use objc2::MainThreadMarker;
    use objc2_app_kit::{NSApplication, NSImage};
    use objc2_foundation::NSData;

    let mtm = MainThreadMarker::new().ok_or("not on the main thread")?;
    let data = NSData::with_bytes(png);
    let image = NSImage::initWithData(NSImage::alloc(), &data).ok_or("could not read the icon")?;
    let app = NSApplication::sharedApplication(mtm);
    // SAFETY: on the main thread, with a valid image.
    unsafe { app.setApplicationIconImage(Some(&image)) };
    Ok(())
}

#[tauri::command]
fn set_tray_summary(app: AppHandle, summary: shell::TraySummary) -> Result<(), String> {
    let Some(tray) = app.tray_by_id("main") else {
        return Ok(());
    };
    let tooltip = if summary.tooltip.is_empty() {
        "dummie".to_string()
    } else {
        summary.tooltip
    };
    tray.set_tooltip(Some(tooltip)).map_err(|e| e.to_string())?;
    #[cfg(target_os = "macos")]
    tray.set_title(summary.title).map_err(|e| e.to_string())?;
    // Linux trays open only the menu, so the profiles go there.
    if cfg!(target_os = "linux") {
        let menu = tray_menu(&app, &summary.lines).map_err(|e| e.to_string())?;
        tray.set_menu(Some(menu)).map_err(|e| e.to_string())?;
    }
    Ok(())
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

/// The tray menu: one line per profile when given (Linux), then Open and Quit.
fn tray_menu(app: &AppHandle, lines: &[String]) -> tauri::Result<Menu<Wry>> {
    let mut builder = MenuBuilder::new(app);
    for (i, line) in lines.iter().enumerate() {
        let item = MenuItemBuilder::with_id(format!("line-{i}"), line)
            .enabled(false)
            .build(app)?;
        builder = builder.item(&item);
    }
    if !lines.is_empty() {
        builder = builder.separator();
    }
    let open = MenuItemBuilder::with_id("open", "Open dummie").build(app)?;
    let usage = MenuItemBuilder::with_id("usage", "Show usage").build(app)?;
    let quit = MenuItemBuilder::with_id("quit", "Quit dummie").build(app)?;
    builder
        .items(&[&open, &usage])
        .separator()
        .item(&quit)
        .build()
}

fn tray(app: &AppHandle) -> tauri::Result<()> {
    let menu = tray_menu(app, &[])?;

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
    // On macOS the menu bar icon is a black template image, which macOS tints
    // to match the menu bar, light or dark. Other systems show the app icon.
    #[cfg(target_os = "macos")]
    {
        builder = builder.icon_templated(tauri::image::Image::from_bytes(include_bytes!(
            "../icons/tray-template.png"
        ))?);
    }
    #[cfg(not(target_os = "macos"))]
    if let Some(icon) = app.default_window_icon() {
        builder = builder.icon(icon.clone());
    }
    builder.build(app)?;
    Ok(())
}

/// `DUMMIE_SMOKE=1`: ask the core a few things, print the answers, and quit.
/// CI runs the built app this way to check that the sidecar starts and answers.
fn smoke(app: AppHandle, core: Arc<Core>, ptys: Arc<Ptys>, path: String) {
    tauri::async_runtime::spawn(async move {
        let updates = update::configured(app.config().plugins.0.get("updater"));
        println!("updates: {}", if updates { "on" } else { "off" });
        let pty_ok = smoke_pty(&ptys, &path).await;
        // Snap's wallpaper read, on a real desktop of each OS. A runner may have none.
        match tauri::async_runtime::spawn_blocking(picture::wallpaper).await {
            Ok(Ok(w)) => println!(
                "wallpaper: {} {} {}",
                w.mime,
                w.base64.len() / 4 * 3,
                w.name
            ),
            Ok(Err(e)) => println!("wallpaper: none ({e})"),
            Err(e) => println!("wallpaper: none ({e})"),
        }
        println!("pty: {}", if pty_ok { "ok" } else { "no output" });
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
            ("claude.env", serde_json::json!({ "profile": "main" })),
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
        app.exit(if ok && pty_ok { 0 } else { 1 });
    });
}

/// Start a tab that runs `echo` in place of Claude Code and wait for its words.
async fn smoke_pty(ptys: &Ptys, path: &str) -> bool {
    use tauri::ipc::InvokeResponseBody;
    let seen = Arc::new(std::sync::Mutex::new(String::new()));
    let sink = Arc::clone(&seen);
    let channel: Channel<PtyEvent> = Channel::new(move |body| {
        if let InvokeResponseBody::Json(json) = body {
            sink.lock().unwrap().push_str(&json);
        }
        Ok(())
    });
    let request: terminal::TerminalRequest = match serde_json::from_value(serde_json::json!({
        "configDir": "",
        "isDefault": true,
        "args": ["dummie-pty-ok"],
        "claude": "echo",
    })) {
        Ok(r) => r,
        Err(_) => return false,
    };
    let id = match ptys.open(&request, path, 80, 24, channel) {
        Ok(id) => id,
        Err(error) => {
            println!("pty: could not start: {error}");
            return false;
        }
    };
    let mut ok = false;
    let mut answered = false;
    for _ in 0..100 {
        tokio::time::sleep(std::time::Duration::from_millis(100)).await;
        let text = seen.lock().unwrap().clone();
        // Output arrives base64 in pieces: decode what came and look for the words.
        let decoded: String = text
            .split("\"data\":\"")
            .skip(1)
            .filter_map(|part| part.split('"').next())
            .filter_map(|b64| {
                base64::Engine::decode(&base64::engine::general_purpose::STANDARD, b64).ok()
            })
            .map(|bytes| String::from_utf8_lossy(&bytes).into_owned())
            .collect();
        // Windows' ConPTY asks where the cursor is and waits for the answer, which
        // xterm.js gives in the app.
        if !answered && decoded.contains("\x1b[6n") {
            answered = true;
            let _ = ptys.write(id, "\x1b[1;1R");
        }
        if decoded.contains("dummie-pty-ok") {
            ok = true;
            break;
        }
    }
    ptys.kill(id);
    ok
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let core = Arc::new(Core::default());
    let ptys = Arc::new(Ptys::default());

    let context = tauri::generate_context!();
    let updates = update::configured(context.config().plugins.0.get("updater"));

    let mut builder = tauri::Builder::default();
    // A second launch (from the Dock, a shortcut or login) shows the app already running.
    #[cfg(desktop)]
    {
        builder = builder.plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| {
            show_main(app);
        }));
    }
    #[cfg(target_os = "macos")]
    {
        builder = builder.plugin(tauri_plugin_liquid_glass::init());
    }
    // Only release builds know where updates come from (see update.rs).
    if updates {
        builder = builder.plugin(tauri_plugin_updater::Builder::new().build());
    }
    let app = builder
        .plugin(tauri_plugin_autostart::init(
            MacosLauncher::LaunchAgent,
            Some(vec![HIDDEN]),
        ))
        .plugin(tauri_plugin_notification::init())
        .plugin(tauri_plugin_shell::init())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_clipboard_manager::init())
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_positioner::init())
        .manage(Arc::clone(&core))
        .manage(Arc::clone(&ptys))
        .manage(update::Pending::default())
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
                    ("PATH".into(), path.clone()),
                    ("DUMMIE_CLIENT".into(), "desktop".into()),
                ],
            );
            tray(&handle)?;
            let settings = shell::load(&handle);
            shell::apply(&handle, &settings);
            let smoking = std::env::var_os("DUMMIE_SMOKE").is_some();
            // Started at login: stay in the menu bar until asked for.
            if !smoking && !std::env::args().any(|a| a == HIDDEN) {
                show_main(&handle);
            }
            if smoking {
                let ptys = Arc::clone(app.state::<Arc<Ptys>>().inner());
                smoke(handle, core, ptys, path);
            }
            Ok(())
        })
        .on_window_event(|window, event| match (window.label(), event) {
            // The popover goes away when it loses focus, like a menu.
            ("tray", WindowEvent::Focused(false)) => {
                let _ = window.hide();
            }
            // Closing the main window keeps the app in the menu bar; Quit ends it.
            ("main", WindowEvent::CloseRequested { api, .. }) => {
                api.prevent_close();
                let _ = window.hide();
            }
            _ => {}
        })
        .invoke_handler(tauri::generate_handler![
            rpc,
            open_terminal,
            terminals,
            reveal,
            open_connectors_page,
            show_main_window,
            quit_app,
            shell_settings,
            set_menu_bar_only,
            set_start_at_login,
            notify,
            set_tray_summary,
            set_glass,
            set_app_icon,
            pty_open,
            pty_write,
            pty_resize,
            pty_kill,
            update_check,
            update_install,
            desktop_wallpaper,
            save_picture,
            clipboard_text,
            copy_picture
        ])
        .build(context)
        .expect("error while building the dummie app");

    app.run(move |_app, event| match event {
        RunEvent::Exit => {
            ptys.kill_all();
            core.stop();
        }
        // A click on the Dock icon brings back a hidden main window.
        #[cfg(target_os = "macos")]
        RunEvent::Reopen {
            has_visible_windows: false,
            ..
        } => show_main(_app),
        _ => {}
    });
}
