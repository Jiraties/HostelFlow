import { useEffect, useRef, useState } from "react";
import MotionDropdown from "../../components/MotionDropdown";
import type { RecentCalendarMove } from "./useRecentCalendarMoves";
import "./RecentMovesPopover.css";

const timeFormatter = new Intl.DateTimeFormat("th-TH", {
  hour: "2-digit",
  minute: "2-digit",
  hour12: false,
});

type RecentMovesPopoverProps = {
  moves: RecentCalendarMove[];
  highlight: boolean;
  onHighlightChange: (enabled: boolean) => void;
  onClear: () => void;
  onSelectBooking: (bookingId: string) => void;
};

const RecentMovesPopover = ({
  moves,
  highlight,
  onHighlightChange,
  onClear,
  onSelectBooking,
}: RecentMovesPopoverProps) => {
  const [open, setOpen] = useState(false);
  const [toggleInit, setToggleInit] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (moves.length === 0) setOpen(false);
  }, [moves.length]);

  useEffect(() => {
    if (!open) return;

    const handleOutside = (event: MouseEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) {
        setOpen(false);
      }
    };
    const handleKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };

    document.addEventListener("mousedown", handleOutside);
    document.addEventListener("keydown", handleKey);
    return () => {
      document.removeEventListener("mousedown", handleOutside);
      document.removeEventListener("keydown", handleKey);
    };
  }, [open]);

  if (moves.length === 0) return null;

  return (
    <div className="recentMoves" ref={rootRef}>
      <button
        type="button"
        className={`recentMoves__trigger${open ? " is-open" : ""}${
          highlight ? " is-highlighted" : ""
        }`}
        aria-expanded={open}
        aria-haspopup="dialog"
        onClick={() => setOpen((current) => !current)}
      >
        <span className="recentMoves__dot" aria-hidden="true" />
        <i className="bx bx-arrow-right-left recentMoves__swapIcon" aria-hidden="true" />
        <span>เพิ่งย้าย</span>
        <span className="recentMoves__count">{moves.length}</span>
      </button>

      <MotionDropdown open={open} origin="top-right">
        <div
          role="dialog"
          aria-label="รายการย้ายห้องในรอบนี้"
          className="recentMoves__panel"
        >
          <div className="recentMoves__header">
            <span className="recentMoves__title">
              <i className="bx bx-arrow-right-left recentMoves__swapIcon" aria-hidden="true" />
              <span>เพิ่งย้ายในรอบนี้ ({moves.length})</span>
            </span>
            <button
              type="button"
              className="recentMoves__clear"
              onClick={() => {
                onClear();
                setOpen(false);
              }}
            >
              ล้าง
            </button>
          </div>

          <div className="recentMoves__toggleRow">
            <span className="recentMoves__toggleLabel">เน้นบนตาราง</span>
            <button
              type="button"
              role="switch"
              aria-checked={highlight}
              aria-label="เน้นการจองที่เพิ่งย้ายบนตาราง"
              data-on={highlight ? "true" : "false"}
              className={`t-toggle recentMoves__switch${
                toggleInit ? " is-init" : ""
              }`}
              onClick={() => {
                setToggleInit(true);
                onHighlightChange(!highlight);
              }}
            >
              <span className="t-toggle-thumb recentMoves__switchThumb" />
            </button>
          </div>

          <ul className="recentMoves__list">
            {moves.map((move) => (
              <li key={move.bookingId}>
                <button
                  type="button"
                  className="recentMoves__item"
                  onClick={() => {
                    onSelectBooking(move.bookingId);
                    setOpen(false);
                  }}
                >
                  <span className="recentMoves__itemTop">
                    <strong className="recentMoves__name" title={move.name}>
                      {move.name}
                    </strong>
                    <span className="recentMoves__time">
                      {timeFormatter.format(move.movedAt)}
                    </span>
                  </span>
                  <span className="recentMoves__route">
                    <span className="recentMoves__from">{move.fromRooms}</span>
                    <i className="bx bx-arrow-right-stroke" aria-hidden="true" />
                    <span className="recentMoves__to">{move.toRooms}</span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      </MotionDropdown>
    </div>
  );
};

export default RecentMovesPopover;
