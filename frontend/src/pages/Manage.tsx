import UnassignedCorrectionAudits, { type UnassignedCorrection } from "../features/finance/UnassignedCorrectionAudits";
import CorrectionRequests from "../features/finance/CorrectionRequests";
import "./Manage.css";

import axios from "axios";
import toast from "react-hot-toast";
import ActionButton from "../components/ActionButton";
import PageHeader from "../components/PageHeader";
import {
  SkeletonBox,
  SquircleLoader,
  ZoomiesLoader,
} from "../components/loading/LoadingPrimitives";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router";
import { API_URL } from "../config/api";
import { bookingIdSegment } from "../helpers/bookingPaths.ts";
import { profilePictureUrl } from "../helpers/profilePictureUrl";
import { ModalRoot } from "../components/modal/AppModal";
import type { actionType } from "../types/activitiesTypes";
import CreateNewUser from "../components/CreateNewUser";
import ManageUser from "../components/ManageUser";
import { useAuth } from "../context/AuthContext";
import type { ManagedStaffUser } from "../components/ManageUser";
import { requestUnsavedModalClose } from "../helpers/modalGuards";
import UnsavedChangesModal from "../components/UnsavedChangesModal";
import usePageTitle from "../hooks/useTitle";
import { formatDisplayDateTime } from "../helpers/displayDate";
import type { DateFormatPreference } from "../types/userSettings";
import { PreferredDateInput } from "../components/PreferredDateInput";
import type { LegacyDepositAudit } from "../types/cashShiftTypes";
import { notifyReviewQueueUpdated } from "../helpers/reviewQueue";

type StaffUser = ManagedStaffUser;

const manageSections = [
  { id: "cash", label: "ตรวจสอบเงินสด", icon: "bx-wallet" },
  { id: "reviews", label: "รอตรวจสอบ", icon: "bx-check-shield" },
  { id: "staff", label: "Staff", icon: "bx-group" },
] as const;
type ManageSection = (typeof manageSections)[number]["id"];

type ActivityStats = {
  totalActions: number;
  byStaff: Array<{ staffUsername: string; count: number }>;
  byAction: Array<{ action: actionType; count: number }>;
};

type ReviewTransaction = {
  _id?: string;
  transactionId?: string;
  correctionId?: string;
  reviewEventKind?: "transactionCorrection";
  bookingId?: string;
  saleId?: string;
  sourceType?: "booking" | "standaloneSale";
  guestName?: string;
  staffUsername?: string;
  type: string;
  paymentMethod: string;
  amount: number;
  direction?: "in" | "out" | "neutral";
  createdAt?: string | Date;
  reference?: string;
  reviewFlags?: string[];
  reviewStatus?: "none" | "needs_review" | "reviewed";
  reviewedBy?: string;
  reviewedAt?: string | Date;
  note?: string;
  correctionBeforeAmount?: number;
  correctionAmountDelta?: number;
};

type CashAuditWarning = {
  code: string;
  severity: "warning" | "critical";
  message: string;
};

type CashAuditMovements = {
  operatingCashIn: number;
  operatingCashOut: number;
};

type CashAuditShift = {
  _id: string;
  shiftNumber: number;
  status: "open" | "closed";
  subsequentCorrections?: Array<{ _id?: string; before: { amount: number; paymentMethod: string }; after: { amount: number; paymentMethod: string }; note: string; correctedBy: string; correctedAt: string }>;
  correctionCashDelta?: number;
  adjustedExpectedCash?: number;
  adjustedVariance?: number;
  auditStatus: "operating" | "needs_review" | "complete";
  openingMode: "counted" | "accepted_handoff";
  operatingOpeningCash: number;
  operatingCashIn: number;
  operatingCashOut: number;
  operatingExpectedCash: number;
  operatingActualCash?: number;
  operatingVariance?: number;
  isFinalDayClose?: boolean;
  legacyDeposit?: LegacyDepositAudit;
  note?: string;
  startedAt: string | Date;
  endedAt?: string | Date;
  staff?: { username: string; name?: string; profilePictureUrl?: string };
  reopenCorrections: Array<{
    correctionId: string;
    reopenedAt: string | Date;
    reopenedBy: string;
    reason: string;
    originalLedgerRevision: number;
    resultingLedgerRevision: number;
    originalClose: {
      endedAt: string | Date;
      closedBy: string;
      operatingExpectedCash: number;
      operatingActualCash: number;
      operatingVariance: number;
      note?: string;
    };
  }>;
  warnings: CashAuditWarning[];
  flaggedTransactions: ReviewTransaction[];
  auditResolution?: {
    note: string;
    reviewedBy: string;
    reviewedAt: string | Date;
  };
  handoff?: {
    fromShiftNumber: number;
    mode: "counted" | "accepted_handoff";
    elapsedMinutes: number;
    expectedOperatingOpening: number;
    operatingDifference: number;
    movements: CashAuditMovements;
    mismatch: boolean;
  };
};

type CashShiftAudit = {
  unassignedCorrections?: UnassignedCorrection[];
  businessDate: string;
  threshold: number;
  shifts: CashAuditShift[];
  gaps: Array<{
    from: string | Date;
    to: string | Date;
    movements: CashAuditMovements;
    warning: CashAuditWarning;
  }>;
};

type NewUserForm = {
  username: string;
  name: string;
  password: string;
  admin: boolean;
};

