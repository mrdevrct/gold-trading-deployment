"use client";

import { config } from "@/lib/config";

import type { WsMessage, WsStatus } from "./types";

const WS_PATH = "/ws/notifications";
const HEARTBEAT_INTERVAL = 25_000; // backend TIMEOUTS.WEBSOCKET_PING_INTERVAL * 1000
const MAX_RETRY_DELAY = 30_000;

type Handlers = {
  onMessage?: (msg: WsMessage) => void;
  onStatusChange?: (status: WsStatus) => void;
};

/**
 * Single WebSocket client for the admin app.
 * - Connects to `/ws/notifications?token=...`
 * - Emits status changes
 * - Normalizes message.type (falls back to event)
 * - Auto-reconnect with exponential backoff + heartbeat
 */
export class WsClient {
  private ws: WebSocket | null = null;
  private reconnectAttempts = 0;
  private heartbeatTimer: ReturnType<typeof setInterval> | null = null;
  private manualClose = false;
  private token: string | null = null;
  private handlers: Handlers = {};

  constructor(private baseUrl: string = config.api.wsUrl.replace(/^http/, "ws")) {}

  connect(token: string, handlers: Handlers = {}) {
    // Always reset before a new connection attempt
    this.disconnect();

    this.token = token;
    this.handlers = handlers;
    this.manualClose = false;
    this.openSocket();
  }

  disconnect() {
    this.manualClose = true;
    this.clearHeartbeat();
    if (this.ws) {
      this.ws.close();
    }
    this.ws = null;
  }

  // ---------------------------------------------------------------------------
  // Internals
  // ---------------------------------------------------------------------------
  private openSocket() {
    if (!this.token) return;

    this.emitStatus("connecting");

    const url = new URL(this.baseUrl);
    url.pathname = WS_PATH;
    url.searchParams.set("token", this.token);

    this.ws = new WebSocket(url.toString());

    this.ws.onopen = () => {
      this.reconnectAttempts = 0;
      this.emitStatus("connected");
      this.startHeartbeat();
    };

    this.ws.onmessage = (event) => {
      const message = this.normalizeMessage(event.data);
      if (message) {
        this.handlers.onMessage?.(message);
      }
    };

    this.ws.onclose = () => {
      this.clearHeartbeat();
      this.emitStatus("disconnected");

      if (!this.manualClose) {
        this.scheduleReconnect();
      }
    };

    this.ws.onerror = () => {
      this.emitStatus("error");
    };
  }

  private scheduleReconnect() {
    const delay = Math.min(1000 * Math.pow(2, this.reconnectAttempts), MAX_RETRY_DELAY);
    this.reconnectAttempts += 1;
    this.emitStatus("connecting");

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

  private normalizeMessage(raw: unknown): WsMessage | null {
    try {
      const parsed = typeof raw === "string" ? JSON.parse(raw) : (raw as Record<string, unknown>);
      const type = (parsed as Record<string, unknown>).type || (parsed as Record<string, unknown>).event || "unknown";
      return { ...(parsed as Record<string, unknown>), type } as WsMessage;
    } catch {
      return null;
    }
  }

  private emitStatus(status: WsStatus) {
    this.handlers.onStatusChange?.(status);
  }
}

export const wsClient = new WsClient();

export default wsClient;
