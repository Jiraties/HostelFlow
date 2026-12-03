import ActionButton from "./ActionButton";
import ModalCloseButton from "./ModalCloseButton";
import "./ConfirmationModal.css";
import type { booking } from "../types/bookingTypes";
import axios from "axios";
import toast from "react-hot-toast";
import { API_URL } from "../config/api";
import { useState } from "react";
import { getApiErrorMessage } from "../helpers/apiErrorMessage";
import { bookingHasRecordedPayments } from "../helpers/bookingHelpers";

const ConfirmationModal = ({
  booking,
  onClose,
  closeAllModals,
  variant = "deleteBooking",
  title,
  description,
  confirmText,
  confirmIcon,
  onConfirm,
  reasonLabel,
  dialogId,
  destructive = false,
}: {
  booking?: booking | null;
  onClose?: () => void;
  closeAllModals?: () => void;
  variant?: "deleteBooking" | "discardChanges" | "custom";
  title?: React.ReactNode;
  description?: string;
  confirmText?: string;
  confirmIcon?: string;
  onConfirm?: (reason?: string) => void;
  reasonLabel?: string;
  dialogId?: string;
  destructive?: boolean;
}) => {
  const [submitting, setSubmitting] = useState(false);
  const [voidReason, setVoidReason] = useState("");
  const [validationAttempted, setValidationAttempted] = useState(false);

  if (variant === "custom") {
    const reasonError = Boolean(reasonLabel && validationAttempted && !voidReason.trim());
    return (
      <div className="confirmationModal appConfirmation">
        {onClose && <ModalCloseButton onClick={onClose} />}
        <div className="confirmationModal__text">
          <h1 id={dialogId ? `${dialogId}-title` : undefined} className="confirmationModal__headerText">{title}</h1>
          {description && <p id={dialogId ? `${dialogId}-description` : undefined}>{description}</p>}
        </div>
        {reasonLabel && <label className="confirmationModal__reasonLabel" htmlFor={dialogId ? `${dialogId}-reason` : undefined}>
          {reasonLabel}
          <textarea id={dialogId ? `${dialogId}-reason` : undefined} className="boxInput confirmationModal__reason" value={voidReason} onChange={(event) => setVoidReason(event.target.value)} aria-invalid={reasonError} aria-describedby={reasonError && dialogId ? `${dialogId}-reason-error` : undefined} autoFocus />
          {reasonError && <span id={dialogId ? `${dialogId}-reason-error` : undefined} className="formField__error">กรุณาระบุเหตุผล</span>}
        </label>}
        <div className="appConfirmation__actions">
          <ActionButton text="ยกเลิก" icon="bx-x" onClick={() => onClose?.()} />
          <ActionButton text={confirmText || "ยืนยัน"} icon={confirmIcon || "bx-check"} highlight className={destructive ? "confirmationModal__button" : ""} onClick={() => {
            setValidationAttempted(true);
            if (!reasonLabel || voidReason.trim()) onConfirm?.(voidReason.trim());
          }} />
        </div>
      </div>
    );
  }

  const handleRemoveBooking = async () => {
    if (submitting) return;
    setValidationAttempted(true);
    if (!booking) {
      throw new Error("ไม่พบการจองที่ต้องการ void");
    }
    if (!voidReason.trim()) {
      throw new Error("กรุณาระบุเหตุผลที่ void การจอง");
    }

    setSubmitting(true);
    try {
      await axios.delete(
        `${API_URL}/bookings/removeBooking/` + booking?.bookingId,
        {
          withCredentials: true,
          data: {
            reason: voidReason.trim(),
            expectedRevision: booking.revision,
          },
        },
      );
      // toast.success("ลบการจองของ " + booking.name + " สำเร็จ");
      closeAllModals?.();
    } catch (err: unknown) {
      const message = getApiErrorMessage(
        err,
        "เกิดข้อผิดพลาดในการ void การจอง",
      );

      throw new Error(message);
    } finally {
      setSubmitting(false);
    }
  };

  const isDiscardChanges = variant === "discardChanges";
  const hasRecordedPayments = Boolean(
    !isDiscardChanges && booking && bookingHasRecordedPayments(booking),
  );
  const resolvedTitle =
    title ||
    (isDiscardChanges ? (
      <>
        คุณแน่ใจหรือไม่ว่าจะออก มีข้อมูลที่<strong>ยังไม่ได้บันทึก</strong>
      </>
    ) : (
      <>
        คุณแน่ใจหรือไม่ว่าจะ<strong>void การจองของ</strong> <br />
        {booking?.name}?
      </>
    ));
  const resolvedDescription =
    description ||
    (isDiscardChanges
      ? "ถ้าออกตอนนี้ ข้อมูลที่กรอกไว้จะหายไป"
      : hasRecordedPayments
        ? "ไม่สามารถ void การจองที่มียอดรับเงินหรือคืนเงินได้ กรุณาใช้การยกเลิกการจอง (Cancel) สำหรับรายการจริง หรือแก้รายการที่บันทึกผิดเป็น 0 บาทก่อน void"
        : "รายการและประวัติการเงินจะถูกเก็บไว้ แต่ห้องจะถูกปล่อยออกจากปฏิทิน");
  const resolvedConfirmText =
    confirmText || (isDiscardChanges ? "ออกโดยไม่บันทึก" : "Void การจอง");
  const resolvedConfirmIcon =
    confirmIcon || (isDiscardChanges ? "bx-arrow-out-right-square-half" : "bx-trash");
  const confirmHandler = isDiscardChanges
    ? async () => {
        onConfirm?.();
      }
    : handleRemoveBooking;

  return (
    <div className="confirmationModal">
      {onClose && <ModalCloseButton onClick={onClose} />}
      <div className="confirmationModal__text">
        <h1 className="confirmationModal__headerText">{resolvedTitle}</h1>
        <p>{resolvedDescription}</p>
      </div>
      {!isDiscardChanges && (
        <label className="confirmationModal__reasonLabel">
          เหตุผลที่ void
          <textarea
            className="confirmationModal__reason"
            aria-invalid={validationAttempted && !voidReason.trim()}
            aria-describedby={validationAttempted && !voidReason.trim() ? "void-reason-error" : undefined}
            value={voidReason}
            onChange={(event) => setVoidReason(event.target.value)}
            placeholder="ระบุเหตุผลเพื่อเก็บในประวัติการตรวจสอบ"
            disabled={submitting || hasRecordedPayments}
          />
          {validationAttempted && !voidReason.trim() && <span id="void-reason-error" className="formField__error">กรุณาระบุเหตุผลที่ void การจอง</span>}
        </label>
      )}
      <div className="confirmationModal__actions">
        <ActionButton
          text={resolvedConfirmText}
          icon={resolvedConfirmIcon}
          highlight={!isDiscardChanges}
          className={
            "confirmationModal__button" +
            (isDiscardChanges
              ? " confirmationModal__button--destructiveOutline"
              : "")
          }
          loading={submitting}
          loadingLabel="กำลังดำเนินการ..."
          disabled={hasRecordedPayments}
          onClick={() =>
            toast.promise(confirmHandler(), {
              loading: isDiscardChanges
                ? "กำลังออกจากฟอร์ม..."
                : `กำลัง void การจองของ ${booking?.name || ""}`,
              success: isDiscardChanges
                ? "ออกจากฟอร์มแล้ว"
                : "void การจองของ " + (booking?.name || "") + " สำเร็จ",
              error: (err) => {
                if (err instanceof Error) return err.message;
                return isDiscardChanges
                  ? "ไม่สามารถออกจากฟอร์มได้"
                  : "เกิดข้อผิดพลาดในการ void การจอง";
              },
            })
          }
        />
      </div>
    </div>
  );
};

export default ConfirmationModal;