const actionMap = {
  NEW_BOOKING: { icon: "bx-plus", text: "เพิ่ม Booking" },
  EXTEND_BOOKING: { icon: "bx-calendar-plus", text: "Add Nights" },
  REMOVE_BOOKING: { icon: "bx-trash", text: "ลบ Booking" },
  EDIT_BOOKING: { icon: "bx-edit", text: "แก้ไข Booking" },
  CHECK_IN: { icon: "bx-check-circle", text: "Check-In" },
  CORRECT_CHECK_IN: { icon: "bx-undo", text: "แก้ไข Check-In" },
  CORRECT_BOOKING_STATUS: {
    icon: "bx-undo",
    text: "แก้สถานะที่บันทึกผิด",
  },
  CHECK_OUT: { icon: "bx-door-open", text: "Check-Out" },
  CANCEL_BOOKING: { icon: "bx-calendar-x", text: "ยกเลิก Booking" },
  RESOLVE_STAY: { icon: "bx-receipt", text: "เคลียร์การเข้าพัก" },
  MARK_NO_SHOW: { icon: "bx-user-x", text: "บันทึก No-Show" },
  CORRECT_CLOSED_ROOM_AVAILABILITY: {
    icon: "bx-bed",
    text: "แก้ไขการเปิดห้องหลังปิด",
  },
  CREATE_ROOM_BLOCK: { icon: "bx-block", text: "บล็อกห้อง" },
  RELEASE_ROOM_BLOCK: { icon: "bx-check", text: "เปิดห้องให้จอง" },
  RECORD_PRE_ARRIVAL_ROOM_PAYMENT: {
    icon: "bx-wallet",
    text: "รับชำระค่าห้องก่อน Check-In",
  },
  RECORD_REFUND: { icon: "bx-undo", text: "บันทึกการคืนเงิน" },
  RECORD_COMPENSATION: { icon: "bx-gift", text: "บันทึกค่าชดเชย" },
  POST_CLOSE_ADJUSTMENT: {
    icon: "bx-history",
    text: "แก้ไขหลังปิด",
  },
  MANAGE_ROOM_STAYS: { icon: "bx-calendar-cog", text: "แก้ช่วงการเข้าพัก" },
  ADD_TRANSACTION: { icon: "bx-dollar", text: "เพิ่มรายการใช้จ่าย" },
  CORRECT_TRANSACTION: { icon: "bx-edit", text: "แก้ไขรายการ" },
  ADD_STANDALONE_SALE: { icon: "bx-receipt", text: "เพิ่มรายการใช้จ่ายแขกนอก" },
  ADJUST_STANDALONE_SALE: { icon: "bx-edit-alt", text: "ปรับรายการแขกนอก" },
  CREATE_USER: { icon: "bx-user-plus", text: "สร้างผู้ใช้" },
  RESET_USER_PASSWORD: { icon: "bx-key", text: "เปลี่ยนรหัสผ่าน" },
  UPDATE_USER: { icon: "bx-cog", text: "แก้ไขผู้ใช้" },
  UPDATE_USER_SETTINGS: { icon: "bx-cog", text: "แก้ไขการตั้งค่า" },
  DEACTIVATE_USER: { icon: "bx-user-x", text: "ปิดใช้งานผู้ใช้" },
  REACTIVATE_USER: { icon: "bx-user-check", text: "เปิดใช้งานผู้ใช้" },
  LOGIN: { icon: "bx-arrow-in-right-square-half", text: "เข้าสู่ระบบ" },
  LOGOUT: { icon: "bx-arrow-out-right-square-half", text: "ออกจากระบบ" },
  DAILY_CLOSE: { icon: "bx-currency-notes", text: "ปิดยอดเงินสดประจำวัน" },
  REVIEW_TRANSACTION: { icon: "bx-check-shield", text: "อนุมัติรายการ" },
  VIEW_PASSPORT: { icon: "bx-lock-keyhole", text: "ดูข้อมูล Passport" },
  EXPORT_PASSPORT_REPORT: {
    icon: "bx-file",
    text: "ส่งออกรายงาน Passport",
  },
} satisfies Record<actionType, { icon: string; text: string }>;

const transactionTypeLabels: Record<string, string> = {
  roomCharge: "ค่าห้อง",
  deposit: "รับมัดจำ",
  adjustment: "ปรับราคา",
  depositRefund: "คืนมัดจำ",
  cancellationRefund: "คืนเงินยกเลิก",
  roomRefund: "คืนค่าห้อง",
  roomChargeWriteOff: "ปิดยอดค่าห้องที่เหลือ",
  settlementCharge: "Settlement Charge",
  compensation: "ชดเชยลูกค้า",
  depositKept: "เก็บมัดจำเป็นรายได้",
  paymentCorrection: "แก้ไขการชำระเงิน",
  towel: "Towel",
  motorbike: "Motorbike",
  slowBoat: "Slow Boat",
  joinTour: "Join Tour",
  extraBed: "Extra Bed",
  pickACraft: "Pick A Craft",
  trek2D: "Trek 2D",
  setMenu: "Set Menu",
  sleeperBus: "Sleeper Bus",
  onlyWalk: "Only Walk",
  laundry: "Laundry",
  bicycle: "Bicycle",
  car: "Car",
  misc: "Misc",
  rainCoat: "Rain Coat",
  passwordLock: "Password Lock",
  cooking: "Cooking",
  cardSurcharge: "ค่าธรรมเนียมบัตร",
};

const reviewFlagLabels: Record<string, string> = {
  negative_adjustment: "ปรับยอดติดลบ",
  refund: "คืนเงิน",
  large_refund: "คืนเงินสูง",
  large_cash: "เงินสดสูง",
  adjustment: "ปรับราคา",
  repeated_sensitive_type: "รายการซ้ำ",
  transaction_correction: "แก้ไขธุรกรรม",
  correction_payment_method_change: "เปลี่ยนช่องทางชำระ",
  correction_category_change: "เปลี่ยนประเภทรายการ",
  material_amount_correction: "แก้ยอดมูลค่าสูง",
  significant_relative_correction: "แก้ยอดเปลี่ยนแปลงสูง",
  repeated_financial_correction: "แก้ยอดซ้ำ",
};

const emptyNewUserForm: NewUserForm = {
  username: "",
  name: "",
  password: "",
  admin: false,
};

const formatDateTime = (
  date: string | Date,
  dateFormat: DateFormatPreference,
) => formatDisplayDateTime(date, dateFormat);

