use serde::{Deserialize, Serialize};
use std::collections::hash_map::DefaultHasher;
use std::hash::{Hash, Hasher};
use std::thread;
use std::time::{SystemTime, UNIX_EPOCH};
use tauri::{AppHandle, Emitter};

#[derive(Serialize, Deserialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct PulseNotification {
    pub id: String,
    pub app_name: String,
    pub icon: Option<String>,
    #[serde(default)]
    pub gmail_source: bool,
    pub title: String,
    pub body: String,
    pub timestamp: u64,
}

#[test]
fn browser_notifications_accept_extension_payload() {
    let event: PulseNotification = serde_json::from_value(serde_json::json!({
        "id": "123", "appName": "Browser", "title": "Update", "body": "", "timestamp": 123
    }))
    .unwrap();
    assert!(!event.gmail_source);
}

#[cfg(windows)]
pub mod windows_notifications {
    use super::*;
    use windows::Foundation::TypedEventHandler;
    use windows::UI::Notifications::Management::{
        UserNotificationListener, UserNotificationListenerAccessStatus,
    };
    use windows::UI::Notifications::{NotificationKinds, UserNotificationChangedEventArgs};

    #[tauri::command]
    pub fn check_notification_permission() -> String {
        println!("[Pulse] Diagnosing UserNotificationListener...");

        match UserNotificationListener::Current() {
            Ok(listener) => {
                println!("[Pulse] UserNotificationListener::Current() -> OK");
                match listener.GetAccessStatus() {
                    Ok(status) => {
                        let status_str = match status {
                            UserNotificationListenerAccessStatus::Allowed => "Allowed",
                            UserNotificationListenerAccessStatus::Denied => "Denied",
                            UserNotificationListenerAccessStatus::Unspecified => "Unspecified",
                            _ => "Unknown",
                        };
                        println!("[Pulse] GetAccessStatus() -> {}", status_str);
                        return status_str.to_string();
                    }
                    Err(e) => {
                        println!("[Pulse] GetAccessStatus() failed: {:?}", e);
                        return format!("Error: {:?}", e);
                    }
                }
            }
            Err(e) => {
                println!(
                    "[Pulse] UserNotificationListener::Current() failed: {:?}",
                    e
                );
                return format!("Error: {:?}", e);
            }
        }
    }

    #[tauri::command]
    pub fn request_notification_permission() -> String {
        println!("[Pulse] Requesting notification access...");
        match UserNotificationListener::Current() {
            Ok(listener) => match listener.RequestAccessAsync() {
                Ok(operation) => match operation.get() {
                    Ok(status) => {
                        let status_str = match status {
                            UserNotificationListenerAccessStatus::Allowed => "Allowed",
                            UserNotificationListenerAccessStatus::Denied => "Denied",
                            UserNotificationListenerAccessStatus::Unspecified => "Unspecified",
                            _ => "Unknown",
                        };
                        println!("[Pulse] RequestAccessAsync completed: {}", status_str);
                        return status_str.to_string();
                    }
                    Err(e) => {
                        println!("[Pulse] RequestAccessAsync .get() failed: {:?}", e);
                        return format!("Error: {:?}", e);
                    }
                },
                Err(e) => {
                    println!("[Pulse] RequestAccessAsync initiation failed: {:?}", e);
                    return format!("Error: {:?}", e);
                }
            },
            Err(e) => {
                println!("[Pulse] Cannot request access, UserNotificationListener::Current() failed: {:?}", e);
                return format!("Error: {:?}", e);
            }
        }
    }

    #[tauri::command]
    pub fn open_notification_settings() {
        let _ = std::process::Command::new("cmd")
            .args(["/C", "start", "ms-settings:notifications"])
            .spawn();
    }

