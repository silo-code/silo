use std::collections::{HashMap, HashSet};
use std::path::PathBuf;
use std::sync::mpsc::{Receiver, RecvTimeoutError};
use std::sync::Mutex;
use std::time::{Duration, Instant};

use notify::{recommended_watcher, Event, EventKind, RecommendedWatcher, RecursiveMode, Watcher};
use serde::Serialize;
use tauri::{AppHandle, Emitter, Manager, Runtime, State};

#[derive(Default)]
pub struct WatcherRegistry {
    inner: Mutex<HashMap<String, RecommendedWatcher>>,
}

#[derive(Serialize, Clone)]
pub struct FileChangeEvent {
    pub watch_id: String,
    pub paths: Vec<String>,
    pub kind: String,
}

/// How long a burst of filesystem events accumulates before it's flushed to
/// the webview as one `file:changed`.
///
/// Without this, one OS event became one IPC message: writing a worktree of a
/// large repo into a watched folder (`git worktree add` — tens of thousands of
/// files) emitted tens of thousands of events, and the webview's main thread
/// does per-event work (the file explorer re-reads the affected directory,
/// editors reload). That froze the UI for seconds at a time. Coalescing here —
/// at the source, where the flood is — fixes it for every `ctx.files.watch`
/// consumer rather than asking each one to debounce. 100ms is below the
/// threshold of noticing for a single save, and collapses a flood by ~3 orders
/// of magnitude.
const COALESCE_WINDOW: Duration = Duration::from_millis(100);

/// Flush a batch early once it holds this many distinct paths, so a very fast
/// burst can't build one enormous payload. The window then simply starts
/// again — nothing is dropped and the event shape is unchanged, there are just
/// more (still bounded) messages.
const MAX_PATHS_PER_EVENT: usize = 2_000;

/// One watcher callback's worth of already-filtered paths, in flight from the
/// `notify` thread to this watcher's coalescing thread.
struct RawEvent {
    kind: String,
    paths: Vec<String>,
}

/// A coalesced batch, ready to emit as one `file:changed`.
#[derive(Debug, PartialEq, Eq)]
struct Batch {
    kind: String,
    paths: Vec<String>,
}

/// The coarse class of a `notify` event kind, matching how the frontend
/// normalizes it (`create` / `modify` / `remove` / everything else). Events are
/// coalesced per class so a window's batches keep a truthful `kind` instead of
/// being collapsed under one arbitrary label.
fn kind_class(kind: &str) -> &'static str {
    let lower = kind.to_ascii_lowercase();
    if lower.starts_with("create") {
        "create"
    } else if lower.starts_with("modify") {
        "modify"
    } else if lower.starts_with("remove") {
        "remove"
    } else {
        "other"
    }
}

/// A class's accumulating paths. `kind` is the first full kind string seen for
/// the class, so the emitted vocabulary stays exactly what it was before
/// coalescing (`Create(File)`, `Modify(Data(Any))`, …).
struct Group {
    class: &'static str,
    kind: String,
    paths: Vec<String>,
    seen: HashSet<String>,
}

fn absorb(groups: &mut Vec<Group>, event: RawEvent) {
    let class = kind_class(&event.kind);
    let group = match groups.iter_mut().find(|g| g.class == class) {
        Some(existing) => existing,
        None => {
            groups.push(Group {
                class,
                kind: event.kind,
                paths: Vec::new(),
                seen: HashSet::new(),
            });
            groups.last_mut().expect("just pushed")
        }
    };
    for path in event.paths {
        if group.seen.insert(path.clone()) {
            group.paths.push(path);
        }
    }
}

/// Collect one coalescing window: block for the first event, then keep
/// draining until `window` elapses, the sender disconnects, or a class reaches
/// `max_paths`. Returns the batches to emit, or `None` once the channel is
/// closed and nothing is left — which is how the coalescing thread knows the
/// watcher was dropped (`stop_watch`) and it should exit.
fn collect_window(
    rx: &Receiver<RawEvent>,
    window: Duration,
    max_paths: usize,
) -> Option<Vec<Batch>> {
    let first = rx.recv().ok()?;
    let deadline = Instant::now() + window;
    let mut groups: Vec<Group> = Vec::new();
    absorb(&mut groups, first);

    while groups.iter().all(|g| g.paths.len() < max_paths) {
        let remaining = deadline.saturating_duration_since(Instant::now());
        if remaining.is_zero() {
            break;
        }
        match rx.recv_timeout(remaining) {
            Ok(event) => absorb(&mut groups, event),
            // Timed out, or the watcher is gone: either way, flush what the
            // window gathered. A disconnect is detected again (as `None`) on
            // the next call, after this final batch has been emitted.
            Err(RecvTimeoutError::Timeout) | Err(RecvTimeoutError::Disconnected) => break,
        }
    }

    Some(
        groups
            .into_iter()
            .map(|g| Batch {
                kind: g.kind,
                paths: g.paths,
            })
            .collect(),
    )
}

/// Whether an event path survives to the frontend. The noise filter is a
/// project-tree concern only — with `filter_noise` off every path is kept.
fn keeps_path(filter_noise: bool, path: &str) -> bool {
    !filter_noise || !should_skip(path)
}

