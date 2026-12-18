import { useCallback, useEffect, useRef, useState, type PointerEvent } from "react";
import type { PeekContent } from "../features/bookings/BookingPeek";

type Peek = PeekContent & {
  anchor: HTMLElement;
  x: number;
  closing: boolean;
};

const COLD_OPEN_DELAY = 350;
const WARM_OPEN_DELAY = 80;
const WARM_WINDOW_MS = 350;

export const useBookingPeek = () => {
  const [peek, setPeek] = useState<Peek | null>(null);
  const active = useRef<HTMLElement | null>(null);
  const lastClosedAt = useRef(0);
  const timer = useRef<number | undefined>(undefined);
  const crossingTimer = useRef<number | undefined>(undefined);
  const exitTimer = useRef<number | undefined>(undefined);

  const dismiss = useCallback(() => {
    window.clearTimeout(timer.current);
    window.clearTimeout(crossingTimer.current);
    window.clearTimeout(exitTimer.current);
    active.current = null;
    lastClosedAt.current = 0;
    setPeek(null);
  }, []);

  useEffect(() => {
    const dismissOutside = (event: Event) => {
      if (event.target instanceof Element && event.target.closest(".bookingPeek")) return;
      dismiss();
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key === "Escape") dismiss();
    };
    window.addEventListener("blur", dismiss);
    window.addEventListener("scroll", dismissOutside, true);
    window.addEventListener("pointerdown", dismissOutside, true);
    window.addEventListener("keydown", escape);
    return () => {
      window.clearTimeout(timer.current);
      window.clearTimeout(crossingTimer.current);
      window.clearTimeout(exitTimer.current);
      window.removeEventListener("blur", dismiss);
      window.removeEventListener("scroll", dismissOutside, true);
      window.removeEventListener("pointerdown", dismissOutside, true);
      window.removeEventListener("keydown", escape);
    };
  }, [dismiss]);

  const keepPeek = useCallback(() => {
    window.clearTimeout(crossingTimer.current);
  }, []);

  const leavePeek = useCallback((event: PointerEvent<HTMLElement>) => {
    window.clearTimeout(timer.current);
    const bar = active.current;
    if (!bar) return;
    keepPeek();
    const next = event.relatedTarget;
    if (next instanceof Element && (bar.contains(next) ||
        (bar.nextElementSibling?.matches(".timelineNote") && bar.nextElementSibling.contains(next)) ||
        next.closest(".bookingPeek"))) return;
    const close = () => {
      active.current = null;
      lastClosedAt.current = Date.now();
      setPeek(previous => previous && { ...previous, closing: true });
      exitTimer.current = window.setTimeout(() => setPeek(null), 150);
    };
    // Diagonal travel from a one-night bar can briefly cross another cell.
    if (event.currentTarget.matches(".bookingPeek")) close();
    else crossingTimer.current = window.setTimeout(close, 100);
  }, [keepPeek]);

  // Both sibling targets belong to one bar. Crossing the dot should never
  // restart an open preview or shift it underneath the pointer.
  const bindPeek = useCallback((content: () => PeekContent) => {
    const hover = (event: PointerEvent<HTMLElement>) => {
      if (event.pointerType === "touch" || event.buttons) return;
      const target = event.currentTarget;
      const anchor = target.matches(".timelineNote") ? target.previousElementSibling : target;
      if (!(anchor instanceof HTMLElement)) return;
      if (active.current === anchor) return keepPeek();
      const x = event.clientX;
      const isWarm = active.current !== null || Date.now() - lastClosedAt.current < WARM_WINDOW_MS;
      const delay = isWarm ? WARM_OPEN_DELAY : COLD_OPEN_DELAY;
      window.clearTimeout(timer.current);
      timer.current = window.setTimeout(() => {
        if (!anchor.isConnected || anchor.closest("[data-notes-disabled]") ||
            !target.matches(":hover")) return;
        keepPeek();
        window.clearTimeout(exitTimer.current);
        active.current = anchor;
        setPeek({ ...content(), anchor, x, closing: false });
      }, delay);
    };
    return { onPointerEnter: hover, onPointerMove: hover, onPointerLeave: leavePeek };
  }, [leavePeek, keepPeek]);
  return { peek, bindPeek, leavePeek, keepPeek, dismiss };
};