    pub fn start_notification_listener(app: AppHandle) {
        println!("[Pulse] Notification service starting");

        thread::spawn(move || {
            unsafe {
                let _ = windows::Win32::System::Com::CoInitializeEx(
                    None,
                    windows::Win32::System::Com::COINIT_MULTITHREADED,
                );
            }

            let app_clone = app.clone();
            while !crate::APP_SHUTTING_DOWN.load(std::sync::atomic::Ordering::Relaxed) {
                let listener = match UserNotificationListener::Current() {
                    Ok(listener) => listener,
                    Err(error) => {
                        eprintln!("[Notification] listener unavailable; retrying: {error:?}");
                        thread::sleep(std::time::Duration::from_secs(5));
                        continue;
                    }
                };

                let status = match listener.GetAccessStatus() {
                    Ok(status) => status,
                    Err(error) => {
                        eprintln!("[Notification] access check failed; retrying: {error:?}");
                        thread::sleep(std::time::Duration::from_secs(5));
                        continue;
                    }
                };
                if status != UserNotificationListenerAccessStatus::Allowed {
                    println!("[Notification] access unavailable ({status:?}); checking again in 15 seconds");
                    thread::sleep(std::time::Duration::from_secs(15));
                    continue;
                }
                println!("[Notification] listener ready");

                let mut recent_seen = std::collections::HashSet::new();

                // Seed the current OS snapshot so existing notifications are not replayed.
                if let Ok(future) = listener.GetNotificationsAsync(NotificationKinds::Toast) {
                    if let Ok(notifications) = future.get() {
                        let size = notifications.Size().unwrap_or(0);
                        for i in 0..size {
                            if let Ok(notif) = notifications.GetAt(i) {
                                if let Ok(id) = notif.Id() {
                                    let app_name = extract_app_name(&notif);
                                    let title = extract_title(&notif);
                                    let body = extract_body(&notif);
                                    let mut hasher = DefaultHasher::new();
                                    id.hash(&mut hasher);
                                    app_name.hash(&mut hasher);
                                    title.hash(&mut hasher);
                                    body.hash(&mut hasher);
                                    recent_seen.insert(hasher.finish());
                                }
                            }
                        }
                    }
                }

                // Serialize snapshots on this worker. Reconcile periodically
                // even when Windows accepts registration but misses callbacks.
                let (wake, changes) = std::sync::mpsc::sync_channel(1);
                let handler = TypedEventHandler::<
                    UserNotificationListener,
                    UserNotificationChangedEventArgs,
                >::new(move |_, _| {
                    let _ = wake.try_send(());
                    Ok(())
                });
                let token = listener.NotificationChanged(&handler).ok();
                let interval = std::time::Duration::from_secs(if token.is_some() { 3 } else { 1 });
                let mut consecutive_failures = 0;
                while !crate::APP_SHUTTING_DOWN.load(std::sync::atomic::Ordering::Relaxed) {
                    if !matches!(
                        listener.GetAccessStatus(),
                        Ok(UserNotificationListenerAccessStatus::Allowed)
                    ) {
                        break;
                    }
                    match listener.GetNotificationsAsync(NotificationKinds::Toast) {
                        Ok(notifications_future) => {
                            match notifications_future.get() {
                                Ok(notifications) => {
                                    consecutive_failures = 0;
                                    let size = notifications.Size().unwrap_or(0);

                                    let mut current_fingerprints = std::collections::HashSet::new();

                                    for i in 0..size {
                                        if let Ok(notif) = notifications.GetAt(i) {
                                            if let Ok(id) = notif.Id() {
                                                let app_name = extract_app_name(&notif);
                                                let title = extract_title(&notif);
                                                let body = extract_body(&notif);

                                                let mut hasher = DefaultHasher::new();
                                                id.hash(&mut hasher);
                                                app_name.hash(&mut hasher);
                                                title.hash(&mut hasher);
                                                body.hash(&mut hasher);
                                                let fingerprint = hasher.finish();

                                                current_fingerprints.insert(fingerprint);

                                                if !recent_seen.contains(&fingerprint) {
                                                    // Never log app names, titles, or notification bodies.

                                                    let mut p_notif = PulseNotification {
                                                        icon: None,
                                                        gmail_source: false,
                                                        id: id.to_string(),
                                                        app_name,
                                                        title,
                                                        body,
                                                        timestamp: SystemTime::now()
                                                            .duration_since(UNIX_EPOCH)
                                                            .unwrap_or_default()
                                                            .as_millis()
                                                            as u64,
                                                    };

                                                    enrich(&notif, &mut p_notif);
                                                    let _ = app_clone
                                                        .emit("pulse://notification", p_notif);
                                                }
                                            }
                                        }
                                    }

                                    recent_seen = current_fingerprints;
                                }
                                Err(e) => {
                                    consecutive_failures += 1;
                                    eprintln!("[Notification] snapshot failed ({consecutive_failures}/5): {e:?}");
                                }
                            }
                        }
                        Err(e) => {
                            consecutive_failures += 1;
                            eprintln!(
                                "[Notification] request failed ({consecutive_failures}/5): {e:?}"
                            );
                        }
                    }
                    if consecutive_failures >= 5 {
                        eprintln!("[Notification] restarting listener after repeated failures");
                        break;
                    }
                    let _ = changes.recv_timeout(interval);
                }
                if let Some(token) = token {
                    let _ = listener.RemoveNotificationChanged(token);
                }
                if !crate::APP_SHUTTING_DOWN.load(std::sync::atomic::Ordering::Relaxed) {
                    thread::sleep(std::time::Duration::from_secs(3));
                }
            }
        });
    }

    fn gmail_origin(value: &str) -> bool {
        matches!(
            value.trim().to_ascii_lowercase().trim_end_matches('/'),
            "mail.google.com" | "https://mail.google.com"
        )
    }

    #[test]
    fn gmail_requires_an_exact_origin() {
        assert!(gmail_origin("https://mail.google.com/"));
        assert!(gmail_origin("MAIL.GOOGLE.COM"));
        assert!(!gmail_origin("mail.google.com.example.org"));
        assert!(!gmail_origin("Message from mail.google.com"));
    }

