import { useCallback, useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import toast from "react-hot-toast";
import { calendarDragHasMoved } from "../helpers/calendarSelection";
import { bangkokStayDate } from "../helpers/checkoutNights";
import { swapTargetAt } from "../helpers/calendarSwap";
import { canMoveImmediately, type MovePeriod, type MoveRoom, type RoomMove } from "../helpers/calendarRoomMove";

type Range = { from: string | Date; to: string | Date };
type Row = MoveRoom & {
  bookings: (Range & { bookingId: string; name: string; status: string; singleAssignment?: boolean; move?: MovePeriod })[];
  blocks?: Range[];
};

const AUTO_SCROLL_EDGE_PX = 64;
const AUTO_SCROLL_MIN_PX_PER_SEC = 200;
const AUTO_SCROLL_MAX_EXTRA_PX_PER_SEC = 960;
const DROP_VERTICAL_GRACE_PX = 48;

function findVerticalScrollContainer(wrapper: HTMLElement): HTMLElement {
  let el: HTMLElement | null = wrapper;
  while (el && el !== document.body && el !== document.documentElement) {
    const style = getComputedStyle(el);
    if (
      /(auto|scroll|overlay)/.test(style.overflowY) &&
      el.scrollHeight > el.clientHeight + 1
    ) {
      return el;
    }
    el = el.parentElement;
  }
  return (document.scrollingElement as HTMLElement | null) ?? wrapper;
}

export function useCalendarRoomMove(
  rooms: Row[], enabled: boolean, saveImmediate: (move: RoomMove, name: string) => Promise<void>,
) {
  const [preview, setPreview] = useState<{
    move: RoomMove; sourceRow: number; targetRow: number; conflict: boolean;
    name: string; color: string; suggestSwap: boolean;
  } | null>(null);
  // Move the lifted bar without rendering the whole calendar for every pixel.
  const floating = useRef<HTMLDivElement | null>(null);
  const offset = useRef(0);
  const attachBar = useCallback((node: HTMLDivElement | null) => {
    floating.current = node;
    if (node) node.style.transform = `translate3d(0, ${offset.current}px, 0)`;
  }, []);
  const attachGroupBar = useCallback((node: HTMLDivElement | null) => {
    floating.current = node;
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
    const isGroup = node.classList.contains("timeline__moveTarget--group");
    const farAway = isGroup || Math.abs(offset.current) > window.innerHeight * 0.85;
    drop.animation = farAway
      ? node.animate(
          [
            { transform: start, opacity: 1 },
            { transform: start, opacity: 0 },
          ],
          { duration: 150, easing: "cubic-bezier(0.22, 1, 0.36, 1)", fill: "both" },
        )
      : node.animate(
          [
            { transform: start, opacity: 1 },
            { transform: "translate3d(0, 0, 0)", opacity: 1, offset: 0.8 },
            { transform: "translate3d(0, 0, 0)", opacity: 0 },
          ],
          { delay: 60, duration: 240, easing: "cubic-bezier(0.22, 1, 0.36, 1)", fill: "both" },
        );
    drop.animation.onfinish = () => {
      if (held.current === drop) release();
    };
  }, [release]);

  useEffect(() => () => cancel.current?.(), [rooms, enabled]);
  useEffect(() => () => {
    if (held.current) release();
  }, [rooms, release]);

  const rejectMove = useCallback((
    event: ReactPointerEvent<HTMLElement>,
    reason: string,
  ) => {
    if (!enabled || !event.isPrimary || event.button !== 0 ||
        event.pointerType === "touch" || cancel.current) return;
    const element: HTMLElement = event.currentTarget;
    const { pointerId, clientX: startX, clientY: startY } = event;
    const controller = new AbortController();
    const options = { signal: controller.signal };
    let blocked = false;

    const cleanup = () => {
      controller.abort();
      element.classList.remove("timeline__moveBlocked");
      if (cancel.current === cleanup) cancel.current = null;
    };
    cancel.current = cleanup;

    element.setPointerCapture(pointerId);
    element.addEventListener("pointermove", (e) => {
      if (e.pointerId !== pointerId || blocked) return;
      if (!calendarDragHasMoved(startX, startY, e.clientX, e.clientY)) return;
      blocked = true;
      suppressClickRef.current = true;
      element.classList.add("timeline__moveBlocked");
      if (!window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
        element.animate(
          [
            { transform: "translate3d(0, 0, 0)" },
            { transform: "translate3d(-6px, 0, 0)", offset: 0.25 },
            { transform: "translate3d(6px, 0, 0)", offset: 0.5 },
            { transform: "translate3d(-4px, 0, 0)", offset: 0.75 },
            { transform: "translate3d(0, 0, 0)" },
          ],
          { duration: 240, easing: "ease-out" },
        );
      }
      toast.error(reason, { id: "calendar-move-blocked" });
    }, options);
    element.addEventListener("pointerup", (e) => {
      if (e.pointerId === pointerId) cleanup();
    }, options);
    element.addEventListener("lostpointercapture", cleanup, options);
    element.addEventListener("pointercancel", cleanup, options);
    window.addEventListener("blur", cleanup, options);
  }, [enabled]);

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
    const timeline = wrapper?.querySelector<HTMLElement>(".timeline");
    const header = wrapper?.querySelector<HTMLElement>("[data-day]");
    if (!wrapper || !timeline || !header) return;
    const labels = Array.from(wrapper.querySelectorAll<HTMLElement>("[data-selection-room-index]"));
    if (!labels.length) return;

    // Snapshot row geometry once in timeline-local coordinates to avoid per-frame layout thrashing.
    const timelineTop0 = timeline.getBoundingClientRect().top;
    const rowMetrics = labels.map((label) => {
      const r = label.getBoundingClientRect();
      return { top: r.top - timelineTop0, bottom: r.bottom - timelineTop0 };
    });
    const rowAtLocalY = (localY: number) =>
      rowMetrics.findIndex((metric) => localY >= metric.top && localY < metric.bottom);

    const { pointerId, clientX: x, clientY: y } = event;
    const sourceRow = rowAtLocalY(y - timelineTop0);
    if (sourceRow < 0) return;

    const scroller = findVerticalScrollContainer(wrapper);
    const source = rooms[sourceRow].roomId;
    const origin = rowMetrics[sourceRow].top;
    const minDy = rowMetrics[0].top - origin;
    const maxDy = rowMetrics[rowMetrics.length - 1].top - origin;
    const grabOffset = (y - timelineTop0) - origin;
    const barColor = element.style.backgroundColor;

    const controller = new AbortController();
    const options = { signal: controller.signal };
    const title = element.title;
    let dragging = false;
    let frame = 0;
    let lastTick = 0;
    let lastRow = -1;
    let lastHit: Row["bookings"][number] | undefined;
    let lastDate: string | undefined;
    const days = Array.from(timeline.querySelectorAll<HTMLElement>("[data-swap-day]"))
      .map(day => ({ date: day.dataset.swapDay, left: day.offsetLeft, right: day.offsetLeft + day.offsetWidth }));
    let candidate: RoomMove | null = null;
    let immediate = false;
    let pointer = { clientX: x, clientY: y };

    const restore = () => {
      labels[lastRow]?.classList.remove("timeline__dropRow");
      element.classList.remove("timeline__moving");
      element.title = title;
    };
    const finish = () => {
      controller.abort();
      cancelAnimationFrame(frame);
      frame = 0;
      lastTick = 0;
      if (cancel.current === finish) cancel.current = null;
      if (!held.current) {
        restore();
        setPreview(null);
      }
    };
    cancel.current = finish;

    const getVisibleBounds = () => {
      const wrapperRect = wrapper.getBoundingClientRect();
      const headerBottom = header.getBoundingClientRect().bottom;
      const isViewportScroller =
        scroller === document.documentElement || scroller === document.body;
      const scrollerRect = isViewportScroller
        ? { top: 0, bottom: window.innerHeight }
        : scroller.getBoundingClientRect();
      return {
        wrapperRect,
        visibleTop: Math.max(scrollerRect.top, headerBottom),
        visibleBottom: Math.min(scrollerRect.bottom, wrapperRect.bottom, window.innerHeight),
      };
    };

    const update = (dropping = false) => {
      const { clientX, clientY } = pointer;
      const { wrapperRect, visibleTop, visibleBottom } = getVisibleBounds();
      const horizontallyInside = clientX >= wrapperRect.left && clientX <= wrapperRect.right;
      const verticallyInsideDrop =
        clientY >= visibleTop - DROP_VERTICAL_GRACE_PX &&
        clientY <= visibleBottom + DROP_VERTICAL_GRACE_PX;

      if (!horizontallyInside || (dropping && !verticallyInsideDrop)) {
        labels[lastRow]?.classList.remove("timeline__dropRow");
        lastRow = -1;
        candidate = null;
        setPreview(null);
        return;
      }

      // Clamp Y to the visible timeline viewport while dragging so edge auto-scrolling
      // keeps the lifted bar visible instead of disappearing at the screen edge.
      const effectiveY = Math.max(visibleTop + 1, Math.min(visibleBottom - 1, clientY));
      const { top: timelineTop, left: timelineLeft } = timeline.getBoundingClientRect();
      const labelRight = labels[0].getBoundingClientRect().right;
      const localY = effectiveY - timelineTop;
      const targetRow = rowAtLocalY(localY);

      const free = Math.max(minDy, Math.min(maxDy, localY - grabOffset - origin));
      const snap = targetRow < 0 ? free : rowMetrics[targetRow].top - origin;
      const dy = dropping ? snap : free;

      offset.current = dy;
      if (floating.current) {
        floating.current.classList.toggle("timeline__settling", dropping);
        floating.current.style.transform = `translate3d(0, ${dy}px, 0)`;
      }

      // Horizontal movement selects a guest on a busy row, never a new date.
      const row = rooms[targetRow];
      const localX = clientX - timelineLeft;
      const date = clientX >= labelRight
        ? days.find(day => localX >= day.left && localX < day.right)?.date
        : undefined;
      if (targetRow === lastRow && date === lastDate) return;
      lastDate = date;
      const hit = row && targetRow !== sourceRow
        ? swapTargetAt(row, bar.bookingId, earliest, period.to, date)
        : undefined;
      if (targetRow === lastRow && hit === lastHit) return;
      lastHit = hit;
      labels[lastRow]?.classList.remove("timeline__dropRow");
      lastRow = targetRow;
      candidate = null;
      if (targetRow < 0) {
        // Carry across separators without advertising a destination.
        setPreview((current) => current && { ...current, targetRow, conflict: false, suggestSwap: false });
        return;
      }
      labels[targetRow].classList.add("timeline__dropRow");

      const overlaps = (range: Range) =>
        bangkokStayDate(range.from) < period.to && earliest < bangkokStayDate(range.to);
      const duplicate = row.bookings.some((b) => b.bookingId === bar.bookingId && overlaps(b));
      const conflict = targetRow !== sourceRow && (row.bookings.some(overlaps) || !!row.blocks?.some(overlaps));
      const swap = hit?.move && !duplicate ? { ...hit.move, bookingId: hit.bookingId } : undefined;
      const suggestSwap = conflict && !swap && !duplicate && row.bookings.some(b => b.move && overlaps(b));
      const move = { ...period, earliest, source, target: row.roomId, bookingId: bar.bookingId, swap };
      setPreview({ move, targetRow, sourceRow, conflict: conflict && !swap, suggestSwap, name: bar.name, color: barColor });
      // The monthly calendar is a hint only. Check the entire period on drop.
      if (targetRow !== sourceRow && !duplicate) {
        candidate = move;
        immediate = canMoveImmediately(bar, move, rooms[sourceRow], row, conflict);
      }
    };

    const tick = (now: number) => {
      frame = 0;
      if (!dragging) return;

      const { wrapperRect, visibleTop, visibleBottom } = getVisibleBounds();
      const { clientX, clientY } = pointer;
      let scrolled = false;

      if (clientX >= wrapperRect.left - 48 && clientX <= wrapperRect.right + 48) {
        const maxScroll = Math.max(0, scroller.scrollHeight - scroller.clientHeight);
        let dir = 0;
        let ratio = 0;
        if (clientY < visibleTop + AUTO_SCROLL_EDGE_PX && scroller.scrollTop > 0) {
          dir = -1;
          ratio = Math.min(1, (visibleTop + AUTO_SCROLL_EDGE_PX - clientY) / AUTO_SCROLL_EDGE_PX);
        } else if (clientY > visibleBottom - AUTO_SCROLL_EDGE_PX && scroller.scrollTop < maxScroll) {
          dir = 1;
          ratio = Math.min(1, (clientY - (visibleBottom - AUTO_SCROLL_EDGE_PX)) / AUTO_SCROLL_EDGE_PX);
        }

        if (dir !== 0) {
          const dt = lastTick ? Math.min(now - lastTick, 48) / 1000 : 1 / 60;
          const speed = AUTO_SCROLL_MIN_PX_PER_SEC + ratio * ratio * AUTO_SCROLL_MAX_EXTRA_PX_PER_SEC;
          const step = Math.max(1, Math.round(speed * dt)) * dir;
          const previous = scroller.scrollTop;
          scroller.scrollTop = Math.max(0, Math.min(maxScroll, previous + step));
          scrolled = scroller.scrollTop !== previous;
        }
      }

      update(false);

      if (scrolled) {
        lastTick = now;
        frame = requestAnimationFrame(tick);
      } else {
        lastTick = 0;
      }
    };

    const scheduleFrame = () => {
      if (!frame && dragging) {
        frame = requestAnimationFrame(tick);
      }
    };

    // Keep the dragged bar synchronized when the user scrolls manually with wheel/trackpad.
    scroller.addEventListener("scroll", scheduleFrame, { passive: true, signal: controller.signal });
    if (wrapper !== scroller) {
      wrapper.addEventListener("scroll", scheduleFrame, { passive: true, signal: controller.signal });
    }

    element.setPointerCapture(pointerId);
    element.addEventListener("pointermove", (e) => {
      if (e.pointerId !== pointerId) return;
      if (!dragging && !calendarDragHasMoved(x, y, e.clientX, e.clientY)) return;
      if (!dragging) {
        dragging = true;
        suppressClickRef.current = true;
        if (document.activeElement === element) element.blur();
        element.removeAttribute("title");
        element.classList.add("timeline__moving");
      }
      pointer = { clientX: e.clientX, clientY: e.clientY };
      scheduleFrame();
    }, options);
    element.addEventListener("pointerup", (e) => {
      if (e.pointerId !== pointerId) return;
      if (dragging) {
        const preservedScrollTop = scroller.scrollTop;
        if (document.activeElement === element) element.blur();
        pointer = { clientX: e.clientX, clientY: e.clientY };
        update(true);
        if (candidate) {
          held.current = { release: restore };
          if (immediate) {
            void saveImmediate(candidate, bar.name).finally(release);
          } else {
            setPending(candidate);
          }
        }
        // Prevent the browser from scrolling back to the offscreen source bar on release/modal open.
        const keepScroll = () => {
          if (scroller.scrollTop !== preservedScrollTop) {
            scroller.scrollTop = preservedScrollTop;
          }
        };
        queueMicrotask(keepScroll);
        requestAnimationFrame(keepScroll);
      }
      finish();
    }, options);
    element.addEventListener("lostpointercapture", finish, options);
    element.addEventListener("pointercancel", finish, options);
    window.addEventListener("blur", finish, options);
    window.addEventListener("keydown", (e) => {
      if (e.key === "Escape") finish();
    }, options);
  }, [rooms, enabled, release, saveImmediate]);

  return { beginMove, rejectMove, attachBar, attachGroupBar, preview, pending, close, complete, suppressClickRef };
}
