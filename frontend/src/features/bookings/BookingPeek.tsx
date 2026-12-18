import { useRef } from "react";
import Bed from "@boxicons/react/Bed";
import Calendar from "@boxicons/react/Calendar";
import Moon from "@boxicons/react/Moon";
import Note from "@boxicons/react/Note";
import Pencil from "@boxicons/react/Pencil";
import SwapVertical from "@boxicons/react/SwapVertical";
import Wallet from "@boxicons/react/Wallet";
import Popper from "@mui/material/Popper";
import { useAuth } from "../../context/AuthContext";
import { formatDisplayDate } from "../../helpers/displayDate";
import { bangkokStayDate } from "../../helpers/checkoutNights";
import { Attribution, type NoteDetails, type NoteTarget } from "./PlanningNote";
import "./BookingPeek.css";

export type StaySummary = {
  checkIn: string;
  checkOut: string;
  nights: number;
  charge: number;
  outstanding: number;
  guestCredit: number;
};

export type BookingStatusKey = "booked" | "checkedIn" | "checkedOut" | "cancelled" | "noShow";

export type PeekContent = {
  name: string;
  bookingId: string;
  rooms: string;
  status: string;
  statusKey: BookingStatusKey;
  channel: string;
  from: string;
  to: string;
  nights: number;
  details: NoteDetails;
  noteFor: (anchor: HTMLElement) => NoteTarget;
  stay?: StaySummary;
  unpaid: boolean;
  movedFrom?: string;
};

const money = (amount: number) =>
  amount.toLocaleString("th-TH", { maximumFractionDigits: 2 }) + " ฿";

const BookingPeek = ({ target, onEdit, onPointerEnter, onPointerLeave }: {
  onEdit: (rect?: DOMRect) => void;
  onPointerEnter: () => void;
  onPointerLeave: React.PointerEventHandler<HTMLElement>;
  target: PeekContent & { anchor: HTMLElement; x: number; closing: boolean };
}) => {
  const { user } = useAuth();
  const cardRef = useRef<HTMLDivElement>(null);
  const { stay, details, from, to, anchor, x } = target;
  const start = stay ? bangkokStayDate(stay.checkIn) : from;
  const end = stay ? bangkokStayDate(stay.checkOut) : to;
  const range = (a: string, b: string) => {
    const includeYear = a.slice(0, 4) !== b.slice(0, 4);
    const short = (key: string) => formatDisplayDate(key, user?.settings.dateFormat, { includeYear });
    const first = a.slice(0, 7) === b.slice(0, 7) ? short(a).split(/[ /]/)[0] : short(a);
    return first + "–" + short(b);
  };
  const hasNote = Boolean(details.note.trim());
  const action = hasNote ? "แก้ไขโน้ต" : "เพิ่มโน้ต";
  // Long calendar bars can extend beyond the viewport. Keep Peek near the
  // original hover point, then let Popper flip or shift at screen edges.
  const position = {
    contextElement: anchor,
    getBoundingClientRect: () => {
      const { top, height } = anchor.getBoundingClientRect();
      return new DOMRect(x, top, 0, height);
    },
  };

  return (
    <Popper open anchorEl={position} placement="top" className="bookingPeek"
      onPointerEnter={onPointerEnter} onPointerLeave={onPointerLeave}
      modifiers={[{ name: "preventOverflow", options: { padding: 12 } }]}>
      <div ref={cardRef} className="bookingPeek__card" role="group" aria-label={target.name} data-closing={target.closing || undefined}>
        <div className="bookingPeek__head">
          <header>
            <strong title={target.name}>{target.name}</strong>
            <span className="bookingPeek__status" data-status={target.statusKey}>
              <span className="bookingPeek__statusDot" aria-hidden="true" />
              {target.status}
            </span>
          </header>
          <p className="bookingPeek__reference" title={`${target.channel} · ${target.bookingId}`}>
            {target.channel} · {target.bookingId}
          </p>
        </div>
        <div className="bookingPeek__facts">
          <div className="bookingPeek__row" title="วันเข้าพัก">
            <Calendar aria-label="วันเข้าพัก" />
            <span className="bookingPeek__value">{range(start, end)}</span>
            <span className="bookingPeek__nights" title="จำนวนคืน">
              <Moon aria-label="จำนวนคืน" />
              {stay?.nights ?? target.nights}
            </span>
          </div>
          <div className="bookingPeek__row" title="ห้อง / เตียง">
            <Bed aria-label="ห้อง / เตียง" />
            <span className="bookingPeek__room">{target.rooms}</span>
            {target.movedFrom && (
              <span className="bookingPeek__movedFrom" title={`ย้ายมาจาก ${target.movedFrom}`}>
                <SwapVertical aria-hidden="true" />
                ย้ายจาก {target.movedFrom}
              </span>
            )}
            {(start !== from || end !== to) && (
              <small className="bookingPeek__subRange">{range(from, to)}</small>
            )}
          </div>
          {(stay || target.unpaid) && (
            <div className="bookingPeek__row" title="ค่าห้องรวม">
              <Wallet aria-label="ค่าห้องรวม" />
              {stay && <span className="bookingPeek__value">{money(stay.charge)}</span>}
              {target.unpaid && (
                <span className="bookingPeek__due">
                  {stay ? "ค้าง " + money(stay.outstanding) : "ค้างชำระ"}
                </span>
              )}
              {stay && stay.guestCredit > 0 && (
                <span className="bookingPeek__credit">เครดิต {money(stay.guestCredit)}</span>
              )}
            </div>
          )}
        </div>
        <button
          type="button"
          className="bookingPeek__note"
          data-empty={!hasNote || undefined}
          onClick={() => onEdit(cardRef.current?.getBoundingClientRect())}
          aria-label={action}
          aria-haspopup="dialog"
          title={action}
        >
          <Note className="bookingPeek__noteIcon" aria-hidden="true" />
          {hasNote ? (
            <>
              <span className="bookingPeek__text">{details.note}</span>
              <Pencil className="bookingPeek__editIcon" aria-hidden="true" />
            </>
          ) : (
            <span className="bookingPeek__placeholder">{action}</span>
          )}
        </button>
        {hasNote && <Attribution details={details} />}
      </div>
    </Popper>
  );
};

export default BookingPeek;
