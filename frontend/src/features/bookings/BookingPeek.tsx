import Bed from "@boxicons/react/Bed";
import Calendar from "@boxicons/react/Calendar";
import Moon from "@boxicons/react/Moon";
import Note from "@boxicons/react/Note";
import Pencil from "@boxicons/react/Pencil";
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

export type PeekContent = {
  name: string;
  bookingId: string;
  rooms: string;
  status: string;
  channel: string;
  from: string;
  to: string;
  nights: number;
  details: NoteDetails;
  noteFor: (anchor: HTMLButtonElement) => NoteTarget;
  stay?: StaySummary;
  unpaid: boolean;
};

const money = (amount: number) =>
  amount.toLocaleString("th-TH", { maximumFractionDigits: 2 }) + " ฿";

const BookingPeek = ({ target, onEdit, onPointerEnter, onPointerLeave }: {
  onEdit: () => void;
  onPointerEnter: () => void;
  onPointerLeave: React.PointerEventHandler<HTMLElement>;
  target: PeekContent & { anchor: HTMLElement; x: number; closing: boolean };
}) => {
  const { user } = useAuth();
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
      <div className="bookingPeek__card" role="group" aria-label={target.name} data-closing={target.closing || undefined}>
        <header><strong>{target.name}</strong><span>{target.status}</span></header>
        <p className="bookingPeek__reference">{target.channel} · {target.bookingId}</p>
        <div className="bookingPeek__facts">
          <div title="วันเข้าพัก">
            <Calendar aria-label="วันเข้าพัก" />{range(start, end)}
            <Moon aria-label="จำนวนคืน" />{stay?.nights ?? target.nights}
          </div>
          <div title="ห้อง / เตียง">
            <Bed aria-label="ห้อง / เตียง" /><span>{target.rooms}</span>
            {(start !== from || end !== to) && <small>{range(from, to)}</small>}
          </div>
          {(stay || target.unpaid) && <div title="ค่าห้องรวม">
            <Wallet aria-label="ค่าห้องรวม" />{stay && money(stay.charge)}
            {target.unpaid && <span className="bookingPeek__due">
              {stay ? "ค้าง " + money(stay.outstanding) : "ค้างชำระ"}
            </span>}
            {stay && stay.guestCredit > 0 && <span>เครดิต {money(stay.guestCredit)}</span>}
          </div>}
        </div>
        <button type="button" className="bookingPeek__note" onClick={onEdit} aria-label={action} aria-haspopup="dialog">
          <Note aria-hidden="true" />
          {hasNote && <span className="bookingPeek__text">{details.note}</span>}
          <span className="bookingPeek__action">{hasNote && <Pencil aria-hidden="true" />}{action}</span>
        </button>
        {hasNote && <Attribution details={details} />}
      </div>
    </Popper>
  );
};

export default BookingPeek;
