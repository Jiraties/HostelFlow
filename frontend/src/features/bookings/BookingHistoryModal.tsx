import { useCallback, useEffect, useMemo, useState } from "react";
import axios from "axios";
import { API_URL } from "../../config/api";
import { useAuth } from "../../context/AuthContext";
import { bookingIdSegment } from "../../helpers/bookingPaths";
import {
  formatDisplayDate,
  formatDisplayDateTime,
} from "../../helpers/displayDate";
import { formatCompactRoomNames } from "../../helpers/roomStayHelpers";
import { platformMap } from "../../helpers/maps";
import { profilePictureUrl } from "../../helpers/profilePictureUrl";
import { ModalHeader, ModalSurface } from "../../components/modal/AppModal";
import { SquircleLoader } from "../../components/loading/LoadingPrimitives";
import ActionButton from "../../components/ActionButton";
import "./BookingHistoryModal.css";

type RoomStayLike = {
  roomIds?: string[];
  from?: string | Date;
  to?: string | Date;
};

type TransactionLike = {
  type?: string;
  paymentMethod?: string;
  amount?: number;
  note?: string;
};

type BookingActivityItem = {
  _id: string;
  staffUsername: string;
  bookingId?: string;
  action: string;
  timestamp: string;
  details?: {
    changes?: Record<string, { before?: unknown; after?: unknown }>;
    summary?: Record<string, unknown>;
    snapshot?: {
      name?: string;
      checkIn?: string;
      checkOut?: string;
      platformId?: string;
      roomIds?: string[];
      price?: string | number;
      paymentMethod?: string;
    };
  };
};

const statusLabelMap: Record<string, string> = {
  booked: "รอเช็คอิน",
  checkedIn: "เข้าพัก",
  checkedOut: "เช็คเอาท์",
  cancelled: "ยกเลิก",
  noShow: "No-show",
};

const transactionTypeLabelMap: Record<string, string> = {
  roomCharge: "ค่าห้อง",
  deposit: "มัดจำ",
  adjustment: "ปรับราคา",
  depositRefund: "คืนมัดจำ",
  cancellationRefund: "คืนเงินยกเลิก",
  roomRefund: "คืนค่าห้อง",
  roomChargeWriteOff: "ปิดยอดค่าห้อง",
  settlementCharge: "เก็บเงินเพิ่ม",
  compensation: "ชดเชย",
  depositKept: "เก็บมัดจำ",
  paymentCorrection: "แก้การชำระเงิน",
  towel: "ผ้าเช็ดตัว",
  motorbike: "มอเตอร์ไซค์",
  laundry: "ซักรีด",
  lateCheckOut: "เช็คเอาท์ช้า",
  earlyCheckIn: "เช็คอินก่อนเวลา",
  damage: "ค่าเสียหาย",
  other: "อื่นๆ",
};

const formatMoney = (value: unknown) => {
  const num = Number(value);
  if (!Number.isFinite(num)) return String(value ?? "");
  return `${num.toLocaleString("th-TH", { maximumFractionDigits: 2 })} ฿`;
};

const formatStayList = (
  stays: unknown,
  dateFormat?: "dd/MM/yyyy" | "d MMM yyyy",
): string => {
  if (!Array.isArray(stays) || stays.length === 0) return "-";
  const valid = stays.filter(
    (s): s is RoomStayLike => Boolean(s && typeof s === "object"),
  );
  if (valid.length === 0) return "-";

  if (valid.length === 1) {
    const rooms = formatCompactRoomNames(valid[0].roomIds || []);
    return rooms || "-";
  }

  return valid
    .map((stay) => {
      const rooms = formatCompactRoomNames(stay.roomIds || []);
      const from = stay.from ? formatDisplayDate(stay.from, dateFormat) : "";
      const to = stay.to ? formatDisplayDate(stay.to, dateFormat) : "";
      return from && to ? `${rooms} (${from}–${to})` : rooms;
    })
    .filter(Boolean)
    .join(" → ");
};

