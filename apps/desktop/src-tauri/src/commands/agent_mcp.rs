//! The **agent MCP endpoint** (RFC 0070 phase 1, ADR 0061) — a loopback HTTP
//! server that lets a Chat agent call tools Silo owns.
//!
//! An agent can only be handed tools through the `mcpServers` parameter on ACP
//! `session/new`, and the transports its MCP client actually implements are
//! stdio and streamable HTTP. A Silo tool's whole purpose is reaching host
//! state — sessions, tabs, what is running — which lives in the webview, so a
//! stdio child process would need a second IPC channel just to get back there.
//! HTTP collapses that to one hop, which is why this module exists at all.
//!
//! ## What is here and what is deliberately not
//!
//! **This module parses no MCP and does not know what a tool is.** It is a
//! transport and an admission gate: accept, authenticate, hand the JSON-RPC
//! frame to the extension host, write back what the extension host answers. The
//! protocol and every tool live in `@silo-code/extension-host`
//! (`agents/mcp-protocol.ts`), for the same reason the ACP layer in `acp.rs` is
//! a dumb pipe.
//!
//! ## Security
//!
//! Unlike `automation.rs` — whose shape this borrows — this is compiled into
//! **every** build, so "it's a dev build" is not part of the defense. ADR 0049
//! chose an OS-gated socket with no token for the Control API and explicitly
//! rejected a listening port in a shipped build; ADR 0061 records why an
//! agent-facing endpoint is the other case. The short version: an agent speaks
//! HTTP or stdio and nothing else, so no socket is reachable by it, and the
//! token is therefore the whole boundary rather than ceremony on top of a file
//! mode.
//!
//! What that buys, concretely:
//!
//!   1. **A per-connection bearer token.** Minted here, handed to exactly one
//!      agent process in its `mcpServers[].headers`, held only in memory, never
//!      on a command line (so it is not in `ps`) and never on disk. A request
//!      without a live token is refused before the webview is touched.
//!   2. **A loopback `Host` check**, defeating DNS rebinding the same way
//!      `automation.rs` does — a page on `evil.com` rebound to 127.0.0.1 is
//!      same-origin and *can* set headers, but still carries `Host: evil.com`.
//!   3. **An ephemeral port.** Not a defense — it is obscurity — but it does
//!      mean Silo Dev and a release build can run at once, which a fixed port
//!      would not.
//!
//! The residual risk is the same-user one: a process that can read the agent's
//! memory can lift the token. That process could already drive the editor
//! through the Control socket, so no new authority is created.
//!
//! ## Protocol notes that are easy to get wrong
//!
//! - **Both `Accept` orderings must work.** Claude and Cursor send
//!   `application/json, text/event-stream`; Codex and Copilot send the reverse.
//!   A server that answers the client's *first* listed type silently breaks
//!   half the catalog, so [`negotiate_accept`] ignores order entirely.
//! - **A notification is answered `202` with no body**, not with a JSON-RPC
//!   result. `notifications/initialized` arrives right after `initialize`, and
//!   a response to something that carried no `id` is a protocol violation.
//! - **`GET` is refused `405`.** That is streamable HTTP's way of saying this
//!   endpoint offers no server→client SSE stream, which it does not need: every
//!   exchange is request/response.

use std::collections::HashMap;
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::mpsc::{channel, Sender};
use std::sync::Mutex;
use std::time::Duration;

use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use tauri::{AppHandle, Emitter, Listener, Manager, Runtime};

/// The path the endpoint serves. The URL is handed to the agent rather than
/// discovered, so this is fixed rather than configurable.
const PATH: &str = "/mcp";

/// How long the host waits for the extension host to answer one frame.
///
/// Sized for a **tool call**, not for a liveness ping — which is why it is not
/// `automation.rs`'s and `control/host.rs`'s 5s. The ceiling it has to stay
/// under is Cursor's: it cancels an MCP `tools/call` at a hard 60s that
/// progress notifications do not reset, and the agent then retries the call
/// once or twice before reporting a timeout in prose. Answering with an error
/// well before that is strictly better than letting the agent's own deadline
/// fire.
const REPLY_TIMEOUT: Duration = Duration::from_secs(20);

