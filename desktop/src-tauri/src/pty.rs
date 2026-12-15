//! Terminal tabs inside the app: one pseudo-terminal per tab, running Claude Code for
//! a profile and then the user's shell. The page draws it with xterm.js; output goes
//! to the page over a channel and keystrokes come back through `write`.

use std::collections::HashMap;
use std::io::{Read, Write};
use std::sync::atomic::{AtomicU32, Ordering};
use std::sync::{Arc, Mutex};
use std::thread;

use base64::Engine;
use portable_pty::{native_pty_system, ChildKiller, CommandBuilder, MasterPty, PtySize};
use serde::Serialize;
use tauri::ipc::Channel;

use crate::terminal::{self, TerminalRequest};

/// What a tab hears from its terminal.
#[derive(Clone, Serialize)]
#[serde(tag = "kind", rename_all = "camelCase")]
pub enum PtyEvent {
    /// Output bytes, base64 so a character split across two reads survives.
    Data { data: String },
    /// The shell ended; the tab shows it and stays until closed.
    Exit { code: Option<u32> },
}

struct Open {
    writer: Box<dyn Write + Send>,
    master: Box<dyn MasterPty + Send>,
    killer: Box<dyn ChildKiller + Send + Sync>,
}

#[derive(Default)]
pub struct Ptys {
    next: AtomicU32,
    open: Arc<Mutex<HashMap<u32, Open>>>,
}

fn size(cols: u16, rows: u16) -> PtySize {
    PtySize {
        rows: rows.max(2),
        cols: cols.max(10),
        pixel_width: 0,
        pixel_height: 0,
    }
}

impl Ptys {
    pub fn open(
        &self,
        request: &TerminalRequest,
        path: &str,
        cols: u16,
        rows: u16,
        events: Channel<PtyEvent>,
    ) -> Result<u32, String> {
        terminal::check(request)?;
        let argv = terminal::embedded_argv(request);
        let (program, args) = argv.split_first().ok_or("Nothing to run")?;

        let pair = native_pty_system()
            .openpty(size(cols, rows))
            .map_err(|e| format!("Could not open a terminal: {e}"))?;
        let mut command = CommandBuilder::new(program);
        command.args(args);
        command.env("PATH", path);
        command.env("TERM", "xterm-256color");
        command.env("COLORTERM", "truecolor");
        if let Some(cwd) = request.cwd.as_deref().filter(|c| !c.is_empty()) {
            command.cwd(cwd);
        } else if let Some(home) =
            std::env::var_os("HOME").or_else(|| std::env::var_os("USERPROFILE"))
        {
            command.cwd(home);
        }
        let mut child = pair
            .slave
            .spawn_command(command)
            .map_err(|e| format!("Could not start {program}: {e}"))?;
        // Only the child holds the other end now, so reads end when it exits.
        drop(pair.slave);

        let mut reader = pair.master.try_clone_reader().map_err(|e| e.to_string())?;
        let writer = pair.master.take_writer().map_err(|e| e.to_string())?;
        let id = self.next.fetch_add(1, Ordering::Relaxed) + 1;
        self.open.lock().unwrap().insert(
            id,
            Open {
                writer,
                master: pair.master,
                killer: child.clone_killer(),
            },
        );

        let open = Arc::clone(&self.open);
        thread::spawn(move || {
            // When the shell ends, drop our end too: Windows keeps the terminal open
            // (and the read below waiting) until every handle to it is closed.
            let waiter = thread::spawn(move || {
                let code = child.wait().ok().map(|s| s.exit_code());
                open.lock().unwrap().remove(&id);
                code
            });
            let mut buf = [0u8; 16 * 1024];
            loop {
                match reader.read(&mut buf) {
                    Ok(0) | Err(_) => break,
                    Ok(n) => {
                        let data = base64::engine::general_purpose::STANDARD.encode(&buf[..n]);
                        if events.send(PtyEvent::Data { data }).is_err() {
                            break;
                        }
                    }
                }
            }
            let code = waiter.join().ok().flatten();
            let _ = events.send(PtyEvent::Exit { code });
        });
        Ok(id)
    }

    pub fn write(&self, id: u32, data: &str) -> Result<(), String> {
        let mut open = self.open.lock().unwrap();
        let tab = open.get_mut(&id).ok_or("That terminal has ended")?;
        tab.writer
            .write_all(data.as_bytes())
            .and_then(|()| tab.writer.flush())
            .map_err(|e| e.to_string())
    }

    pub fn resize(&self, id: u32, cols: u16, rows: u16) -> Result<(), String> {
        let open = self.open.lock().unwrap();
        match open.get(&id) {
            Some(tab) => tab
                .master
                .resize(size(cols, rows))
                .map_err(|e| e.to_string()),
            None => Ok(()),
        }
    }

    pub fn kill(&self, id: u32) {
        if let Some(mut tab) = self.open.lock().unwrap().remove(&id) {
            let _ = tab.killer.kill();
        }
    }

    /// Every tab's shell ends with the app.
    pub fn kill_all(&self) {
        for (_, mut tab) in self.open.lock().unwrap().drain() {
            let _ = tab.killer.kill();
        }
    }
}

#[cfg(all(test, unix))]
mod tests {
    use super::*;

    #[test]
    fn runs_a_program_and_reports_its_exit() {
        let system = native_pty_system();
        let pair = system.openpty(size(80, 24)).unwrap();
        let mut cmd = CommandBuilder::new("sh");
        cmd.args(["-c", "printf 'hello from the tab'; exit 3"]);
        let mut child = pair.slave.spawn_command(cmd).unwrap();
        drop(pair.slave);
        let mut reader = pair.master.try_clone_reader().unwrap();
        let mut out = Vec::new();
        let mut buf = [0u8; 1024];
        while let Ok(n) = reader.read(&mut buf) {
            if n == 0 {
                break;
            }
            out.extend_from_slice(&buf[..n]);
        }
        let status = child.wait().unwrap();
        assert!(String::from_utf8_lossy(&out).contains("hello from the tab"));
        assert_eq!(status.exit_code(), 3);
    }

    #[test]
    fn sizes_are_never_zero() {
        let s = size(0, 0);
        assert!(s.cols >= 10 && s.rows >= 2);
    }
}
