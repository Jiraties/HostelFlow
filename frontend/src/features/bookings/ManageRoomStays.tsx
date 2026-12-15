import { ModalSurface, ModalHeading, ModalFooter } from "../../components/modal/AppModal";
import Select from "../../components/MotionSelect";
import { type MultiValue } from "react-select";
import "./ManageRoomStays.css";
import type { OptionType } from "../../helpers/selectStyling";
import { customStyles } from "../../helpers/selectStyling";
import { roomIdOptions } from "../../helpers/options";
import { useCallback, useEffect, useId, useMemo, useState } from "react";
import ActionButton from "../../components/ActionButton";
import { PreferredDateInput } from "../../components/PreferredDateInput";
import Tooltip from "../../components/Tooltip";
import toast from "react-hot-toast";
import axios from "axios";
import { API_URL } from "../../config/api";
import { bookingIdSegment } from "../../helpers/bookingPaths.ts";
import { formatBookingDates } from "../../helpers/bookingHelpers";
import { bangkokStayDate } from "../../helpers/checkoutNights";
import type { booking } from "../../types/bookingTypes";
import { getRoomStayRoomIds } from "../../helpers/roomStayHelpers";

interface roomStay {
  roomIds: string[];
  roomId?: string;
  from: string;
  to: string;
}

