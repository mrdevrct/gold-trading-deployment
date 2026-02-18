/**
 * Notification WebSocket client
 * - Auto reconnect with backoff
 * - Heartbeat (ping/pong) handling
 * - Lightweight event subscription per message.type
 */

import { config } from "@/lib/config";

import type { NotificationListener, WsMessage } from "./types";

const WS_PATH = "/ws/notifications";
const HEARTBEAT_INTERVAL = 25_000; // backend TIMEOUTS.WEBSOCKET_PING_INTERVAL * 1000 (approx)
const MAX_RETRY_DELAY = 30_000;

export class NotificationSocket {
  private ws: WebSocket | null = null;
  private reconnectAttempts = 0;
  private heartbeatTimer: ReturnType<typeof setInterval> | null = null;
  private listeners = new Map<string, Set<NotificationListener>>();
  private fallbackListeners = new Set<NotificationListener>();
  private authToken: string | null = null;
  private manualClose = false;

  constructor(private baseUrl: string = config.api.wsUrl.replace(/^http/, "ws")) {}

  /**
   * Connect to WS. Requires a JWT token for ?token= query (backend expectation).
   */
  connect(token: string) {
    this.authToken = token;
    this.manualClose = false;
    this.openSocket();
  }

  /**
   * Close connection and stop reconnects.
   */
  close() {
    this.manualClose = true;
    this.clearHeartbeat();
    this.ws?.close();
    this.ws = null;
  }

  /**
   * Subscribe to a specific message.type (or to all via onAny)
   */
  on(type: string, cb: NotificationListener) {
    if (!this.listeners.has(type)) {
      this.listeners.set(type, new Set());
    }
    this.listeners.get(type)!.add(cb);
    return () => this.off(type, cb);
  }

  onAny(cb: NotificationListener) {
    this.fallbackListeners.add(cb);
    return () => this.fallbackListeners.delete(cb);
  }

  off(type: string, cb: NotificationListener) {
    this.listeners.get(type)?.delete(cb);
  }

  // ---------------------------------------------------------------------------
  // Internals
  // ---------------------------------------------------------------------------
  private openSocket() {
    if (!this.authToken) return;

    const url = new URL(this.baseUrl);
    url.pathname = WS_PATH;
    url.searchParams.set("token", this.authToken);

    this.ws = new WebSocket(url.toString());

    this.ws.onopen = () => {
      this.reconnectAttempts = 0;
      this.startHeartbeat();
    };

    this.ws.onmessage = (event) => {
      try {
        const parsed = JSON.parse(event.data as string) as WsMessage;
        this.emit(parsed.type || "unknown", parsed);
      } catch (err) {
        // ignore malformed payloads
      }
    };

    this.ws.onclose = () => {
      this.clearHeartbeat();
      if (!this.manualClose) {
        this.scheduleReconnect();
      }
    };

    this.ws.onerror = () => {
      // errors are handled by onclose -> reconnect
    };
  }

  private scheduleReconnect() {
    const delay = Math.min(1000 * Math.pow(2, this.reconnectAttempts), MAX_RETRY_DELAY);
    this.reconnectAttempts += 1;
    setTimeout(() => this.openSocket(), delay);
  }

  private startHeartbeat() {
    this.clearHeartbeat();
    this.heartbeatTimer = setInterval(() => {
      if (this.ws?.readyState === WebSocket.OPEN) {
        this.ws.send(JSON.stringify({ type: "heartbeat", timestamp: Date.now() }));
      }
    }, HEARTBEAT_INTERVAL);
  }

  private clearHeartbeat() {
    if (this.heartbeatTimer) {
      clearInterval(this.heartbeatTimer);
      this.heartbeatTimer = null;
    }
  }

  private emit(type: string, payload: WsMessage) {
    const cbs = this.listeners.get(type);
    if (cbs) {
      cbs.forEach((cb) => cb(payload));
    }
    this.fallbackListeners.forEach((cb) => cb(payload));
  }
}

const notificationSocket = new NotificationSocket();

export default notificationSocket;