const resolvePlatformLabel = (platformId: unknown) => {
  if (typeof platformId !== "string") return String(platformId ?? "-");
  return (
    platformMap[platformId as keyof typeof platformMap]?.label || platformId
  );
};

const resolveStatusLabel = (status: unknown) => {
  if (typeof status !== "string") return String(status ?? "-");
  return statusLabelMap[status] || status;
};

type TimelineMeta = {
  icon: string;
  label: string;
  tone: "brand" | "note" | "finance" | "status" | "danger" | "neutral";
};

const getActivityMeta = (item: BookingActivityItem): TimelineMeta => {
  const changes = item.details?.changes || {};
  const changeKeys = Object.keys(changes);

  if (item.action === "EDIT_BOOKING") {
    const onlyNote = changeKeys.length === 1 && changeKeys[0] === "note";
    const onlyPin = changeKeys.length === 1 && changeKeys[0] === "pinned";
    if (onlyNote) {
      const before = String(changes.note?.before ?? "").trim();
      const after = String(changes.note?.after ?? "").trim();
      const label = !before && after ? "เพิ่มโน้ต" : before && !after ? "ลบโน้ต" : "แก้ไขโน้ต";
      return { icon: "bx-note", label, tone: "note" };
    }
    if (onlyPin) {
      const pinned = Boolean(changes.pinned?.after);
      return {
        icon: "bx-pin-alt",
        label: pinned ? "ปักหมุดการจอง" : "ยกเลิกปักหมุด",
        tone: "neutral",
      };
    }
    return { icon: "bx-edit", label: "แก้ไขข้อมูลการจอง", tone: "brand" };
  }

  switch (item.action) {
    case "NEW_BOOKING":
      return { icon: "bx-plus", label: "สร้างการจอง", tone: "brand" };
    case "MANAGE_ROOM_STAYS":
      return { icon: "bx-calendar-cog", label: "แก้ช่วงการเข้าพัก", tone: "brand" };
    case "EXTEND_BOOKING":
      return { icon: "bx-calendar-plus", label: "เพิ่มจำนวนคืน", tone: "brand" };
    case "CHECK_IN":
      return { icon: "bx-check-circle", label: "เช็คอิน", tone: "status" };
    case "CORRECT_CHECK_IN":
      return { icon: "bx-undo", label: "แก้ไขการเช็คอิน", tone: "status" };
    case "CHECK_OUT":
      return { icon: "bx-door-open", label: "เช็คเอาท์", tone: "status" };
    case "CANCEL_BOOKING":
      return { icon: "bx-calendar-x", label: "ยกเลิกการจอง", tone: "danger" };
    case "MARK_NO_SHOW":
      return { icon: "bx-user-x", label: "บันทึก No-show", tone: "danger" };
    case "CORRECT_BOOKING_STATUS":
      return { icon: "bx-undo", label: "แก้สถานะการจอง", tone: "status" };
    case "RESOLVE_STAY":
      return { icon: "bx-receipt", label: "เคลียร์การเข้าพัก", tone: "status" };
    case "CORRECT_CLOSED_ROOM_AVAILABILITY":
      return { icon: "bx-bed", label: "แก้ไขสถานะห้องหลังปิด", tone: "brand" };
    case "ADD_TRANSACTION":
      return { icon: "bx-dollar", label: "เพิ่มรายการใช้จ่าย", tone: "finance" };
    case "CORRECT_TRANSACTION":
      return { icon: "bx-edit-alt", label: "แก้ไขรายการใช้จ่าย", tone: "finance" };
    case "RECORD_PRE_ARRIVAL_ROOM_PAYMENT":
      return { icon: "bx-wallet", label: "รับชำระค่าห้องล่วงหน้า", tone: "finance" };
    case "RECORD_REFUND":
      return { icon: "bx-undo", label: "บันทึกการคืนเงิน", tone: "finance" };
    case "RECORD_COMPENSATION":
      return { icon: "bx-gift", label: "บันทึกค่าชดเชย", tone: "finance" };
    case "POST_CLOSE_ADJUSTMENT":
      return { icon: "bx-history", label: "ปรับรายการหลังปิดวัน", tone: "finance" };
    case "REVIEW_TRANSACTION":
      return { icon: "bx-check-shield", label: "อนุมัติรายการ", tone: "finance" };
    case "ADD_GUEST_PASSPORT":
      return { icon: "bx-id-card", label: "เพิ่มข้อมูล Passport", tone: "neutral" };
    case "UPDATE_GUEST_PASSPORT":
      return { icon: "bx-id-card", label: "แก้ไขข้อมูล Passport", tone: "neutral" };
    case "REMOVE_GUEST_PASSPORT":
      return { icon: "bx-id-card", label: "ลบข้อมูล Passport", tone: "danger" };
    case "VIEW_PASSPORT":
      return { icon: "bx-lock-keyhole", label: "ดูข้อมูล Passport", tone: "neutral" };
    default:
      return { icon: "bx-history", label: item.action, tone: "neutral" };
  }
};

