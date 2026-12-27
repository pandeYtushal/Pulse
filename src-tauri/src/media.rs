use serde::{Deserialize, Serialize};

#[derive(Serialize, Deserialize, Clone, PartialEq, Debug, Default)]
pub struct MediaState {
    pub title: Option<String>,
    pub artist: Option<String>,
    pub album: Option<String>,
    pub album_art: Option<String>,
    pub duration: u64,
    pub position: u64,
    pub playback_status: String,
    pub source_id: String,
    pub can_seek: bool,
    pub can_play: bool,
    pub can_pause: bool,
    pub can_skip_previous: bool,
    pub can_skip_next: bool,
    pub timestamp: u128,
}

#[cfg(windows)]
pub mod windows_media {
    use super::MediaState;
    use std::sync::mpsc;
    use std::thread;
    use std::time::{Duration, SystemTime, UNIX_EPOCH};
    use tauri::{AppHandle, Emitter};

    use base64::{engine::general_purpose::STANDARD, Engine as _};
    use windows::Foundation::TypedEventHandler;
    use windows::Media::Control::{
        CurrentSessionChangedEventArgs, GlobalSystemMediaTransportControlsSession,
        GlobalSystemMediaTransportControlsSessionManager, MediaPropertiesChangedEventArgs,
        PlaybackInfoChangedEventArgs, TimelinePropertiesChangedEventArgs,
    };
    use windows::Storage::Streams::DataReader;

    fn get_current_session() -> Option<GlobalSystemMediaTransportControlsSession> {
        if let Ok(manager_future) = GlobalSystemMediaTransportControlsSessionManager::RequestAsync()
        {
            if let Ok(manager) = manager_future.get() {
                if let Ok(session) = manager.GetCurrentSession() {
                    return Some(session);
                }
            }
        }
        None
    }

    fn winrt_datetime_to_unix_ms(dt: &windows::Foundation::DateTime) -> u128 {
        let ut = dt.UniversalTime;
        let epoch_diff = 116444736000000000_i64;
        if ut > epoch_diff {
            ((ut - epoch_diff) / 10000) as u128
        } else {
            SystemTime::now()
                .duration_since(UNIX_EPOCH)
                .unwrap()
                .as_millis()
        }
    }

    // WhatsApp can leave a voice note marked Playing past its end.
    // A stationary position alone is normal for Windows media sessions.
    fn expired_voice_note(state: &MediaState, now_ms: u128) -> bool {
        state.playback_status == "Playing"
            && state.source_id.to_ascii_lowercase().contains("whatsapp")
            && state.timestamp > 0
            && state.duration > 0
            && state.position <= state.duration
            && now_ms.saturating_sub(state.timestamp)
                > u128::from((state.duration - state.position) / 10_000) + 5_000
    }

    #[test]
    fn stale_whatsapp_timeline_expires_but_fresh_or_unbounded_playback_does_not() {
        let mut clip = MediaState {
            source_id: "WhatsApp.exe".into(),
            playback_status: "Playing".into(),
            position: 800_000_000,
            duration: 814_065_000,
            timestamp: 1000,
            ..Default::default()
        };
        assert!(!expired_voice_note(&clip, 3000));
        assert!(expired_voice_note(&clip, 150000));
        clip.timestamp = 149000;
        assert!(!expired_voice_note(&clip, 150000));
        clip.timestamp = 1000;
        clip.playback_status = "Paused".into();
        assert!(!expired_voice_note(&clip, 150000));
        clip.playback_status = "Playing".into();
        clip.source_id = "Other".into();
        assert!(!expired_voice_note(&clip, 150000));
        clip.source_id = "WhatsApp.exe".into();
        clip.duration = 0;
        assert!(!expired_voice_note(&clip, 150000));
    }

    fn seek_target(position: i64, min: i64, max: i64, end: i64) -> Option<i64> {
        let lower = min.max(0);
        let upper = if max > lower { max.min(end) } else { end };
        (upper > lower).then(|| position.clamp(lower, upper))
    }

