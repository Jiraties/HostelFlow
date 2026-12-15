import { ModalSurface, ModalHeading, ModalRoot, ModalFooter } from "../../components/modal/AppModal";
import axios from "axios";
import {
  nationalityOptions,
  nationalitySelectOptions,
} from "../../helpers/nationalityOptions";
import { useEffect, useId, useRef, useState } from "react";
import toast from "react-hot-toast";
import Select from "../../components/MotionSelect";
import ActionButton from "../../components/ActionButton";
import { useAppConfirmation } from "../../components/useAppConfirmation";
import UnsavedChangesModal from "../../components/UnsavedChangesModal";
import { API_URL } from "../../config/api";
import { bookingIdSegment } from "../../helpers/bookingPaths.ts";
import { customStyles } from "../../helpers/selectStyling";
import type { OptionType } from "../../helpers/selectStyling";
import { getApiErrorMessage } from "../../helpers/apiErrorMessage";
import { uppercasePassportNumberLetters } from "../../helpers/passportNumberInput";
import "./AdditionalGuestsPassport.css";
import { SquircleLoader } from "../../components/loading/LoadingPrimitives";

type GuestSummary = {
  guestId: string;
  createdAt?: string;
  createdBy?: string;
  updatedAt?: string;
  updatedBy?: string;
};

type PassportData = {
  namePrefix: string;
  nationality: string;
  passportNo: string;
  passportName: string;
};

type GuestListResponse = {
  revision: number;
  additionalGuests: GuestSummary[];
};

const foreignNamePrefixOptions: OptionType[] = [
  { value: "Mr", label: "Mr" },
  { value: "Mrs", label: "Mrs" },
  { value: "Ms", label: "Ms" },
  { value: "Miss", label: "Miss" },
  { value: "Dr", label: "Dr" },
];

const thaiNamePrefixOptions: OptionType[] = [
  { value: "นาย", label: "นาย" },
  { value: "นาง", label: "นาง" },
  { value: "นางสาว", label: "นางสาว" },
  { value: "เด็กชาย", label: "เด็กชาย" },
  { value: "เด็กหญิง", label: "เด็กหญิง" },
];

const emptyPassport: PassportData = {
  namePrefix: "",
  nationality: "",
  passportNo: "",
  passportName: "",
};

