import { useEffect, useRef, useState } from "react";

/**
 * Prevents loading indicators from flashing on near-instantaneous responses
 * and avoids single-frame flickers once an indicator becomes visible.
 */
export const useDelayedLoading = (
  active: boolean,
  delayMs = 150,
  minVisibleMs = 250,
): boolean => {
  const [visible, setVisible] = useState(active && delayMs <= 0);
  const shownAtRef = useRef<number | null>(null);

  useEffect(() => {
    if (active) {
      if (visible) {
        if (shownAtRef.current === null) {
          shownAtRef.current = Date.now();
        }
        return;
      }
      if (delayMs <= 0) {
        shownAtRef.current = Date.now();
        const immediate = window.setTimeout(() => setVisible(true), 0);
        return () => window.clearTimeout(immediate);
      }
      const showTimer = window.setTimeout(() => {
        shownAtRef.current = Date.now();
        setVisible(true);
      }, delayMs);
      return () => window.clearTimeout(showTimer);
    }

    if (!visible) {
      shownAtRef.current = null;
      return;
    }

    const elapsed = shownAtRef.current ? Date.now() - shownAtRef.current : minVisibleMs;
    const remaining = Math.max(0, minVisibleMs - elapsed);

    const hideTimer = window.setTimeout(() => {
      shownAtRef.current = null;
      setVisible(false);
    }, remaining);

    return () => window.clearTimeout(hideTimer);
  }, [active, delayMs, minVisibleMs, visible]);

  return visible;
};