    #[test]
    fn seek_respects_session_limits() {
        assert_eq!(seek_target(10, 20, 80, 100), Some(20));
        assert_eq!(seek_target(90, 20, 80, 100), Some(80));
        assert_eq!(seek_target(120, 0, 0, 100), Some(100));
        assert_eq!(seek_target(10, 0, 0, 0), None);
    }

    #[tauri::command]
    pub async fn media_seek(position: i64, source_id: String, title: String) -> Result<(), String> {
        tauri::async_runtime::spawn_blocking(move || {
            let session = get_current_session().ok_or("Media closed")?;
            let current = session
                .SourceAppUserModelId()
                .map_err(|_| "Source unavailable")?;
            if source_id.is_empty() || current.to_string_lossy() != source_id {
                return Err("Source changed".to_owned());
            }
            let track = session
                .TryGetMediaPropertiesAsync()
                .and_then(|op| op.get())
                .and_then(|props| props.Title())
                .map_err(|_| "Track unavailable")?;
            if track.to_string_lossy() != title {
                return Err("Track changed".to_owned());
            }
            if !session
                .GetPlaybackInfo()
                .and_then(|i| i.Controls())
                .and_then(|c| c.IsPlaybackPositionEnabled())
                .unwrap_or(false)
            {
                return Err("Seeking unavailable".to_owned());
            }
            let timeline = session
                .GetTimelineProperties()
                .map_err(|_| "Timeline unavailable")?;
            let target = seek_target(
                position,
                timeline.MinSeekTime().unwrap_or_default().Duration,
                timeline.MaxSeekTime().unwrap_or_default().Duration,
                timeline.EndTime().unwrap_or_default().Duration,
            )
            .ok_or("Invalid timeline")?;
            match session
                .TryChangePlaybackPositionAsync(target)
                .and_then(|op| op.get())
            {
                Ok(true) => Ok(()),
                _ => Err("Seek declined".to_owned()),
            }
        })
        .await
        .map_err(|_| "Seek failed".to_owned())?
    }

    #[tauri::command]
    pub fn media_toggle() -> Result<String, String> {
        let session = get_current_session().ok_or("No active GSMTC session")?;
        let status = session
            .GetPlaybackInfo()
            .and_then(|info| info.PlaybackStatus())
            .map_err(|e| format!("Failed to get playback status: {e}"))?;
        let playing = status == windows::Media::Control::GlobalSystemMediaTransportControlsSessionPlaybackStatus::Playing;
        let accepted = session
            .TryTogglePlayPauseAsync()
            .and_then(|request| request.get())
            .map_err(|e| format!("Failed to toggle playback: {e}"))?;
        if !accepted {
            return Err("Media session rejected the playback command".into());
        }
        Ok(if playing { "paused" } else { "playing" }.into())
    }

    #[tauri::command]
    pub fn media_next() {
        if let Some(session) = get_current_session() {
            if let Err(error) = session.TrySkipNextAsync().and_then(|request| request.get()) {
                eprintln!("[Media] Next failed: {error}");
            }
        }
    }

    #[tauri::command]
    pub fn media_prev() {
        if let Some(session) = get_current_session() {
            if let Err(error) = session
                .TrySkipPreviousAsync()
                .and_then(|request| request.get())
            {
                eprintln!("[Media] Previous failed: {error}");
            }
        }
    }