const formatTime = (date: string | Date) =>
  new Intl.DateTimeFormat("th-TH", {
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).format(new Date(date));

const todayInputValue = () => {
  const date = new Date();
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");

  return `${year}-${month}-${day}`;
};

const formatMoney = (value: number) =>
  value.toLocaleString("th-TH", {
    minimumFractionDigits: value % 1 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  });

const transactionKey = (transaction: ReviewTransaction, index = 0) =>
  transaction._id ||
  `${transaction.bookingId || transaction.saleId || "transaction"}-${transaction.type}-${transaction.amount}-${index}`;

const transactionLabel = (type: string) => transactionTypeLabels[type] || type;

const reviewFlagLabel = (flag: string) => reviewFlagLabels[flag] || flag;

const signedTransactionAmount = (transaction: ReviewTransaction) => {
  if (transaction.direction === "out")
    return -Math.abs(transaction.amount || 0);
  if (transaction.direction === "neutral") return 0;
  return Math.abs(transaction.amount || 0);
};

const hasCashMismatch = (shift: CashAuditShift) =>
  shift.warnings.some((warning) =>
    ["operating_variance", "handoff_mismatch"].includes(
      warning.code,
    ),
  );

const CashCloseAudit = ({
  section,
  audit,
  reviewEvents,
  financeDate,
  onDateChange,
  onApproveTransaction,
  onResolveShift,
  approvingTransactionId,
  loading,
  failed,
  dateFormat,
}: {
  section: ManageSection;
  audit: CashShiftAudit | null;
  reviewEvents: ReviewTransaction[];
  financeDate: string;
  onDateChange: (value: string) => void;
  onApproveTransaction: (transaction: ReviewTransaction) => void;
  onResolveShift: (shiftId: string, note: string) => Promise<void>;
  approvingTransactionId: string | null;
  loading: boolean;
  failed: boolean;
  dateFormat: DateFormatPreference;
}) => {
  const { resolveStaffName } = useAuth();
  const [expandedShiftId, setExpandedShiftId] = useState<string | null>(null);
  const [resolutionNotes, setResolutionNotes] = useState<
    Record<string, string>
  >({});
  const [resolvingShiftId, setResolvingShiftId] = useState<string | null>(null);
  const [invalidResolutionShiftId, setInvalidResolutionShiftId] = useState<string | null>(null);
  const shifts = audit?.shifts || [];
  const closedShiftCount = shifts.filter(
    (shift) => shift.status === "closed",
  ).length;
  const openShiftCount = shifts.length - closedShiftCount;
  const operatingShiftCount = shifts.filter(
    (shift) => shift.auditStatus === "operating",
  ).length;
  const overdueOpenShiftCount = shifts.filter(
    (shift) =>
      shift.status === "open" && shift.auditStatus !== "operating",
  ).length;
  const variance = shifts.reduce(
    (total, shift) =>
      total + Math.abs(shift.operatingVariance || 0),
    0,
  );
  const unresolvedCount =
    (audit?.gaps.length || 0) +
    shifts.filter((shift) => shift.warnings.length && !shift.auditResolution)
      .length;

  const resolveShift = async (shiftId: string) => {
    const note = resolutionNotes[shiftId]?.trim();
    if (!note) {
      setInvalidResolutionShiftId(shiftId);
      toast.error("กรุณาระบุสรุปการตรวจสอบก่อนรับทราบ");
      return;
    }
    setResolvingShiftId(shiftId);
    try {
      await onResolveShift(shiftId, note);
      setResolutionNotes((current) => ({ ...current, [shiftId]: "" }));
      toast.success("บันทึกการรับทราบแล้ว");
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : "บันทึกการรับทราบไม่สำเร็จ",
      );
    } finally {
      setResolvingShiftId(null);
    }
  };

  const cashAudit = (
    <section className="manage__finance manage__workspace" hidden={section !== "cash"}>
      <div className="manage__cashAuditHero">
        <div className="manage__cashAuditHeroIcon">
          <i
            className={openShiftCount ? "bx bx-currency-notes" : "bx bx-check"}
          />
        </div>
        <div className="manage__cashAuditHeroCopy">
          <p>ตรวจสอบเงินสดประจำวัน</p>
          <h2>
            {loading
              ? "กำลังตรวจสอบเงินสด"
              : unresolvedCount
                ? "มีเงินสดที่ต้องตรวจสอบ"
                : operatingShiftCount
                  ? "กะเงินสดกำลังดำเนินงาน"
                  : overdueOpenShiftCount
                    ? "ยังมีเงินสดที่รอปิดยอด"
                    : shifts.length
                      ? "ยอดเงินสดวันนี้เรียบร้อย"
                      : "ยังไม่มีการปิดยอดเงินสด"}
          </h2>
          <span>
            {shifts.length
              ? operatingShiftCount && !unresolvedCount
                ? `กำลังดำเนินงาน ${operatingShiftCount} กะ · ปิดยอดแล้ว ${closedShiftCount} รายการ`
                : `${unresolvedCount} จุดที่ต้องตรวจ · ปิดยอดแล้ว ${closedShiftCount} รายการ`
              : "เลือกวันที่ต้องการตรวจสอบ"}
          </span>
        </div>
        <div className="manage__cashAuditToolbar">
          <strong
            hidden={loading}
            className={
              "manage__cashAuditBadge" +
              (unresolvedCount
                ? " manage__cashAuditBadge--attention"
                : operatingShiftCount
                  ? " manage__cashAuditBadge--operating"
                  : overdueOpenShiftCount
                    ? " manage__cashAuditBadge--open"
                    : shifts.length
                      ? " manage__cashAuditBadge--complete"
                      : "")
            }
          >
            {unresolvedCount
              ? "ต้องตรวจ"
              : operatingShiftCount
                ? "กำลังดำเนินงาน"
                : overdueOpenShiftCount
                  ? "รอปิดยอด"
                  : shifts.length
                    ? "เรียบร้อย"
                    : "ไม่มีข้อมูล"}
          </strong>
          <PreferredDateInput
            className="boxInput manage__dateInput"
            value={financeDate}
            onChange={onDateChange}
          />
        </div>
      </div>

      <div className="manage__auditOverview" aria-hidden={loading} style={loading ? { visibility: "hidden" } : undefined}>
        <div>
          <p>ปิดยอดแล้ว</p>
          <strong>
            {closedShiftCount}/{shifts.length}
          </strong>
        </div>
        <div>
          <p>{operatingShiftCount ? "กะที่กำลังดำเนินงาน" : "กะที่ยังเปิด"}</p>
          <strong
            className={
              overdueOpenShiftCount ? "manage__auditWarningText" : ""
            }
          >
            {openShiftCount}
          </strong>
        </div>
        <div>
          <p>ยอดต่างรวม</p>
          <strong
            className={
              variance > (audit?.threshold || 0)
                ? "manage__auditDangerText"
                : ""
            }
          >
            {formatMoney(variance)} ฿
          </strong>
        </div>
        <div>
          <p>
            {operatingShiftCount && !unresolvedCount
              ? "สถานะปัจจุบัน"
              : "ข้อยกเว้นค้าง"}
          </p>
          <strong
            className={unresolvedCount ? "manage__auditDangerText" : ""}
          >
            {operatingShiftCount && !unresolvedCount
              ? "ดำเนินงานปกติ"
              : unresolvedCount}
          </strong>
        </div>
      </div>

      <div className="manage__cashChain" aria-label="Cash custody chain" aria-busy={loading || undefined}>
        {loading && shifts.length > 0 && (
          <div style={{ display: "flex", justifyContent: "flex-end", marginBottom: "0.5rem" }}>
            <ZoomiesLoader active width="sm" delayMs={120} label="กำลังอัปเดตสายเงินสด..." />
          </div>
        )}
        {loading && shifts.length === 0 ? (
          <div style={{ display: "flex", flexDirection: "column", gap: "0.75rem" }} aria-label="กำลังโหลดสายรับผิดชอบเงินสด">
            {Array.from({ length: 2 }, (_, index) => (
              <div key={index} className="manage__cashChainItem" style={{ padding: "1rem" }}>
                <SkeletonBox width="45%" height="1rem" radius="0.35rem" />
                <SkeletonBox width="75%" height="0.88rem" radius="0.35rem" style={{ marginTop: "0.5rem" }} />
              </div>
            ))}
          </div>
        ) : shifts.length === 0 ? (
          <div className="manage__emptyState">
            <i className="bx bx-wallet" />
            <p>ยังไม่มีกะเงินสดในวันเลือก</p>
          </div>
        ) : (
          shifts.map((shift, index) => (
            <div className="manage__cashChainItem" key={shift._id}>
              {index > 0 && shift.handoff && (
                <div
                  className={
                    "manage__handoff " +
                    (shift.handoff.mismatch ? "manage__handoff--warning" : "")
                  }
                >
                  <div className="manage__handoffLine" />
                  <span>
                    {shift.handoff.mode === "accepted_handoff"
                      ? "ส่งต่อเงินสด"
                      : "นับรับเงินใหม่"}
                  </span>
                </div>
              )}
              <article
                className={
                  "manage__cashShiftCard " +
                  (shift.warnings.length ? "manage__cashShiftCard--alert" : "")
                }
              >
                <div className="manage__cashShiftBody">
                <div className="manage__cashShiftHeader">
                  <div>
                    <strong>
                      {shift.staff?.name ||
                        resolveStaffName(shift.staff?.username)}
                    </strong>
                    <small>
                      {shift.endedAt
                        ? `เริ่ม ${formatTime(shift.startedAt)} · ปิด ${formatTime(shift.endedAt)}`
                        : `เริ่ม ${formatTime(shift.startedAt)} · ยังไม่ปิดยอด`}
                    </small>
                  </div>
                  <div className="manage__cashShiftStatusGroup">
                    {hasCashMismatch(shift) && (
                      <span
                        className="manage__cashMismatchIcon"
                        title="ยอดเงินสดไม่ตรง"
                      >
                        <i className="bx bx-alert-triangle" />
                      </span>
                    )}
                    <span
                      className={
                        "manage__shiftStatus manage__shiftStatus--" +
                        shift.auditStatus
                      }
                    >
                      {shift.auditStatus === "operating"
                        ? "กำลังดำเนินงาน"
                        : shift.status === "closed"
                          ? "ปิดยอดแล้ว"
                          : "ยังไม่ปิดยอด"}
                    </span>
                    {shift.isFinalDayClose && (
                      <span className="manage__shiftStatus manage__shiftStatus--final">
                        ปิดวันแล้ว
                      </span>
                    )}
                  </div>
                </div>
                <div className="manage__cashMath">
                  <div className="manage__cashMathTile manage__cashMathTile--operating">
                    <div className="manage__cashMathTileHeader">
                      <i className="bx bx-wallet" />
                      <span>เงินสดทั่วไป</span>
                    </div>
                    <strong>
                      {formatMoney(
                        shift.operatingActualCash ??
                          shift.operatingExpectedCash,
                      )}{" "}
                      ฿
                    </strong>
                    <small>
                      คาดไว้ {formatMoney(shift.operatingExpectedCash)} · ต่าง{" "}
                      {formatMoney(shift.operatingVariance || 0)}
                    </small>
                  </div>
                </div>
                {shift.warnings.length > 0 && (
                  <div className="manage__auditBadges">
                    {shift.warnings.map((warning) => (
                      <span
                        key={warning.code}
                        className={
                          warning.severity === "critical"
                            ? "manage__auditBadge--critical"
                            : ""
                        }
                      >
                        {warning.message}
                      </span>
                    ))}
                  </div>
                )}
                {expandedShiftId === shift._id && (
                  <div className="manage__auditDetails">
                    <div className="manage__auditEquations">
                      <p>
                        เงินสดทั่วไป: {formatMoney(shift.operatingOpeningCash)} +{" "}
                        {formatMoney(shift.operatingCashIn)} −{" "}
                        {formatMoney(shift.operatingCashOut)} ={" "}
                        {formatMoney(shift.operatingExpectedCash)} ฿
                      </p>
                    </div>
                    {shift.handoff && (
                      <p className="manage__auditHandoffDetail">
                        ยอดเงินสดทั่วไปที่รับจากคนก่อน:{" "}
                        {formatMoney(shift.handoff.expectedOperatingOpening)} ฿
                      </p>
                    )}
                    {Boolean(shift.subsequentCorrections?.length) && <div className="manage__auditEquations"><p>ผลต่างหลังแก้ไข {formatMoney(shift.correctionCashDelta || 0)} ฿</p><p>ยอดคาดไว้ที่ปรับแล้ว {formatMoney(shift.adjustedExpectedCash || 0)} ฿ · ยอดต่าง {formatMoney(shift.adjustedVariance || 0)} ฿</p><p>ยอดนับและยอดส่งมอบเดิมไม่เปลี่ยน</p>{shift.subsequentCorrections?.map((c) => <p key={c._id}>{c.before.amount} {c.before.paymentMethod} → {c.after.amount} {c.after.paymentMethod} · {c.note} · {resolveStaffName(c.correctedBy)}</p>)}</div>}
                    {shift.reopenCorrections.map((correction) => (
                      <div
                        className="manage__reopenCorrection"
                        key={correction.correctionId}
                      >
                        <strong>
                          ปิดยอดเดิม {formatTime(correction.originalClose.endedAt)}
                          {" · "}เปิดกะอีกครั้ง {formatTime(correction.reopenedAt)}
                        </strong>
                        <p>
                          ผู้ปิดเดิม {resolveStaffName(correction.originalClose.closedBy)}
                          {" · "}ผู้เปิดใหม่ {resolveStaffName(correction.reopenedBy)}
                        </p>
                        <p>
                          คาดไว้ {formatMoney(correction.originalClose.operatingExpectedCash)} ฿
                          {" · "}นับได้ {formatMoney(correction.originalClose.operatingActualCash)} ฿
                          {" · "}ต่าง {formatMoney(correction.originalClose.operatingVariance)} ฿
                        </p>
                        <p>เหตุผล: {correction.reason}</p>
                      </div>
                    ))}
                    {shift.note && (
                      <p className="manage__auditNote">
                        หมายเหตุ: {shift.note}
                      </p>
                    )}
                    {shift.legacyDeposit && (
                      <div className="manage__depositPreparationAudit">
                        <strong>ข้อมูลกองมัดจำเดิม (อ่านอย่างเดียว)</strong>
                        <p>
                          เริ่ม {formatMoney(shift.legacyDeposit.openingCash || 0)} ฿ ·
                          เข้า {formatMoney(shift.legacyDeposit.cashIn || 0)} ฿ ·
                          ออก {formatMoney(shift.legacyDeposit.cashOut || 0)} ฿ ·
                          คาดไว้ {formatMoney(shift.legacyDeposit.expectedCash || 0)} ฿ ·
                          นับได้ {formatMoney(shift.legacyDeposit.actualCash || 0)} ฿
                        </p>
                      </div>
                    )}
                    {shift.flaggedTransactions.length > 0 && (
                      <div className="manage__auditFlaggedTransactions">
                        <strong>รายการที่ต้องตรวจสอบ</strong>
                        {shift.flaggedTransactions.map(
                          (transaction, transactionIndex) => (
                            <p
                              key={transactionKey(
                                transaction,
                                transactionIndex,
                              )}
                            >
                              {transaction.sourceType === "standaloneSale" && (
                                <span className="manage__nonGuestBadge">แขกนอก</span>
                              )}
                              {transaction.guestName ||
                                transaction.saleId ||
                                transaction.bookingId ||
                                "-"}{" "}
                              · {transactionLabel(transaction.type)} ·{" "}
                              {formatMoney(
                                signedTransactionAmount(transaction),
                              )}{" "}
                              ฿
                            </p>
                          ),
                        )}
                      </div>
                    )}
                    {shift.auditResolution ? (
                      <p className="manage__auditResolved">
                        รับทราบโดย{" "}
                        {resolveStaffName(shift.auditResolution.reviewedBy)}:{" "}
                        {shift.auditResolution.note}
                      </p>
                    ) : shift.warnings.length > 0 ? (
                      <div className="manage__auditResolve">
                        <textarea
                          aria-invalid={invalidResolutionShiftId === shift._id && !resolutionNotes[shift._id]?.trim()}
                          aria-describedby={invalidResolutionShiftId === shift._id && !resolutionNotes[shift._id]?.trim() ? `audit-note-error-${shift._id}` : undefined}
                          value={resolutionNotes[shift._id] || ""}
                          onChange={(event) =>
                            setResolutionNotes((current) => ({
                              ...current,
                              [shift._id]: event.target.value,
                            }))
                          }
                          placeholder="สรุปสิ่งที่ตรวจพบและการดำเนินการ"
                        />
                        {invalidResolutionShiftId === shift._id && !resolutionNotes[shift._id]?.trim() && <p id={`audit-note-error-${shift._id}`} className="formField__error">กรุณาระบุสรุปการตรวจสอบ</p>}
                        <button
                          type="button"
                          disabled={resolvingShiftId === shift._id}
                          onClick={() => void resolveShift(shift._id)}
                        >
                          รับทราบข้อยกเว้น
                        </button>
                      </div>
                    ) : null}
                  </div>
                )}
                </div>
                <button
                  type="button"
                  className="manage__auditDetailsButton"
                  aria-expanded={expandedShiftId === shift._id}
                  onClick={() =>
                    setExpandedShiftId(
                      expandedShiftId === shift._id ? null : shift._id,
                    )
                  }
                >
                  <span className="manage__auditDetailsLabel manage__auditDetailsLabel--desktop">
                    {expandedShiftId === shift._id
                      ? "ซ่อนรายละเอียด"
                      : "เปิดรายละเอียด"}
                  </span>
                  <span className="manage__auditDetailsLabel manage__auditDetailsLabel--mobile">
                    {expandedShiftId === shift._id
                      ? "ซ่อนรายละเอียด"
                      : shift.warnings.length > 0 && !shift.auditResolution
                        ? "ตรวจสอบและใส่หมายเหตุ"
                        : "เปิดรายละเอียด"}
                  </span>
                  <i
                    className={
                      expandedShiftId === shift._id
                        ? "bx bx-chevron-up"
                        : "bx bx-chevron-down"
                    }
                  />
                </button>
              </article>
            </div>
          ))
        )}
      </div>

      {audit?.gaps.length ? (
        <div className="manage__cashGaps">
          {audit.gaps.map((gap, index) => (
            <p key={`${gap.from}-${index}`}>
              <i className="bx bx-alert-circle" /> {gap.warning.message} ·
              ระหว่าง {formatTime(gap.from)} – {formatTime(gap.to)}
            </p>
          ))}
        </div>
      ) : null}

      <UnassignedCorrectionAudits items={audit?.unassignedCorrections || []} />
    </section>
  );

  return (
    <>
      {!failed && cashAudit}
      <section
        className="manage__financePanel manage__reviewQueues manage__workspace"
        aria-label="คิวอนุมัติ"
        hidden={section !== "reviews"}
      >
        {section === "reviews" && <CorrectionRequests />}
        {!failed && <section className="manage__reviewQueueSection manage__datedReviewQueue" aria-labelledby="manage-transaction-review-title">
          <div className="manage__financePanelHeader">
            <div>
              <h3 id="manage-transaction-review-title">รายการรอตรวจสอบ</h3>
              {!loading && <p className="manage__correctionMeta">{reviewEvents.length} รายการในวันที่เลือก</p>}
            </div>
            <PreferredDateInput
              className="boxInput manage__dateInput"
              value={financeDate}
              onChange={onDateChange}
              aria-label="วันที่ของรายการรอตรวจสอบ"
            />
          </div>
          <div className="manage__reviewList" aria-busy={loading || undefined}>
            {loading && reviewEvents.length > 0 && (
              <div style={{ display: "flex", justifyContent: "flex-end", marginBottom: "0.5rem" }}>
                <ZoomiesLoader active width="sm" delayMs={120} label="กำลังอัปเดตรายการตรวจสอบ..." />
              </div>
            )}
            {loading && reviewEvents.length === 0 ? (
              <div style={{ display: "flex", flexDirection: "column", gap: "0.75rem" }} aria-label="กำลังโหลดรายการตรวจสอบ">
                {Array.from({ length: 3 }, (_, index) => (
                  <div key={index} className="manage__reviewItem" style={{ padding: "1rem" }}>
                    <div style={{ display: "flex", flexDirection: "column", gap: "0.45rem", flex: 1 }}>
                      <SkeletonBox width="42%" height="1rem" radius="0.35rem" />
                      <SkeletonBox width="68%" height="0.85rem" radius="0.35rem" />
                    </div>
                  </div>
                ))}
              </div>
            ) : reviewEvents.length === 0 ? (
              <div className="manage__emptyState manage__correctionEmpty">
                <i className="bx bx-check-shield" />
                <p>ไม่มีรายการที่ต้องตรวจ</p>
              </div>
            ) : (
              reviewEvents.map((transaction, index) => (
                <div
                  className="manage__reviewItem"
                  key={transactionKey(transaction, index)}
                >
                  <div className="manage__reviewMain">
                    <div className="manage__reviewTitleRow">
                      <strong>
                        {transaction.sourceType === "standaloneSale" && (
                          <span className="manage__nonGuestBadge">แขกนอก</span>
                        )}
                        {transaction.guestName || transaction.bookingId || "-"}
                      </strong>
                      <span
                        className={
                          "manage__reviewAmount" +
                          (signedTransactionAmount(transaction) < 0
                            ? " manage__reviewAmount--out"
                            : "")
                        }
                      >
                        {formatMoney(signedTransactionAmount(transaction))} ฿
                      </span>
                    </div>
                    <p>
                      {transactionLabel(transaction.type)} ·{" "}
                      {transaction.paymentMethod} ·{" "}
                      {transaction.staffUsername
                        ? resolveStaffName(transaction.staffUsername)
                        : "-"}
                    </p>
                    <div className="manage__reviewMeta">
                      {transaction.bookingId && (
                        <span>{transaction.bookingId}</span>
                      )}
                      {transaction.saleId && <span>{transaction.saleId}</span>}
                      {transaction.createdAt && (
                        <span>
                          {formatDateTime(transaction.createdAt, dateFormat)}
                        </span>
                      )}
                      {transaction.reference && (
                        <span>Ref: {transaction.reference}</span>
                      )}
                      {transaction.reviewEventKind ===
                        "transactionCorrection" &&
                        transaction.correctionBeforeAmount !== undefined && (
                          <span>
                            เดิม {formatMoney(transaction.correctionBeforeAmount)}
                            ฿ → ใหม่ {formatMoney(transaction.amount)} ฿
                          </span>
                        )}
                    </div>
                    {(transaction.reviewFlags || []).length > 0 && (
                      <div className="manage__reviewFlags">
                        {transaction.reviewFlags?.map((flag) => (
                          <span key={flag}>{reviewFlagLabel(flag)}</span>
                        ))}
                      </div>
                    )}
                    {transaction.note && (
                      <p className="manage__reviewNote">{transaction.note}</p>
                    )}
                  </div>
                  <div className="manage__reviewActions">
                    <button
                      type="button"
                      aria-label="อนุมัติรายการ"
                      disabled={
                        !transaction._id ||
                        (!transaction.bookingId && !transaction.saleId) ||
                        approvingTransactionId === transaction._id
                      }
                      className="manage__approveAction"
                      onClick={() => onApproveTransaction(transaction)}
                    >
                      {approvingTransactionId === transaction._id ? (
                        <SquircleLoader size="sm" tone="brand" label="กำลังอนุมัติ" />
                      ) : (
                        <i className="bx bx-check" aria-hidden="true" />
                      )}
                      <span className="manage__approveActionLabel">
                        {approvingTransactionId === transaction._id
                          ? "กำลังอนุมัติ"
                          : "อนุมัติรายการ"}
                      </span>
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </section>}
      </section>
    </>
  );
};

const Manage = () => {
  usePageTitle("HostelFlow · จัดการระบบ");
  const [searchParams] = useSearchParams();
  const section =
    manageSections.find(({ id }) => id === searchParams.get("section"))?.id ??
    "cash";
  const { user: currentUser, resolveStaffName } = useAuth();
  const dateFormat = currentUser?.settings.dateFormat || "dd/MM/yyyy";
  const [users, setUsers] = useState<StaffUser[]>([]);
  const [stats, setStats] = useState<ActivityStats | null>(null);
  const [financeDate, setFinanceDate] = useState(todayInputValue());
  const visit = useMemo(() => ({ section, financeDate }), [section, financeDate]);
  const [result, setResult] = useState<{
    visit: typeof visit;
    updated: Date | null;
  } | null>(null);
  const [createNewUserIsOpen, setCreateNewUserIsOpen] = useState(false);
  const [createNewUserIsDirty, setCreateNewUserIsDirty] = useState(false);
  const [pendingUnsavedClose, setPendingUnsavedClose] = useState<
    (() => void) | null
  >(null);
  const [creatingUser, setCreatingUser] = useState(false);

  const [newUserForm, setNewUserForm] = useState<NewUserForm>(emptyNewUserForm);
  const [managedUser, setManagedUser] = useState<StaffUser | null>(null);
  const [savingUserId, setSavingUserId] = useState<string | null>(null);
  const [resettingPasswordUserId, setResettingPasswordUserId] = useState<
    string | null
  >(null);
  const [cashShiftAudit, setCashShiftAudit] = useState<CashShiftAudit | null>(
    null,
  );
  const [auditDate, setAuditDate] = useState("");
  const [reviewsDate, setReviewsDate] = useState("");
  const [reviewEvents, setReviewEvents] = useState<ReviewTransaction[]>([]);
  const [approvingTransactionId, setApprovingTransactionId] = useState<
    string | null
  >(null);

  // A return to the same date is a new visit, even while another load is pending.
  const current = result?.visit === visit ? result : null;
  const loading = !current;
  const ready = !!current?.updated;
  const activeLoad = useRef<AbortController | null>(null);
  const fetchManageData = useCallback(async (manual = false) => {
    activeLoad.current?.abort();
    setResult(null);
    const controller = new AbortController();
    activeLoad.current = controller;
    const options = { signal: controller.signal, withCredentials: true };
    try {
      if (section === "staff") {
        const [accounts, summary] = await Promise.all([
          axios.get(API_URL + "/auth/users", options),
          axios.get<ActivityStats>(API_URL + "/activities/admin/stats", options),
        ]);
        controller.signal.throwIfAborted();
        setUsers(accounts.data.users);
        setStats(summary.data);
      } else {
        const path = section === "cash" ? "cash-shift-audit" : "review-events";
        const { data } = await axios.get(API_URL + "/finance/" + path, {
          ...options,
          params: { date: financeDate },
        });
        controller.signal.throwIfAborted();
        if (section === "cash") {
          setCashShiftAudit(data);
          setAuditDate(financeDate);
        } else {
          setReviewEvents(data.transactions);
          setReviewsDate(financeDate);
        }
      }
      setResult({ visit, updated: new Date() });
    } catch (error) {
      if (!controller.signal.aborted) setResult({ visit, updated: null });
      // Only a manual refresh has a header toast waiting for this outcome.
      if (manual) throw controller.signal.aborted ? new axios.CanceledError() : error;
    }
  }, [section, financeDate, visit]);

  const currentRefresh = useRef<{ section: ManageSection; load: typeof fetchManageData } | null>(null);
  useEffect(() => {
    const request = { section, load: fetchManageData };
    currentRefresh.current = request;
    queueMicrotask(() => {
      if (currentRefresh.current === request) void request.load();
    });
    return () => {
      currentRefresh.current = null;
      activeLoad.current?.abort();
    };
  }, [fetchManageData, section]);

  // Hidden sections always reload on entry. Never couple a committed write
  // to a subsequent read or to a different section's request.
  const refreshAfterWrite = () => {
    const current = currentRefresh.current;
    if (current?.section === section) void current.load();
  };

  const mostActiveStaff = stats?.byStaff[0];
  const mostCommonAction = stats?.byAction[0];

  const statCards = useMemo(
    () => [
      { label: "จำนวน Action เดือนนี้", value: stats?.totalActions || 0 },
      { label: "จำนวน Staff", value: users.length },
      {
        label: "Staff ที่ใช้งานมากสุด",
        value: mostActiveStaff?.staffUsername
          ? resolveStaffName(mostActiveStaff.staffUsername)
          : "-",
      },
      {
        label: "Action ที่พบบ่อยสุด",
        value: mostCommonAction
          ? actionMap[mostCommonAction.action]?.text || "กิจกรรม"
          : "-",
      },
    ],
    [
      mostActiveStaff,
      mostCommonAction,
      resolveStaffName,
      stats?.totalActions,
      users.length,
    ],
  );

  const updateNewUserForm = (
    field: keyof NewUserForm,
    value: string | boolean,
  ) => {
    setNewUserForm((prev) => ({ ...prev, [field]: value }));
  };

  const createUserHandler = async () => {
    if (!newUserForm.username || !newUserForm.name || !newUserForm.password) {
      throw new Error("กรุณากรอกข้อมูลผู้ใช้ให้ครบ");
    }

    setCreatingUser(true);
    try {
      const { data } = await axios.post<{ user: StaffUser }>(
        `${API_URL}/auth/admin/createUser`,
        newUserForm,
        { withCredentials: true },
      );
      setUsers((previous) =>
        [
          ...previous.filter(({ userId }) => userId !== data.user.userId),
          data.user,
        ].sort((a, b) => a.username.localeCompare(b.username)),
      );
      setNewUserForm(emptyNewUserForm);

      refreshAfterWrite();
    } finally {
      setCreatingUser(false);
    }
  };

  const updateUserHandler = async (
    user: StaffUser,
    updates: Partial<Pick<StaffUser, "name" | "admin" | "active">>,
  ) => {
    if (!verifiedAccount) throw new Error("กรุณาเปิดบัญชีอีกครั้ง");
    setSavingUserId(user.userId);
    try {
      const response = await axios.patch(
        `${API_URL}/auth/users/${user.userId}`,
        { ...updates, expected: { name: user.name, active: user.active, admin: user.admin } },
        { withCredentials: true },
      );
      refreshAfterWrite();
      setManagedUser(response.data.user);
    } catch (error) {
      if (axios.isAxiosError(error) && error.response?.status === 409) {
        setManagedUser(null);
        refreshAfterWrite();
      }
      throw error;
    } finally {
      setSavingUserId(null);
    }
  };

  const resetPasswordHandler = async (user: StaffUser, password: string) => {
    if (!verifiedAccount) throw new Error("กรุณาเปิดบัญชีอีกครั้ง");
    setResettingPasswordUserId(user.userId);
    try {
      await axios.patch(
        `${API_URL}/auth/users/${user.userId}/password`,
        { password },
        { withCredentials: true },
      );
      refreshAfterWrite();
    } finally {
      setResettingPasswordUserId(null);
    }
  };

  const approveTransactionHandler = async (transaction: ReviewTransaction) => {
    if ((!transaction.bookingId && !transaction.saleId) || !transaction._id) {
      toast.error("ไม่พบข้อมูลรายการที่ต้องอนุมัติ");
      return;
    }

    setApprovingTransactionId(transaction._id);

    try {
      const approvalPath = transaction.sourceType === "standaloneSale"
        ? `standaloneSale/${transaction.saleId}/${transaction._id}`
        : `${bookingIdSegment(transaction.bookingId)}/${transaction.transactionId || transaction._id}`;
      const correctionQuery = transaction.correctionId
        ? `?correctionId=${encodeURIComponent(transaction.correctionId)}`
        : "";
      await axios.patch(
        `${API_URL}/finance/review-events/${approvalPath}/approve${correctionQuery}`,
        {},
        { withCredentials: true },
      );
      setReviewEvents((prev) =>
        prev.filter((event) => event._id !== transaction._id),
      );
      refreshAfterWrite();
      notifyReviewQueueUpdated();
      toast.success("อนุมัติรายการสำเร็จ");
    } catch (err) {
      console.error(err);
      toast.error("ไม่สามารถอนุมัติรายการได้");
    } finally {
      setApprovingTransactionId(null);
    }
  };

  const resolveCashShiftAuditHandler = async (
    shiftId: string,
    note: string,
  ) => {
    try {
      await axios.patch(
        `${API_URL}/finance/cash-shifts/${shiftId}/audit-resolution`,
        { note },
        { withCredentials: true },
      );
      refreshAfterWrite();
      notifyReviewQueueUpdated();
    } catch (err) {
      if (axios.isAxiosError(err)) {
        throw new Error(
          err.response?.data?.message || "บันทึกการรับทราบไม่สำเร็จ",
        );
      }
      throw err;
    }
  };

  const verifiedAccount = ready && section === "staff" && users.some((account) =>
    account.userId === managedUser?.userId && account.name === managedUser.name &&
    account.admin === managedUser.admin && account.active === managedUser.active
  );

  const manageApi = {
    actionMap,
    createUserHandler,
    creatingUser,
    fetchManageData,
    formatDateTime,
    loading,
    newUserForm,
    resetPasswordHandler,
    statCards,
    stats,
    updateNewUserForm,
    users,
  };

  void manageApi;

  return (
    <main className="manage">
      <ModalRoot
        open={!!managedUser}
        onClose={() => setManagedUser(null)}
      >
        <>
          {managedUser && (
            <ManageUser
              user={managedUser}
              currentUserId={currentUser?.userId}
              onClose={() => setManagedUser(null)}
              onSave={(updates) => updateUserHandler(managedUser, updates)}
              onResetPassword={(password) =>
                resetPasswordHandler(managedUser, password)
              }
              verified={verifiedAccount}
              saving={savingUserId === managedUser.userId}
              resettingPassword={resettingPasswordUserId === managedUser.userId}
            />
          )}
        </>
      </ModalRoot>
      <ModalRoot
        open={createNewUserIsOpen}
        onClose={() =>
          requestUnsavedModalClose(
            createNewUserIsDirty,
            () => setCreateNewUserIsOpen(false),
            () =>
              setPendingUnsavedClose(() => () => setCreateNewUserIsOpen(false)),
          )
        }
      >
        <CreateNewUser
          form={newUserForm}
          onChange={updateNewUserForm}
          onClose={() => setCreateNewUserIsOpen(false)}
          onSubmit={createUserHandler}
          submitting={creatingUser}
          onDirtyChange={setCreateNewUserIsDirty}
        />
      </ModalRoot>
      <ModalRoot
        open={!!pendingUnsavedClose}
        onClose={() => setPendingUnsavedClose(null)}
      >
        <UnsavedChangesModal
          onClose={() => setPendingUnsavedClose(null)}
          onDiscard={() => {
            pendingUnsavedClose?.();
            setPendingUnsavedClose(null);
          }}
        />
      </ModalRoot>

      <PageHeader
        title="จัดการระบบ"
        onRefresh={async () => {
          notifyReviewQueueUpdated();
          await fetchManageData(true);
        }}
        lastUpdated={current?.updated ?? null}
      />

      <nav className="manage__navigation" aria-label="ส่วนจัดการระบบ">
        {manageSections.map(({ id, label, icon }) => {
          const nextParams = new URLSearchParams(searchParams);
          nextParams.set("section", id);
          return (
            <Link
              key={id}
              to={{ search: nextParams.toString() }}
              aria-current={section === id ? "page" : undefined}
              preventScrollReset
            >
              <i className={`bx ${icon}`} aria-hidden="true" />
              {label}
            </Link>
          );
        })}
      </nav>

      {current && !ready && (
        <div role="alert" className="manage__financePanelHeader">
          <p>โหลดข้อมูลไม่สำเร็จ</p>
          {section !== "staff" && (
            <PreferredDateInput value={financeDate} onChange={setFinanceDate} />
          )}
          <ActionButton text="ลองอีกครั้ง" icon="bx-refresh" onClick={() => void fetchManageData()} />
        </div>
      )}
      <CashCloseAudit
        section={section}
        failed={!loading && !ready}
        audit={ready && auditDate === financeDate ? cashShiftAudit : null}
        reviewEvents={ready && reviewsDate === financeDate ? reviewEvents : []}
        financeDate={financeDate}
        onDateChange={setFinanceDate}
        onApproveTransaction={approveTransactionHandler}
        onResolveShift={resolveCashShiftAuditHandler}
        approvingTransactionId={approvingTransactionId}
        loading={loading}
        dateFormat={dateFormat}
      />

      <div className="manage__staffWorkspace manage__workspace" hidden={section !== "staff"}>
        {loading && <SquircleLoader size="md" label="กำลังโหลดข้อมูลพนักงาน" />}
        {ready && <section className="manage__overview">
          {statCards.map((card) => (
            <div className="manage__overviewCard" key={card.label}>
              <p>{card.label}</p>
              <strong>{card.value}</strong>
            </div>
          ))}
        </section>}

        <section className="manage__staffSection">
          <div className="manage__sectionHeader">
            <div>
              <i className="bx bx-group" />
              <div>
                <h2>Staff</h2>
                <p>จัดการบัญชีและดูประวัติการทำงาน</p>
              </div>
            </div>
            <ActionButton
              text="สร้างบัญชีผู้ใช้ใหม่"
              icon="bx-user-plus"
              onClick={() => setCreateNewUserIsOpen(true)}
            />
          </div>
          <div className="manage__users">
            {ready && users.map((staffUser) => (
              <button
                type="button"
                className={
                  "manage__user" +
                  (!staffUser.active ? " manage__user--inactive" : "")
                }
                key={staffUser.userId}
                onClick={() => setManagedUser(staffUser)}
                aria-label={`ดูข้อมูลและประวัติของ ${staffUser.name}`}
              >
                <img src={profilePictureUrl(staffUser.profilePictureUrl)} alt="" />
                <div className="manage__userInfo">
                  <div>
                    <h3>
                      <span className="manage__userName">{staffUser.name}</span>
                      {staffUser.admin && (
                        <span className="manageUser__chip manageUser__chip--admin">
                          Admin
                        </span>
                      )}
                      {!staffUser.active && (
                        <span className="manageUser__chip manageUser__chip--inactive">
                          Inactive
                        </span>
                      )}
                    </h3>
                    <p>@{staffUser.username}</p>
                  </div>
                </div>
              </button>
            ))}
          </div>
        </section>
      </div>
    </main>
  );
};

export default Manage;
