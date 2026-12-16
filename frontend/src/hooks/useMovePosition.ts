import { useLayoutEffect } from "react";
import type { RoomMove } from "../helpers/calendarRoomMove";

function overlapArea(
  x: number,
  y: number,
  w: number,
  h: number,
  rects: DOMRect[],
): number {
  let total = 0;
  const x2 = x + w;
  const y2 = y + h;
  for (const r of rects) {
    const ox = Math.max(0, Math.min(x2, r.right) - Math.max(x, r.left));
    const oy = Math.max(0, Math.min(y2, r.bottom) - Math.max(y, r.top));
    total += ox * oy;
  }
  return total;
}

function computeDialogPosition(
  anchor: DOMRect,
  obstacles: DOMRect[],
  dialogW: number,
  dialogH: number,
  vw: number,
  vh: number,
): { x: number; y: number } {
  const margin = 16;
  const gap = 14;
  const clamp = (v: number, min: number, max: number) => Math.max(min, Math.min(max, v));
  const maxX = Math.max(margin, vw - dialogW - margin);
  const maxY = Math.max(margin, vh - dialogH - margin);
  const centeredY = clamp(anchor.top + (anchor.height - dialogH) / 2, margin, maxY);
  const visLeft = Math.max(margin, anchor.left);
  const visRight = Math.min(vw - margin, anchor.right);
  const centeredX = clamp((visLeft + visRight - dialogW) / 2, margin, maxX);

  // Ordered by visual preference: right, left, below, above, then viewport edges/corners.
  const candidates: { x: number; y: number }[] = [
    { x: clamp(anchor.right + gap, margin, maxX), y: centeredY },
    { x: clamp(anchor.left - gap - dialogW, margin, maxX), y: centeredY },
    { x: centeredX, y: clamp(anchor.bottom + gap, margin, maxY) },
    { x: centeredX, y: clamp(anchor.top - gap - dialogH, margin, maxY) },
    { x: maxX, y: margin },
    { x: margin, y: margin },
    { x: maxX, y: maxY },
    { x: margin, y: maxY },
  ];

  // If the first non-overlapping natural placement fits cleanly, use it immediately;
  // otherwise pick whichever clamped position covers the least area of the preview bars.
  const rects = obstacles.length ? obstacles : [anchor];
  let best = candidates[0];
  let bestOverlap = Infinity;
  for (const candidate of candidates) {
    const area = overlapArea(candidate.x, candidate.y, dialogW, dialogH, rects);
    if (area === 0) return candidate;
    if (area < bestOverlap) {
      bestOverlap = area;
      best = candidate;
    }
  }
  return best;
}

export function useMovePosition(move: RoomMove, previewAnchorKey?: string) {
  useLayoutEffect(() => {
    const applyPosition = () => {
      const container = document.querySelector<HTMLElement>(".calendarMoveBackdrop");
      if (!container) return;
      if (window.innerWidth <= 760) {
        container.removeAttribute("data-anchored");
        container.removeAttribute("data-reposition-ready");
        return;
      }
      const anchor = document.querySelector<HTMLElement>("[data-move-preview]");
      const dialog = container.querySelector<HTMLElement>(".calendarMove");
      if (!anchor || !dialog) return;
      let anchorRect = anchor.getBoundingClientRect();
      const obstacles: DOMRect[] = [anchorRect];
      if (move.swap) {
        // Track every projected swap bar so the dialog avoids covering any of them.
        const changedBars = document.querySelectorAll<HTMLElement>('[data-swap-display="changed"]');
        for (const bar of changedBars) {
          const rect = bar.getBoundingClientRect();
          if (rect.width <= 0 || rect.height <= 0) continue;
          if (bar !== anchor) obstacles.push(rect);
          const left = Math.min(anchorRect.left, rect.left);
          const top = Math.min(anchorRect.top, rect.top);
          anchorRect = new DOMRect(
            left,
            top,
            Math.max(anchorRect.right, rect.right) - left,
            Math.max(anchorRect.bottom, rect.bottom) - top,
          );
        }
      }
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      const dialogW = Math.min(dialog.offsetWidth || 416, vw - 32);
      const dialogH = Math.min(dialog.offsetHeight || 300, vh - 32);
      const { x, y } = computeDialogPosition(anchorRect, obstacles, dialogW, dialogH, vw, vh);
      container.style.setProperty("--move-dialog-x", `${Math.round(x)}px`);
      container.style.setProperty("--move-dialog-y", `${Math.round(y)}px`);
      container.setAttribute("data-anchored", "true");
    };

    applyPosition();
    const frame = requestAnimationFrame(() => {
      applyPosition();
      document
        .querySelector<HTMLElement>(".calendarMoveBackdrop")
        ?.setAttribute("data-reposition-ready", "true");
    });
    const dialog = document.querySelector<HTMLElement>(".calendarMove");
    const observer =
      dialog && typeof ResizeObserver !== "undefined"
        ? new ResizeObserver(applyPosition)
        : null;
    if (dialog && observer) observer.observe(dialog);
    window.addEventListener("resize", applyPosition);
    return () => {
      cancelAnimationFrame(frame);
      observer?.disconnect();
      window.removeEventListener("resize", applyPosition);
    };
  }, [move, previewAnchorKey]);
}
