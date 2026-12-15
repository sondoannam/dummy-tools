//! The app's own settings that the shell needs before any page loads: whether it
//! lives in the menu bar only. Kept in the app's config folder, never the user's files.

use std::fs;
use std::path::PathBuf;

use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Manager};

#[derive(Clone, Debug, Default, Deserialize, Serialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase", default)]
pub struct ShellSettings {
    /// No Dock icon on macOS, no taskbar button elsewhere; the tray is the way in.
    pub menu_bar_only: bool,
}

fn file(app: &AppHandle) -> Option<PathBuf> {
    app.path()
        .app_config_dir()
        .ok()
        .map(|dir| dir.join("shell.json"))
}

/// What was saved, or the defaults when nothing was or the file cannot be read.
pub fn load(app: &AppHandle) -> ShellSettings {
    file(app)
        .and_then(|path| fs::read_to_string(path).ok())
        .and_then(|text| parse(&text))
        .unwrap_or_default()
}

pub fn parse(text: &str) -> Option<ShellSettings> {
    serde_json::from_str(text).ok()
}

pub fn save(app: &AppHandle, settings: &ShellSettings) -> Result<(), String> {
    let path = file(app).ok_or("The app has no config folder")?;
    if let Some(dir) = path.parent() {
        fs::create_dir_all(dir).map_err(|e| e.to_string())?;
    }
    let text = serde_json::to_string_pretty(settings).map_err(|e| e.to_string())?;
    fs::write(path, text).map_err(|e| e.to_string())
}

/// Hide or show the app's Dock icon (macOS) or the main window's taskbar button.
pub fn apply(app: &AppHandle, settings: &ShellSettings) {
    #[cfg(target_os = "macos")]
    {
        let policy = if settings.menu_bar_only {
            tauri::ActivationPolicy::Accessory
        } else {
            tauri::ActivationPolicy::Regular
        };
        let _ = app.set_activation_policy(policy);
    }
    #[cfg(not(target_os = "macos"))]
    if let Some(main) = app.get_webview_window("main") {
        let _ = main.set_skip_taskbar(settings.menu_bar_only);
    }
}

/// The tray's text: a tooltip everywhere, one menu line per profile where the tray
/// cannot open the popover (Linux), and a short title next to the icon on macOS.
#[derive(Clone, Debug, Default, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct TraySummary {
    pub tooltip: String,
    pub lines: Vec<String>,
    pub title: Option<String>,
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn reads_saved_settings_and_ignores_what_it_does_not_know() {
        assert_eq!(
            parse(r#"{"menuBarOnly":true,"later":1}"#),
            Some(ShellSettings {
                menu_bar_only: true
            })
        );
        assert_eq!(parse("{}"), Some(ShellSettings::default()));
        assert_eq!(parse("not json"), None);
    }
}