    pub fn start_media_listener(app: AppHandle) {
        thread::spawn(move || {
            let (tx, rx) = mpsc::channel::<()>();

            let mut current_session: Option<GlobalSystemMediaTransportControlsSession> = None;

            let manager = loop {
                if crate::APP_SHUTTING_DOWN.load(std::sync::atomic::Ordering::Relaxed) {
                    return;
                }
                match GlobalSystemMediaTransportControlsSessionManager::RequestAsync()
                    .and_then(|f| f.get())
                {
                    Ok(manager) => break manager,
                    Err(error) => {
                        eprintln!("[Media] GSMTC manager unavailable; retrying: {error:?}");
                        thread::sleep(Duration::from_secs(3));
                    }
                }
            };

            let tx_session = tx.clone();
            let handler = TypedEventHandler::<
                GlobalSystemMediaTransportControlsSessionManager,
                CurrentSessionChangedEventArgs,
            >::new(move |_, _| {
                let _ = tx_session.send(());
                Ok(())
            });
            let _ = manager.CurrentSessionChanged(&handler);

            let mut last_artwork: Option<String> = None;
            let mut last_artwork_title = String::new();
            let mut last_emitted_state: Option<MediaState> = None;

            while !crate::APP_SHUTTING_DOWN.load(std::sync::atomic::Ordering::Relaxed) {
                let new_session = manager.GetCurrentSession().ok();

                let session_changed = match (&current_session, &new_session) {
                    (Some(c), Some(n)) => {
                        c.SourceAppUserModelId().unwrap_or_default()
                            != n.SourceAppUserModelId().unwrap_or_default()
                    }
                    (None, Some(_)) | (Some(_), None) => true,
                    (None, None) => false,
                };

                if session_changed {
                    current_session = new_session;

                    if let Some(ref session) = current_session {
                        let tx_media = tx.clone();
                        let _ = session.MediaPropertiesChanged(&TypedEventHandler::<
                            GlobalSystemMediaTransportControlsSession,
                            MediaPropertiesChangedEventArgs,
                        >::new(
                            move |_, _| {
                                let _ = tx_media.send(());
                                Ok(())
                            },
                        ));

                        let tx_playback = tx.clone();
                        let _ = session.PlaybackInfoChanged(&TypedEventHandler::<
                            GlobalSystemMediaTransportControlsSession,
                            PlaybackInfoChangedEventArgs,
                        >::new(
                            move |_, _| {
                                let _ = tx_playback.send(());
                                Ok(())
                            },
                        ));

                        let tx_timeline = tx.clone();
                        let _ = session.TimelinePropertiesChanged(&TypedEventHandler::<
                            GlobalSystemMediaTransportControlsSession,
                            TimelinePropertiesChangedEventArgs,
                        >::new(
                            move |_, _| {
                                let _ = tx_timeline.send(());
                                Ok(())
                            },
                        ));
                    }
                }

                let mut state = MediaState {
                    title: None,
                    artist: None,
                    album: None,
                    album_art: None,
                    duration: 0,
                    position: 0,
                    playback_status: "Stopped".to_string(),
                    source_id: String::new(),
                    can_seek: false,
                    can_play: false,
                    can_pause: false,
                    can_skip_previous: false,
                    can_skip_next: false,
                    timestamp: SystemTime::now()
                        .duration_since(UNIX_EPOCH)
                        .unwrap()
                        .as_millis(), // Fallback
                };

                if let Some(ref session) = current_session {
                    state.source_id = session
                        .SourceAppUserModelId()
                        .map(|id| id.to_string_lossy())
                        .unwrap_or_default();
                    if let Ok(info) = session.GetPlaybackInfo() {
                        if let Ok(status) = info.PlaybackStatus() {
                            state.playback_status = match status.0 {
                                1 => "Closed".to_string(),
                                2 => "Changing".to_string(),
                                3 => "Stopped".to_string(),
                                4 => "Playing".to_string(),
                                5 => "Paused".to_string(),
                                _ => "Unknown".to_string(),
                            };
                        }
                        if let Ok(controls) = info.Controls() {
                            state.can_seek = controls.IsPlaybackPositionEnabled().unwrap_or(false);
                            state.can_play = controls.IsPlayEnabled().unwrap_or(false);
                            state.can_pause = controls.IsPauseEnabled().unwrap_or(false);
                            state.can_skip_next = controls.IsNextEnabled().unwrap_or(false);
                            state.can_skip_previous = controls.IsPreviousEnabled().unwrap_or(false);
                        }
                    }

                    let now_ms = state.timestamp;
                    if let Ok(timeline) = session.GetTimelineProperties() {
                        state.position =
                            timeline.Position().unwrap_or_default().Duration.max(0) as u64;
                        state.duration =
                            timeline.EndTime().unwrap_or_default().Duration.max(0) as u64;
                        if let Ok(last_updated) = timeline.LastUpdatedTime() {
                            state.timestamp = winrt_datetime_to_unix_ms(&last_updated);
                        }
                    }

                    if expired_voice_note(&state, now_ms) {
                        state.playback_status = "Stopped".into();
                    }

                    if let Ok(properties_future) = session.TryGetMediaPropertiesAsync() {
                        if let Ok(properties) = properties_future.get() {
                            if let Ok(t) = properties.Title() {
                                let t_str = t.to_string_lossy();
                                if !t_str.is_empty() {
                                    state.title = Some(t_str);
                                }
                            }
                            if let Ok(a) = properties.Artist() {
                                let a_str = a.to_string_lossy();
                                if !a_str.is_empty() {
                                    state.artist = Some(a_str);
                                }
                            }
                            if let Ok(a) = properties.AlbumTitle() {
                                let a_str = a.to_string_lossy();
                                if !a_str.is_empty() {
                                    state.album = Some(a_str);
                                }
                            }

                            let title_for_cache = state.title.clone().unwrap_or_default();
                            if !title_for_cache.is_empty() && title_for_cache == last_artwork_title
                            {
                                state.album_art = last_artwork.clone();
                            } else {
                                if let Ok(thumbnail_ref) = properties.Thumbnail() {
                                    if let Ok(stream_future) = thumbnail_ref.OpenReadAsync() {
                                        if let Ok(stream) = stream_future.get() {
                                            let size = stream.Size().unwrap_or(0) as u32;
                                            if size > 0 {
                                                if let Ok(reader) =
                                                    DataReader::CreateDataReader(&stream)
                                                {
                                                    if let Ok(load_future) = reader.LoadAsync(size)
                                                    {
                                                        if load_future.get().is_ok() {
                                                            let mut buffer =
                                                                vec![0u8; size as usize];
                                                            if reader.ReadBytes(&mut buffer).is_ok()
                                                            {
                                                                let b64 = STANDARD.encode(&buffer);
                                                                let mime = stream.ContentType().unwrap_or(windows::core::HSTRING::from("image/jpeg")).to_string_lossy();
                                                                let data_uri = format!(
                                                                    "data:{};base64,{}",
                                                                    mime, b64
                                                                );
                                                                state.album_art =
                                                                    Some(data_uri.clone());
                                                                last_artwork = Some(data_uri);
                                                                last_artwork_title =
                                                                    title_for_cache;
                                                            }
                                                        }
                                                    }
                                                }
                                            }
                                        }
                                    }
                                }
                            }
                        }
                    }
                }

                let mut should_emit = false;
                if let Some(last) = &last_emitted_state {
                    if last.title != state.title
                        || last.artist != state.artist
                        || last.playback_status != state.playback_status
                        || last.position != state.position
                        || last.duration != state.duration
                        || last.source_id != state.source_id
                        || last.can_seek != state.can_seek
                        || last.can_play != state.can_play
                        || last.can_pause != state.can_pause
                        || last.can_skip_next != state.can_skip_next
                        || last.can_skip_previous != state.can_skip_previous
                    {
                        should_emit = true;
                    }
                } else {
                    should_emit = true;
                }

                if should_emit {
                    let _ = app.emit("media-state", state.clone());
                    last_emitted_state = Some(state.clone());
                } else if state.playback_status == "Playing" {
                    let _ = app.emit("media-state", state.clone());
                    last_emitted_state = Some(state);
                }

                let _ = rx.recv_timeout(Duration::from_millis(500));
            }
        });
    }
}

#[cfg(not(windows))]
pub mod windows_media {
    use super::MediaState;
    use tauri::AppHandle;

    #[tauri::command]
    pub fn media_toggle() -> Result<String, String> {
        Err("Not implemented".to_string())
    }

    #[tauri::command]
    pub fn media_seek(position: i64, source_id: String, title: String) -> Result<(), String> {
        let _ = (position, source_id, title);
        Err("Seeking unavailable".into())
    }

    #[tauri::command]
    pub fn media_next() {}

    #[tauri::command]
    pub fn media_prev() {}

    pub fn start_media_listener(_app: AppHandle) {}
}
