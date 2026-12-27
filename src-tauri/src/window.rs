use serde::{Deserialize, Serialize};
use std::sync::{Arc, Mutex, OnceLock};
use std::thread;
use std::time::{Duration, Instant};
use tauri::{AppHandle, Emitter, Manager, PhysicalPosition, PhysicalSize, State};

#[cfg(windows)]
use windows::Win32::Foundation::POINT;
#[cfg(windows)]
use windows::Win32::UI::WindowsAndMessaging::GetCursorPos;

#[derive(Clone, Debug, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PositionConfig {
    pub horizontal: String,
    pub vertical_offset: i32,
    pub display: String,
}

impl Default for PositionConfig {
    fn default() -> Self {
        Self {
            horizontal: "center".into(),
            vertical_offset: 2,
            display: "active".into(),
        }
    }
}

fn position_config() -> &'static Mutex<PositionConfig> {
    static CONFIG: OnceLock<Mutex<PositionConfig>> = OnceLock::new();
    CONFIG.get_or_init(|| Mutex::new(PositionConfig::default()))
}

fn pulse_dimensions() -> &'static Mutex<(f64, f64)> {
    static DIMENSIONS: OnceLock<Mutex<(f64, f64)>> = OnceLock::new();
    DIMENSIONS.get_or_init(|| Mutex::new((136.0, 32.0)))
}

fn current_pulse_dimensions() -> (f64, f64) {
    pulse_dimensions()
        .lock()
        .map(|dimensions| *dimensions)
        .unwrap_or((136.0, 32.0))
}

