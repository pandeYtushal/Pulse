use serde::{Deserialize, Serialize};
use std::sync::{Mutex, OnceLock};
use std::thread;
use std::time::Duration;
use tauri::{AppHandle, Emitter};
use winreg::enums::*;
use winreg::RegKey;

#[derive(Serialize, Deserialize, Clone, Debug)]
pub struct PrivacyState {
    pub microphone_active: bool,
    pub camera_active: bool,
    pub active_apps: Vec<String>,
}

static CURRENT_STATE: OnceLock<Mutex<PrivacyState>> = OnceLock::new();
pub fn current_state() -> PrivacyState {
    CURRENT_STATE
        .get_or_init(|| {
            Mutex::new(PrivacyState {
                microphone_active: false,
                camera_active: false,
                active_apps: Vec::new(),
            })
        })
        .lock()
        .unwrap_or_else(|poisoned| poisoned.into_inner())
        .clone()
}

pub fn start_privacy_listener(app: AppHandle) {
    println!("[Privacy] detector starting");

    let hkcu = RegKey::predef(HKEY_CURRENT_USER);
    let camera_path = "Software\\Microsoft\\Windows\\CurrentVersion\\CapabilityAccessManager\\ConsentStore\\webcam";
    match hkcu.open_subkey(camera_path) {
        Ok(_) => println!("[Privacy] camera detection initialized"),
        Err(e) => println!("[Privacy] Camera initialization FAILED: {}", e),
    }

    let mic_path = "Software\\Microsoft\\Windows\\CurrentVersion\\CapabilityAccessManager\\ConsentStore\\microphone";
    match hkcu.open_subkey(mic_path) {
        Ok(_) => println!("[Privacy] microphone detection initialized"),
        Err(e) => println!("[Privacy] Microphone initialization FAILED: {}", e),
    }

    thread::spawn(move || {
        let mut first = true;
        let mut last_camera = false;
        let mut last_mic = false;
        let mut last_apps: Vec<String> = Vec::new();

        while !crate::APP_SHUTTING_DOWN.load(std::sync::atomic::Ordering::Relaxed) {
            let mut state = PrivacyState {
                microphone_active: false,
                camera_active: false,
                active_apps: Vec::new(),
            };

            check_device(
                "microphone",
                &mut state.microphone_active,
                &mut state.active_apps,
            );
            check_device("webcam", &mut state.camera_active, &mut state.active_apps);

            *CURRENT_STATE
                .get_or_init(|| Mutex::new(state.clone()))
                .lock()
                .unwrap_or_else(|poisoned| poisoned.into_inner()) = state.clone();

            let changed = first
                || state.camera_active != last_camera
                || state.microphone_active != last_mic
                || state.active_apps != last_apps;

            if changed {
                first = false;
                last_camera = state.camera_active;
                last_mic = state.microphone_active;
                last_apps = state.active_apps.clone();
                let _ = app.emit("privacy-state", state);
            }

            thread::sleep(Duration::from_millis(600));
        }
    });
}
fn read_qword(key: &RegKey, name: &str) -> u64 {
    if let Ok(val) = key.get_value::<u64, _>(name) {
        return val;
    }
    if let Ok(raw) = key.get_raw_value(name) {
        if raw.bytes.len() >= 8 {
            return u64::from_ne_bytes(raw.bytes[..8].try_into().unwrap_or([0; 8]));
        }
    }
    0
}

fn check_device(device: &str, is_active: &mut bool, active_apps: &mut Vec<String>) {
    let base_path = format!(
        "Software\\Microsoft\\Windows\\CurrentVersion\\CapabilityAccessManager\\ConsentStore\\{}",
        device
    );

    // 1. Check Current User (HKCU)
    let hkcu = RegKey::predef(HKEY_CURRENT_USER);
    if let Ok(device_key) = hkcu.open_subkey(&base_path) {
        check_apps_in_key(&device_key, is_active, active_apps, false);
    }
    let non_packaged_path = format!("{}\\NonPackaged", base_path);
    if let Ok(non_packaged_key) = hkcu.open_subkey(&non_packaged_path) {
        check_apps_in_key(&non_packaged_key, is_active, active_apps, true);
    }

    // 2. Check Local Machine (HKLM) for system/all-user software
    let hklm = RegKey::predef(HKEY_LOCAL_MACHINE);
    if let Ok(device_key) = hklm.open_subkey(&base_path) {
        check_apps_in_key(&device_key, is_active, active_apps, false);
    }
    if let Ok(non_packaged_key) = hklm.open_subkey(&non_packaged_path) {
        check_apps_in_key(&non_packaged_key, is_active, active_apps, true);
    }
}

fn check_apps_in_key(
    key: &RegKey,
    is_active: &mut bool,
    active_apps: &mut Vec<String>,
    is_non_packaged: bool,
) {
    if let Ok(enum_keys) = key
        .enum_keys()
        .collect::<Result<Vec<String>, std::io::Error>>()
    {
        for app_name in enum_keys {
            if !is_non_packaged && app_name.eq_ignore_ascii_case("NonPackaged") {
                continue;
            }

            if let Ok(app_key) = key.open_subkey(&app_name) {
                let start = read_qword(&app_key, "LastUsedTimeStart");
                let stop = read_qword(&app_key, "LastUsedTimeStop");

                if start > 0 && (stop == 0 || start > stop) {
                    let clean_name = if is_non_packaged {
                        app_name
                            .split('#')
                            .last()
                            .unwrap_or(&app_name)
                            .replace(".exe", "")
                    } else {
                        let name_part = app_name.split('_').next().unwrap_or(&app_name);
                        name_part.split('.').last().unwrap_or(name_part).to_string()
                    };

                    *is_active = true;
                    if !active_apps.contains(&clean_name) {
                        active_apps.push(clean_name);
                    }
                }
            }
        }
    }
}
