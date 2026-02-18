"use client";

import { useEffect } from "react";

import type { WsEventType, WsMessage } from "@/lib/websocket/types";
import { useWsStore } from "@/store/wsStore";

type SubscriptionOptions = {
  types?: WsEventType | WsEventType[];
  predicate?: (msg: WsMessage) => boolean;
  handler: (msg: WsMessage) => void;
};

/**
 * Subscribe to the latest WS message (filtered by type/predicate).
 * The handler should be memoized (useCallback) to avoid unnecessary runs.
 */
export function useWsSubscription({ types, predicate, handler }: SubscriptionOptions) {
  const lastMessage = useWsStore((state) => state.lastMessage);
  const typesKey =
    types === undefined
      ? ""
      : Array.isArray(types)
      ? types.join("|")
      : (types as string);

  useEffect(() => {
    if (!lastMessage) return;

    const allowedTypes =
      typesKey.length > 0 ? (typesKey.includes("|") ? typesKey.split("|") : [typesKey]) : null;

    if (allowedTypes && !allowedTypes.includes(lastMessage.type)) {
      return;
    }

    if (predicate && !predicate(lastMessage)) {
      return;
    }

    handler(lastMessage);
  }, [lastMessage, handler, predicate, typesKey]);
}

export default useWsSubscription;