fn current_position_config() -> PositionConfig {
    position_config()
        .lock()
        .map(|config| config.clone())
        .unwrap_or_default()
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DisplayInfo {
    id: String,
    name: String,
    primary: bool,
}

fn display_id(monitor: &tauri::Monitor) -> String {
    if let Some(name) = monitor.name() {
        format!("monitor:{name}")
    } else {
        let position = monitor.position();
        format!("monitor:{}:{}", position.x, position.y)
    }
}

#[tauri::command]
pub fn get_displays(window: tauri::WebviewWindow) -> Vec<DisplayInfo> {
    let primary_id = window
        .primary_monitor()
        .ok()
        .flatten()
        .as_ref()
        .map(display_id);
    window
        .available_monitors()
        .unwrap_or_default()
        .iter()
        .map(|monitor| DisplayInfo {
            id: display_id(monitor),
            name: monitor.name().cloned().unwrap_or_else(|| {
                let size = monitor.size();
                format!("Display ({} × {})", size.width, size.height)
            }),
            primary: primary_id.as_deref() == Some(display_id(monitor).as_str()),
        })
        .collect()
}

pub struct HitRegion {
    pub width: f64,
    pub height: f64,
    pub pointer_width: f64,
    pub pointer_height: f64,
    pub pointer_offset_x: f64,
    pub pointer_offset_y: f64,
    pub retraction_enabled: bool,
    pub passive: bool,
    pub manual_only: bool,
}

const RETRACTION_ENTER_DISTANCE: f64 = 40.0;
const RETRACTION_EXIT_DISTANCE: f64 = 56.0;
const RETRACTION_DEBOUNCE: Duration = Duration::from_millis(80);
const TOP_EDGE_REVEAL_PADDING: f64 = 12.0;

fn cursor_in_top_edge_reveal(
    cursor_x: f64,
    cursor_y: f64,
    hit_x: f64,
    hit_y: f64,
    width: f64,
    height: f64,
) -> bool {
    cursor_x >= hit_x - TOP_EDGE_REVEAL_PADDING
        && cursor_x <= hit_x + width + TOP_EDGE_REVEAL_PADDING
        && cursor_y >= hit_y - TOP_EDGE_REVEAL_PADDING
        && cursor_y <= hit_y + height + TOP_EDGE_REVEAL_PADDING
}

// A drag keeps its original owner. Crossing the line during a browser tab
// drag must not transfer the gesture to Pulse, or vice versa.
fn ignore_music_input(inside: bool, pressed: bool, previous: Option<bool>) -> bool {
    if pressed {
        previous.unwrap_or(true)
    } else {
        !inside
    }
}

fn update_retraction_state(
    retracted: &mut bool,
    approach_started: &mut Option<Instant>,
    exit_started: &mut Option<Instant>,
    enabled: bool,
    cursor_in_pulse: bool,
    cursor_in_trigger_enter: bool,
    cursor_in_trigger_exit: bool,
    now: Instant,
) -> Option<bool> {
    if !enabled {
        *approach_started = None;
        *exit_started = None;
        if *retracted {
            *retracted = false;
            return Some(false);
        }
        return None;
    }

    if !*retracted {
        *exit_started = None;
        if cursor_in_trigger_enter && !cursor_in_pulse {
            let started = approach_started.get_or_insert(now);
            if now.duration_since(*started) >= RETRACTION_DEBOUNCE {
                *retracted = true;
                *approach_started = None;
                return Some(true);
            }
        } else {
            *approach_started = None;
        }
        return None;
    }

    // When retracted, we only return if we are out of the exit trigger zone
    *approach_started = None;
    if !cursor_in_trigger_exit {
        let started = exit_started.get_or_insert(now);
        if now.duration_since(*started) >= RETRACTION_DEBOUNCE {
            *retracted = false;
            *exit_started = None;
            return Some(false);
        }
    } else {
        *exit_started = None;
    }
    None
}

fn active_monitor(window: &tauri::WebviewWindow) -> Option<tauri::Monitor> {
    #[cfg(windows)]
    if let Ok(monitors) = window.available_monitors() {
        let mut cursor = POINT { x: 0, y: 0 };
        if unsafe { GetCursorPos(&mut cursor) }.is_ok() {
            if let Some(monitor) = monitors.into_iter().find(|monitor| {
                let position = monitor.position();
                let size = monitor.size();
                cursor.x >= position.x
                    && cursor.y >= position.y
                    && (cursor.x as i64) < position.x as i64 + size.width as i64
                    && (cursor.y as i64) < position.y as i64 + size.height as i64
            }) {
                return Some(monitor);
            }
        }
    }

    window
        .current_monitor()
        .ok()
        .flatten()
        .or_else(|| window.primary_monitor().ok().flatten())
}

fn selected_monitor(window: &tauri::WebviewWindow) -> Option<tauri::Monitor> {
    let config = current_position_config();
    match config.display.as_str() {
        "primary" => window.primary_monitor().ok().flatten(),
        "active" => active_monitor(window),
        selected => window
            .available_monitors()
            .ok()?
            .into_iter()
            .find(|monitor| display_id(monitor) == selected)
            .or_else(|| window.primary_monitor().ok().flatten()),
    }
}

pub fn position_pulse(window: &tauri::WebviewWindow) {
    let config = current_position_config();
    if let Some(monitor) = selected_monitor(window).or_else(|| active_monitor(window)) {
        let scale_factor = monitor.scale_factor();
        let work_area = monitor.work_area();

        let (x, y, physical_width, physical_height) = placement(
            &config,
            (
                work_area.position.x,
                work_area.position.y,
                work_area.size.width,
                work_area.size.height,
            ),
            scale_factor,
            current_pulse_dimensions(),
        );
        let expected_size = (physical_width, physical_height);
        if let Ok(current_size) = window.inner_size() {
            if current_size.width != expected_size.0 || current_size.height != expected_size.1 {
                let _ = window.set_size(PhysicalSize::new(physical_width, physical_height));
            }
        }
        let _ = window.set_position(PhysicalPosition::new(x.round() as i32, y.round() as i32));
    }
}

fn normalize_position_config(mut config: PositionConfig) -> PositionConfig {
    config.vertical_offset = config.vertical_offset.clamp(0, 40);
    if !matches!(config.horizontal.as_str(), "left" | "center" | "right") {
        config.horizontal = "center".into();
    }
    if !matches!(config.display.as_str(), "active" | "primary")
        && !config.display.starts_with("monitor:")
    {
        config.display = "active".into();
    }
    config
}

#[tauri::command]
pub fn set_position_config(app: AppHandle, config: PositionConfig) {
    let config = normalize_position_config(config);
    if let Ok(mut current) = position_config().lock() {
        *current = config;
    }
    if let Some(window) = app.get_webview_window("main") {
        position_pulse(&window);
    }
}

#[tauri::command]
pub fn set_hit_region(
    app: AppHandle,
    state: State<'_, Arc<Mutex<HitRegion>>>,
    width: f64,
    height: f64,
    pointer_width: Option<f64>,
    pointer_height: Option<f64>,
    pointer_offset_x: Option<f64>,
    pointer_offset_y: Option<f64>,
    passive: Option<bool>,
    manual_only: Option<bool>,
) {
    let width = width.clamp(1.0, 800.0);
    let height = height.clamp(1.0, 600.0);
    let pointer_width = pointer_width.unwrap_or(width).clamp(1.0, width);
    let pointer_height = pointer_height.unwrap_or(height).clamp(1.0, height);
    let pointer_offset_x = pointer_offset_x
        .unwrap_or(0.0)
        .clamp(0.0, width - pointer_width);
    let pointer_offset_y = pointer_offset_y
        .unwrap_or(0.0)
        .clamp(0.0, height - pointer_height);
    if let Ok(mut region) = state.lock() {
        region.passive = passive.unwrap_or(false);
        region.manual_only = manual_only.unwrap_or(false);
        region.width = width;
        region.height = height;
        region.pointer_width = pointer_width;
        region.pointer_height = pointer_height;
        region.pointer_offset_x = pointer_offset_x;
        region.pointer_offset_y = pointer_offset_y;
    }
    if let Ok(mut dimensions) = pulse_dimensions().lock() {
        *dimensions = (width, height);
    }
    if let Some(window) = app.get_webview_window("main") {
        position_pulse(&window);
    }
}

pub fn setup_window(app: &AppHandle) {
    if let Some(window) = app.get_webview_window("main") {
        let _ = window.set_decorations(false);
        let _ = window.set_shadow(false);
        let _ = window.set_always_on_top(true);
        let _ = window.set_skip_taskbar(true);
        // Start click-through, then let the current presentation resize the
        // native window before any content is exposed.
        let _ = window.set_ignore_cursor_events(true);

        // The native window starts visible so production cannot remain hidden if
        // frontend hydration or its first IPC call is delayed. The transparent
        // frontend still gates Pulse content until persisted settings are ready.
        position_pulse(&window);

        // Spawn hit-testing tracker
        #[cfg(windows)]
        {
            let w = window.clone();
            let app_handle = app.clone();
            let state = app.state::<Arc<Mutex<HitRegion>>>();
            let region_state = state.inner().clone();

            thread::spawn(move || {
                let mut last_ignore_cursor_events = None;
                let mut last_edge_hovered = None;
                let mut retracted = false;
                let mut approach_started: Option<Instant> = None;
                let mut exit_started: Option<Instant> = None;

                while !crate::APP_SHUTTING_DOWN.load(std::sync::atomic::Ordering::Relaxed) {
                    thread::sleep(Duration::from_millis(16));

                    let now = Instant::now();
                    if !w.is_visible().unwrap_or(false) {
                        approach_started = None;
                        exit_started = None;
                        if last_edge_hovered != Some(false) {
                            last_edge_hovered = Some(false);
                            let _ = app_handle.emit("pulse-edge-hover", false);
                        }
                        if retracted {
                            retracted = false;
                            let _ = app_handle.emit("pulse-proximity", false);
                        }
                        if last_ignore_cursor_events != Some(true) {
                            last_ignore_cursor_events = Some(true);
                            let _ = w.set_ignore_cursor_events(true);
                        }
                        continue;
                    }

                    let mut pt = POINT { x: 0, y: 0 };
                    if unsafe { GetCursorPos(&mut pt) }.is_err() {
                        approach_started = None;
                        exit_started = None;
                        if last_edge_hovered != Some(false) {
                            last_edge_hovered = Some(false);
                            let _ = app_handle.emit("pulse-edge-hover", false);
                        }
                        if retracted {
                            retracted = false;
                            let _ = app_handle.emit("pulse-proximity", false);
                        }
                        if last_ignore_cursor_events != Some(true) {
                            last_ignore_cursor_events = Some(true);
                            let _ = w.set_ignore_cursor_events(true);
                        }
                        continue;
                    }

                    if let (Ok(pos), Ok(size)) = (w.outer_position(), w.outer_size()) {
                        let scale = w.scale_factor().unwrap_or(1.0).max(0.01);
                        let mx = pt.x as f64 / scale;
                        let my = pt.y as f64 / scale;
                        let wx = pos.x as f64 / scale;
                        let wy = pos.y as f64 / scale;
                        let ww = size.width as f64 / scale;

                        let (
                            shell_width,
                            pointer_width,
                            pointer_height,
                            pointer_offset_x,
                            pointer_offset_y,
                            retraction_enabled,
                            passive,
                            manual_only,
                        ) = {
                            let region = region_state
                                .lock()
                                .unwrap_or_else(|poisoned| poisoned.into_inner());
                            (
                                region.width,
                                region.pointer_width,
                                region.pointer_height,
                                region.pointer_offset_x,
                                region.pointer_offset_y,
                                region.retraction_enabled,
                                region.passive,
                                region.manual_only,
                            )
                        };

                        let horizontal = current_position_config().horizontal;
                        let shell_x = match horizontal.as_str() {
                            "left" => wx,
                            "right" => wx + ww - shell_width,
                            _ => wx + (ww / 2.0) - (shell_width / 2.0),
                        };
                        let hit_x = shell_x + pointer_offset_x;
                        let hit_y = wy + pointer_offset_y;
                        let hit_right = hit_x + pointer_width;
                        let hit_bottom = hit_y + pointer_height;
                        let is_inside =
                            mx >= hit_x && mx < hit_right && my >= hit_y && my < hit_bottom;
                        // Compare monitors in physical coordinates, including negative origins.
                        let music = passive && retraction_enabled;
                        let blocked = passive
                            && !music
                            && (manual_only
                                || unsafe {
                                    use windows::Win32::Graphics::Gdi::{
                                        MonitorFromPoint, MonitorFromWindow, MONITOR_DEFAULTTONULL,
                                    };
                                    use windows::Win32::UI::WindowsAndMessaging::{
                                        GetForegroundWindow, IsZoomed,
                                    };
                                    let foreground = GetForegroundWindow();
                                    IsZoomed(foreground).as_bool()
                                        && MonitorFromWindow(foreground, MONITOR_DEFAULTTONULL)
                                            == MonitorFromPoint(
                                                POINT {
                                                    x: pos.x + size.width as i32 / 2,
                                                    y: pos.y,
                                                },
                                                MONITOR_DEFAULTTONULL,
                                            )
                                });
                        let edge_hovered = passive
                            && !blocked
                            && cursor_in_top_edge_reveal(
                                mx,
                                my,
                                hit_x,
                                hit_y,
                                pointer_width,
                                pointer_height,
                            );
                        if last_edge_hovered != Some(edge_hovered) {
                            last_edge_hovered = Some(edge_hovered);
                            let _ = app_handle.emit("pulse-edge-hover", edge_hovered);
                        }

                        // Music retracts even when approached directly over the handle.
                        let held = music
                            && unsafe {
                                use windows::Win32::UI::Input::KeyboardAndMouse::{
                                    GetAsyncKeyState, VK_LBUTTON,
                                };
                                GetAsyncKeyState(VK_LBUTTON.0 as i32) < 0
                            };

                        // Treat the browser chrome around the notch as a broad
                        // approach zone from above, below, or either side.
                        let trigger_x_min = hit_x - 300.0;
                        let trigger_x_max = hit_right + 300.0;
                        let trigger_y_min = hit_y - 24.0;
                        let cursor_in_trigger_enter = my >= trigger_y_min
                            && my <= hit_y + RETRACTION_ENTER_DISTANCE
                            && mx >= trigger_x_min
                            && mx <= trigger_x_max;
                        let cursor_in_trigger_exit = my >= trigger_y_min
                            && my <= hit_y + RETRACTION_EXIT_DISTANCE
                            && mx >= trigger_x_min
                            && mx <= trigger_x_max;

                        if let Some(is_retracted) = update_retraction_state(
                            &mut retracted,
                            &mut approach_started,
                            &mut exit_started,
                            music,
                            false,
                            cursor_in_trigger_enter,
                            cursor_in_trigger_exit,
                            now,
                        ) {
                            let _ = app_handle.emit("pulse-proximity", is_retracted);
                        }

                        // A maximized app suppresses idle hover, but the thin
                        // music handle remains available for deliberate pulls.
                        let ignore_cursor_events = if music {
                            ignore_music_input(is_inside, held, last_ignore_cursor_events)
                        } else {
                            blocked || !is_inside
                        };
                        if last_ignore_cursor_events != Some(ignore_cursor_events) {
                            if w.set_ignore_cursor_events(ignore_cursor_events).is_ok() {
                                last_ignore_cursor_events = Some(ignore_cursor_events);
                            }
                        }
                    }
                }
            });
        }
    }
}

#[tauri::command]
pub fn set_retraction_enabled(state: State<'_, Arc<Mutex<HitRegion>>>, enabled: bool) {
    if let Ok(mut region) = state.lock() {
        region.retraction_enabled = enabled;
    }
}

#[tauri::command]
pub fn force_position_pulse(app: tauri::AppHandle) {
    if let Some(window) = app.get_webview_window("main") {
        position_pulse(&window);
    }
}

/// Spawn a background thread that detects display config changes (wake/resolution/DPI)
/// and repositions Pulse automatically. Runs once per app lifetime.
pub fn start_display_recovery_loop(app: &AppHandle) {
    if let Some(window) = app.get_webview_window("main") {
        let win = window.clone();
        thread::spawn(move || {
            // Track resolution to detect changes
            let mut last_width: u32 = 0;
            let mut last_height: u32 = 0;
            let mut last_x: i32 = i32::MIN;
            let mut last_y: i32 = i32::MIN;
            let mut last_scale: f64 = 0.0;
            let mut last_work_area: Option<(i32, i32, u32, u32)> = None;
            let mut last_display_id: Option<String> = None;
            while !crate::APP_SHUTTING_DOWN.load(std::sync::atomic::Ordering::Relaxed) {
                thread::sleep(Duration::from_millis(500));
                if let Some(monitor) = selected_monitor(&win) {
                    let w = monitor.size().width;
                    let h = monitor.size().height;
                    let position = monitor.position();
                    let x = position.x;
                    let y = position.y;
                    let s = monitor.scale_factor();
                    let selected_id = display_id(&monitor);
                    let area = monitor.work_area();
                    let work_area = Some((
                        area.position.x,
                        area.position.y,
                        area.size.width,
                        area.size.height,
                    ));
                    if w != last_width
                        || h != last_height
                        || x != last_x
                        || y != last_y
                        || (s - last_scale).abs() > 0.01
                        || work_area != last_work_area
                        || last_display_id.as_deref() != Some(selected_id.as_str())
                    {
                        #[cfg(debug_assertions)]
                        println!("[Window] active display geometry changed; repositioning Pulse");
                        position_pulse(&win);
                        last_width = w;
                        last_height = h;
                        last_x = x;
                        last_y = y;
                        last_scale = s;
                        last_work_area = work_area;
                        last_display_id = Some(selected_id);
                    }
                }
            }
        });
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn top_edge_reveal_is_limited_to_the_shell_hit_region() {
        assert!(cursor_in_top_edge_reveal(
            500.0, 20.0, 440.0, 10.0, 120.0, 30.0
        ));
        assert!(cursor_in_top_edge_reveal(
            430.0, 8.0, 440.0, 10.0, 120.0, 30.0
        ));
        assert!(!cursor_in_top_edge_reveal(
            300.0, 20.0, 440.0, 10.0, 120.0, 30.0
        ));
        assert!(!cursor_in_top_edge_reveal(
            500.0, 60.0, 440.0, 10.0, 120.0, 30.0
        ));
    }

    #[test]
    fn position_preferences_are_bounded_and_keep_a_valid_monitor_choice() {
        let normalized = normalize_position_config(PositionConfig {
            horizontal: "diagonal".into(),
            vertical_offset: 120,
            display: "monitor:\\\\.\\DISPLAY2".into(),
        });

        assert_eq!(normalized.horizontal, "center");
        assert_eq!(normalized.vertical_offset, 40);
        assert_eq!(normalized.display, "monitor:\\\\.\\DISPLAY2");
    }

    #[test]
    fn negative_position_offset_is_clamped_without_changing_alignment() {
        let normalized = normalize_position_config(PositionConfig {
            horizontal: "right".into(),
            vertical_offset: -4,
            display: "primary".into(),
        });

        assert_eq!(normalized.horizontal, "right");
        assert_eq!(normalized.vertical_offset, 0);
        assert_eq!(normalized.display, "primary");
    }

    #[test]
    fn music_handle_preserves_drag_ownership() {
        assert!(ignore_music_input(false, false, Some(false)));
        assert!(!ignore_music_input(true, false, Some(true)));
        assert!(ignore_music_input(true, true, Some(true)));
        assert!(!ignore_music_input(false, true, Some(false)));
        assert!(ignore_music_input(true, true, None));
    }

    #[test]
    fn retraction_uses_debounce_and_separate_exit_threshold() {
        let started = Instant::now();
        let mut retracted = false;
        let mut approach_started = None;
        let mut exit_started = None;

        assert_eq!(
            update_retraction_state(
                &mut retracted,
                &mut approach_started,
                &mut exit_started,
                true,
                false,
                true,
                true,
                started
            ),
            None
        );
        assert_eq!(
            update_retraction_state(
                &mut retracted,
                &mut approach_started,
                &mut exit_started,
                true,
                false,
                true,
                true,
                started + RETRACTION_DEBOUNCE - Duration::from_millis(1)
            ),
            None
        );
        assert_eq!(
            update_retraction_state(
                &mut retracted,
                &mut approach_started,
                &mut exit_started,
                true,
                false,
                true,
                true,
                started + RETRACTION_DEBOUNCE
            ),
            Some(true)
        );

        assert_eq!(
            update_retraction_state(
                &mut retracted,
                &mut approach_started,
                &mut exit_started,
                true,
                false,
                false,
                true,
                started + RETRACTION_DEBOUNCE + Duration::from_millis(1)
            ),
            None
        );
        assert!(
            retracted,
            "the gap between the thresholds must retain the current state"
        );
        assert_eq!(
            update_retraction_state(
                &mut retracted,
                &mut approach_started,
                &mut exit_started,
                true,
                false,
                false,
                false,
                started + RETRACTION_DEBOUNCE + Duration::from_millis(10)
            ),
            None
        );
        assert_eq!(
            update_retraction_state(
                &mut retracted,
                &mut approach_started,
                &mut exit_started,
                true,
                false,
                false,
                false,
                started + RETRACTION_DEBOUNCE + Duration::from_millis(10) + RETRACTION_DEBOUNCE
            ),
            Some(false)
        );
        assert!(!retracted);
    }

    #[test]
    fn disabling_retraction_immediately_restores_visible_state() {
        let mut retracted = true;
        let mut approach_started = Some(Instant::now());
        let mut exit_started = Some(Instant::now());

        assert_eq!(
            update_retraction_state(
                &mut retracted,
                &mut approach_started,
                &mut exit_started,
                false,
                false,
                false,
                false,
                Instant::now()
            ),
            Some(false)
        );
        assert!(!retracted);
        assert!(approach_started.is_none());
        assert!(exit_started.is_none());
    }

    #[test]
    fn leaving_the_enter_zone_cancels_the_pending_retraction() {
        let started = Instant::now();
        let mut retracted = false;
        let mut approach_started = None;
        let mut exit_started = None;

        assert_eq!(
            update_retraction_state(
                &mut retracted,
                &mut approach_started,
                &mut exit_started,
                true,
                false,
                true,
                true,
                started
            ),
            None
        );
        assert_eq!(
            update_retraction_state(
                &mut retracted,
                &mut approach_started,
                &mut exit_started,
                true,
                false,
                false,
                true,
                started + Duration::from_millis(50)
            ),
            None
        );
        assert!(approach_started.is_none());
    }

    #[test]
    fn pointer_over_pulse_cancels_retraction_even_at_top_edge() {
        let started = Instant::now();
        let mut retracted = false;
        let mut approach_started = None;
        let mut exit_started = None;

        assert_eq!(
            update_retraction_state(
                &mut retracted,
                &mut approach_started,
                &mut exit_started,
                true,
                true,
                true,
                true,
                started
            ),
            None
        );
        assert_eq!(
            update_retraction_state(
                &mut retracted,
                &mut approach_started,
                &mut exit_started,
                true,
                true,
                true,
                true,
                started + Duration::from_millis(200)
            ),
            None
        );
        assert!(
            !retracted,
            "active pointer interaction must outrank proximity retraction"
        );
        assert!(
            approach_started.is_none(),
            "the pending retraction timer must be canceled while interacting"
        );
    }
}

fn placement(
    config: &PositionConfig,
    (left, top, area_width, area_height): (i32, i32, u32, u32),
    scale_factor: f64,
    dimensions: (f64, f64),
) -> (f64, f64, u32, u32) {
    let wa_width = area_width as f64 / scale_factor;
    let wa_height = area_height as f64 / scale_factor;
    let offset = (config.vertical_offset.clamp(0, 40) as f64).min((wa_height - 1.0).max(0.0));
    let (requested_width, requested_height) = dimensions;
    let width = requested_width.min(wa_width).max(1.0);
    let height = requested_height.min((wa_height - offset).max(1.0)).max(1.0);
    let physical_width = (width * scale_factor).round().max(1.0) as u32;
    let physical_height = (height * scale_factor).round().max(1.0) as u32;

    let x = match config.horizontal.as_str() {
        "left" => left as f64,
        "right" => (left + area_width as i32 - physical_width as i32) as f64,
        _ => (left as f64) + (area_width as f64 - physical_width as f64) / 2.0,
    };
    let y = top as f64 + offset * scale_factor;

    (x, y, physical_width, physical_height)
}

#[test]
fn placement_handles_mixed_dpi_and_negative_origins() {
    let mut config = PositionConfig::default();
    assert_eq!(
        placement(&config, (-1920, -100, 1920, 1080), 1.5, (268., 38.)),
        (-1161., -97., 402, 57)
    );
    config.horizontal = "right".into();
    assert_eq!(
        placement(&config, (1920, 0, 2560, 1440), 2., (320., 38.)),
        (3840., 4., 640, 76)
    );
    assert_eq!(
        placement(&config, (0, 0, 640, 480), 1.25, (660., 500.)),
        (0., 2.5, 640, 478)
    );
}
