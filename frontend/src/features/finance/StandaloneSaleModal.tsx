import { ModalSurface, ModalHeading, ModalFooter } from "../../components/modal/AppModal";
import PaymentMethodChip from "../../components/PaymentMethodChip";
import axios from "axios";
import { useId, useState } from "react";
import Select from "../../components/MotionSelect";
import { type SingleValue } from "react-select";
import toast from "react-hot-toast";
import ActionButton from "../../components/ActionButton";
import CashShiftNudge from "../../components/CashShiftNudge";
import { API_URL } from "../../config/api";
import { customStyles, type OptionType } from "../../helpers/selectStyling";
import {
  addTransactionPaymentMethodOptions,
  standaloneTransactionTypeOptions,
  transactionPresets,
} from "../../helpers/transactionFormOptions";
import type { PaymentMethod, TransactionType } from "../../types/bookingTypes";
import "../bookings/AddTransaction.css";
import "./StandaloneSaleModal.css";

type SaleFormData = {
  type: TransactionType | "";
  amount: string;
  paymentMethod: PaymentMethod | "";
  customerName: string;
  reference: string;
  note: string;
};

const emptyForm: SaleFormData = {
  type: "",
  amount: "",
  paymentMethod: "",
  customerName: "",
  reference: "",
  note: "",
};

const formatCurrency = (value: number) =>
  value.toLocaleString("th-TH", {
    minimumFractionDigits: value % 1 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  });

const formatTransactionTypeLabel = ({
  label,
  color,
}: {
  label: string;
  color?: string;
}) => (
  <div className="standaloneSale__selectOption">
    <span style={{ backgroundColor: color || "#ddd" }} />
    {label}
  </div>
);

const paymentMethodOption = (value: PaymentMethod): OptionType | null =>
  addTransactionPaymentMethodOptions.find((option) => option.value === value) ||
  null;