const AdditionalGuestsPassport = ({
  bookingId,
  revision,
  primaryNationality,
  onRevisionChange,
}: {
  bookingId: string;
  revision: number;
  primaryNationality?: string;
  onRevisionChange: (revision: number) => void;
}) => {
  const [guests, setGuests] = useState<GuestSummary[]>([]);
  const revisionRef = useRef(revision);
  const [loading, setLoading] = useState(true);
  const [revealedGuestId, setRevealedGuestId] = useState<string | null>(null);
  const [revealedPassport, setRevealedPassport] = useState<PassportData | null>(
    null,
  );
  const [revealingGuestId, setRevealingGuestId] = useState<string | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [editingGuestId, setEditingGuestId] = useState<string | null>(null);
  const [formData, setFormData] = useState<PassportData>(emptyPassport);
  const [reason, setReason] = useState("");
  const [validationAttempted, setValidationAttempted] = useState(false);
  const fieldId = useId();
  const [submitting, setSubmitting] = useState(false);
  const [discardOpen, setDiscardOpen] = useState(false);
  const confirmation = useAppConfirmation();

  useEffect(() => {
    revisionRef.current = revision;
  }, [revision]);

  useEffect(() => {
    let ignore = false;

    const fetchGuests = async () => {
      try {
        setLoading(true);
        const response = await axios.get<GuestListResponse>(
          `${API_URL}/bookings/${bookingIdSegment(bookingId)}/additional-guests`,
          { withCredentials: true },
        );
        if (ignore) return;

        setGuests(response.data.additionalGuests);
        revisionRef.current = response.data.revision;
      } catch (err) {
        if (!ignore) {
          toast.error(
            getApiErrorMessage(err, "ไม่สามารถโหลด Passport ผู้เข้าพักได้"),
          );
        }
      } finally {
        if (!ignore) setLoading(false);
      }
    };

    void fetchGuests();
    return () => {
      ignore = true;
    };
  }, [bookingId]);

  useEffect(() => {
    if (!revealedPassport) return;
    const timeout = window.setTimeout(() => {
      setRevealedGuestId(null);
      setRevealedPassport(null);
    }, 60_000);
    return () => window.clearTimeout(timeout);
  }, [revealedPassport]);

  const applyRevision = (nextRevision: number) => {
    revisionRef.current = nextRevision;
    onRevisionChange(nextRevision);
  };

  const hidePassport = () => {
    setRevealedGuestId(null);
    setRevealedPassport(null);
  };

  const revealPassport = async (guestId: string) => {
    if (revealingGuestId) return;
    try {
      setRevealingGuestId(guestId);
      const response = await axios.get<{
        passportData: PassportData;
      }>(
        `${API_URL}/bookings/${bookingIdSegment(bookingId)}/additional-guests/${guestId}/passport`,
        { withCredentials: true },
      );
      setRevealedGuestId(guestId);
      setRevealedPassport(response.data.passportData);
    } catch (err) {
      toast.error(getApiErrorMessage(err, "ไม่สามารถเปิดดู Passport ได้"));
    } finally {
      setRevealingGuestId(null);
    }
  };

  const openAddForm = () => {
    setValidationAttempted(false);
    setEditingGuestId(null);
    setFormData({
      ...emptyPassport,
      nationality: primaryNationality || "",
    });
    setReason("");
    setFormOpen(true);
  };

  const openEditForm = () => {
    if (!revealedGuestId || !revealedPassport) return;
    setValidationAttempted(false);
    setEditingGuestId(revealedGuestId);
    setFormData(revealedPassport);
    setReason("");
    setFormOpen(true);
  };

  const closeForm = () => {
    if (
      !submitting &&
      (formData.namePrefix ||
        formData.nationality ||
        formData.passportNo ||
        formData.passportName ||
        reason)
    ) {
      setDiscardOpen(true);
      return;
    }
    setFormOpen(false);
  };

  const submitPassport = async () => {
    setValidationAttempted(true);
    if (
      !formData.namePrefix ||
      !formData.nationality ||
      !formData.passportNo.trim() ||
      !formData.passportName.trim()
    ) {
      toast.error("กรุณากรอกข้อมูล Passport ให้ครบทุกช่อง");
      return;
    }
    if (editingGuestId && !reason.trim()) {
      toast.error("กรุณาระบุเหตุผลที่แก้ไข");
      return;
    }

    try {
      setSubmitting(true);
      const payload = {
        expectedRevision: revisionRef.current,
        passportData: formData,
        ...(editingGuestId ? { reason: reason.trim() } : {}),
      };
      let nextRevision: number;
      if (editingGuestId) {
        const response = await axios.patch<{ revision: number }>(
          `${API_URL}/bookings/${bookingIdSegment(bookingId)}/additional-guests/${editingGuestId}`,
          payload,
          { withCredentials: true },
        );
        nextRevision = response.data.revision;
      } else {
        const response = await axios.post<{
          revision: number;
          guest: GuestSummary;
        }>(`${API_URL}/bookings/${bookingIdSegment(bookingId)}/additional-guests`, payload, {
          withCredentials: true,
        });
        setGuests((current) => [...current, response.data.guest]);
        nextRevision = response.data.revision;
      }
      applyRevision(nextRevision);
      hidePassport();
      setFormOpen(false);
      toast.success(
        editingGuestId
          ? "แก้ไข Passport ผู้เข้าพักแล้ว"
          : "เพิ่ม Passport ผู้เข้าพักแล้ว",
      );
    } catch (err) {
      toast.error(getApiErrorMessage(err, "ไม่สามารถบันทึก Passport ได้"));
    } finally {
      setSubmitting(false);
    }
  };

  const removeGuest = async () => {
    if (!revealedGuestId || submitting) return;
    const guestId = revealedGuestId;
    const removalReason = await confirmation.ask({
      title: "ลบ Passport ผู้เข้าพัก?",
      description: "ระบุเหตุผลและยืนยันการลบ Passport รายการนี้",
      reasonLabel: "เหตุผลที่ลบ",
      confirmText: "ลบ Passport",
      confirmIcon: "bx-trash",
      destructive: true,
    });
    if (removalReason === null) return;

    try {
      setSubmitting(true);
      const response = await axios.delete<{ revision: number }>(
        `${API_URL}/bookings/${bookingIdSegment(bookingId)}/additional-guests/${guestId}`,
        {
          withCredentials: true,
          data: {
            expectedRevision: revisionRef.current,
            reason: removalReason.trim(),
          },
        },
      );
      setGuests((current) =>
        current.filter((guest) => guest.guestId !== guestId),
      );
      applyRevision(response.data.revision);
      hidePassport();
      toast.success("ลบ Passport ผู้เข้าพักแล้ว");
    } catch (err) {
      toast.error(getApiErrorMessage(err, "ไม่สามารถลบ Passport ได้"));
    } finally {
      setSubmitting(false);
    }
  };

  const isThaiGuest = formData.nationality === "TH";
  const passportNameError = validationAttempted && (!formData.passportName.trim() || (isThaiGuest && formData.passportName.trim().split(/\s+/).length < 2));
  const passportNumberError = validationAttempted && (!formData.passportNo.trim() || (isThaiGuest && !/^\d{13}$/.test(formData.passportNo.trim())));
  const prefixOptions = isThaiGuest
    ? thaiNamePrefixOptions
    : foreignNamePrefixOptions;

  return (
    <div className="viewBooking__item passportView__section additionalGuestsPassport">
      {guests.length > 0 ? (
        <>
          <div className="passportView__sectionHeader">
            <span className="viewBooking__label">Passport เพิ่มเติม</span>
            <span className="passportView__countTag">{guests.length}</span>
          </div>
          <div className="additionalGuestsPassport__list">
            {guests.map((guest, index) => {
            const isRevealed =
              revealedGuestId === guest.guestId && revealedPassport;
            const revealedIsThai = revealedPassport?.nationality === "TH";

            return isRevealed ? (
              <div
                className="passportView passportView__nonHidden"
                key={guest.guestId}
              >
                <div className="passportView__content">
                  <div className="passportView__row">
                    <span>
                      {revealedIsThai
                        ? "เลขประจำตัวประชาชน"
                        : "เลข Passport"}
                    </span>
                    <p>{revealedPassport.passportNo}</p>
                  </div>
                  <div className="passportView__row">
                    <span>
                      {revealedIsThai
                        ? "ชื่อ-นามสกุลภาษาไทย"
                        : "ชื่อ-นามสกุล Passport"}
                    </span>
                    <p>
                      {revealedPassport.namePrefix || "-"}{" "}
                      {revealedPassport.passportName}
                    </p>
                  </div>
                  <div className="passportView__row">
                    <span>สัญชาติ</span>
                    <p>{revealedPassport.nationality}</p>
                  </div>
                  <div className="passportView__actions">
                    <button
                      type="button"
                      className="passportView__hideButton passportView__correctButton"
                      onClick={openEditForm}
                    >
                      <i className="bx bx-edit" /> แก้ไข
                    </button>
                    <button
                      type="button"
                      className="passportView__hideButton additionalGuestsPassport__remove"
                      onClick={() => void removeGuest()}
                    >
                      <i className="bx bx-trash" /> ลบ
                    </button>
                    <button
                      type="button"
                      className="passportView__hideButton"
                      onClick={hidePassport}
                    >
                      <i className="bx bx-eye-slash" /> ซ่อน
                    </button>
                  </div>
                </div>
              </div>
            ) : (
              <button
                type="button"
                className="passportView passportView__hidden"
                key={guest.guestId}
                onClick={() => void revealPassport(guest.guestId)}
                disabled={revealingGuestId === guest.guestId}
              >
                {revealingGuestId === guest.guestId ? (
                  <SquircleLoader size="md" label="กำลังโหลดข้อมูล Passport" />
                ) : (
                  <i className="bx bx-lock" aria-hidden="true" />
                )}
                <span>ผู้เข้าพัก {index + 1}</span>
                <small>
                  {revealingGuestId === guest.guestId
                    ? "กำลังโหลด..."
                    : "กดเพื่อดู"}
                </small>
              </button>
            );
            })}
          </div>
        </>
      ) : null}

      <button
        type="button"
        className="additionalGuestsPassport__add"
        onClick={openAddForm}
        disabled={loading}
      >
        <i className="bx bx-plus" />
        เพิ่ม Passport
      </button>

      <ModalRoot open={formOpen} onClose={closeForm}>
        <ModalSurface
          layout="block"
          onClose={closeForm}
          className="additionalGuestsPassport__modal"
        >
          <ModalHeading>
            {editingGuestId
              ? "แก้ไข Passport ผู้เข้าพัก"
              : "เพิ่ม Passport ผู้เข้าพัก"}
          </ModalHeading>
          <div className="additionalGuestsPassport__form">
            <div>
              <label>สัญชาติ</label>
              <Select<OptionType>
                styles={customStyles<OptionType>()}
                classNamePrefix="rs"
                className={validationAttempted && !formData.nationality ? "formField--error" : undefined}
                aria-invalid={validationAttempted && !formData.nationality}
                aria-label="สัญชาติ"
                aria-errormessage={validationAttempted && !formData.nationality ? `${fieldId}-nationality-error` : undefined}
                options={nationalitySelectOptions}
                value={nationalityOptions.find(
                  (option) => option.value === formData.nationality,
                )}
                onChange={(option) => {
                  const nationality = option?.value || "";
                  const nextIsThai = nationality === "TH";
                  const nextPrefixes = nextIsThai
                    ? thaiNamePrefixOptions
                    : foreignNamePrefixOptions;
                  setFormData((current) => ({
                    ...current,
                    nationality,
                    namePrefix: nextPrefixes.some(
                      (prefix) => prefix.value === current.namePrefix,
                    )
                      ? current.namePrefix
                      : "",
                    passportNo:
                      nextIsThai === isThaiGuest ? current.passportNo : "",
                  }));
                }}
              />
              {validationAttempted && !formData.nationality && <p id={`${fieldId}-nationality-error`} className="formField__error">กรุณาเลือกสัญชาติ</p>}
            </div>
            <div className="additionalGuestsPassport__nameFields">
              <div>
                <label>คำนำหน้า</label>
                <Select<OptionType>
                  styles={customStyles<OptionType>()}
                  classNamePrefix="rs"
                  className={validationAttempted && !formData.namePrefix ? "formField--error" : undefined}
                  aria-invalid={validationAttempted && !formData.namePrefix}
                  aria-label="คำนำหน้า"
                  aria-errormessage={validationAttempted && !formData.namePrefix ? `${fieldId}-prefix-error` : undefined}
                  options={prefixOptions}
                  value={prefixOptions.find(
                    (option) => option.value === formData.namePrefix,
                  )}
                  onChange={(option) =>
                    setFormData((current) => ({
                      ...current,
                      namePrefix: option?.value || "",
                    }))
                  }
                  placeholder="เลือก"
                />
                {validationAttempted && !formData.namePrefix && <p id={`${fieldId}-prefix-error`} className="formField__error">กรุณาเลือกคำนำหน้า</p>}
              </div>
              <div>
                <label>
                  {isThaiGuest
                    ? "ชื่อ-นามสกุลภาษาไทย"
                    : "ชื่อ-นามสกุล Passport"}
                </label>
                <input
                  className="boxInput"
                  aria-invalid={passportNameError}
                  aria-label={isThaiGuest ? "ชื่อ-นามสกุลภาษาไทย" : "ชื่อ-นามสกุล Passport"}
                  aria-describedby={passportNameError ? `${fieldId}-name-error` : undefined}
                  value={formData.passportName}
                  onChange={(event) =>
                    setFormData((current) => ({
                      ...current,
                      passportName: isThaiGuest
                        ? event.target.value
                        : event.target.value.toUpperCase(),
                    }))
                  }
                  placeholder={
                    isThaiGuest
                      ? "เช่น สมชาย กลาง ใจดี"
                      : "เช่น ROBERT BROWN"
                  }
                />
                {passportNameError && <p id={`${fieldId}-name-error`} className="formField__error">กรุณากรอกชื่อ-นามสกุล</p>}
              </div>
            </div>
            <div>
              <label>
                {isThaiGuest ? "เลขประจำตัวประชาชน" : "เลข Passport"}
              </label>
              <input
                className="boxInput"
                aria-invalid={passportNumberError}
                aria-label={isThaiGuest ? "เลขประจำตัวประชาชน" : "เลข Passport"}
                aria-describedby={passportNumberError ? `${fieldId}-number-error` : undefined}
                value={formData.passportNo}
                inputMode={isThaiGuest ? "numeric" : undefined}
                maxLength={isThaiGuest ? 13 : undefined}
                placeholder={
                  isThaiGuest ? "เลข 13 หลัก" : "เช่น A12345678"
                }
                onChange={(event) =>
                  setFormData((current) => ({
                    ...current,
                    passportNo: isThaiGuest
                      ? event.target.value.replace(/\D/g, "").slice(0, 13)
                      : uppercasePassportNumberLetters(event.target.value),
                  }))
                }
              />
              {passportNumberError && <p id={`${fieldId}-number-error`} className="formField__error">{isThaiGuest ? "กรุณากรอกเลขประจำตัวประชาชน 13 หลัก" : "กรุณากรอกเลข Passport"}</p>}
            </div>
            {editingGuestId && (
              <div>
                <label>เหตุผลที่แก้ไข</label>
                <textarea
                  className="boxInput"
                  aria-invalid={validationAttempted && !reason.trim()}
                  aria-label="เหตุผลที่แก้ไข"
                  aria-describedby={validationAttempted && !reason.trim() ? `${fieldId}-reason-error` : undefined}
                  value={reason}
                  onChange={(event) => setReason(event.target.value)}
                  placeholder="เช่น อ่านเลข Passport ผิด"
                />
                {validationAttempted && !reason.trim() && <p id={`${fieldId}-reason-error`} className="formField__error">กรุณาระบุเหตุผลที่แก้ไข</p>}
              </div>
            )}
          </div>

          <ModalFooter className="additionalGuestsPassport__modalActions">
            <ActionButton
              text="บันทึก Passport"
              icon="bx-save"
              highlight
              loading={submitting}
              loadingLabel="กำลังบันทึก..."
              onClick={() => void submitPassport()}
            />
          </ModalFooter>
        </ModalSurface>
      </ModalRoot>
      <ModalRoot open={discardOpen} onClose={() => setDiscardOpen(false)} aria-label="ยืนยันออกโดยไม่บันทึก">
        <UnsavedChangesModal onClose={() => setDiscardOpen(false)} onDiscard={() => { setDiscardOpen(false); setFormOpen(false); }} />
      </ModalRoot>
      {confirmation.dialog}
    </div>
  );
};

export default AdditionalGuestsPassport;
