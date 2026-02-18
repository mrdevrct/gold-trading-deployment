import { useSyncExternalStore } from "react";

interface Options {
  defaultValue?: boolean;
  debounceMs?: number;
}

/**
 * Media query hook with debounced updates to avoid chatty resize events.
 */
export default function useMediaQuery(
  query: string,
  { defaultValue = false, debounceMs = 150 }: Options = {}
) {
  const getSnapshot = () => {
    if (typeof window === "undefined") return defaultValue;
    return window.matchMedia(query).matches;
  };

  const getServerSnapshot = () => defaultValue;

  const subscribe = (onStoreChange: () => void) => {
    if (typeof window === "undefined") return () => {};

    const mediaQuery = window.matchMedia(query);
    let timeoutId: ReturnType<typeof setTimeout> | null = null;

    const onChange = () => {
      if (timeoutId) clearTimeout(timeoutId);
      timeoutId = setTimeout(() => {
        timeoutId = null;
        onStoreChange();
      }, debounceMs);
    };

    mediaQuery.addEventListener("change", onChange);

    return () => {
      if (timeoutId) clearTimeout(timeoutId);
      mediaQuery.removeEventListener("change", onChange);
    };
  };

  // Ensure server/client rendering stays consistent.
  // No setState in effects; React will re-render on store change.
  const matches = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);

  return matches;
}