fn should_skip(path: &str) -> bool {
    // Skip events from noisy / heavy directories. Keep this list short and
    // conservative — anything matched here will not surface to the frontend.
    // Paths are already forward-slash–normalized at this point (see below), so
    // the separators in these needles always match on every platform.
    //
    // This list is written for **project trees**. It is bypassed entirely when
    // `start_watch` is called with `filter_noise: false` — the host does that
    // for extension-storage directories (RFC 0032), whose subfolder names are
    // the extension's own business: one named `cache/` must not get a watcher
    // that silently never fires.
    const NEEDLES: &[&str] = &[
        "/node_modules/",
        "/target/",
        "/dist/",
        "/build/",
        "/.next/",
        "/.cache/",
        "/.DS_Store",
    ];
    NEEDLES.iter().any(|n| path.contains(n))
}

#[tauri::command]
pub fn start_watch<R: Runtime>(
    app: AppHandle<R>,
    registry: State<'_, WatcherRegistry>,
    watch_id: String,
    path: String,
    // Apply the project-tree noise filter (`should_skip`). Optional so an older
    // caller keeps today's behaviour; the host passes `false` only for paths
    // inside its extension-storage root.
    filter_noise: Option<bool>,
) -> Result<(), String> {
    let filter_noise = filter_noise.unwrap_or(true);
    let mut guard = registry.inner.lock().map_err(|e| e.to_string())?;
    if let Some(existing) = guard.remove(&watch_id) {
        drop(existing);
    }

    let emit_id = watch_id.clone();
    let emit_app = app.clone();
    // The watcher callback only filters and forwards; batching happens on the
    // coalescing thread below, so a flood never turns into a flood of IPC
    // messages. Dropping the watcher (`stop_watch`, or re-registering the same
    // `watch_id`) drops `tx`, which ends that thread.
    let (tx, rx) = std::sync::mpsc::channel::<RawEvent>();
    let mut watcher: RecommendedWatcher = recommended_watcher(move |res: notify::Result<Event>| {
        match res {
            Ok(event) => {
                if !matches!(
                    event.kind,
                    EventKind::Create(_) | EventKind::Modify(_) | EventKind::Remove(_)
                ) {
                    return;
                }
                // Normalize to forward slashes before filtering and emitting so
                // `should_skip`'s NEEDLES and the TypeScript layer both see `/`
                // on every platform (Windows uses `\` natively).
                let paths: Vec<String> = event
                    .paths
                    .iter()
                    .map(|p| super::fs::normalize_path(p))
                    .filter(|p| keeps_path(filter_noise, p))
                    .collect();
                if paths.is_empty() {
                    return;
                }
                let _ = tx.send(RawEvent {
                    kind: format!("{:?}", event.kind),
                    paths,
                });
            }
            Err(err) => {
                eprintln!("watch error: {:?}", err);
            }
        }
    })
    .map_err(|e| e.to_string())?;

    std::thread::spawn(move || {
        while let Some(batches) = collect_window(&rx, COALESCE_WINDOW, MAX_PATHS_PER_EVENT) {
            for batch in batches {
                let _ = emit_app.emit(
                    "file:changed",
                    FileChangeEvent {
                        watch_id: emit_id.clone(),
                        paths: batch.paths,
                        kind: batch.kind,
                    },
                );
            }
        }
    });

    let path_buf = PathBuf::from(&path);
    watcher
        .watch(&path_buf, RecursiveMode::Recursive)
        .map_err(|e| e.to_string())?;

    guard.insert(watch_id, watcher);
    Ok(())
}

#[tauri::command]
pub fn stop_watch(registry: State<'_, WatcherRegistry>, watch_id: String) -> Result<(), String> {
    let mut guard = registry.inner.lock().map_err(|e| e.to_string())?;
    if let Some(handle) = guard.remove(&watch_id) {
        drop(handle);
    }
    Ok(())
}

