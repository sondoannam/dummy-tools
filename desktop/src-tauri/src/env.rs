//! The environment the core and the terminals start with.
//!
//! An app opened from the Dock, Finder or a desktop launcher does not get the PATH
//! that the user's shell sets up, so `claude`, `node` and friends are often missing.
//! We ask the login shell for its PATH once, with a time limit, and add the usual
//! install folders after it.

use std::collections::HashSet;
use std::env;
use std::path::PathBuf;

#[cfg(unix)]
const MARK: &str = "__DUMMIE_PATH__";

/// PATH for the core and the terminals it opens.
pub fn resolved_path() -> String {
    let mut parts: Vec<PathBuf> = Vec::new();
    #[cfg(unix)]
    if let Some(path) = login_shell_path() {
        parts.extend(env::split_paths(&path));
    }
    if let Some(path) = env::var_os("PATH") {
        parts.extend(env::split_paths(&path));
    }
    parts.extend(usual_folders());

    let mut seen = HashSet::new();
    let unique: Vec<PathBuf> = parts
        .into_iter()
        .filter(|p| !p.as_os_str().is_empty() && seen.insert(p.clone()))
        .collect();
    env::join_paths(unique)
        .map(|p| p.to_string_lossy().into_owned())
        .unwrap_or_else(|_| env::var("PATH").unwrap_or_default())
}

fn usual_folders() -> Vec<PathBuf> {
    let home = home();
    let mut list = Vec::new();
    if let Some(home) = &home {
        list.push(home.join(".local").join("bin"));
        list.push(home.join(".claude").join("local"));
        list.push(home.join(".bun").join("bin"));
        list.push(home.join(".npm-global").join("bin"));
        list.push(home.join(".volta").join("bin"));
    }
    #[cfg(target_os = "macos")]
    list.extend(["/opt/homebrew/bin", "/usr/local/bin"].map(PathBuf::from));
    #[cfg(target_os = "linux")]
    list.extend(["/usr/local/bin", "/home/linuxbrew/.linuxbrew/bin"].map(PathBuf::from));
    #[cfg(windows)]
    if let Some(appdata) = env::var_os("APPDATA") {
        list.push(PathBuf::from(appdata).join("npm"));
    }
    list
}

pub fn home() -> Option<PathBuf> {
    #[cfg(windows)]
    let key = "USERPROFILE";
    #[cfg(not(windows))]
    let key = "HOME";
    env::var_os(key).map(PathBuf::from)
}

/// The user's shell, as an interactive login shell would set it up.
#[cfg(unix)]
pub fn user_shell() -> String {
    env::var("SHELL")
        .ok()
        .filter(|s| !s.is_empty())
        .unwrap_or_else(|| {
            if cfg!(target_os = "macos") {
                "/bin/zsh"
            } else {
                "/bin/sh"
            }
            .to_string()
        })
}

#[cfg(unix)]
fn login_shell_path() -> Option<String> {
    use std::process::{Command, Stdio};
    use std::time::{Duration, Instant};

    let shell = user_shell();
    // Interactive too, since many people set PATH in .zshrc or .bashrc.
    let mut child = Command::new(&shell)
        .args(["-ilc", &format!("printf '{MARK}%s{MARK}' \"$PATH\"")])
        .env("DISABLE_AUTO_UPDATE", "true")
        .env("ZSH_TMUX_AUTOSTARTED", "true")
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::null())
        .spawn()
        .ok()?;

    let deadline = Instant::now() + Duration::from_secs(5);
    loop {
        match child.try_wait() {
            Ok(Some(_)) => break,
            Ok(None) if Instant::now() < deadline => std::thread::sleep(Duration::from_millis(25)),
            _ => {
                let _ = child.kill();
                let _ = child.wait();
                eprintln!("dummie: {shell} took too long to report PATH; using the app's own");
                return None;
            }
        }
    }
    let output = child.wait_with_output().ok()?;
    between_marks(&String::from_utf8_lossy(&output.stdout))
}

/// The text between the first two marks, so shell greetings around it are ignored.
#[cfg(unix)]
fn between_marks(text: &str) -> Option<String> {
    let start = text.find(MARK)? + MARK.len();
    let len = text[start..].find(MARK)?;
    let path = text[start..start + len].trim();
    (!path.is_empty()).then(|| path.to_string())
}

#[cfg(all(test, unix))]
mod tests {
    use super::*;

    #[test]
    fn ignores_shell_greetings() {
        let out = format!("Welcome!\n{MARK}/a/bin:/usr/bin{MARK}\nbye");
        assert_eq!(between_marks(&out).as_deref(), Some("/a/bin:/usr/bin"));
    }

    #[test]
    fn needs_both_marks() {
        assert_eq!(between_marks(&format!("{MARK}/a/bin")), None);
        assert_eq!(between_marks("nothing"), None);
    }

    #[test]
    fn resolved_path_keeps_the_apps_own_path() {
        let path = resolved_path();
        for part in env::split_paths(&env::var_os("PATH").unwrap()) {
            assert!(
                env::split_paths(&path).any(|p| p == part),
                "{part:?} is missing"
            );
        }
    }
}
