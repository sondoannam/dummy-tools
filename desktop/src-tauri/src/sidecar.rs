//! Runs `dummie rpc` as a sidecar and talks JSON-RPC 2.0 to it, one message per line.
//!
//! The shell owns the process: it starts it when the app starts, matches each reply to
//! its request by id, forwards notifications to the pages as `rpc://notification`
//! events, and starts the core again with a growing pause when it stops.

use std::collections::HashMap;
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use std::sync::Arc;
use std::time::{Duration, Instant};

use serde::Serialize;
use serde_json::{json, Map, Value};
use tauri::{AppHandle, Emitter, Runtime};
use tauri_plugin_shell::process::{CommandChild, CommandEvent};
use tauri_plugin_shell::ShellExt;
use tokio::sync::{oneshot, watch, Mutex};

/// Error codes of the shell itself, in the range JSON-RPC leaves to servers.
pub const CORE_UNAVAILABLE: i64 = -32099;
const INTERNAL: i64 = -32603;

/// How long a call waits for the core to come up, and for its answer.
const READY_WAIT: Duration = Duration::from_secs(15);
const ANSWER_WAIT: Duration = Duration::from_secs(300);
/// Pause before a restart: doubles each time, back to the first after a long run.
const FIRST_PAUSE: Duration = Duration::from_millis(500);
const LONGEST_PAUSE: Duration = Duration::from_secs(30);
const HEALTHY_RUN: Duration = Duration::from_secs(60);

#[derive(Debug, Clone, Serialize)]
pub struct RpcError {
    pub code: i64,
    pub message: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub data: Option<Value>,
}

impl RpcError {
    fn new(code: i64, message: impl Into<String>) -> Self {
        Self {
            code,
            message: message.into(),
            data: None,
        }
    }

    fn unavailable(message: impl Into<String>) -> Self {
        Self::new(CORE_UNAVAILABLE, message)
    }
}

type Reply = oneshot::Sender<Result<Value, RpcError>>;

#[derive(Default)]
struct Running {
    child: Option<CommandChild>,
    pending: HashMap<u64, Reply>,
}

/// Status of the core, sent to the pages as `core://status`.
#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct Status {
    state: &'static str,
    #[serde(skip_serializing_if = "Option::is_none")]
    retry_in_ms: Option<u128>,
}

pub struct Core {
    running: Mutex<Running>,
    ready: watch::Sender<bool>,
    next_id: AtomicU64,
    stopping: AtomicBool,
}

impl Default for Core {
    fn default() -> Self {
        Self {
            running: Mutex::new(Running::default()),
            ready: watch::Sender::new(false),
            next_id: AtomicU64::new(1),
            stopping: AtomicBool::new(false),
        }
    }
}

impl Core {
    /// Start the core and keep it running until [`Core::stop`].
    pub fn supervise<R: Runtime>(self: &Arc<Self>, app: AppHandle<R>, env: Vec<(String, String)>) {
        let core = Arc::clone(self);
        tauri::async_runtime::spawn(async move {
            core.keep_running(app, env).await;
        });
    }

    async fn keep_running<R: Runtime>(&self, app: AppHandle<R>, env: Vec<(String, String)>) {
        let mut pause = FIRST_PAUSE;
        while !self.stopping.load(Ordering::SeqCst) {
            let started = Instant::now();
            if let Err(error) = self.run_once(&app, &env).await {
                eprintln!("dummie: could not start the core: {error}");
            }
            if self.stopping.load(Ordering::SeqCst) {
                break;
            }
            if started.elapsed() >= HEALTHY_RUN {
                pause = FIRST_PAUSE;
            }
            let _ = app.emit(
                "core://status",
                Status {
                    state: "restarting",
                    retry_in_ms: Some(pause.as_millis()),
                },
            );
            tokio::time::sleep(pause).await;
            pause = (pause * 2).min(LONGEST_PAUSE);
        }
    }

    /// Run one core process until it exits.
    async fn run_once<R: Runtime>(
        &self,
        app: &AppHandle<R>,
        env: &[(String, String)],
    ) -> Result<(), String> {
        let command = app
            .shell()
            .sidecar("dummie")
            .map_err(|e| e.to_string())?
            .args(["rpc"])
            .envs(env.iter().cloned());
        let (mut events, child) = command.spawn().map_err(|e| e.to_string())?;
        self.running.lock().await.child = Some(child);
        self.ready.send_replace(true);
        let _ = app.emit(
            "core://status",
            Status {
                state: "running",
                retry_in_ms: None,
            },
        );

        while let Some(event) = events.recv().await {
            match event {
                CommandEvent::Stdout(line) => self.on_line(app, &line).await,
                CommandEvent::Stderr(line) => {
                    eprintln!("dummie core: {}", String::from_utf8_lossy(&line).trim_end());
                }
                CommandEvent::Error(error) => eprintln!("dummie core: {error}"),
                CommandEvent::Terminated(exit) => {
                    eprintln!("dummie core stopped (code {:?})", exit.code);
                    break;
                }
                _ => {}
            }
        }

        self.ready.send_replace(false);
        let mut running = self.running.lock().await;
        running.child = None;
        for (_, reply) in running.pending.drain() {
            let _ = reply.send(Err(RpcError::unavailable(
                "The core stopped before it answered. It is starting again.",
            )));
        }
        Ok(())
    }