/// Live tokens, in-flight frames, and the port actually bound.
#[derive(Default)]
pub struct AgentMcpState {
    /// `None` until the listener binds — and if binding failed, forever, which
    /// is what makes [`agent_mcp_bind`] fail and sessions fall back to an empty
    /// `mcpServers` instead of breaking.
    port: Mutex<Option<u16>>,
    next_id: AtomicU64,
    pending: Mutex<HashMap<u64, Sender<Reply>>>,
    /// token → connection id. The connection id is what the extension host
    /// routes on; the token never leaves this map.
    tokens: Mutex<HashMap<String, String>>,
}

/// What [`agent_mcp_bind`] hands back: everything the caller needs to build one
/// `mcpServers` entry, and nothing else.
#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AgentMcpBinding {
    pub url: String,
    pub token: String,
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct RequestEvent {
    id: u64,
    /// Which agent connection this frame arrived on, resolved from the token.
    connection_id: String,
    /// The raw JSON-RPC frame. Rust does not interpret it.
    frame: Value,
}

#[derive(Clone, Deserialize)]
struct Reply {
    id: u64,
    /// The JSON-RPC frame to write back.
    #[serde(default)]
    frame: Value,
}

/// The response content type this endpoint will produce.
///
/// One variant on purpose: streamable HTTP permits a server to answer either
/// `application/json` or `text/event-stream`, and every catalog agent accepts
/// both, so there is nothing to choose between — and a second variant would
/// invite exactly the order-sensitive negotiation this type exists to prevent.
#[derive(Debug, PartialEq, Eq)]
pub enum ResponseType {
    Json,
}

/// Decide what to answer with, **independently of the order** the client listed
/// its types in.
///
/// `None` means the client accepts nothing this endpoint can produce, which is
/// a `406`. A missing `Accept` is treated as "anything": the MCP spec requires
/// clients to send one, and refusing a request on a header's absence would be a
/// silent incompatibility for no gain.
pub fn negotiate_accept(accept: Option<&str>) -> Option<ResponseType> {
    let Some(raw) = accept else {
        return Some(ResponseType::Json);
    };
    let mut saw_any = false;
    for entry in raw.split(',') {
        // Drop any `;q=` / parameters and normalise case.
        let media = entry
            .split(';')
            .next()
            .unwrap_or("")
            .trim()
            .to_ascii_lowercase();
        if media.is_empty() {
            continue;
        }
        saw_any = true;
        if media == "application/json" || media == "*/*" || media == "application/*" {
            return Some(ResponseType::Json);
        }
    }
    // A header that listed nothing usable (e.g. `text/event-stream` alone) is a
    // refusal; a header that was present but empty is treated as absent.
    if saw_any {
        None
    } else {
        Some(ResponseType::Json)
    }
}

/// Is this `Host` header one of ours? Defeats DNS rebinding — see the module
/// doc. Mirrors `automation.rs::request_allowed`'s check.
fn host_is_loopback(host: Option<&str>) -> bool {
    match host {
        Some(host) => {
            let hostname = host.rsplit_once(':').map_or(host, |(h, _)| h);
            hostname == "127.0.0.1" || hostname == "localhost" || hostname == "[::1]"
        }
        None => false,
    }
}

/// A JSON-RPC error response.
///
/// `id` is a parameter rather than a constant because **it has to be the
/// request's own**. Answering `null` is a protocol violation, and not a
/// theoretical one: Claude reported "a malformed JSON-RPC response … an error
/// object with a null id" the first time the timeout path fired against a real
/// agent, and treated the whole tool channel as broken.
fn error_frame(id: Value, code: i32, message: String) -> Value {
    json!({ "jsonrpc": "2.0", "id": id, "error": { "code": code, "message": message } })
}

/// A JSON-RPC frame that carries no `id` is a notification: it must be
/// acknowledged, never answered.
fn is_notification(frame: &Value) -> bool {
    frame.get("id").is_none_or(Value::is_null)
}

/// The token table operations, over a plain map so the admission rules are
/// unit-testable without an `AppHandle`.
///
/// Mint **invalidates the connection's previous token** rather than
/// accumulating entries: a reconnect must not leave a credential live for a
/// process that is gone, and the table is the only thing standing between the
/// endpoint and any other process on the machine.
fn mint_token(tokens: &mut HashMap<String, String>, connection_id: String) -> String {
    // 122 bits from the OS CSPRNG, via the `uuid` crate the app already has.
    let token = uuid::Uuid::new_v4().simple().to_string();
    tokens.retain(|_, owner| owner != &connection_id);
    tokens.insert(token.clone(), connection_id);
    token
}

