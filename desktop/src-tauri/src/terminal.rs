//! Opens Claude Code for a profile in the user's own terminal.
//!
//! Each terminal is started with a command line we build here. Every value that comes
//! from the page (folder, program, arguments) is quoted for the shell that runs it, so
//! nothing in it is read as a command.

use std::path::{Path, PathBuf};
use std::process::Command;

use serde::{Deserialize, Serialize};

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TerminalRequest {
    /// The profile's config folder, set as CLAUDE_CONFIG_DIR.
    pub config_dir: String,
    /// The default profile runs with CLAUDE_CONFIG_DIR unset.
    #[serde(default)]
    pub is_default: bool,
    #[serde(default)]
    pub cwd: Option<String>,
    #[serde(default)]
    pub args: Vec<String>,
    /// A terminal id from [`available`], or "auto".
    #[serde(default)]
    pub terminal: Option<String>,
    /// The program to run instead of `claude`.
    #[serde(default)]
    pub claude: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
pub struct TerminalChoice {
    pub id: &'static str,
    pub name: &'static str,
}

struct Known {
    id: &'static str,
    name: &'static str,
    /// macOS: the app bundle; elsewhere: the program on PATH.
    find: &'static str,
}

#[cfg(target_os = "macos")]
const KNOWN: &[Known] = &[
    Known {
        id: "terminal",
        name: "Terminal",
        find: "Terminal.app",
    },
    Known {
        id: "iterm2",
        name: "iTerm2",
        find: "iTerm.app",
    },
    Known {
        id: "ghostty",
        name: "Ghostty",
        find: "Ghostty.app",
    },
    Known {
        id: "wezterm",
        name: "WezTerm",
        find: "WezTerm.app",
    },
];

#[cfg(all(unix, not(target_os = "macos")))]
const KNOWN: &[Known] = &[
    Known {
        id: "x-terminal-emulator",
        name: "System default",
        find: "x-terminal-emulator",
    },
    Known {
        id: "gnome-terminal",
        name: "GNOME Terminal",
        find: "gnome-terminal",
    },
    Known {
        id: "konsole",
        name: "Konsole",
        find: "konsole",
    },
    Known {
        id: "xfce4-terminal",
        name: "Xfce Terminal",
        find: "xfce4-terminal",
    },
    Known {
        id: "ghostty",
        name: "Ghostty",
        find: "ghostty",
    },
    Known {
        id: "kitty",
        name: "kitty",
        find: "kitty",
    },
    Known {
        id: "alacritty",
        name: "Alacritty",
        find: "alacritty",
    },
    Known {
        id: "wezterm",
        name: "WezTerm",
        find: "wezterm",
    },
    Known {
        id: "foot",
        name: "foot",
        find: "foot",
    },
    Known {
        id: "xterm",
        name: "xterm",
        find: "xterm",
    },
];

#[cfg(windows)]
const KNOWN: &[Known] = &[
    Known {
        id: "windows-terminal",
        name: "Windows Terminal",
        find: "wt.exe",
    },
    Known {
        id: "powershell",
        name: "PowerShell",
        find: "powershell.exe",
    },
];

/// Terminals installed on this computer, in the order "auto" tries them.
pub fn available(path: &str) -> Vec<TerminalChoice> {
    KNOWN
        .iter()
        .filter(|k| installed(k, path))
        .map(|k| TerminalChoice {
            id: k.id,
            name: k.name,
        })
        .collect()
}

#[cfg(target_os = "macos")]
fn installed(k: &Known, _path: &str) -> bool {
    if k.id == "terminal" {
        return true;
    }
    let mut places = vec![PathBuf::from("/Applications")];
    if let Some(home) = crate::env::home() {
        places.push(home.join("Applications"));
    }
    places.iter().any(|p| p.join(k.find).exists())
}

#[cfg(not(target_os = "macos"))]
fn installed(k: &Known, path: &str) -> bool {
    if cfg!(windows) && k.id == "powershell" {
        return true;
    }
    which(k.find, path).is_some()
}

#[cfg_attr(target_os = "macos", allow(dead_code))]
fn which(program: &str, path: &str) -> Option<PathBuf> {
    std::env::split_paths(path)
        .map(|dir| dir.join(program))
        .find(|file| file.is_file())
}

/// Refuse a request whose folders cannot be right before anything starts.
pub fn check(request: &TerminalRequest) -> Result<(), String> {
    if !request.is_default && !Path::new(&request.config_dir).is_absolute() {
        return Err("The profile folder must be a full path.".into());
    }
    if let Some(cwd) = &request.cwd {
        if !Path::new(cwd).is_dir() {
            return Err(format!("The folder {cwd} does not exist."));
        }
    }
    Ok(())
}

/// The program and arguments for a tab inside the app: Claude Code for the profile,
/// then the user's shell, so the tab stays open when Claude Code ends.
#[cfg(unix)]
pub fn embedded_argv(request: &TerminalRequest) -> Vec<String> {
    shell_args(request)
}

#[cfg(windows)]
pub fn embedded_argv(request: &TerminalRequest) -> Vec<String> {
    let mut argv = vec!["powershell.exe".to_string()];
    argv.extend(powershell_args(request));
    argv
}

pub fn open(request: &TerminalRequest, path: &str) -> Result<(), String> {
    check(request)?;
    let wanted = request.terminal.as_deref().unwrap_or("auto");
    let choices = available(path);
    let id = if wanted == "auto" {
        choices
            .first()
            .map(|c| c.id)
            .ok_or("No terminal was found on this computer.")?
    } else {
        choices
            .iter()
            .find(|c| c.id == wanted)
            .map(|c| c.id)
            .ok_or_else(|| format!("The terminal \"{wanted}\" is not installed."))?
    };
    let mut command = launch(id, request);
    command.env("PATH", path);
    command
        .spawn()
        .map(|_| ())
        .map_err(|e| format!("Could not start {id}: {e}"))
}

fn program(request: &TerminalRequest) -> &str {
    request
        .claude
        .as_deref()
        .map(str::trim)
        .filter(|p| !p.is_empty())
        .unwrap_or("claude")
}

/// Quote a value for a POSIX shell.
#[cfg_attr(windows, allow(dead_code))]
fn sh_quote(value: &str) -> String {
    format!("'{}'", value.replace('\'', r"'\''"))
}

/// The POSIX shell line that starts Claude Code for the profile.
#[cfg_attr(windows, allow(dead_code))]
fn posix_line(request: &TerminalRequest) -> String {
    let mut line = String::new();
    if let Some(cwd) = &request.cwd {
        line.push_str(&format!("cd -- {} && ", sh_quote(cwd)));
    }
    if request.is_default {
        line.push_str("env -u CLAUDE_CONFIG_DIR ");
    } else {
        line.push_str(&format!(
            "CLAUDE_CONFIG_DIR={} ",
            sh_quote(&request.config_dir)
        ));
    }
    line.push_str(&sh_quote(program(request)));
    for arg in &request.args {
        line.push(' ');
        line.push_str(&sh_quote(arg));
    }
    line
}

/// For terminals that run one command: keep the window open with a shell afterwards.
#[cfg(unix)]
fn shell_args(request: &TerminalRequest) -> Vec<String> {
    let shell = crate::env::user_shell();
    let line = format!("{}; exec {} -l", posix_line(request), sh_quote(&shell));
    vec![shell, "-lc".into(), line]
}

#[cfg(target_os = "macos")]
fn launch(id: &str, request: &TerminalRequest) -> Command {
    let line = posix_line(request);
    let applescript = |s: &str| format!("\"{}\"", s.replace('\\', "\\\\").replace('"', "\\\""));
    match id {
        "iterm2" => {
            let mut c = Command::new("osascript");
            c.args([
                "-e",
                "tell application \"iTerm\"",
                "-e",
                "set w to (create window with default profile)",
                "-e",
                &format!(
                    "tell current session of w to write text {}",
                    applescript(&line)
                ),
                "-e",
                "activate",
                "-e",
                "end tell",
            ]);
            c
        }
        "ghostty" | "wezterm" => {
            let mut c = Command::new("open");
            let app = if id == "ghostty" {
                "Ghostty"
            } else {
                "WezTerm"
            };
            c.args(["-na", app, "--args"]);
            if id == "wezterm" {
                c.args(["start", "--"]);
            } else {
                c.arg("-e");
            }
            c.args(shell_args(request));
            c
        }
        _ => {
            let mut c = Command::new("osascript");
            c.args([
                "-e",
                &format!(
                    "tell application \"Terminal\" to do script {}",
                    applescript(&line)
                ),
                "-e",
                "tell application \"Terminal\" to activate",
            ]);
            c
        }
    }
}

#[cfg(all(unix, not(target_os = "macos")))]
fn launch(id: &str, request: &TerminalRequest) -> Command {
    let mut c = Command::new(id);
    match id {
        "gnome-terminal" => {
            c.arg("--");
        }
        "wezterm" => {
            c.args(["start", "--"]);
        }
        "kitty" | "foot" => {}
        "xfce4-terminal" => {
            c.arg("-x");
        }
        // konsole, alacritty, ghostty, xterm, x-terminal-emulator
        _ => {
            c.arg("-e");
        }
    }
    c.args(shell_args(request));
    c
}

/// PowerShell arguments that run Claude Code for the profile and keep the shell open.
#[cfg(windows)]
fn powershell_args(request: &TerminalRequest) -> Vec<String> {
    use base64::Engine;

    let ps = |s: &str| format!("'{}'", s.replace('\'', "''"));
    let mut script = String::new();
    if let Some(cwd) = &request.cwd {
        script.push_str(&format!("Set-Location -LiteralPath {}; ", ps(cwd)));
    }
    if request.is_default {
        script.push_str("Remove-Item Env:CLAUDE_CONFIG_DIR -ErrorAction SilentlyContinue; ");
    } else {
        script.push_str(&format!(
            "$env:CLAUDE_CONFIG_DIR = {}; ",
            ps(&request.config_dir)
        ));
    }
    script.push_str(&format!("& {}", ps(program(request))));
    for arg in &request.args {
        script.push(' ');
        script.push_str(&ps(arg));
    }
    // -EncodedCommand takes UTF-16LE in base64, so no quoting survives to cmd or wt.
    let utf16: Vec<u8> = script.encode_utf16().flat_map(u16::to_le_bytes).collect();
    let encoded = base64::engine::general_purpose::STANDARD.encode(utf16);
    vec![
        "-NoExit".into(),
        "-NoLogo".into(),
        "-EncodedCommand".into(),
        encoded,
    ]
}

#[cfg(windows)]
fn launch(id: &str, request: &TerminalRequest) -> Command {
    use std::os::windows::process::CommandExt;
    const CREATE_NEW_CONSOLE: u32 = 0x0000_0010;

    let ps_args = powershell_args(request);
    if id == "windows-terminal" {
        let mut c = Command::new("wt.exe");
        c.args(["new-tab", "powershell.exe"]).args(&ps_args);
        c
    } else {
        let mut c = Command::new("powershell.exe");
        c.args(&ps_args).creation_flags(CREATE_NEW_CONSOLE);
        c
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn request(dir: &str, args: &[&str]) -> TerminalRequest {
        TerminalRequest {
            config_dir: dir.into(),
            is_default: false,
            cwd: Some("/tmp/it's here".into()),
            args: args.iter().map(|s| s.to_string()).collect(),
            terminal: None,
            claude: None,
        }
    }

    #[test]
    fn quotes_every_value() {
        let line = posix_line(&request(
            "/home/a/.claude-work",
            &["--resume", "x; rm -rf ~"],
        ));
        assert_eq!(
            line,
            "cd -- '/tmp/it'\\''s here' && CLAUDE_CONFIG_DIR='/home/a/.claude-work' 'claude' '--resume' 'x; rm -rf ~'"
        );
    }

    #[test]
    fn default_profile_unsets_the_variable() {
        let mut r = request("/home/a/.claude", &[]);
        r.is_default = true;
        r.cwd = None;
        r.claude = Some(" /opt/claude ".into());
        assert_eq!(posix_line(&r), "env -u CLAUDE_CONFIG_DIR '/opt/claude'");
    }

    #[test]
    fn refuses_a_relative_profile_folder() {
        let mut r = request("relative", &[]);
        r.cwd = None;
        assert!(open(&r, "").unwrap_err().contains("full path"));
    }
}