type DiffRow = {
  label: string;
  before?: string;
  after?: string;
  single?: string;
};

const buildDiffRows = (
  item: BookingActivityItem,
  dateFormat?: "dd/MM/yyyy" | "d MMM yyyy",
): DiffRow[] => {
  const rows: DiffRow[] = [];
  const changes = item.details?.changes || {};
  const summary = item.details?.summary || {};
  const snapshot = item.details?.snapshot;

  if (item.action === "NEW_BOOKING" && snapshot) {
    const rooms = formatCompactRoomNames(snapshot.roomIds || []);
    const dates =
      snapshot.checkIn && snapshot.checkOut
        ? `${formatDisplayDate(snapshot.checkIn, dateFormat)} – ${formatDisplayDate(snapshot.checkOut, dateFormat)}`
        : "";
    const parts = [
      snapshot.platformId ? resolvePlatformLabel(snapshot.platformId) : "",
      rooms,
      dates,
      snapshot.price !== undefined && snapshot.price !== ""
        ? formatMoney(snapshot.price)
        : "",
    ].filter(Boolean);
    if (parts.length) rows.push({ label: "รายละเอียด", single: parts.join(" · ") });
    return rows;
  }

  if (changes.roomStays || (summary.beforeRoomStays && summary.afterRoomStays)) {
    const beforeStays = changes.roomStays?.before ?? summary.beforeRoomStays;
    const afterStays = changes.roomStays?.after ?? summary.afterRoomStays;
    const beforeStr = formatStayList(beforeStays, dateFormat);
    const afterStr = formatStayList(afterStays, dateFormat);
    if (beforeStr !== afterStr) {
      rows.push({ label: "ห้องพัก", before: beforeStr, after: afterStr });
    }
  }

  if (changes.name) {
    rows.push({
      label: "ชื่อแขก",
      before: String(changes.name.before ?? "-"),
      after: String(changes.name.after ?? "-"),
    });
  }

  if (changes.checkIn) {
    rows.push({
      label: "เช็คอิน",
      before: changes.checkIn.before
        ? formatDisplayDate(String(changes.checkIn.before), dateFormat)
        : "-",
      after: changes.checkIn.after
        ? formatDisplayDate(String(changes.checkIn.after), dateFormat)
        : "-",
    });
  }

  if (changes.checkOut) {
    rows.push({
      label: "เช็คเอาท์",
      before: changes.checkOut.before
        ? formatDisplayDate(String(changes.checkOut.before), dateFormat)
        : "-",
      after: changes.checkOut.after
        ? formatDisplayDate(String(changes.checkOut.after), dateFormat)
        : "-",
    });
  }

  if (changes.platformId) {
    rows.push({
      label: "ช่องทาง",
      before: resolvePlatformLabel(changes.platformId.before),
      after: resolvePlatformLabel(changes.platformId.after),
    });
  }

  if (changes.status) {
    rows.push({
      label: "สถานะ",
      before: resolveStatusLabel(changes.status.before),
      after: resolveStatusLabel(changes.status.after),
    });
  }

  if (changes.note) {
    const beforeNote = String(changes.note.before ?? "").trim();
    const afterNote = String(changes.note.after ?? "").trim();
    if (!beforeNote && afterNote) {
      rows.push({ label: "โน้ต", single: afterNote });
    } else if (beforeNote && !afterNote) {
      rows.push({ label: "โน้ตเดิม", single: beforeNote });
    } else if (beforeNote !== afterNote) {
      rows.push({ label: "โน้ต", before: beforeNote, after: afterNote });
    }
  }

  if (changes.transaction) {
    const beforeTx = changes.transaction.before as TransactionLike | undefined;
    const afterTx = changes.transaction.after as TransactionLike | undefined;
    const fmtTx = (tx?: TransactionLike) => {
      if (!tx) return "-";
      const typeLabel =
        (tx.type && transactionTypeLabelMap[tx.type]) || tx.type || "รายการ";
      return [
        typeLabel,
        tx.paymentMethod,
        tx.amount !== undefined ? formatMoney(tx.amount) : "",
      ]
        .filter(Boolean)
        .join(" · ");
    };
    rows.push({
      label: "รายการ",
      before: fmtTx(beforeTx),
      after: fmtTx(afterTx),
    });
    if (afterTx?.note) {
      rows.push({ label: "หมายเหตุ", single: afterTx.note });
    }
  }

  if (Array.isArray(summary.addedTransactions) && summary.addedTransactions.length > 0) {
    (summary.addedTransactions as TransactionLike[]).forEach((tx) => {
      const typeLabel =
        (tx.type && transactionTypeLabelMap[tx.type]) || tx.type || "รายการ";
      const parts = [
        typeLabel,
        tx.paymentMethod,
        tx.amount !== undefined ? formatMoney(tx.amount) : "",
      ].filter(Boolean);
      rows.push({
        label: "รายการ",
        single: tx.note ? `${parts.join(" · ")} (${tx.note})` : parts.join(" · "),
      });
    });
  }

  if (summary.earlyCheckOut && summary.nightsEarly) {
    rows.push({
      label: "เช็คเอาท์ก่อนกำหนด",
      single: `เร็วขึ้น ${summary.nightsEarly} คืน`,
    });
  }

  if (
    typeof summary.depositRefundAmount === "number" &&
    summary.depositRefundAmount > 0
  ) {
    rows.push({
      label: "คืนมัดจำ",
      single: formatMoney(summary.depositRefundAmount),
    });
  }

  if (typeof summary.note === "string" && summary.note.trim() && !changes.note) {
    rows.push({ label: "หมายเหตุ", single: summary.note.trim() });
  }

  return rows;
};