const StandaloneSaleModal = ({
  onClose,
  onSaved,
}: {
  onClose: () => void;
  onSaved: () => void;
}) => {
  const [submitting, setSubmitting] = useState(false);
  const [showOptionalDetails, setShowOptionalDetails] = useState(false);
  const [formData, setFormData] = useState<SaleFormData>(emptyForm);
  const [validationAttempted, setValidationAttempted] = useState(false);
  const fieldId = useId();

  const updateForm = (field: keyof SaleFormData, value: string) => {
    if (submitting) return;
    setFormData((current) => ({ ...current, [field]: value }));
  };

  const selectTransactionType = (value: string) => {
    if (submitting) return;
    const type = value as TransactionType | "";
    const preset = type ? transactionPresets[type] : undefined;
    setFormData((current) => ({
      ...current,
      type,
      ...(preset
        ? {
            amount: String(preset.amount),
            paymentMethod: preset.paymentMethod || "",
          }
        : {}),
    }));
  };

  const createSale = async () => {
    setValidationAttempted(true);
    const amount = Number(formData.amount);
    if (
      !formData.type ||
      !formData.paymentMethod ||
      !Number.isFinite(amount) ||
      amount <= 0
    ) {
      throw new Error("กรุณากรอกประเภทรายการ ยอดเงิน และช่องทางชำระเงิน");
    }
    setSubmitting(true);
    try {
      await axios.post(
        `${API_URL}/finance/standalone-sales`,
        {
          customerName: formData.customerName.trim() || undefined,
          reference: formData.reference.trim() || undefined,
          transaction: {
            type: formData.type,
            amount,
            paymentMethod: formData.paymentMethod,
            note: formData.note.trim() || undefined,
          },
        },
        {
          withCredentials: true,
          headers: { "Idempotency-Key": crypto.randomUUID() },
        },
      );
      setFormData(emptyForm);
      setShowOptionalDetails(false);
      onSaved();
      onClose();
    } finally {
      setSubmitting(false);
    }
  };

  const numericAmount = Number(formData.amount);
  const typeError = validationAttempted && !formData.type;
  const amountError = validationAttempted && (!Number.isFinite(numericAmount) || numericAmount <= 0);
  const paymentError = validationAttempted && !formData.paymentMethod;
  const validAmount =
    Number.isFinite(numericAmount) && numericAmount > 0 ? numericAmount : 0;
  const hasCashMovement = formData.paymentMethod === "Cash" && validAmount > 0;
  const cardSurcharge =
    formData.paymentMethod === "Card"
      ? Number((validAmount * 0.03).toFixed(2))
      : 0;
  const totalGuestPays = validAmount + cardSurcharge;

  return (
    <ModalSurface as="section" spacing="relaxed" onClose={onClose} className="standaloneSale">
      <div className="addTransaction__header standaloneSale__header">
        <div>
          <ModalHeading>เพิ่มรายการใช้จ่ายแขกนอก</ModalHeading>
          {/* <p className="addTransaction__description">
            บันทึกรายการโดยไม่สร้าง Booking หรือใช้ห้องพัก
          </p> */}
        </div>
        {/* <span className="nonGuestBadge">แขกนอก</span> */}
      </div>

      <div className="addTransaction__form standaloneSale__form">
        {hasCashMovement && <CashShiftNudge />}

        <div>
          <label className="appModal__fieldLabel" htmlFor={`${fieldId}-type`}>ประเภทรายการ</label>
          <Select<OptionType>
            inputId={`${fieldId}-type`}
            className={typeError ? "formField--error" : undefined}
            aria-invalid={typeError}
            aria-errormessage={typeError ? `${fieldId}-type-error` : undefined}
            styles={customStyles<OptionType>()}
            classNamePrefix="rs"
            options={standaloneTransactionTypeOptions}
            placeholder="เลือกประเภทรายการ"
            formatOptionLabel={formatTransactionTypeLabel}
            menuPortalTarget={document.body}
            menuPosition="fixed"
            value={
              standaloneTransactionTypeOptions.find(
                (option) => option.value === formData.type,
              ) || null
            }
            onChange={(option: SingleValue<OptionType>) =>
              selectTransactionType(option?.value || "")
            }
          />
          {typeError && <p id={`${fieldId}-type-error`} className="formField__error">กรุณาเลือกประเภทรายการ</p>}
        </div>

        <div>
          <label className="appModal__fieldLabel" htmlFor={`${fieldId}-amount`}>จำนวนเงิน (฿)</label>
          <input
            id={`${fieldId}-amount`}
            className={`boxInput${amountError ? " boxInput--error" : ""}`}
            aria-invalid={amountError}
            aria-describedby={amountError ? `${fieldId}-amount-error` : undefined}
            type="number"
            min="0"
            value={formData.amount}
            placeholder="เช่น 500"
            onChange={(event) => updateForm("amount", event.target.value)}
          />
          {amountError && <p id={`${fieldId}-amount-error`} className="formField__error">จำนวนเงินต้องมากกว่า 0</p>}
        </div>

        <div>
          <label className="appModal__fieldLabel" htmlFor={`${fieldId}-payment`}>จ่ายผ่าน</label>
          <Select<OptionType>
            inputId={`${fieldId}-payment`}
            className={paymentError ? "formField--error" : undefined}
            aria-invalid={paymentError}
            aria-errormessage={paymentError ? `${fieldId}-payment-error` : undefined}
            styles={customStyles<OptionType>()}
            classNamePrefix="rs"
            options={addTransactionPaymentMethodOptions}
            placeholder="เลือกช่องทางการชำระเงิน"
            menuPortalTarget={document.body}
            menuPosition="fixed"
            value={
              formData.paymentMethod
                ? paymentMethodOption(formData.paymentMethod)
                : null
            }
            onChange={(option: SingleValue<OptionType>) =>
              updateForm("paymentMethod", option?.value || "")
            }
          />
          {paymentError && <p id={`${fieldId}-payment-error`} className="formField__error">กรุณาเลือกช่องทางการชำระเงิน</p>}
        </div>

        <div>
          <label className="appModal__fieldLabel" htmlFor={`${fieldId}-note`}>
            หมายเหตุรายการ
            <span className="addTransaction__optionalLabel">(ไม่บังคับ)</span>
          </label>
          <input
            id={`${fieldId}-note`}
            className="boxInput"
            value={formData.note}
            maxLength={500}
            onChange={(event) => updateForm("note", event.target.value)}
            placeholder="รายละเอียดเพิ่มเติมของรายการ"
          />
        </div>

        {showOptionalDetails && (
          <div className="standaloneSale__optionalFields">
            <div>
              <label className="appModal__fieldLabel" htmlFor={`${fieldId}-customer`}>
                ชื่อลูกค้า
                <span className="addTransaction__optionalLabel">(ไม่บังคับ)</span>
              </label>
              <input
                id={`${fieldId}-customer`}
                className="boxInput"
                value={formData.customerName}
                onChange={(event) =>
                  updateForm("customerName", event.target.value)
                }
                placeholder="เช่น John หรือปล่อยว่างเป็นลูกค้าทั่วไป"
              />
            </div>
            {/* <div>
                  <p className="appModal__fieldLabel">เลขอ้างอิง (ไม่บังคับ)</p>
                  <input
                    className="boxInput"
                    value={formData.reference}
                    onChange={(event) =>
                      updateForm("reference", event.target.value)
                    }
                    placeholder="เลขทัวร์ ตั๋ว หรือใบเสร็จ"
                  />
                </div> */}
          </div>
        )}

        {cardSurcharge > 0 && (
          <div className="addTransaction__cardPreview">
            <div className="addTransaction__cardPreviewList">
              <div className="addTransaction__cardPreviewRow">
                <p>ยอดรายการ</p>
                <p>{formatCurrency(validAmount)} บาท</p>
              </div>
              <div className="addTransaction__cardPreviewRow">
                <p>
                  ค่าธรรมเนียมบัตร 3%
                  <PaymentMethodChip method="Card" />
                </p>
                <p>{formatCurrency(cardSurcharge)} บาท</p>
              </div>
            </div>
            <div className="addTransaction__cardPreviewTotal">
              <div className="addTransaction__cardPreviewBreakdown">
                <div className="addTransaction__cardPreviewTotalRow">
                  <p>ยอดที่ต้องเก็บจากลูกค้า</p>
                  <p className="addTransaction__cardPreviewTotalText">
                    {formatCurrency(totalGuestPays)} บาท
                  </p>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>

      <ModalFooter className="addTransaction__actions standaloneSale__actions">
        <ActionButton
          text={showOptionalDetails ? "ซ่อนข้อมูลแขกนอก" : "เพิ่มข้อมูลแขกนอก"}
          icon={showOptionalDetails ? "bx-chevron-up" : "bx-user-plus"}
          className={
            showOptionalDetails ? "standaloneSale__detailsAction--active" : ""
          }
          onClick={() => setShowOptionalDetails((current) => !current)}
        />
        <ActionButton
          text="บันทึกรายการ"
          icon="bx-save"
          highlight
          loading={submitting}
          loadingLabel="กำลังบันทึกรายการ..."
          onClick={() =>
            toast.promise(createSale(), {
              loading: "กำลังบันทึกรายการ...",
              success: "บันทึกรายการแขกนอกแล้ว",
              error: (error) =>
                axios.isAxiosError(error)
                  ? error.response?.data?.message || "บันทึกไม่สำเร็จ"
                  : error.message,
            })
          }
        />
      </ModalFooter>
    </ModalSurface>
  );
};

export default StandaloneSaleModal;
