import ActionButton from "./ActionButton";
import { ModalBody, ModalFooter, ModalHeader, ModalSurface } from "./modal/AppModal";
import "./ConfirmationModal.css";
import type { booking } from "../types/bookingTypes";
import axios from "axios";
import toast from "react-hot-toast";
import { API_URL } from "../config/api";
import { bookingIdSegment } from "../helpers/bookingPaths.ts";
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
    const reasonError = Boolean(
      reasonLabel && validationAttempted && !voidReason.trim(),
    );
    return (
      <ModalSurface
        size="standard"
        spacing="normal"
        onClose={onClose}
        className="confirmationModal"
      >
        <div className="confirmationModal__intro">
          <span
            className={`confirmationModal__badge${destructive ? " confirmationModal__badge--danger" : ""}`}
            aria-hidden="true"
          >
            <i
              className={`bx ${confirmIcon || (destructive ? "bx-alert-triangle" : "bx-info-circle")}`}
            />
          </span>
          <ModalHeader
            titleId={dialogId ? `${dialogId}-title` : undefined}
            title={title}
          />
          {description && (
            <p
              id={dialogId ? `${dialogId}-description` : undefined}
              className="confirmationModal__description"
            >
              {description}
            </p>
          )}
        </div>
        {reasonLabel && (
          <ModalBody>
            <label
              className="appModal__field"
              htmlFor={dialogId ? `${dialogId}-reason` : undefined}
            >
              <span className="appModal__fieldLabel">{reasonLabel}</span>
              <textarea
                id={dialogId ? `${dialogId}-reason` : undefined}
                className="boxInput confirmationModal__reason"
                value={voidReason}
                onChange={(event) => setVoidReason(event.target.value)}
                aria-invalid={reasonError}
                aria-describedby={
                  reasonError && dialogId ? `${dialogId}-reason-error` : undefined
                }
                autoFocus
              />
              {reasonError && (
                <span
                  id={dialogId ? `${dialogId}-reason-error` : undefined}
                  className="formField__error"
                >
                  กรุณาระบุเหตุผล
                </span>
              )}
            </label>
          </ModalBody>
        )}
        <ModalFooter className="confirmationModal__footer">
          <ActionButton
            text="ยกเลิก"
            icon="bx-x"
            onClick={() => onClose?.()}
          />
          <ActionButton
            text={confirmText || "ยืนยัน"}
            icon={confirmIcon || "bx-check"}
            highlight
            className={destructive ? "confirmationModal__button" : ""}
            onClick={() => {
              setValidationAttempted(true);
              if (!reasonLabel || voidReason.trim())
                onConfirm?.(voidReason.trim());
            }}
          />
        </ModalFooter>
      </ModalSurface>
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
        `${API_URL}/bookings/removeBooking/${bookingIdSegment(booking.bookingId)}`,
        {
          withCredentials: true,
          data: {
            reason: voidReason.trim(),
            expectedRevision: booking.revision,
          },
        },
      );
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
    (isDiscardChanges
      ? "คุณแน่ใจหรือไม่ว่าจะออก?"
      : `Void การจองของ ${booking?.name || ""}?`);
  const resolvedDescription =
    description ||
    (isDiscardChanges
      ? "มีข้อมูลที่ยังไม่ได้บันทึก ถ้าออกตอนนี้ข้อมูลที่กรอกไว้จะหายไป"
      : hasRecordedPayments
        ? "ไม่สามารถ void การจองที่มียอดรับเงินหรือคืนเงินได้ กรุณาใช้การยกเลิกการจอง (Cancel) สำหรับรายการจริง หรือแก้รายการที่บันทึกผิดเป็น 0 บาทก่อน void"
        : "รายการและประวัติการเงินจะถูกเก็บไว้ แต่ห้องจะถูกปล่อยออกจากปฏิทิน");
  const resolvedConfirmText =
    confirmText || (isDiscardChanges ? "ออกโดยไม่บันทึก" : "Void การจอง");
  const resolvedConfirmIcon =
    confirmIcon || (isDiscardChanges ? "bx-x" : "bx-trash");
  const confirmHandler = isDiscardChanges
    ? async () => {
        onConfirm?.();
      }
    : handleRemoveBooking;

  return (
    <ModalSurface
      size="standard"
      spacing="normal"
      onClose={onClose}
      className="confirmationModal"
    >
      <div className="confirmationModal__intro">
        <span
          className="confirmationModal__badge confirmationModal__badge--danger"
          aria-hidden="true"
        >
          <i
            className={`bx ${isDiscardChanges ? "bx-alert-triangle" : "bx-trash"}`}
          />
        </span>
        <ModalHeader title={resolvedTitle} />
        <p className="confirmationModal__description">{resolvedDescription}</p>
      </div>
      {!isDiscardChanges && (
        <ModalBody>
          <label className="appModal__field">
            <span className="appModal__fieldLabel">เหตุผลที่ void</span>
            <textarea
              className="boxInput confirmationModal__reason"
              aria-invalid={validationAttempted && !voidReason.trim()}
              aria-describedby={
                validationAttempted && !voidReason.trim()
                  ? "void-reason-error"
                  : undefined
              }
              value={voidReason}
              onChange={(event) => setVoidReason(event.target.value)}
              placeholder="ระบุเหตุผลเพื่อเก็บในประวัติการตรวจสอบ"
              disabled={submitting || hasRecordedPayments}
            />
            {validationAttempted && !voidReason.trim() && (
              <span id="void-reason-error" className="formField__error">
                กรุณาระบุเหตุผลที่ void การจอง
              </span>
            )}
          </label>
        </ModalBody>
      )}
      <ModalFooter className="confirmationModal__footer">
        {onClose && (
          <ActionButton
            text={isDiscardChanges ? "อยู่ต่อ" : "ยกเลิก"}
            icon={isDiscardChanges ? "bx-chevron-left" : "bx-x"}
            onClick={onClose}
            disabled={submitting}
          />
        )}
        <ActionButton
          text={resolvedConfirmText}
          icon={resolvedConfirmIcon}
          highlight={!isDiscardChanges}
          className={
            isDiscardChanges
              ? "confirmationModal__button--softDanger"
              : "confirmationModal__button"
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
      </ModalFooter>
    </ModalSurface>
  );
};

export default ConfirmationModal;
