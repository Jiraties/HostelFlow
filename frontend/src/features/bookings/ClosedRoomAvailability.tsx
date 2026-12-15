import { ModalSurface, ModalHeading, ModalFooter } from "../../components/modal/AppModal";
import { useEffect, useState } from "react";
import axios from "axios";
import toast from "react-hot-toast";
import ActionButton from "../../components/ActionButton";
import { API_URL } from "../../config/api";
import { bookingIdSegment } from "../../helpers/bookingPaths.ts";
import { formatBookingDates } from "../../helpers/bookingHelpers";
import type { booking } from "../../types/bookingTypes";
import "./Cancellation.css";
import "./ResolveBooking.css";

type RoomReleaseStatus = "released" | "blocked";

const currentRoomStatus = (booking: booking): RoomReleaseStatus =>
  (booking.status === "checkedOut" ? booking.checkout : booking.status === "cancelled" ? booking.cancellation : booking.resolution)?.roomReleaseStatus || "released";

const ClosedRoomAvailability = ({
  booking,
  onClose,
  onUpdated,
  onDirtyChange,
}: {
  booking: booking;
  onClose: () => void;
  onUpdated: (booking: booking) => void;
  onDirtyChange?: (dirty: boolean) => void;
}) => {
  const current = currentRoomStatus(booking);
  const [target, setTarget] = useState<RoomReleaseStatus>(
    current === "released" ? "blocked" : "released",
  );
  const [restore, setRestore] = useState(false);
  const restoreCoverage = restore && target === "blocked";
  const [reason, setReason] = useState("");
  const [validationAttempted, setValidationAttempted] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [idempotencyKey] = useState(() => crypto.randomUUID());

  useEffect(() => {
    onDirtyChange?.(Boolean(reason || restoreCoverage || target === current));
    return () => onDirtyChange?.(false);
  }, [current, onDirtyChange, reason, restoreCoverage, target]);

  const submit = async () => {
    setValidationAttempted(true);
    if (!reason.trim()) throw new Error("กรุณาระบุเหตุผล");
    setSubmitting(true);
    try {
      const response = await axios.patch(
        `${API_URL}/bookings/${bookingIdSegment(booking.bookingId)}/closed-room-availability`,
        {
          expectedRevision: booking.revision,
          roomReleaseStatus: target,
          ...(restoreCoverage && { restoreOriginalCoverage: true }),
          reason: reason.trim(),
        },
        {
          withCredentials: true,
          headers: { "Idempotency-Key": idempotencyKey },
        },
      );
      onUpdated(formatBookingDates(response.data.booking));
      onClose();
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <ModalSurface onClose={onClose}>
      <div className="resolveBooking__header">
        <ModalHeading>แก้ไขการเปิดห้องหลังปิด Booking</ModalHeading>
        <p className="resolveBooking__intro">
          สถานะ Booking และข้อมูลการปิดเดิมจะไม่เปลี่ยน
        </p>
      </div>
      <section className="resolveBooking__section">
        <p className="appModal__fieldLabel">สถานะปัจจุบัน</p>
        <strong>{current === "released" ? "เปิดให้จอง" : "กันห้องไว้"}</strong>
      </section>
      <section className="resolveBooking__section">
        <p className="appModal__fieldLabel">เปลี่ยนเป็น</p>
        <div className="cancellation__segmentedControl" role="group" aria-label="สถานะห้องที่ต้องการ">
          <button
            type="button"
            className={`cancellation__segment${target === "released" ? " cancellation__segment--active" : ""}`}
            aria-pressed={target === "released"}
            data-room-availability="available"
            onClick={() => setTarget("released")}
          >
            เปิดให้จอง
          </button>
          <button
            type="button"
            className={`cancellation__segment${target === "blocked" ? " cancellation__segment--active" : ""}`}
            aria-pressed={target === "blocked"}
            data-room-availability="blocked"
            onClick={() => setTarget("blocked")}
          >
            กันห้องไว้
          </button>
        </div>
        {booking.status === "checkedOut" && booking.checkout?.reservationEndDate && target === "blocked" && (
          <label><input type="checkbox" checked={restore} onChange={(e) => setRestore(e.target.checked)} />
            คืนจำนวนคืนจองจนถึงวันออกเดิม (แก้ไขอัตราเข้าพัก)
          </label>
        )}
      </section>
      <section className="resolveBooking__section">
        <p className="appModal__fieldLabel">เหตุผล (จำเป็น)</p>
        <textarea
          className="boxInput"
          aria-label="เหตุผล"
          aria-invalid={validationAttempted && !reason.trim()}
          aria-describedby={validationAttempted && !reason.trim() ? "closed-room-reason-error" : undefined}
          maxLength={500}
          value={reason}
          onChange={(event) => setReason(event.target.value)}
        />
        {validationAttempted && !reason.trim() && <p id="closed-room-reason-error" className="formField__error">กรุณาระบุเหตุผล</p>}
      </section>
      <ModalFooter className="resolveBooking__actions">
        <ActionButton text="ยกเลิก" icon="bx-x" onClick={onClose} />
        <ActionButton
          text="บันทึก"
          icon="bx-save"
          highlight
          loading={submitting}
          loadingLabel="กำลังบันทึก..."
          disabled={target === current && !restoreCoverage}
          onClick={() =>
            toast.promise(submit(), {
              loading: "กำลังบันทึก...",
              success: "แก้ไขการเปิดห้องสำเร็จ",
              error: (error) =>
                error.response?.data?.message ||
                error.message ||
                "ไม่สามารถแก้ไขการเปิดห้องได้",
            })
          }
        />
      </ModalFooter>
    </ModalSurface>
  );
};

export default ClosedRoomAvailability;