const ManageRoomStays = ({
  initialRoomStays,
  bookingId,
  revision,
  bookingStatus,
  canEditHistoricalRoomStays,
  checkIn,
  checkOut,
  onClose,
  onUpdated,
  onDirtyChange,
}: {
  initialRoomStays: roomStay[];
  bookingId: string;
  revision: number;
  bookingStatus: booking["status"];
  canEditHistoricalRoomStays: boolean;
  checkIn: string | Date;
  checkOut: string | Date;
  onClose?: () => void;
  onUpdated?: (booking: booking) => void;
  onDirtyChange?: (isDirty: boolean) => void;
}) => {
  const bookingCheckIn = bangkokStayDate(checkIn);
  const bookingCheckOut = bangkokStayDate(checkOut);
  const businessDate = bangkokStayDate(new Date());
  const closedHistoryIsReadOnly =
    bookingStatus === "checkedOut" && !canEditHistoricalRoomStays;
  const requiresHistoricalCorrectionReason =
    canEditHistoricalRoomStays &&
    (bookingStatus === "checkedOut" || bookingCheckIn < businessDate);
  const restrictHistoricalStays =
    !canEditHistoricalRoomStays && bookingCheckIn < businessDate;
  const isHistoricalStay = useCallback(
    (stay: roomStay) =>
      restrictHistoricalStays &&
      Boolean(stay.to) &&
      stay.to <= businessDate,
    [businessDate, restrictHistoricalStays],
  );
  const applyBookingBoundaries = useCallback(
    (stays: roomStay[]) =>
      stays.map((stay, index) => ({
        ...stay,
        from: index === 0 ? bookingCheckIn : stay.from,
        to: index === stays.length - 1 ? bookingCheckOut : stay.to,
      })),
    [bookingCheckIn, bookingCheckOut],
  );

  const initialManagedRoomStays = useMemo(() => {
    const normalizedStays = initialRoomStays.map((stay, index) => ({
      ...stay,
      roomIds: getRoomStayRoomIds(stay),
      from:
        index === 0
          ? bookingCheckIn
          : stay.from
            ? bangkokStayDate(stay.from)
            : "",
      to:
        index === initialRoomStays.length - 1
          ? bookingCheckOut
          : stay.to
            ? bangkokStayDate(stay.to)
            : "",
    }));

    if (!restrictHistoricalStays) return normalizedStays;

    return normalizedStays.flatMap((stay) => {
      if (stay.from < businessDate && businessDate < stay.to) {
        return [
          { ...stay, to: businessDate },
          { ...stay, from: businessDate },
        ];
      }
      return [stay];
    });
  }, [
    initialRoomStays,
    bookingCheckIn,
    bookingCheckOut,
    restrictHistoricalStays,
    businessDate,
  ]);

  const [roomStays, setRoomStays] = useState<roomStay[]>(
    initialManagedRoomStays,
  );
  const [availability, setAvailability] = useState<{
    bookingId: string;
    rangeKey: string;
    occupiedRoomIdsByStay: string[][];
  } | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [validationAttempted, setValidationAttempted] = useState(false);
  const [reasonTouched, setReasonTouched] = useState(false);
  const fieldId = useId();
  const [historicalCorrectionReason, setHistoricalCorrectionReason] =
    useState("");

  const boundedRoomStays = applyBookingBoundaries(roomStays);
  const hasRoomStayChanges =
    boundedRoomStays.length !== initialManagedRoomStays.length ||
    boundedRoomStays.some((stay, index) => {
      const original = initialManagedRoomStays[index];
      const roomIds = getRoomStayRoomIds(stay);
      const originalRoomIds = getRoomStayRoomIds(original);
      return stay.from !== original.from || stay.to !== original.to ||
        roomIds.length !== originalRoomIds.length ||
        roomIds.some((id) => !originalRoomIds.includes(id));
    });
  const roomStayAvailabilityKey = boundedRoomStays
    .map((stay) =>
      !closedHistoryIsReadOnly && !isHistoricalStay(stay) &&
      stay.from && stay.to && stay.from < stay.to
        ? `${stay.from}:${stay.to}`
        : "",
    )
    .join("|");

  useEffect(() => {
    onDirtyChange?.(
      hasRoomStayChanges ||
        Boolean(historicalCorrectionReason.trim()),
    );

    return () => onDirtyChange?.(false);
  }, [
    historicalCorrectionReason,
    hasRoomStayChanges,
    onDirtyChange,
  ]);

  useEffect(() => {
    const ranges = roomStayAvailabilityKey.split("|");
    if (!ranges.some(Boolean)) return;

    const controller = new AbortController();

    Promise.all(
      ranges.map(async (range): Promise<string[]> => {
        if (!range) return [];

        const [checkIn, checkOut] = range.split(":");
        const response = await axios.get<{ occupiedRoomIds: string[] }>(
          `${API_URL}/bookings/getRoomAvailability`,
          {
            params: { checkIn, checkOut, excludeBookingId: bookingId },
            signal: controller.signal,
            withCredentials: true,
          },
        );

        return Array.isArray(response.data?.occupiedRoomIds)
          ? response.data.occupiedRoomIds
          : [];
      }),
    )
      .then((occupiedRoomIdsByStay) => {
        if (!controller.signal.aborted) {
          setAvailability({
            bookingId,
            rangeKey: roomStayAvailabilityKey,
            occupiedRoomIdsByStay,
          });
        }
      })
      .catch(() => {
        if (!controller.signal.aborted) setAvailability(null);
      });

    return () => controller.abort();
  }, [bookingId, roomStayAvailabilityKey]);

  const occupiedRoomIdsByStay =
    availability?.bookingId === bookingId &&
    availability.rangeKey === roomStayAvailabilityKey
      ? availability.occupiedRoomIdsByStay
      : undefined;
  const conflictingRoomIdsByStay = roomStays.map((stay, index) =>
    getRoomStayRoomIds(stay).filter((id) => occupiedRoomIdsByStay?.[index]?.includes(id)),
  );
  const roomErrors = roomStays.map((stay, index) => {
    const conflictingRoomIds = conflictingRoomIdsByStay[index];
    if (hasRoomStayChanges && conflictingRoomIds.length) {
      return `ห้อง ${conflictingRoomIds.join(", ")} ไม่ว่างในช่วงวันที่นี้ กรุณาเลือกห้องอื่น`;
    }
    return validationAttempted && !getRoomStayRoomIds(stay).length
      ? "กรุณาเลือกห้องพัก"
      : "";
  });
  const roomOptionsByStay = useMemo(
    () =>
      occupiedRoomIdsByStay?.map((occupiedRoomIds) =>
        roomIdOptions.map((option) => ({
          ...option,
          isDisabled: occupiedRoomIds.includes(option.value),
        })),
      ),
    [occupiedRoomIdsByStay],
  );

  const addEmptyRoomStay = () => {
    if (submitting) return;
    if (roomStays.length + 1 > 5)
      return toast.error("สามารถเพิ่มห้องได้มากสุด 5 ห้องในการจองเดียว");
    setRoomStays((prevRoomStays) => {
      return [...prevRoomStays, { roomIds: [], from: "", to: "" }];
    });
  };

  const isFirstStay = (index: number) => index === 0;
  const isLastStay = (index: number) => index === roomStays.length - 1;
  const editableStayCount = roomStays.filter(
    (stay) => !isHistoricalStay(stay),
  ).length;
  const canEditCurrentOrFuture =
    !restrictHistoricalStays || bookingCheckOut > businessDate;
  const canRemoveRoomStay =
    roomStays.length > 1 &&
    (!restrictHistoricalStays || editableStayCount > 1);

  const removeRoomStay = () => {
    if (submitting) return;
    if (roomStays.length - 1 < 1)
      return toast.error("ต้องมีช่วงพักอย่างน้อย 1 ช่วง");
    setRoomStays((prevRoomStays) => {
      const updated = [...prevRoomStays];
      updated.pop();
      return applyBookingBoundaries(updated);
    });
  };

  const patchRoomStays = async () => {
    if (submitting) return;
    setValidationAttempted(true);
    if (closedHistoryIsReadOnly) {
      throw new Error("การแก้ประวัติห้องหลัง Check-Out ทำได้เฉพาะ Admin");
    }
    if (
      requiresHistoricalCorrectionReason &&
      !historicalCorrectionReason.trim()
    ) {
      throw new Error("กรุณาระบุเหตุผลที่แก้ไขประวัติห้องพัก");
    }
    const roomStaysWithBoundaries = applyBookingBoundaries(roomStays);
    const hasEmpty = roomStaysWithBoundaries.some(
      (stay) => !getRoomStayRoomIds(stay).length || !stay.from || !stay.to,
    );

    if (hasEmpty) throw new Error("กรุณากรอกข้อมูลให้ครบทุกช่อง");
    const hasInvalidDateRange = roomStaysWithBoundaries.some(
      (stay) => new Date(stay.from) >= new Date(stay.to),
    );

    if (hasInvalidDateRange) {
      throw new Error("วันที่เข้าพักต้องมาก่อนวันที่ออก");
    }

    setSubmitting(true);
    try {
      const response = await axios.patch(
        `${API_URL}/bookings/manageRoomStays/${bookingIdSegment(bookingId)}`,
        {
          roomStays: roomStaysWithBoundaries,
          expectedRevision: revision,
          historicalCorrectionReason: historicalCorrectionReason.trim(),
        },
        { withCredentials: true },
      );

      if (response.status !== 200) throw new Error(response.data.message);
      if (response.data.booking)
        onUpdated?.(formatBookingDates(response.data.booking));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <ModalSurface spacing="relaxed" onClose={onClose}>
      <div>
        <ModalHeading>
          {bookingStatus === "checkedOut"
            ? "แก้ไขประวัติห้องพัก"
            : "จัดการช่วงการเข้าพัก"}
        </ModalHeading>
        {closedHistoryIsReadOnly && (
          <p className="manageRoomStays__checkedInHint">
            การแก้ประวัติห้องหลัง Check-Out ทำได้เฉพาะ Admin
          </p>
        )}
        {restrictHistoricalStays && (
          <p className="manageRoomStays__checkedInHint">
            คืนที่ผ่านมาแสดงด้วยเครื่องหมายล็อก
            และสามารถย้ายห้องได้ตั้งแต่วันนี้เป็นต้นไป
          </p>
        )}
        {canEditHistoricalRoomStays && bookingCheckIn < businessDate && (
          <p className="manageRoomStays__adminHistoryHint">
            แอดมินแก้ห้องย้อนหลังได้ และระบบจะบันทึกการเปลี่ยนแปลงไว้
          </p>
        )}
      </div>

      <div className="manageRoomStays__list">
        {boundedRoomStays.map((roomStay, index) => (
          <div
            className={`manageRoomStays__listItem${
              isHistoricalStay(roomStay)
                ? " manageRoomStays__listItem--locked"
                : ""
            }`}
            key={`${roomStay.from}-${roomStay.to}-${index}`}
          >
            <div>
              <p className="appModal__fieldLabel">
                ห้องพักช่วงพักที่ {index + 1}
                {isHistoricalStay(roomStay) && (
                  <Tooltip
                    className="manageRoomStays__lockedHint"
                    ariaLabel="ดูเหตุผลที่คืนที่ผ่านมาถูกล็อก"
                    content={
                      <>
                        <strong>ทำไมคืนที่ผ่านมาถึงถูกล็อก?</strong>
                        <span>
                          เพื่อรักษาประวัติห้องที่แขกเข้าพักจริง
                          พนักงานจึงย้ายห้องได้ตั้งแต่วันนี้เป็นต้นไป
                        </span>
                        <span>
                          หากต้องแก้ย้อนหลัง ให้แอดมินดำเนินการ
                          โดยระบบจะบันทึกการเปลี่ยนแปลงไว้
                        </span>
                      </>
                    }
                  >
                    <i className="bx bx-lock-keyhole" />
                    คืนที่ผ่านมา
                  </Tooltip>
                )}
              </p>
              <Select<OptionType, true>
                isMulti
                styles={customStyles<OptionType, true>()}
                classNamePrefix="rs"
                className={roomErrors[index] ? "formField--error" : undefined}
                aria-invalid={Boolean(roomErrors[index])}
                aria-label={`ห้องพักช่วงพักที่ ${index + 1}`}
                aria-errormessage={roomErrors[index] ? `${fieldId}-room-${index}-error` : undefined}
                options={roomOptionsByStay?.[index] || roomIdOptions}
                placeholder="เช่น Veranda 1"
                isDisabled={
                  submitting ||
                  closedHistoryIsReadOnly ||
                  isHistoricalStay(roomStay)
                }
                value={(roomOptionsByStay?.[index] || roomIdOptions).filter(
                  (option) =>
                    getRoomStayRoomIds(roomStay).includes(option.value),
                )}
                //   formatOptionLabel={formatOptionLabel}
                onChange={(options: MultiValue<OptionType>) => {
                  setRoomStays((prevRoomStays) => {
                    const updated = [...prevRoomStays];
                    updated[index] = {
                      ...updated[index],
                      roomIds: options.map((option) => option.value),
                    };
                    return updated;
                  });
                }}
              />
              {roomErrors[index] && (
                <p id={`${fieldId}-room-${index}-error`} className="formField__error" role="alert">
                  {roomErrors[index]}
                </p>
              )}
            </div>

            <div>
              <div className="addBooking__labels">
                <p className="appModal__fieldLabel">
                  จากวันที่{" "}
                  {isFirstStay(index) && (
                    <span className="manageRoomStays__lockedHint">
                      <i className="bx bx-lock-keyhole" />
                      วัน Check-In
                    </span>
                  )}
                </p>
                <p className="appModal__fieldLabel">
                  ถึงวันที่{" "}
                  {isLastStay(index) && (
                    <span className="manageRoomStays__lockedHint">
                      <i className="bx bx-lock-keyhole" />
                      วัน Check-Out
                    </span>
                  )}
                </p>
              </div>
              <div className="addBooking__dateInputs">
                <PreferredDateInput
                  aria-invalid={validationAttempted && (!roomStay.from || (!!roomStay.to && new Date(roomStay.from) >= new Date(roomStay.to)))}
                  aria-label={`วันที่เข้าพักช่วงที่ ${index + 1}`}
                  aria-describedby={validationAttempted && (!roomStay.from || !roomStay.to || new Date(roomStay.from) >= new Date(roomStay.to)) ? `${fieldId}-date-${index}-error` : undefined}
                  value={
                    isFirstStay(index) ? bookingCheckIn : roomStay.from || ""
                  }
                  disabled={
                    closedHistoryIsReadOnly ||
                    isFirstStay(index) ||
                    isHistoricalStay(roomStay) ||
                    (restrictHistoricalStays &&
                      roomStay.from <= businessDate)
                  }
                  min={restrictHistoricalStays ? businessDate : undefined}
                  onChange={(newFrom) => {

                    setRoomStays((prevRoomStays) => {
                      const updated = [...prevRoomStays];

                      updated[index] = {
                        ...updated[index],
                        from: newFrom,
                      };

                      if (index - 1 >= 0) {
                        updated[index - 1] = {
                          ...updated[index - 1],
                          to: newFrom,
                        };
                      }

                      return updated;
                    });
                  }}
                  style={{
                    borderRight: "0.1rem solid #e8e8e8",
                    borderRadius: "0.5rem 0 0 0.5rem",
                  }}
                  className="boxInput addBooking__dateInput manageRoomStays__boundaryDate"
                />
                <PreferredDateInput
                  aria-invalid={validationAttempted && (!roomStay.to || (!!roomStay.from && new Date(roomStay.from) >= new Date(roomStay.to)))}
                  aria-label={`วันที่ออกช่วงที่ ${index + 1}`}
                  aria-describedby={validationAttempted && (!roomStay.from || !roomStay.to || new Date(roomStay.from) >= new Date(roomStay.to)) ? `${fieldId}-date-${index}-error` : undefined}
                  value={
                    isLastStay(index) ? bookingCheckOut : roomStay.to || ""
                  }
                  disabled={
                    closedHistoryIsReadOnly ||
                    isLastStay(index) ||
                    isHistoricalStay(roomStay)
                  }
                  min={restrictHistoricalStays ? businessDate : undefined}
                  onChange={(newTo) => {

                    setRoomStays((prevRoomStays) => {
                      const updated = [...prevRoomStays];

                      updated[index] = {
                        ...updated[index],
                        to: newTo,
                      };

                      if (index + 1 < updated.length) {
                        updated[index + 1] = {
                          ...updated[index + 1],
                          from: newTo,
                        };
                      }

                      return updated;
                    });
                  }}
                  style={{ borderRadius: "0 0.5rem 0.5rem 0" }}
                  className="boxInput addBooking__dateInput manageRoomStays__boundaryDate"
                />
              </div>
              {validationAttempted && (!roomStay.from || !roomStay.to || new Date(roomStay.from) >= new Date(roomStay.to)) && <p id={`${fieldId}-date-${index}-error`} className="formField__error">กรุณาตรวจสอบวันที่เข้าพักและวันที่ออก</p>}
            </div>
          </div>
        ))}
      </div>
      {requiresHistoricalCorrectionReason && (
        <label className="manageRoomStays__historyReason">
          <span className="appModal__fieldLabel">เหตุผลที่แก้ประวัติห้องพัก</span>
          <textarea
            className="boxInput"
            aria-invalid={reasonTouched && !historicalCorrectionReason.trim()}
            aria-describedby={reasonTouched && !historicalCorrectionReason.trim() ? `${fieldId}-reason-error` : undefined}
            onBlur={() => setReasonTouched(true)}
            value={historicalCorrectionReason}
            maxLength={500}
            disabled={submitting}
            placeholder="เช่น แขกย้ายจาก V1 ไป V2 ตั้งแต่คืนที่สอง"
            onChange={(event) =>
              setHistoricalCorrectionReason(event.target.value)
            }
          />
          {reasonTouched && !historicalCorrectionReason.trim() && <span id={`${fieldId}-reason-error`} className="formField__error">กรุณาระบุเหตุผลที่แก้ไขประวัติห้องพัก</span>}
          <small>ระบบจะบันทึกเหตุผลพร้อมข้อมูลก่อนและหลังแก้ไข</small>
        </label>
      )}
      <ModalFooter className="viewBooking__actions">
        <div className="viewBooking__actionsLeft">
          <ActionButton
            text="เพิ่มช่วงพัก"
            icon="bx-plus"
            disabled={
              submitting ||
              closedHistoryIsReadOnly ||
              !canEditCurrentOrFuture
            }
            onClick={() => addEmptyRoomStay()}
          />

          {canRemoveRoomStay && (
            <ActionButton
              text="ลดช่วงพัก"
              icon="bx-minus"
              disabled={submitting || closedHistoryIsReadOnly}
              onClick={() => removeRoomStay()}
            />
          )}
        </div>

        <ActionButton
          text="แก้ไข"
          icon="bx-edit"
          highlight
          loading={submitting}
          loadingLabel="กำลังอัปเดตข้อมูล..."
          disabled={
            closedHistoryIsReadOnly ||
            !canEditCurrentOrFuture ||
            !hasRoomStayChanges ||
            conflictingRoomIdsByStay.some((ids) => ids.length > 0) ||
            (requiresHistoricalCorrectionReason &&
              !historicalCorrectionReason.trim())
          }
          onClick={() => {
            toast.promise(patchRoomStays(), {
              loading: "กำลังอัปเดตข้อมูล...",
              success: "อัปเดตข้อมูลสำเร็จ",
              error: (err) => {
                return (
                  err.response?.data?.message ||
                  err.message ||
                  "เกิดข้อผิดพลาดในการแก้ไขช่วงพัก"
                );
              },
            });
          }}
        />
      </ModalFooter>
    </ModalSurface>
  );
};

export default ManageRoomStays;