type BookingHistoryModalProps = {
  bookingId: string;
  guestName: string;
  revision?: number;
  onClose: () => void;
};

const BookingHistoryModal = ({
  bookingId,
  guestName,
  revision,
  onClose,
}: BookingHistoryModalProps) => {
  const { user, resolveStaffName, resolveStaffAvatar } = useAuth();
  const dateFormat = user?.settings.dateFormat || "dd/MM/yyyy";
  const [activities, setActivities] = useState<BookingActivityItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState("");
  const [hasMore, setHasMore] = useState(false);
  const [nextBefore, setNextBefore] = useState<string | null>(null);

  const fetchActivities = useCallback(
    async (beforeCursor?: string | null) => {
      const isInitial = !beforeCursor;
      if (isInitial) {
        setLoading(true);
        setError("");
      } else {
        setLoadingMore(true);
      }

      try {
        const params = new URLSearchParams({ limit: "50" });
        if (beforeCursor) params.set("before", beforeCursor);
        const { data } = await axios.get<{
          activities: BookingActivityItem[];
          hasMore: boolean;
          nextBefore: string | null;
        }>(
          `${API_URL}/bookings/${bookingIdSegment(bookingId)}/activities?${params.toString()}`,
          { withCredentials: true },
        );

        setActivities((prev) =>
          isInitial ? data.activities : [...prev, ...data.activities],
        );
        setHasMore(Boolean(data.hasMore));
        setNextBefore(data.nextBefore || null);
      } catch (err) {
        setError(
          axios.isAxiosError(err)
            ? err.response?.data?.message || "ไม่สามารถโหลดประวัติการแก้ไขได้"
            : "ไม่สามารถโหลดประวัติการแก้ไขได้",
        );
      } finally {
        setLoading(false);
        setLoadingMore(false);
      }
    },
    [bookingId],
  );

  useEffect(() => {
    void fetchActivities(null);
  }, [fetchActivities, revision]);

  const visibleEntries = useMemo(
    () =>
      activities.map((item) => ({
        item,
        meta: getActivityMeta(item),
        rows: buildDiffRows(item, dateFormat),
      })),
    [activities, dateFormat],
  );

  return (
    <ModalSurface
      size="standard"
      spacing="normal"
      className="bookingHistory"
      onClose={onClose}
    >
      <ModalHeader
        title={
          <span className="bookingHistory__title">
            <i className="bx bx-history" aria-hidden="true" />
            <span>ประวัติการแก้ไข</span>
          </span>
        }
      />
      <p className="bookingHistory__subtitle">
        {guestName} · {bookingId}
      </p>

      <div className="bookingHistory__body">
        {loading ? (
          <div className="bookingHistory__state">
            <SquircleLoader size="md" label="กำลังโหลดประวัติ..." showLabel />
          </div>
        ) : error ? (
          <div className="bookingHistory__state" role="alert">
            <p className="bookingHistory__error">{error}</p>
            <ActionButton
              text="ลองใหม่"
              icon="bx-refresh"
              onClick={() => void fetchActivities(null)}
            />
          </div>
        ) : visibleEntries.length === 0 ? (
          <div className="bookingHistory__state">
            <i className="bx bx-history bookingHistory__emptyIcon" aria-hidden="true" />
            <p>ยังไม่มีประวัติการแก้ไข</p>
          </div>
        ) : (
          <>
            <ol className="bookingHistory__list">
              {visibleEntries.map(({ item, meta, rows }) => (
                <li key={item._id} className="bookingHistory__entry">
                  <div className="bookingHistory__header">
                    <i
                      className={`bx ${meta.icon} bookingHistory__icon bookingHistory__icon--${meta.tone}`}
                      aria-hidden="true"
                    />
                    <div className="bookingHistory__headerText">
                      <h3>{meta.label}</h3>
                      <div className="bookingHistory__meta">
                        <span className="bookingHistory__staff">
                          <img
                            className="bookingHistory__avatar"
                            src={profilePictureUrl(
                              resolveStaffAvatar(item.staffUsername),
                            )}
                            alt=""
                          />
                          <span>{resolveStaffName(item.staffUsername)}</span>
                        </span>
                        <span className="bookingHistory__dot" aria-hidden="true">·</span>
                        <span className="bookingHistory__time">
                          {formatDisplayDateTime(item.timestamp, dateFormat)}
                        </span>
                      </div>
                    </div>
                  </div>
                  {rows.length > 0 && (
                    <div className="bookingHistory__details">
                      {rows.map((row, idx) => (
                        <div className="bookingHistory__diffRow" key={`${row.label}-${idx}`}>
                          <span className="bookingHistory__diffLabel">
                            {row.label}
                          </span>
                          {row.single !== undefined ? (
                            <span className="bookingHistory__diffSingle">
                              {row.single}
                            </span>
                          ) : (
                            <span className="bookingHistory__diffChange">
                              <span className="bookingHistory__diffBefore">
                                {row.before}
                              </span>
                              <i
                                className="bx bx-arrow-right-stroke"
                                aria-hidden="true"
                              />
                              <span className="bookingHistory__diffAfter">
                                {row.after}
                              </span>
                            </span>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </li>
              ))}
            </ol>

            {hasMore && nextBefore && (
              <div className="bookingHistory__loadMore">
                <ActionButton
                  text="โหลดประวัติเพิ่มเติม"
                  icon="bx-chevron-down"
                  loading={loadingMore}
                  onClick={() => void fetchActivities(nextBefore)}
                />
              </div>
            )}
          </>
        )}
      </div>
    </ModalSurface>
  );
};

export default BookingHistoryModal;