    // Use only attribution metadata, never a sender, subject, or message body.
    fn gmail_attribution(notif: &windows::UI::Notifications::UserNotification) -> Option<bool> {
        let texts = notif
            .Notification()
            .ok()?
            .Visual()
            .ok()?
            .Bindings()
            .ok()?
            .GetAt(0)
            .ok()?
            .GetTextElements()
            .ok()?;
        for index in 0..texts.Size().ok()? {
            let text = texts.GetAt(index).ok()?;
            let placement = text.Hints().and_then(|h| h.Lookup(&"placement".into()));
            if placement.is_ok_and(|p| p.to_string_lossy().eq_ignore_ascii_case("attribution")) {
                return Some(gmail_origin(&text.Text().ok()?.to_string_lossy()));
            }
        }
        None
    }

    fn enrich(notif: &windows::UI::Notifications::UserNotification, event: &mut PulseNotification) {
        event.gmail_source = match event.app_name.to_ascii_lowercase().as_str() {
            "gmail" => true,
            "google chrome" | "chrome" | "microsoft edge" | "firefox" | "mozilla firefox"
            | "brave" => gmail_attribution(notif).unwrap_or(false),
            _ => gmail_origin(&event.app_name),
        };
        if !event.gmail_source {
            event.icon = app_logo(notif);
        }
    }

    // Request the application's local logo, not a toast image or contact photo.
    fn app_logo(notif: &windows::UI::Notifications::UserNotification) -> Option<String> {
        use base64::{engine::general_purpose::STANDARD, Engine as _};
        use windows::{Foundation::Size, Storage::Streams::DataReader};
        let logo = notif
            .AppInfo()
            .ok()?
            .DisplayInfo()
            .ok()?
            .GetLogo(Size {
                Width: 48.,
                Height: 48.,
            })
            .ok()?;
        let stream = logo.OpenReadAsync().ok()?.get().ok()?;
        let size = stream.Size().ok()?;
        if !(1..=65536).contains(&size) {
            return None;
        }
        let reader = DataReader::CreateDataReader(&stream).ok()?;
        if reader.LoadAsync(size as u32).ok()?.get().ok()? != size as u32 {
            return None;
        }
        let mut bytes = vec![0; size as usize];
        reader.ReadBytes(&mut bytes).ok()?;
        let mime = if bytes.starts_with(b"\x89PNG\r\n\x1a\n") {
            "png"
        } else if bytes.starts_with(&[255, 216, 255]) {
            "jpeg"
        } else if bytes.starts_with(&[0, 0, 1, 0]) {
            "x-icon"
        } else {
            return None;
        };
        Some(format!(
            "data:image/{mime};base64,{}",
            STANDARD.encode(bytes)
        ))
    }

    fn extract_app_name(notif: &windows::UI::Notifications::UserNotification) -> String {
        if let Ok(app_info) = notif.AppInfo() {
            if let Ok(display_info) = app_info.DisplayInfo() {
                if let Ok(name) = display_info.DisplayName() {
                    return name.to_string_lossy();
                }
            }
        }
        String::new()
    }

    fn extract_title(notif: &windows::UI::Notifications::UserNotification) -> String {
        if let Ok(toast) = notif.Notification() {
            if let Ok(visual) = toast.Visual() {
                if let Ok(bindings) = visual.Bindings() {
                    if let Ok(binding) = bindings.GetAt(0) {
                        if let Ok(texts) = binding.GetTextElements() {
                            if texts.Size().unwrap_or(0) > 0 {
                                if let Ok(elem) = texts.GetAt(0) {
                                    if let Ok(text) = elem.Text() {
                                        return text.to_string_lossy();
                                    }
                                }
                            }
                        }
                    }
                }
            }
        }
        String::new()
    }

    fn extract_body(notif: &windows::UI::Notifications::UserNotification) -> String {
        if let Ok(toast) = notif.Notification() {
            if let Ok(visual) = toast.Visual() {
                if let Ok(bindings) = visual.Bindings() {
                    if let Ok(binding) = bindings.GetAt(0) {
                        if let Ok(texts) = binding.GetTextElements() {
                            if texts.Size().unwrap_or(0) > 1 {
                                if let Ok(elem) = texts.GetAt(1) {
                                    if let Ok(text) = elem.Text() {
                                        return text.to_string_lossy();
                                    }
                                }
                            }
                        }
                    }
                }
            }
        }
        String::new()
    }
}

#[cfg(not(windows))]
pub mod windows_notifications {
    use super::*;

    #[tauri::command]
    pub fn check_notification_permission() -> String {
        "Unsupported".to_string()
    }

    #[tauri::command]
    pub fn request_notification_permission() -> String {
        "Unsupported".to_string()
    }

    #[tauri::command]
    pub fn open_notification_settings() {}

    pub fn start_notification_listener(_app: AppHandle) {}
}
