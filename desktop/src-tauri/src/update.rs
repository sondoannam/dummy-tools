//! Updates from GitHub Releases.
//!
//! Release builds carry the updater's settings (its public key and the `latest.json`
//! address on the `desktop-latest` release); local and pull request builds do not, so
//! the plugin is registered only when they are there and every command here says that
//! updates are off otherwise.

use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Mutex;

use serde::Serialize;
use tauri::{AppHandle, Manager, Runtime};
use tauri_plugin_updater::{Update, UpdaterExt};

/// What `update_check` answers.
#[derive(Debug, Serialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct UpdateView {
    /// The version running now.
    pub current: String,
    /// Whether this build can update itself at all.
    pub enabled: bool,
    /// A newer release, when there is one.
    pub available: Option<Available>,
}

#[derive(Debug, Serialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct Available {
    pub version: String,
    pub notes: Option<String>,
    /// RFC 3339, when the release gave one.
    pub date: Option<String>,
}

/// The update found by the last check, kept for `install`, and whether one is being
/// installed, so a second click or a later check cannot start another install.
#[derive(Default)]
pub struct Pending {
    update: Mutex<Option<Update>>,
    installing: AtomicBool,
}

/// Whether a configuration turns the updater on: it needs both a public key and
/// somewhere to look.
pub fn configured(updater: Option<&serde_json::Value>) -> bool {
    let Some(updater) = updater else {
        return false;
    };
    let pubkey = updater.get("pubkey").and_then(|v| v.as_str()).unwrap_or("");
    let endpoints = updater
        .get("endpoints")
        .and_then(|v| v.as_array())
        .map(|a| !a.is_empty())
        .unwrap_or(false);
    !pubkey.trim().is_empty() && endpoints
}

fn enabled<R: Runtime>(app: &AppHandle<R>) -> bool {
    configured(app.config().plugins.0.get("updater"))
}

pub async fn check<R: Runtime>(app: &AppHandle<R>) -> Result<UpdateView, String> {
    let current = app.package_info().version.to_string();
    if !enabled(app) {
        return Ok(UpdateView {
            current,
            enabled: false,
            available: None,
        });
    }
    let found = app
        .updater()
        .map_err(|e| e.to_string())?
        .check()
        .await
        .map_err(|e| e.to_string())?;
    let available = found.as_ref().map(|u| Available {
        version: u.version.clone(),
        notes: u.body.clone().filter(|b| !b.trim().is_empty()),
        date: u
            .raw_json
            .get("pub_date")
            .and_then(|d| d.as_str())
            .map(str::to_string),
    });
    *app.state::<Pending>().update.lock().unwrap() = found;
    Ok(UpdateView {
        current,
        enabled: true,
        available,
    })
}

/// Download and install the update the last check found. The caller restarts the app.
pub async fn install<R: Runtime>(app: &AppHandle<R>) -> Result<(), String> {
    if !enabled(app) {
        return Err("This build of dummie does not update itself.".into());
    }
    let pending = app.state::<Pending>();
    if pending.installing.swap(true, Ordering::SeqCst) {
        return Err("The update is already being installed.".into());
    }
    let Some(update) = pending.update.lock().unwrap().take() else {
        pending.installing.store(false, Ordering::SeqCst);
        return Err("Check for updates first.".into());
    };
    let result = update.download_and_install(|_, _| {}, || {}).await;
    if let Err(e) = result {
        // Keep the update for another try, unless a newer check has replaced it.
        pending.update.lock().unwrap().get_or_insert(update);
        pending.installing.store(false, Ordering::SeqCst);
        return Err(e.to_string());
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::configured;
    use serde_json::json;

    fn on(plugins: serde_json::Value) -> bool {
        configured(plugins.get("updater"))
    }

    #[test]
    fn off_without_updater_settings() {
        assert!(!on(json!({})));
        assert!(!on(json!({ "updater": {} })));
    }

    #[test]
    fn off_with_an_empty_key_or_no_endpoints() {
        assert!(!on(json!({
            "updater": { "pubkey": " ", "endpoints": ["https://example.com/latest.json"] }
        })));
        assert!(!on(json!({
            "updater": { "pubkey": "KEY", "endpoints": [] }
        })));
    }

    #[test]
    fn on_with_a_key_and_an_endpoint() {
        assert!(on(json!({
            "updater": { "pubkey": "KEY", "endpoints": ["https://example.com/latest.json"] }
        })));
    }
}