/// Drop every token belonging to one connection.
fn revoke_tokens(tokens: &mut HashMap<String, String>, connection_id: &str) {
    tokens.retain(|_, owner| owner != connection_id);
}

/// Which connection a request belongs to, or `None` for anything not admitted.
///
/// Both halves matter and both fail the same way — a request that is not
/// admitted is refused before the webview is touched at all.
fn token_owner<'a>(
    tokens: &'a HashMap<String, String>,
    authorization: Option<&str>,
) -> Option<&'a String> {
    tokens.get(bearer_token(authorization)?)
}

/// The token out of an `Authorization` header, if it is shaped like a bearer
/// one. Anything else — a different scheme, no value, no header — is `None`.
fn bearer_token(authorization: Option<&str>) -> Option<&str> {
    let (scheme, token) = authorization?.split_once(' ')?;
    scheme
        .eq_ignore_ascii_case("Bearer")
        .then(|| token.trim())
        .filter(|t| !t.is_empty())
}

/// Mint a token for one agent connection and return the URL to hand it.
///
/// `Err` when the listener never bound. The caller must treat that as "send an
/// empty `mcpServers`" and carry on — an endpoint problem must never surface as
/// a failed `session/new`, which is how Silo reports that an agent needs
/// signing in.
#[tauri::command]
pub fn agent_mcp_bind<R: Runtime>(
    app: AppHandle<R>,
    connection_id: String,
) -> Result<AgentMcpBinding, String> {
    let state = app.state::<AgentMcpState>();
    let port = (*state.port.lock().unwrap_or_else(|e| e.into_inner()))
        .ok_or_else(|| "the agent MCP endpoint is not listening".to_string())?;
    let token = mint_token(
        &mut state.tokens.lock().unwrap_or_else(|e| e.into_inner()),
        connection_id,
    );
    Ok(AgentMcpBinding {
        url: format!("http://127.0.0.1:{port}{PATH}"),
        token,
    })
}

/// Drop every token belonging to a connection. Called when a Chat session is
/// disposed; idempotent, and keyed on the connection rather than the token so a
/// caller that lost the token can still revoke it.
#[tauri::command]
pub fn agent_mcp_release<R: Runtime>(app: AppHandle<R>, connection_id: String) {
    let state = app.state::<AgentMcpState>();
    revoke_tokens(
        &mut state.tokens.lock().unwrap_or_else(|e| e.into_inner()),
        &connection_id,
    );
}

/// Bind the endpoint and start serving. Called from `lib.rs`'s `setup`, in
/// every build.
///
/// A bind failure is logged and otherwise ignored: `port` stays `None`, every
/// later `agent_mcp_bind` fails, and Chat behaves exactly as it did before this
/// module existed.
pub fn register<R: Runtime>(app: &AppHandle<R>) {
    app.manage(AgentMcpState::default());

    // Replies arrive as ordinary events, so the production IPC surface gains no
    // invoke command for them — the same choice `automation.rs` and
    // `control/host.rs` made.
    let reply_app = app.clone();
    app.listen("agent-mcp://reply", move |event| {
        if let Ok(reply) = serde_json::from_str::<Reply>(event.payload()) {
            let state = reply_app.state::<AgentMcpState>();
            // Bind first so the MutexGuard temporary drops before `state`.
            let waiter = state
                .pending
                .lock()
                .unwrap_or_else(|e| e.into_inner())
                .remove(&reply.id);
            if let Some(tx) = waiter {
                let _ = tx.send(reply);
            }
        }
    });

    let server = match tiny_http::Server::http(("127.0.0.1", 0)) {
        Ok(s) => s,
        Err(e) => {
            log(app, "error", &format!("failed to bind 127.0.0.1: {e}"));
            return;
        }
    };
    let port = server
        .server_addr()
        .to_ip()
        .map(|addr| addr.port())
        .unwrap_or(0);
    *app.state::<AgentMcpState>()
        .port
        .lock()
        .unwrap_or_else(|e| e.into_inner()) = Some(port);
    log(
        app,
        "info",
        &format!("listening on http://127.0.0.1:{port}{PATH}"),
    );

    let server_app = app.clone();
    std::thread::spawn(move || {
        for request in server.incoming_requests() {
            // One thread per request: dispatch blocks up to REPLY_TIMEOUT
            // waiting for the webview, and that must not stall the accept loop.
            let app = server_app.clone();
            std::thread::spawn(move || handle_request(&app, request));
        }
    });
}

