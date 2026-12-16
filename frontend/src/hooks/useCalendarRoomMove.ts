import { useCallback, useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import { calendarDragHasMoved } from "../helpers/calendarSelection";
import { bangkokStayDate } from "../helpers/checkoutNights";
import type { MovePeriod, RoomMove } from "../helpers/calendarRoomMove";

type Range = { from: string | Date; to: string | Date };
type Row = {
  roomId: string;
  bookings: (Range & { bookingId: string; name: string; move?: MovePeriod })[];
  blocks?: Range[];
};

export function useCalendarRoomMove(rooms: Row[], enabled: boolean) {
  const [preview, setPreview] = useState<{
    move: RoomMove; sourceRow: number; targetRow: number; conflict: boolean;
    name: string; color: string;
  } | null>(null);
  // Move the lifted bar without rendering the whole calendar for every pixel.
  const floating = useRef<HTMLDivElement | null>(null);
  const offset = useRef(0);
  const attachBar = useCallback((node: HTMLDivElement | null) => {
    floating.current = node;
    if (node) node.style.transform = `translateY(${offset.current}px)`;
  }, []);
  const [pending, setPending] = useState<RoomMove | null>(null);
  const cancel = useRef<(() => void) | null>(null);
  const suppressClickRef = useRef(false);
  const held = useRef<{ release: () => void; animation?: Animation } | null>(null);

  const release = useCallback(() => {
    held.current?.animation?.cancel();
    held.current?.release();
    held.current = null;
    setPreview(null);
  }, []);

  const complete = useCallback(() => {
    setPending(null);
    release();
  }, [release]);

  const close = useCallback(() => {
    setPending(null);
    const node = floating.current;
    const drop = held.current;
    if (!node || !drop || window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      release();
      return;
    }
    if (drop.animation) return;
    // Start from the rendered position, even if the drop is still settling.
    const start = getComputedStyle(node).transform;
    drop.animation = node.animate([
      { transform: start },
      { transform: "translateY(0)", opacity: 1, offset: 0.82 },
      { transform: "translateY(0)", opacity: 0 },
    ], { delay: 90, duration: 280, easing: "cubic-bezier(0.32, 0, 0.2, 1)", fill: "both" });
    drop.animation.onfinish = () => {
      if (held.current === drop) release();
    };
  }, [release]);

  useEffect(() => () => cancel.current?.(), [rooms, enabled]);
  useEffect(() => () => {
    if (held.current) release();
  }, [rooms, release]);

  const beginMove = useCallback((
    event: ReactPointerEvent<HTMLElement>,
    bar: Row["bookings"][number],
  ) => {
    if (!enabled || !bar.move || !event.isPrimary || event.button !== 0 ||
        event.pointerType === "touch" || cancel.current) return;
    if (held.current) release();
    const today = bangkokStayDate(new Date());
    const period = bar.move;
    const earliest = period.from > today ? period.from : today;
    if (earliest >= period.to || bangkokStayDate(bar.to) <= today) return;
    const element: HTMLElement = event.currentTarget;
    const wrapper = element.closest<HTMLElement>(".timeline__wrapper");
    const header = wrapper?.querySelector<HTMLElement>("[data-day]");
    if (!wrapper || !header) return;
    const labels = Array.from(wrapper.querySelectorAll<HTMLElement>("[data-selection-room-index]"));
    const rowAt = (y: number) => labels.findIndex((label) => {
      const rect = label.getBoundingClientRect();
      return y >= rect.top && y < rect.bottom;
    });
    const { pointerId, clientX: x, clientY: y } = event;
    const sourceRow = rowAt(y);
    if (sourceRow < 0) return;
    const source = rooms[sourceRow].roomId;
    const controller = new AbortController();
    const options = { signal: controller.signal };
    const title = element.title;
    let dragging = false;
    let frame = 0;
    const grabOffset = y - labels[sourceRow].getBoundingClientRect().top;
    let settle = 0;
    let lastRow = -1;
    let candidate: RoomMove | null = null;
    let pointer = { clientX: x, clientY: y };

    const restore = () => {
      labels[lastRow]?.classList.remove("timeline__dropRow");
      element.classList.remove("timeline__moving");
      element.title = title;
    };
    const finish = () => {
      controller.abort();
      cancelAnimationFrame(frame);
      window.clearTimeout(settle);
      cancel.current = null;
      if (!held.current) {
        restore();
        setPreview(null);
      }
    };
    cancel.current = finish;

    const update = (dropping = false) => {
      const { clientX, clientY } = pointer;
      const rect = wrapper.getBoundingClientRect();
      const top = header.getBoundingClientRect().bottom;
      const bottom = Math.min(rect.bottom, window.innerHeight);
      const inside = clientX >= labels[0].getBoundingClientRect().right &&
        clientX < rect.right && clientY >= top && clientY < bottom;
      const targetRow = inside ? rowAt(clientY) : -1;
      window.clearTimeout(settle);
      if (!inside) {
        labels[lastRow]?.classList.remove("timeline__dropRow");
        lastRow = -1;
        candidate = null;
        setPreview(null);
        return;
      }

      // Keep the grab point under the pointer even when the grid scrolls.
      // Pull toward the hovered row, then settle exactly when movement pauses.
      const origin = labels[sourceRow].getBoundingClientRect().top;
      const free = clientY - grabOffset - origin;
      const snap = targetRow < 0 ? free : labels[targetRow].getBoundingClientRect().top - origin;
      const position = (dy: number, settling: boolean) => {
        offset.current = dy;
        if (!floating.current) return;
        floating.current.classList.toggle("timeline__settling", settling);
        floating.current.style.transform = `translateY(${dy}px)`;
      };
      position(dropping ? snap : free + (snap - free) * 0.35, dropping);
      if (!dropping && targetRow >= 0) {
        settle = window.setTimeout(() => position(snap, true), 60);
      }
      if (targetRow === lastRow) return;
      labels[lastRow]?.classList.remove("timeline__dropRow");
      lastRow = targetRow;
      candidate = null;
      if (targetRow < 0) {
        // Carry across separators without advertising a destination.
        setPreview((current) => current && { ...current, targetRow, conflict: false });
        return;
      }
      labels[targetRow].classList.add("timeline__dropRow");

      const row = rooms[targetRow];
      const overlaps = (range: Range) =>
        bangkokStayDate(range.from) < period.to && earliest < bangkokStayDate(range.to);
      const duplicate = row.bookings.some((b) => b.bookingId === bar.bookingId && overlaps(b));
      const conflict = targetRow !== sourceRow && (row.bookings.some(overlaps) || !!row.blocks?.some(overlaps));
      const move = { ...period, earliest, source, target: row.roomId, bookingId: bar.bookingId };
      setPreview({ move, targetRow, sourceRow, conflict, name: bar.name, color: element.style.backgroundColor });
      // The monthly calendar is a hint only. Check the entire period on drop.
      if (targetRow !== sourceRow && !duplicate) candidate = move;
    };
    const scroll = () => {
      frame = 0;
      const rect = wrapper.getBoundingClientRect();
      const top = header.getBoundingClientRect().bottom;
      const bottom = Math.min(rect.bottom, window.innerHeight);
      const { clientX, clientY } = pointer;
      if (clientX < rect.left || clientX > rect.right || clientY < top || clientY > bottom) return;
      // Accelerate only at the edge so the outermost rows remain easy to hit.
      const edge = Math.min(clientY - top, bottom - clientY);
      const speed = edge < 18 ? Math.ceil((18 - edge) / 3) * (clientY - top < 18 ? -1 : 1) : 0;
      const previous = wrapper.scrollTop;
      wrapper.scrollTop += speed;
      if (previous !== wrapper.scrollTop) {
        update();
        frame = requestAnimationFrame(scroll);
      }
    };
    element.setPointerCapture(pointerId);
    element.addEventListener("pointermove", (e) => {
      if (e.pointerId !== pointerId) return;
      if (!dragging && !calendarDragHasMoved(x, y, e.clientX, e.clientY)) return;
      if (!dragging) {
        dragging = true;
        suppressClickRef.current = true;
        element.removeAttribute("title");
        element.classList.add("timeline__moving");
      }
      pointer = e;
      update();
      if (!frame) frame = requestAnimationFrame(scroll);
    }, options);
    element.addEventListener("pointerup", (e) => {
      if (e.pointerId !== pointerId) return;
      if (dragging) {
        pointer = e;
        update(true);
        if (candidate) {
          held.current = { release: restore };
          setPending(candidate);
        }
      }
      finish();
    }, options);
    element.addEventListener("lostpointercapture", finish, options);
    element.addEventListener("pointercancel", finish, options);
    window.addEventListener("blur", finish, options);
    window.addEventListener("keydown", (e) => {
      if (e.key === "Escape") finish();
    }, options);
  }, [rooms, enabled, release]);

  return { beginMove, attachBar, preview, pending, close, complete, suppressClickRef };
}