    async fn on_line<R: Runtime>(&self, app: &AppHandle<R>, line: &[u8]) {
        let Ok(message) = serde_json::from_slice::<Value>(line) else {
            eprintln!(
                "dummie core wrote a line that is not JSON: {}",
                String::from_utf8_lossy(line).trim_end()
            );
            return;
        };
        match message.get("id").and_then(Value::as_u64) {
            Some(id) => {
                let reply = self.running.lock().await.pending.remove(&id);
                if let Some(reply) = reply {
                    let _ = reply.send(answer(message));
                }
            }
            None => {
                if let Some(method) = message.get("method").and_then(Value::as_str) {
                    let params = message.get("params").cloned().unwrap_or(Value::Null);
                    let _ = app.emit(
                        "rpc://notification",
                        json!({ "method": method, "params": params }),
                    );
                } else if let Some(error) = message.get("error") {
                    eprintln!("dummie core refused a message: {error}");
                }
            }
        }
    }

    /// Send a request and wait for its answer.
    pub async fn call(&self, method: &str, params: Value) -> Result<Value, RpcError> {
        let mut ready = self.ready.subscribe();
        match tokio::time::timeout(READY_WAIT, ready.wait_for(|up| *up)).await {
            Ok(Ok(_)) => {}
            _ => return Err(RpcError::unavailable("The core is not running.")),
        }

        let id = self.next_id.fetch_add(1, Ordering::SeqCst);
        let mut request = Map::new();
        request.insert("jsonrpc".into(), "2.0".into());
        request.insert("id".into(), id.into());
        request.insert("method".into(), method.into());
        // The core takes an object or nothing; null means "no params".
        if !params.is_null() {
            request.insert("params".into(), params);
        }
        let mut line =
            serde_json::to_vec(&request).map_err(|e| RpcError::new(INTERNAL, e.to_string()))?;
        line.push(b'\n');

        let (tx, rx) = oneshot::channel();
        {
            let mut running = self.running.lock().await;
            let Some(child) = running.child.as_mut() else {
                return Err(RpcError::unavailable("The core is not running."));
            };
            if let Err(error) = child.write(&line) {
                return Err(RpcError::unavailable(format!(
                    "Could not reach the core: {error}"
                )));
            }
            running.pending.insert(id, tx);
        }

        match tokio::time::timeout(ANSWER_WAIT, rx).await {
            Ok(Ok(answer)) => answer,
            Ok(Err(_)) => Err(RpcError::unavailable(
                "The core stopped before it answered.",
            )),
            Err(_) => {
                let mut running = self.running.lock().await;
                running.pending.remove(&id);
                if let Some(child) = running.child.as_mut() {
                    let cancel =
                        json!({ "jsonrpc": "2.0", "method": "$/cancel", "params": { "id": id } });
                    let _ = child.write(format!("{cancel}\n").as_bytes());
                }
                Err(RpcError::new(INTERNAL, "The core took too long to answer."))
            }
        }
    }

    /// Stop the core for good, when the app quits.
    pub fn stop(&self) {
        self.stopping.store(true, Ordering::SeqCst);
        if let Ok(mut running) = self.running.try_lock() {
            if let Some(child) = running.child.take() {
                let _ = child.kill();
            }
        }
    }
}

/// Turn a JSON-RPC response into the result or the error it carries.
fn answer(mut message: Value) -> Result<Value, RpcError> {
    if let Some(error) = message.get_mut("error").map(Value::take) {
        let code = error
            .get("code")
            .and_then(Value::as_i64)
            .unwrap_or(INTERNAL);
        let text = error
            .get("message")
            .and_then(Value::as_str)
            .unwrap_or("The core refused the request.")
            .to_string();
        return Err(RpcError {
            code,
            message: text,
            data: error.get("data").cloned(),
        });
    }
    Ok(message
        .get_mut("result")
        .map(Value::take)
        .unwrap_or(Value::Null))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn answer_takes_the_result() {
        let got = answer(json!({ "jsonrpc": "2.0", "id": 1, "result": { "ok": true } }));
        assert_eq!(got.unwrap(), json!({ "ok": true }));
    }

    #[test]
    fn answer_keeps_code_message_and_data() {
        let got = answer(json!({
            "jsonrpc": "2.0", "id": 2,
            "error": { "code": 2, "message": "The store is locked", "data": { "pid": 7 } }
        }))
        .unwrap_err();
        assert_eq!(got.code, 2);
        assert_eq!(got.message, "The store is locked");
        assert_eq!(got.data, Some(json!({ "pid": 7 })));
    }

    #[test]
    fn answer_without_result_is_null() {
        assert_eq!(
            answer(json!({ "jsonrpc": "2.0", "id": 3 })).unwrap(),
            Value::Null
        );
    }
}