/// Two destinations, as `control/host.rs` does it: `agent-mcp://log` reaches
/// the Output panel's **Agents** channel, which is where a user looks — but the
/// webview may not exist yet, and the bind happens before it does. So the same
/// line also goes to stderr, and a startup-time bind failure is never
/// invisible.
fn log<R: Runtime>(app: &AppHandle<R>, level: &str, message: &str) {
    eprintln!("[agent-mcp] {message}");
    let _ = app.emit(
        "agent-mcp://log",
        json!({ "level": level, "message": message }),
    );
}

/// Case-insensitive lookup of a request header value.
fn header<'a>(request: &'a tiny_http::Request, name: &str) -> Option<&'a str> {
    request
        .headers()
        .iter()
        .find(|h| h.field.as_str().as_str().eq_ignore_ascii_case(name))
        .map(|h| h.value.as_str())
}

fn respond_status(request: tiny_http::Request, status: u16, message: &str) {
    let body = json!({ "error": message }).to_string();
    let header =
        tiny_http::Header::from_bytes(&b"Content-Type"[..], &b"application/json"[..]).unwrap();
    let _ = request.respond(
        tiny_http::Response::from_string(body)
            .with_status_code(status)
            .with_header(header),
    );
}

fn handle_request<R: Runtime>(app: &AppHandle<R>, mut request: tiny_http::Request) {
    if !host_is_loopback(header(&request, "Host")) {
        respond_status(request, 403, "forbidden");
        return;
    }
    let path = request.url().split('?').next().unwrap_or("");
    if path.trim_end_matches('/') != PATH.trim_end_matches('/') {
        respond_status(request, 404, "not found");
        return;
    }
    if request.method() != &tiny_http::Method::Post {
        // Streamable HTTP's way of saying there is no server→client SSE stream
        // here. Clients handle it; every exchange is request/response.
        respond_status(request, 405, "method not allowed");
        return;
    }

    // Authenticate before anything else is read, and before the webview is
    // involved at all.
    let Some(connection_id) = token_owner(
        &app.state::<AgentMcpState>()
            .tokens
            .lock()
            .unwrap_or_else(|e| e.into_inner()),
        header(&request, "Authorization"),
    )
    .cloned() else {
        respond_status(request, 401, "unauthorized");
        return;
    };

    if negotiate_accept(header(&request, "Accept")).is_none() {
        respond_status(request, 406, "this endpoint answers application/json");
        return;
    }

    let mut body = String::new();
    let _ = request.as_reader().read_to_string(&mut body);
    let frame: Value = match serde_json::from_str(&body) {
        Ok(v) => v,
        Err(e) => {
            // A parse error is answered in JSON-RPC's own vocabulary rather
            // than as an HTTP error, so a client reports it as a protocol fault
            // instead of a transport one.
            // Null is correct here and only here: the body did not parse, so
            // there is no id to echo.
            respond_json(
                request,
                &error_frame(Value::Null, -32700, format!("parse error: {e}")),
            );
            return;
        }
    };

    if is_notification(&frame) {
        // Acknowledged, not answered. Nothing in phase 1 acts on a
        // notification, so it is not round-tripped either.
        let _ = request.respond(tiny_http::Response::empty(202));
        return;
    }

    // Captured before the frame is moved: an error response **must** carry the
    // request's own id. Answering `null` instead is a protocol violation, and
    // not a theoretical one — Claude reported exactly that ("a malformed
    // JSON-RPC response … an error object with a null id") the first time this
    // path fired against a real agent.
    let id = frame.get("id").cloned().unwrap_or(Value::Null);
    match round_trip(app, &connection_id, frame) {
        Ok(reply) => respond_json(request, &reply),
        Err(message) => respond_json(request, &error_frame(id, -32603, message)),
    }
}

fn respond_json(request: tiny_http::Request, frame: &Value) {
    let header =
        tiny_http::Header::from_bytes(&b"Content-Type"[..], &b"application/json"[..]).unwrap();
    let _ =
        request.respond(tiny_http::Response::from_string(frame.to_string()).with_header(header));
}

