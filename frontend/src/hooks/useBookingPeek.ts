import { useCallback, useEffect, useRef, useState, type PointerEvent } from "react";
import type { PeekContent } from "../features/bookings/BookingPeek";

type Peek = PeekContent & {
  anchor: HTMLElement;
  x: number;
  closing: boolean;
};

export const useBookingPeek = () => {
  const [peek, setPeek] = useState<Peek | null>(null);
  const active = useRef<HTMLElement | null>(null);
  const timer = useRef<number | undefined>(undefined);
  const exitTimer = useRef<number | undefined>(undefined);

  const dismiss = useCallback(() => {
    window.clearTimeout(timer.current);
    window.clearTimeout(exitTimer.current);
    active.current = null;
    setPeek(null);
  }, []);

  useEffect(() => {
    const escape = (event: KeyboardEvent) => {
      if (event.key === "Escape") dismiss();
    };
    window.addEventListener("blur", dismiss);
    window.addEventListener("scroll", dismiss, true);
    window.addEventListener("pointerdown", dismiss, true);
    window.addEventListener("keydown", escape);
    return () => {
      window.clearTimeout(timer.current);
      window.clearTimeout(exitTimer.current);
      window.removeEventListener("blur", dismiss);
      window.removeEventListener("scroll", dismiss, true);
      window.removeEventListener("pointerdown", dismiss, true);
      window.removeEventListener("keydown", escape);
    };
  }, [dismiss]);

  // Both sibling targets belong to one bar. Crossing the dot should never
  // restart an open preview or shift it underneath the pointer.
  const bindPeek = useCallback((content: () => PeekContent) => {
    const hover = (event: PointerEvent<HTMLElement>) => {
      if (event.pointerType === "touch" || event.buttons) return;
      const target = event.currentTarget;
      const anchor = target.matches(".timelineNote") ? target.previousElementSibling : target;
      if (!(anchor instanceof HTMLElement) || active.current === anchor) return;
      const x = event.clientX;
      window.clearTimeout(timer.current);
      timer.current = window.setTimeout(() => {
        if (!anchor.isConnected || anchor.closest("[data-notes-disabled]") ||
            !target.matches(":hover")) return;
        window.clearTimeout(exitTimer.current);
        active.current = anchor;
        setPeek({ ...content(), anchor, x, closing: false });
      }, 80);
    };
    const leave = (event: PointerEvent<HTMLElement>) => {
      const target = event.currentTarget;
      const sibling = target.matches(".timelineNote") ? target.previousElementSibling : target.nextElementSibling;
      if (sibling && event.relatedTarget instanceof Node && sibling.contains(event.relatedTarget)) return;
      window.clearTimeout(timer.current);
      if (!active.current) return;
      active.current = null;
      setPeek(previous => previous && { ...previous, closing: true });
      exitTimer.current = window.setTimeout(() => setPeek(null), 150);
    };
    return { onPointerEnter: hover, onPointerMove: hover, onPointerLeave: leave };
  }, []);
  return { peek, bindPeek };
};
