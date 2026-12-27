use crate::notifications::PulseNotification;
use axum::{routing::post, Json, Router};
use serde::{Deserialize, Serialize};
use std::sync::atomic::{AtomicBool, Ordering};
use std::time::Duration;
use tauri::{AppHandle, Emitter};
use tokio::time::sleep;

static BRIDGE_READY: AtomicBool = AtomicBool::new(false);

#[tauri::command]
pub fn bridge_ready() -> bool {
    BRIDGE_READY.load(Ordering::Acquire)
}

#[tauri::command]
pub fn open_downloads_folder(app: AppHandle) -> Result<(), String> {
    use tauri::Manager;
    let folder = app
        .path()
        .download_dir()
        .map_err(|_| "Downloads unavailable")?;
    std::process::Command::new("explorer.exe")
        .arg(folder)
        .spawn()
        .map(|_| ())
        .map_err(|_| "Could not open Downloads".into())
}

static BRIDGE_STARTED: AtomicBool = AtomicBool::new(false);

#[derive(Debug, Serialize, Deserialize, Clone, Copy, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum ChromeDownloadState {
    InProgress,
    Complete,
    Interrupted,
}

#[derive(Debug, Serialize, Deserialize, Clone, Copy, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum DownloadEventType {
    Started,
    Progress,
    Paused,
    Resumed,
    Completed,
    Interrupted,
    Canceled,
}

#[derive(Debug, Serialize, Deserialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct DownloadItem {
    pub id: String,
    pub filename: String,
    pub status: ChromeDownloadState,
    pub downloaded_bytes: f64,
    pub total_bytes: Option<f64>,
    pub speed: Option<f64>,
    pub source: String,
    pub timestamp: u64,
    pub paused: bool,
    pub can_resume: bool,
    pub error: Option<String>,
}

#[derive(Debug, Serialize, Deserialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct DownloadEvent {
    pub event_type: DownloadEventType,
    pub download: DownloadItem,
}

pub fn init(app_handle: AppHandle) {
    if crate::APP_SHUTTING_DOWN.load(Ordering::Acquire)
        || BRIDGE_STARTED.swap(true, Ordering::AcqRel)
    {
        return;
    }
    tauri::async_runtime::spawn(async move {
        // Build our application with a route
        let app = Router::new()
            .route(
                "/download-event",
                post({
                    let app_handle = app_handle.clone();
                    move |Json(payload): Json<DownloadEvent>| {
                        let handle = app_handle.clone();
                        async move {
                            if crate::APP_SHUTTING_DOWN.load(Ordering::Acquire) {
                                return (
                                    axum::http::StatusCode::SERVICE_UNAVAILABLE,
                                    "Pulse is shutting down",
                                );
                            }
                            let _ = handle.emit("download-event", payload);
                            (axum::http::StatusCode::OK, "OK")
                        }
                    }
                }),
            )
            .route(
                "/web-notification",
                post({
                    let app_handle = app_handle.clone();
                    move |Json(payload): Json<PulseNotification>| {
                        let handle = app_handle.clone();
                        async move {
                            if crate::APP_SHUTTING_DOWN.load(Ordering::Acquire) {
                                return (
                                    axum::http::StatusCode::SERVICE_UNAVAILABLE,
                                    "Pulse is shutting down",
                                );
                            }
                            let _ = handle.emit("pulse://notification", payload);
                            (axum::http::StatusCode::OK, "OK")
                        }
                    }
                }),
            );

        // Run our app with hyper, listening globally on port 40523
        loop {
            if crate::APP_SHUTTING_DOWN.load(std::sync::atomic::Ordering::Relaxed) {
                BRIDGE_STARTED.store(false, Ordering::Release);
                return;
            }
            let listener = match tokio::net::TcpListener::bind("127.0.0.1:40523").await {
                Ok(listener) => listener,
                Err(error) => {
                    eprintln!(
                        "[Download] bridge bind failed on 127.0.0.1:40523; retrying: {error}"
                    );
                    sleep(Duration::from_secs(5)).await;
                    continue;
                }
            };
            if let Ok(address) = listener.local_addr() {
                println!("[Download] bridge listening on {address}");
            }
            BRIDGE_READY.store(true, Ordering::Release);
            let server = axum::serve(listener, app.clone()).with_graceful_shutdown(async {
                while !crate::APP_SHUTTING_DOWN.load(std::sync::atomic::Ordering::Relaxed) {
                    sleep(Duration::from_millis(250)).await;
                }
            });
            let result = server.await;
            BRIDGE_READY.store(false, Ordering::Release);
            if let Err(error) = result {
                eprintln!("[Download] bridge stopped; retrying in 5 seconds: {error}");
                sleep(Duration::from_secs(5)).await;
            }
        }
    });
}

#[cfg(test)]
mod tests {
    use super::{ChromeDownloadState, DownloadEvent, DownloadEventType};

    #[test]
    fn bridge_accepts_only_explicit_chrome_download_states_and_terminal_events() {
        let payload: DownloadEvent = serde_json::from_str(
            r#"{
            "eventType":"completed",
            "download":{"id":"42","filename":"archive.zip","status":"complete",
            "downloadedBytes":99,"totalBytes":100,"speed":null,"source":"browser",
            "timestamp":1,"paused":false,"canResume":false,"error":null}
        }"#,
        )
        .unwrap();
        assert_eq!(payload.download.status, ChromeDownloadState::Complete);
        assert_eq!(payload.event_type, DownloadEventType::Completed);

        for status in ["in_progress", "complete", "interrupted"] {
            let value = serde_json::json!({ "status": status });
            let decoded: ChromeDownloadState =
                serde_json::from_value(value["status"].clone()).unwrap();
            assert_eq!(decoded.to_string(), status);
        }
        assert!(serde_json::from_str::<ChromeDownloadState>("\"unknown\"").is_err());
    }
}

impl std::fmt::Display for ChromeDownloadState {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.write_str(match self {
            Self::InProgress => "in_progress",
            Self::Complete => "complete",
            Self::Interrupted => "interrupted",
        })
    }
}
