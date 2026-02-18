"use client";

import { create } from "zustand";

import wsClient from "@/lib/websocket/client";
import type { WsMessage, WsStatus } from "@/lib/websocket/types";

interface WsState {
  status: WsStatus;
  lastMessage: WsMessage | null;
  lastByType: Record<string, WsMessage>;
  connect: (token: string) => void;
  disconnect: () => void;
}

export const useWsStore = create<WsState>((set) => ({
  status: "idle",
  lastMessage: null,
  lastByType: {},

  connect: (token: string) => {
    // Reset status first to avoid stale UI state
    set({ status: "connecting" });

    wsClient.connect(token, {
      onStatusChange: (status) => set({ status }),
      onMessage: (message) =>
        set((state) => ({
          lastMessage: message,
          lastByType: { ...state.lastByType, [message.type]: message },
        })),
    });
  },

  disconnect: () => {
    wsClient.disconnect();
    set({ status: "disconnected" });
  },
}));

export default useWsStore;
