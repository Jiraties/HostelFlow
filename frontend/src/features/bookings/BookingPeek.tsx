import Popper from "@mui/material/Popper";
import { useAuth } from "../../context/AuthContext";
import { formatDisplayDate } from "../../helpers/displayDate";
import { bangkokStayDate } from "../../helpers/checkoutNights";
import { Attribution, type NoteDetails } from "./PlanningNote";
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
  stay?: StaySummary;
  unpaid: boolean;
};

const money = (amount: number) =>
  amount.toLocaleString("th-TH", { maximumFractionDigits: 2 }) + " ฿";

const BookingPeek = ({ target }: {
  target: PeekContent & { anchor: HTMLElement; x: number; closing: boolean };
}) => {
  const { user } = useAuth();
  const { stay, details, from, to, anchor, x } = target;
  const start = stay ? bangkokStayDate(stay.checkIn) : from;
  const end = stay ? bangkokStayDate(stay.checkOut) : to;
  const date = (key: string) => formatDisplayDate(key, user?.settings.dateFormat);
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
      modifiers={[{ name: "offset", options: { offset: [0, 8] } },
        { name: "preventOverflow", options: { padding: 12 } }]}>
      <div className="bookingPeek__card" role="tooltip" data-closing={target.closing || undefined}>
        <header><strong>{target.name}</strong><span>{target.status}</span></header>
        <p className="bookingPeek__reference">{target.channel} · {target.bookingId}</p>
        <dl>
          <div><dt>ห้อง / เตียง</dt><dd>{target.rooms}</dd></div>
          <div><dt>วันเข้าพัก</dt><dd>{date(start)} – {date(end)} · {stay?.nights ?? target.nights} คืน</dd></div>
          {(start !== from || end !== to) &&
            <div><dt>ช่วงนี้</dt><dd>{date(from)} – {date(to)}</dd></div>}
          {stay && <div><dt>ค่าห้องรวม</dt><dd>{money(stay.charge)}</dd></div>}
          {target.unpaid && <div className="bookingPeek__due">
            <dt>ค่าห้องค้างชำระ</dt><dd>{stay ? money(stay.outstanding) : "ยังไม่ได้ชำระครบ"}</dd>
          </div>}
          {stay && stay.guestCredit > 0 &&
            <div><dt>เครดิตค่าห้อง</dt><dd>{money(stay.guestCredit)}</dd></div>}
        </dl>
        {details.note.trim() && <section>
          <p className="bookingPeek__text">{details.note}</p>
          <Attribution details={details} />
        </section>}
      </div>
    </Popper>
  );
};

export default BookingPeek;