/// Hand one frame to the extension host and wait for its answer.
fn round_trip<R: Runtime>(
    app: &AppHandle<R>,
    connection_id: &str,
    frame: Value,
) -> Result<Value, String> {
    let state = app.state::<AgentMcpState>();
    let id = state.next_id.fetch_add(1, Ordering::SeqCst);
    let (tx, rx) = channel::<Reply>();
    state
        .pending
        .lock()
        .unwrap_or_else(|e| e.into_inner())
        .insert(id, tx);

    let event = RequestEvent {
        id,
        connection_id: connection_id.to_string(),
        frame,
    };
    if app.emit("agent-mcp://request", event).is_err() {
        state
            .pending
            .lock()
            .unwrap_or_else(|e| e.into_inner())
            .remove(&id);
        return Err("failed to dispatch to the extension host".into());
    }

    match rx.recv_timeout(REPLY_TIMEOUT) {
        Ok(reply) => Ok(reply.frame),
        Err(_) => {
            // Drop the pending entry rather than leaking it — a late reply then
            // finds no waiter and is discarded.
            state
                .pending
                .lock()
                .unwrap_or_else(|e| e.into_inner())
                .remove(&id);
            Err(format!(
                "Silo did not answer within {}s",
                REPLY_TIMEOUT.as_secs()
            ))
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn both_accept_orderings_choose_the_same_response_type() {
        // The whole point: Claude and Cursor send one order, Codex and Copilot
        // the other, and a server that reads the *first* listed type silently
        // breaks half the agent catalog.
        let claude = negotiate_accept(Some("application/json, text/event-stream"));
        let codex = negotiate_accept(Some("text/event-stream, application/json"));
        assert_eq!(claude, Some(ResponseType::Json));
        assert_eq!(codex, Some(ResponseType::Json));
        assert_eq!(claude, codex);
    }

    #[test]
    fn accept_tolerates_quality_params_whitespace_and_case() {
        assert_eq!(
            negotiate_accept(Some("text/event-stream;q=0.9,  APPLICATION/JSON ;q=0.1")),
            Some(ResponseType::Json)
        );
    }

    #[test]
    fn a_wildcard_or_absent_accept_is_served() {
        assert_eq!(negotiate_accept(Some("*/*")), Some(ResponseType::Json));
        assert_eq!(
            negotiate_accept(Some("application/*")),
            Some(ResponseType::Json)
        );
        assert_eq!(negotiate_accept(None), Some(ResponseType::Json));
        // Present but empty reads as absent rather than as a refusal.
        assert_eq!(negotiate_accept(Some("  ")), Some(ResponseType::Json));
    }

    #[test]
    fn an_accept_this_endpoint_cannot_satisfy_is_refused() {
        // Not a case any catalog agent produces, but the 406 has to be real:
        // answering JSON to a client that said it only reads SSE is how a
        // silent incompatibility starts.
        assert_eq!(negotiate_accept(Some("text/event-stream")), None);
        assert_eq!(negotiate_accept(Some("text/plain")), None);
    }

    #[test]
    fn only_a_loopback_host_is_accepted() {
        assert!(host_is_loopback(Some("127.0.0.1:51234")));
        assert!(host_is_loopback(Some("localhost:51234")));
        assert!(host_is_loopback(Some("127.0.0.1")));
        // DNS rebinding: a page on evil.com rebound to 127.0.0.1 becomes
        // same-origin and can set headers, but still sends its own Host.
        assert!(!host_is_loopback(Some("evil.com")));
        assert!(!host_is_loopback(Some("evil.com:51234")));
        assert!(!host_is_loopback(None));
    }

    #[test]
    fn a_frame_without_an_id_is_a_notification() {
        // `notifications/initialized` arrives right after `initialize`, and
        // answering it with a JSON-RPC response is a protocol violation.
        assert!(is_notification(
            &json!({ "jsonrpc": "2.0", "method": "notifications/initialized" })
        ));
        assert!(is_notification(
            &json!({ "jsonrpc": "2.0", "id": null, "method": "x" })
        ));
        assert!(!is_notification(
            &json!({ "jsonrpc": "2.0", "id": 1, "method": "tools/list" })
        ));
        assert!(!is_notification(
            &json!({ "jsonrpc": "2.0", "id": "abc", "method": "tools/list" })
        ));
    }

    /// A token table holding one connection.
    fn table(connection: &str) -> (HashMap<String, String>, String) {
        let mut tokens = HashMap::new();
        let token = mint_token(&mut tokens, connection.to_string());
        (tokens, token)
    }

    #[test]
    fn a_minted_token_admits_its_own_connection_and_nothing_else() {
        let (tokens, token) = table("chat:1");
        assert_eq!(
            token_owner(&tokens, Some(&format!("Bearer {token}"))),
            Some(&"chat:1".to_string())
        );
        assert_eq!(token_owner(&tokens, Some("Bearer not-a-token")), None);
    }

    #[test]
    fn nothing_is_admitted_without_a_bearer_token() {
        // The endpoint listens on 127.0.0.1, so any process on the machine can
        // reach it; the token is the whole boundary (ADR 0061).
        let (tokens, token) = table("chat:1");
        for header in [
            None,
            Some(""),
            Some("Bearer"),
            Some("Bearer "),
            Some("Basic dXNlcjpwYXNz"),
            Some(token.as_str()),
        ] {
            assert_eq!(token_owner(&tokens, header), None, "{header:?}");
        }
    }

    #[test]
    fn the_bearer_scheme_is_matched_case_insensitively() {
        let (tokens, token) = table("chat:1");
        assert_eq!(
            token_owner(&tokens, Some(&format!("bearer {token}"))),
            Some(&"chat:1".to_string())
        );
    }

    #[test]
    fn rebinding_a_connection_invalidates_its_previous_token() {
        // A reconnect must not leave a live credential behind for a process
        // that is gone.
        let mut tokens = HashMap::new();
        let first = mint_token(&mut tokens, "chat:1".to_string());
        let second = mint_token(&mut tokens, "chat:1".to_string());
        assert_ne!(first, second);
        assert_eq!(tokens.len(), 1);
        assert_eq!(token_owner(&tokens, Some(&format!("Bearer {first}"))), None);
        assert!(token_owner(&tokens, Some(&format!("Bearer {second}"))).is_some());
    }

    #[test]
    fn one_connections_token_is_not_revoked_by_anothers() {
        let mut tokens = HashMap::new();
        let a = mint_token(&mut tokens, "chat:1".to_string());
        let b = mint_token(&mut tokens, "chat:2".to_string());
        revoke_tokens(&mut tokens, "chat:1");
        assert_eq!(token_owner(&tokens, Some(&format!("Bearer {a}"))), None);
        assert_eq!(
            token_owner(&tokens, Some(&format!("Bearer {b}"))),
            Some(&"chat:2".to_string())
        );
    }

    #[test]
    fn revoking_an_unknown_connection_is_a_no_op() {
        // Teardown runs more than once, and out of order with a reconnect.
        let (mut tokens, token) = table("chat:1");
        revoke_tokens(&mut tokens, "chat:999");
        assert!(token_owner(&tokens, Some(&format!("Bearer {token}"))).is_some());
    }

    #[test]
    fn an_error_response_echoes_the_requests_own_id() {
        // Measured against a real agent: answering `null` made Claude report
        // the whole Silo tool channel as broken rather than this one call as
        // failed.
        let frame = error_frame(json!(7), -32603, "nope".into());
        assert_eq!(frame["id"], json!(7));
        assert_eq!(frame["error"]["code"], json!(-32603));
        assert_eq!(frame["jsonrpc"], json!("2.0"));
        // A string id is equally valid on the wire and must survive.
        assert_eq!(error_frame(json!("abc"), -1, "x".into())["id"], json!("abc"));
        // Null stays available for the one case that has no id: a body that
        // did not parse at all.
        assert_eq!(error_frame(Value::Null, -32700, "x".into())["id"], Value::Null);
    }

    #[test]
    fn a_reply_deserializes_the_frame_the_extension_host_sent() {
        let reply: Reply =
            serde_json::from_str(r#"{"id":7,"frame":{"jsonrpc":"2.0","id":1,"result":{}}}"#)
                .unwrap();
        assert_eq!(reply.id, 7);
        assert_eq!(reply.frame["id"], json!(1));
    }

    #[test]
    fn the_reply_deadline_stays_under_cursors_mcp_ceiling() {
        // Cursor cancels a tools/call at a hard 60s that progress
        // notifications do not reset, and the agent then retries. Answering
        // with an error first is strictly better than being cancelled.
        assert!(REPLY_TIMEOUT < Duration::from_secs(60));
    }
}