pub fn register<R: Runtime>(app: &AppHandle<R>) {
    app.manage(WatcherRegistry::default());
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn filters_project_noise_when_enabled() {
        assert!(!keeps_path(true, "/work/app/node_modules/x/index.js"));
        assert!(!keeps_path(true, "/work/app/dist/bundle.js"));
        assert!(!keeps_path(true, "/work/app/.cache/blob"));
        assert!(!keeps_path(true, "/work/app/.DS_Store"));
        assert!(keeps_path(true, "/work/app/src/main.ts"));
    }

    fn raw(kind: &str, paths: &[&str]) -> RawEvent {
        RawEvent {
            kind: kind.to_string(),
            paths: paths.iter().map(|p| p.to_string()).collect(),
        }
    }

    /// A window long enough that only a disconnect ends it — so these tests
    /// are deterministic rather than sleep-timed.
    const LONG: Duration = Duration::from_secs(30);

    #[test]
    fn coalesces_a_burst_into_one_batch_and_dedups_paths() {
        let (tx, rx) = std::sync::mpsc::channel();
        tx.send(raw("Create(File)", &["/w/a.ts"])).unwrap();
        tx.send(raw("Create(File)", &["/w/b.ts", "/w/a.ts"]))
            .unwrap();
        tx.send(raw("Create(Folder)", &["/w/sub"])).unwrap();
        drop(tx);

        let batches = collect_window(&rx, LONG, MAX_PATHS_PER_EVENT).unwrap();
        assert_eq!(
            batches,
            vec![Batch {
                // First kind string seen for the class — the pre-coalescing
                // vocabulary, unchanged.
                kind: "Create(File)".to_string(),
                paths: vec![
                    "/w/a.ts".to_string(),
                    "/w/b.ts".to_string(),
                    "/w/sub".to_string()
                ],
            }]
        );
    }

    #[test]
    fn keeps_change_classes_apart_in_their_own_batches() {
        let (tx, rx) = std::sync::mpsc::channel();
        tx.send(raw("Remove(File)", &["/w/gone.ts"])).unwrap();
        tx.send(raw("Modify(Data(Any))", &["/w/edited.ts"]))
            .unwrap();
        tx.send(raw("Remove(Folder)", &["/w/gone-dir"])).unwrap();
        tx.send(raw("Access(Close(Write))", &["/w/odd.ts"]))
            .unwrap();
        drop(tx);

        let batches = collect_window(&rx, LONG, MAX_PATHS_PER_EVENT).unwrap();
        let kinds: Vec<&str> = batches.iter().map(|b| b.kind.as_str()).collect();
        assert_eq!(
            kinds,
            vec!["Remove(File)", "Modify(Data(Any))", "Access(Close(Write))"]
        );
        assert_eq!(
            batches[0].paths,
            vec!["/w/gone.ts".to_string(), "/w/gone-dir".to_string()]
        );
    }

    #[test]
    fn flushes_early_once_a_batch_reaches_the_path_cap() {
        // A fast burst must not build one unbounded payload: the window ends
        // at the cap and the rest arrives in the next one.
        let (tx, rx) = std::sync::mpsc::channel();
        for i in 0..5 {
            tx.send(raw("Create(File)", &[&format!("/w/f{i}.ts")]))
                .unwrap();
        }
        drop(tx);

        let first = collect_window(&rx, LONG, 2).unwrap();
        assert_eq!(first.len(), 1);
        assert_eq!(first[0].paths.len(), 2);

        let second = collect_window(&rx, LONG, 2).unwrap();
        assert_eq!(second[0].paths.len(), 2);

        let third = collect_window(&rx, LONG, 2).unwrap();
        assert_eq!(third[0].paths.len(), 1);
    }

    #[test]
    fn emits_the_final_batch_before_reporting_the_watcher_is_gone() {
        // stop_watch drops the watcher (and so the sender) — anything already
        // queued still goes out, and only the *next* call reports closure, so
        // the coalescing thread exits without losing a batch.
        let (tx, rx) = std::sync::mpsc::channel();
        tx.send(raw("Modify(Data(Any))", &["/w/last.ts"])).unwrap();
        drop(tx);

        let batches = collect_window(&rx, LONG, MAX_PATHS_PER_EVENT).unwrap();
        assert_eq!(batches[0].paths, vec!["/w/last.ts".to_string()]);
        assert!(collect_window(&rx, LONG, MAX_PATHS_PER_EVENT).is_none());
    }

    #[test]
    fn reports_closure_when_the_watcher_is_dropped_with_nothing_pending() {
        let (tx, rx) = std::sync::mpsc::channel::<RawEvent>();
        drop(tx);
        assert!(collect_window(&rx, LONG, MAX_PATHS_PER_EVENT).is_none());
    }

    #[test]
    fn closes_the_window_on_time_while_the_watcher_stays_alive() {
        // The sender is deliberately kept open: the window has to end on its
        // own deadline, or a live watcher's first event would never flush.
        let (tx, rx) = std::sync::mpsc::channel();
        tx.send(raw("Create(File)", &["/w/a.ts"])).unwrap();

        let batches = collect_window(&rx, Duration::from_millis(1), MAX_PATHS_PER_EVENT).unwrap();
        assert_eq!(batches[0].paths, vec!["/w/a.ts".to_string()]);
    }

    #[test]
    fn classifies_kinds_the_way_the_frontend_normalizes_them() {
        assert_eq!(kind_class("Create(File)"), "create");
        assert_eq!(kind_class("Modify(Metadata(Any))"), "modify");
        assert_eq!(kind_class("Remove(Folder)"), "remove");
        assert_eq!(kind_class("Any"), "other");
    }

    #[test]
    fn keeps_everything_when_filtering_is_off() {
        // Extension-storage directories: the subfolder names are the
        // extension's own business, so none of the needles apply (RFC 0032).
        let storage = "/home/u/.config/silo/extension-storage/silo.tasks/global";
        assert!(keeps_path(false, &format!("{storage}/cache/tasks.jsonl")));
        assert!(keeps_path(false, &format!("{storage}/build/out.json")));
        assert!(keeps_path(false, &format!("{storage}/node_modules/x")));
        assert!(keeps_path(false, &format!("{storage}/tasks.jsonl")));
    }
}
