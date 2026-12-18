import { offerDashboardCount } from "../helpers/reviewQueue";
import axios from "axios";
import { ModalRoot } from "../components/modal/AppModal";
import { useLocation, useNavigate } from "react-router";
import toast from "react-hot-toast";
import { useCallback, useEffect, useRef, useState } from "react";

import ActionButton from "../components/ActionButton";
import AddBooking from "../features/bookings/AddBooking";
import UnsavedChangesModal from "../components/UnsavedChangesModal";
import PageHeader from "../components/PageHeader";
import StatCard from "../features/dashboard/StatCard";
import { useAuth } from "../context/AuthContext";
import {
  formatBookingsDates,
  roomChargeOutstandingAmount,
} from "../helpers/bookingHelpers";
import { platformMap } from "../helpers/maps";
import { API_URL } from "../config/api";
import { profilePictureUrl } from "../helpers/profilePictureUrl";
import { requestUnsavedModalClose } from "../helpers/modalGuards";
import { formatRoomStayRooms } from "../helpers/roomStayHelpers";
import usePageTitle from "../hooks/useTitle";
import { formatDisplayDate as formatPreferredDate } from "../helpers/displayDate";

import type {
  booking,
  TransactionType,
} from "../types/bookingTypes";
import type { CashPositionData } from "../types/cashShiftTypes";
import type { DateFormatPreference } from "../types/userSettings";

import "./Home.css";
import "../features/bookings/CheckIn.css";
import "./Main.css";
import FinancialBreakdown from "../features/finance/FinancialBreakdown";
import {
  SkeletonBox,
  ZoomiesLoader,
} from "../components/loading/LoadingPrimitives";
import { invalidateOperationalCaches } from "../helpers/queryCache";
import StandaloneSaleModal from "../features/finance/StandaloneSaleModal";
import { DepositReturnReminderModal } from "../features/finance/DepositReturnReminderModal";
import { ReopenFinalCashShiftModal } from "../features/finance/ReopenFinalCashShiftModal";

const getFetchErrorMessage = (err: unknown) => {
  if (axios.isAxiosError(err) && err.response?.data?.message) {
    return err.response.data.message;
  }

  return "เกิดข้อผิดพลาดในการโหลดข้อมูล";
};

const formatDashboardHeaderDate = (date: Date) =>
  new Intl.DateTimeFormat("en-GB", {
    day: "2-digit",
    month: "long",
    timeZone: "Asia/Bangkok",
    weekday: "long",
    year: "numeric",
  }).format(date);

const startOfDate = (date: Date) =>
  new Date(date.getFullYear(), date.getMonth(), date.getDate());

const daysBetweenDates = (from: Date, to: Date) =>
  Math.max(
    0,
    Math.floor(
      (startOfDate(to).getTime() - startOfDate(from).getTime()) /
        (1000 * 60 * 60 * 24),
    ),
  );

type TodayRevenueStats = {
  todayRevenue: number;
  todayArrivalRevenue: number;
  todayExtrasRevenue: number;
  todayReductions: number;
  todayCollectedRevenue: number;
  todayServiceHighlights: Array<{
    type: TransactionType;
    count: number;
    total: number;
  }>;
};

const serviceHighlightMeta: Partial<
  Record<TransactionType, { label: string; icon: string; color: string }>
> = {
  roomCharge: { label: "Extension", icon: "bx-bed", color: "#51d1dc" },
  depositKept: {
    label: "มัดจำที่แขกยอมเสีย",
    icon: "bx-wallet",
    color: "#eab308",
  },
  joinTour: { label: "Join Tour", icon: "bx-map", color: "#22c55e" },
  motorbike: { label: "Motorbike", icon: "bx-cycling", color: "#f97316" },
  slowBoat: { label: "Slow Boat", icon: "bx-water", color: "#14b8a6" },
  sleeperBus: { label: "Sleeper Bus", icon: "bx-bus", color: "#6366f1" },
  towel: { label: "Towel", icon: "bx-bath", color: "#0ea5e9" },
  extraBed: { label: "Extra Bed", icon: "bx-bed", color: "#ec4899" },
  pickACraft: { label: "Pick A Craft", icon: "bx-palette", color: "#f59e0b" },
  trek2D: { label: "Trek 2D", icon: "bx-map-alt", color: "#16a34a" },
  setMenu: { label: "Set Menu", icon: "bx-food-menu", color: "#84cc16" },
  onlyWalk: { label: "Only Walk", icon: "bx-walk", color: "#14b8a6" },
  laundry: { label: "Laundry", icon: "bx-washer", color: "#3b82f6" },
  bicycle: { label: "Bicycle", icon: "bx-cycling", color: "#eab308" },
  car: { label: "Car", icon: "bx-car", color: "#64748b" },
  misc: { label: "Misc", icon: "bx-dots-horizontal-rounded", color: "#64748b" },
  rainCoat: { label: "Rain Coat", icon: "bx-cloud-rain", color: "#0ea5e9" },
  passwordLock: { label: "Password Lock", icon: "bx-lock", color: "#8b5cf6" },
  cooking: { label: "Cooking", icon: "bx-food-menu", color: "#f97316" },
};

const formatServiceType = (type: TransactionType) => {
  const words = type.replace(/([a-z])([A-Z])/g, "$1 $2");
  return words.charAt(0).toUpperCase() + words.slice(1);
};

const priorityTodayServiceTypes: TransactionType[] = [
  "roomCharge",
  "joinTour",
  "motorbike",
  "slowBoat",
  "sleeperBus",
];

const dashboardHelpText = {
  todayCollectedRevenue:
    "เงินที่รับแล้วสำหรับการจองที่เช็คอินวันนี้เท่านั้น ไม่ว่าจะรับชำระวันไหน",
  todayRevenue:
    "มูลค่าการเข้าพักทั้งหมดของผู้ที่เช็คอินวันนี้ รวมบริการเสริมที่ขายวันนี้ หลังหักรายการคืนเงินและรายการลดวันนี้",
  unpaid: "ยอดจองที่ยังไม่ได้รับเงินจากลูกค้า",
  checkedInBeds:
    "จำนวนเตียงที่เช็คอินอยู่ตอนนี้ โดยห้องส่วนตัวจะนับเต็มความจุของห้อง",
};

type ReviewBooking = booking & {
  reviewLabel: string;
  reviewType: "checkIn" | "checkOut";
};

const getReviewDate = (booking: ReviewBooking) =>
  booking.reviewType === "checkIn" ? booking.checkIn : booking.checkOut;

const getReviewDateLabel = (booking: ReviewBooking) =>
  booking.reviewType === "checkIn" ? "ควรเช็คอิน" : "ควรเช็คเอาท์";

const getReviewOverdueLabel = (booking: ReviewBooking) => {
  const daysOverdue = daysBetweenDates(getReviewDate(booking), new Date());

  return daysOverdue > 0 ? `${daysOverdue} วัน` : "วันนี้";
};

type NeedsReviewResponse = {
  lateCheckIns: booking[];
  lateCheckOuts: booking[];
};

const formatMoney = (value: number) =>
  value.toLocaleString("th-TH", {
    minimumFractionDigits: value % 1 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  });

const TodayList = ({
  title,
  icon,
  bookings,
  emptyText,
  onBookingClick,
  isBookingsThatNeedReview,
  dateFormat,
  loading = false,
}: {
  title: string;
  icon: string;
  bookings: Array<booking | ReviewBooking>;
  emptyText: string;
  onBookingClick: (booking: booking) => void;
  isBookingsThatNeedReview?: boolean;
  dateFormat: DateFormatPreference;
  loading?: boolean;
}) => {
  const visibleBookings = bookings.slice(0, 6);
  const hiddenBookingCount = Math.max(
    0,
    bookings.length - visibleBookings.length,
  );

  return (
    <section
      className={`main__todaySection${
        isBookingsThatNeedReview ? " main__todaySection--review" : ""
      }`}
      aria-busy={loading || undefined}
    >
      <div className="main__sectionHeader">
        <div>
          <i className={`bx ${icon}`} />
          <h2>{title}</h2>
        </div>
        {loading ? (
          <SkeletonBox width="1.75rem" height="1.25rem" radius="999px" />
        ) : (
          <span>{bookings.length}</span>
        )}
      </div>

      <div className="main__bookingList">
        {loading ? (
          <div className="main__bookingSkeletonList" aria-label={`กำลังโหลด${title}`}>
            {Array.from({ length: 3 }, (_, index) => (
              <div key={index} className="main__bookingSkeletonRow">
                <div className="main__bookingSkeletonPrimary">
                  <SkeletonBox width={`${58 - index * 8}%`} height="1rem" radius="0.35rem" />
                  <SkeletonBox width="36%" height="0.82rem" radius="0.35rem" />
                </div>
                <div className="main__bookingSkeletonMeta">
                  <SkeletonBox width="5.5rem" height="0.85rem" radius="0.35rem" />
                  <SkeletonBox width="4rem" height="0.8rem" radius="0.35rem" />
                </div>
              </div>
            ))}
          </div>
        ) : bookings.length === 0 ? (
          <div className="main__emptyState">
            <i className="bx bx-check-circle" />
            <p>{emptyText}</p>
          </div>
        ) : (
          <>
            {visibleBookings.map((booking) => {
              const roomNames = booking.roomStays
                .map(formatRoomStayRooms)
                .join(", ");
              const platform = platformMap[booking.platformId];
              const isReviewBooking =
                isBookingsThatNeedReview && "reviewType" in booking;

              return (
                <button
                  className={`main__bookingItem${
                    isReviewBooking ? " main__bookingItem--review" : ""
                  }${
                    isReviewBooking
                      ? ` main__bookingItem--review-${booking.reviewType}`
                      : ""
                  }`}
                  key={booking.bookingId}
                  type="button"
                  onClick={() => onBookingClick(booking)}
                >
                  <div className="main__bookingPrimary">
                    <h3>{booking.name}</h3>
                    <p>{roomNames || "ยังไม่มีห้อง"}</p>
                  </div>
                  <div className="main__bookingMeta">
                    {isReviewBooking ? (
                      <>
                        <strong className="main__bookingReviewReason">
                          {booking.reviewLabel}
                        </strong>
                        <span className="main__bookingMetaLine">
                          {getReviewDateLabel(booking)}{" "}
                          {formatPreferredDate(
                            getReviewDate(booking),
                            dateFormat,
                            { includeYear: false },
                          )}
                          {" · "}
                          <strong className="main__bookingReviewAge">
                            {getReviewOverdueLabel(booking)}
                          </strong>
                        </span>
                      </>
                    ) : (
                      <>
                        <span className="main__bookingMetaLine">
                          {formatPreferredDate(booking.checkIn, dateFormat, {
                            includeYear: false,
                          })}{" "}
                          -{" "}
                          {formatPreferredDate(booking.checkOut, dateFormat, {
                            includeYear: false,
                          })}
                        </span>
                        <span
                          className="main__bookingMetaLine"
                          style={{ color: platform?.color }}
                        >
                          {platform?.label || booking.platformId}
                        </span>
                      </>
                    )}
                    <div className="main__bookingReviewTags">
                      {"reviewLabel" in booking && !isReviewBooking && (
                        <strong className="main__bookingReviewTag">
                          {booking.reviewLabel}
                        </strong>
                      )}
                    </div>
                  </div>
                </button>
              );
            })}
            {hiddenBookingCount > 0 && (
              <div className="main__bookingOverflow">
                +{hiddenBookingCount} รายการเพิ่มเติม
              </div>
            )}
          </>
        )}
      </div>
    </section>
  );
};

const Main = () => {
  usePageTitle("HostelFlow · Home");
  const { user, resolveStaffName } = useAuth();
  const currentUsername = user?.username;
  const dateFormat = user?.settings.dateFormat || "dd/MM/yyyy";
  const navigate = useNavigate();
  const location = useLocation();
  const [arrivals, setArrivals] = useState<booking[]>([]);
  const [departures, setDepartures] = useState<booking[]>([]);
  const [bookingsThatNeedReview, setBookingsThatNeedReview] = useState<
    ReviewBooking[]
  >([]);
  const [occupancy, setOccupancy] = useState(0);
  const [loading, setLoading] = useState(true);
  const [todayRevenueLoading, setTodayRevenueLoading] = useState(false);
  const [todayRevenueStats, setTodayRevenueStats] =
    useState<TodayRevenueStats | null>(null);
  const [cashCloseLoading, setCashCloseLoading] = useState(false);
  const [cashCloseSaving, setCashCloseSaving] = useState(false);
  const [cashValidationAttempted, setCashValidationAttempted] = useState(false);
  const [cashPosition, setCashPosition] = useState<CashPositionData | null>(
    null,
  );
  const [operatingOpeningCash, setOperatingOpeningCash] = useState("0");
  const [operatingActualCash, setOperatingActualCash] = useState("");
  const [recountHandoff, setRecountHandoff] = useState(false);
  const [cashCloseExpanded, setCashCloseExpanded] = useState(false);
  const [closeNote, setCloseNote] = useState("");
  const [addBookingIsOpen, setAddBookingIsOpen] = useState(false);
  const [standaloneSaleIsOpen, setStandaloneSaleIsOpen] = useState(false);
  const [depositReminderIsOpen, setDepositReminderIsOpen] = useState(false);
  const [reopenFinalShiftIsOpen, setReopenFinalShiftIsOpen] = useState(false);
  const [addBookingIsDirty, setAddBookingIsDirty] = useState(false);
  const [financialBreakdownOpen, setFinancialBreakdownOpen] = useState(false);
  const [financialBreakdownType, setFinancialBreakdownType] =
    useState<TransactionType | null>(null);
  const [pendingUnsavedClose, setPendingUnsavedClose] = useState<
    (() => void) | null
  >(null);
  const [lastUpdated, setLastUpdated] = useState<Date | null>(null);
  const [headerNow, setHeaderNow] = useState(() => new Date());
  const opsRequestIdRef = useRef(0);
  const todayRevenueRequestIdRef = useRef(0);
  const cashCloseRequestIdRef = useRef(0);

  const fullFormattedDate = formatDashboardHeaderDate(headerNow);

  useEffect(() => {
    const interval = window.setInterval(() => setHeaderNow(new Date()), 60_000);
    return () => window.clearInterval(interval);
  }, []);

  const fetchDailyOps = useCallback(async () => {
    const requestId = ++opsRequestIdRef.current;
    setLoading(true);
    try {
      const reviewList = axios.get<NeedsReviewResponse>(
        API_URL + "/bookings/getNeedsReviewBookings",
        { withCredentials: true },
      );
      if (user?.userId) offerDashboardCount(user.userId, reviewList);
      const [
        arrivalsResponse,
        departuresResponse,
        bookingsThatNeedReviewResponse,
      ] = await Promise.all([
        axios.get(`${API_URL}/bookings/getTodayBookings/arrivals`, {
          withCredentials: true,
        }),
        axios.get(`${API_URL}/bookings/getTodayBookings/departures`, {
          params: { occupancy: "omit" },
          withCredentials: true,
        }),
        reviewList,
      ]);

      if (requestId !== opsRequestIdRef.current) return;

      setArrivals(formatBookingsDates(arrivalsResponse.data.bookings));
      setDepartures(formatBookingsDates(departuresResponse.data.bookings));
      setBookingsThatNeedReview(
        [
          ...formatBookingsDates(
            bookingsThatNeedReviewResponse.data.lateCheckIns,
          ).map((booking) => ({
            ...booking,
            reviewLabel: "ยังไม่ได้เช็คอิน",
            reviewType: "checkIn" as const,
          })),
          ...formatBookingsDates(
            bookingsThatNeedReviewResponse.data.lateCheckOuts,
          ).map((booking) => ({
            ...booking,
            reviewLabel: "ยังไม่ได้เช็คเอาท์",
            reviewType: "checkOut" as const,
          })),
        ].sort(
          (firstBooking, secondBooking) =>
            getReviewDate(firstBooking).getTime() -
            getReviewDate(secondBooking).getTime(),
        ),
      );
      setOccupancy(arrivalsResponse.data.occupancy);
      setLastUpdated(new Date());
    } finally {
      if (requestId === opsRequestIdRef.current) {
        setLoading(false);
      }
    }
  }, [user?.userId]);

  const fetchTodayRevenue = useCallback(async () => {
    const requestId = ++todayRevenueRequestIdRef.current;
    setTodayRevenueLoading(true);
    try {
      const response = await axios.get<TodayRevenueStats>(
        `${API_URL}/finance/today-revenue-summary`,
        { withCredentials: true },
      );
      if (requestId !== todayRevenueRequestIdRef.current) return;
      setTodayRevenueStats(response.data);
    } catch (err) {
      if (requestId !== todayRevenueRequestIdRef.current) return;
      toast.error(getFetchErrorMessage(err));
    } finally {
      if (requestId === todayRevenueRequestIdRef.current) {
        setTodayRevenueLoading(false);
      }
    }
  }, []);

  const fetchCashClose = useCallback(async () => {
    const requestId = ++cashCloseRequestIdRef.current;
    setCashCloseLoading(true);
    try {
      const positionResponse = await axios.get(
        `${API_URL}/finance/cash-position`,
        {
          withCredentials: true,
        },
      );

      if (requestId !== cashCloseRequestIdRef.current) return;
      const nextPosition = positionResponse.data as CashPositionData;
      setCashPosition(nextPosition);
      setOperatingOpeningCash(String(nextPosition.handoff.operatingCash || 0));
      setOperatingActualCash("");
      setCloseNote("");
      setRecountHandoff(false);
      const previousShiftBelongsToCurrentStaff =
        nextPosition.previousShift?.staffUsername === currentUsername;
      setCashCloseExpanded(
        !nextPosition.previousShift ||
          Boolean(nextPosition.activeShift) ||
          !previousShiftBelongsToCurrentStaff,
      );
    } catch (err) {
      if (requestId !== cashCloseRequestIdRef.current) return;
      toast.error(getFetchErrorMessage(err));
    } finally {
      if (requestId === cashCloseRequestIdRef.current) {
        setCashCloseLoading(false);
      }
    }
  }, [currentUsername]);

  const refreshDashboard = useCallback(async () => {
    invalidateOperationalCaches();
    await Promise.all([
      fetchDailyOps(),
      fetchTodayRevenue(),
      fetchCashClose(),
    ]);
  }, [fetchCashClose, fetchDailyOps, fetchTodayRevenue]);

  useEffect(() => {
    fetchDailyOps().catch((err) => toast.error(getFetchErrorMessage(err)));
  }, [fetchDailyOps]);

  useEffect(() => {
    fetchTodayRevenue();
  }, [fetchTodayRevenue]);

  useEffect(() => {
    fetchCashClose();
  }, [fetchCashClose]);

  useEffect(() => {
    if (location.hash !== "#cash-close") return;

    const timeoutId = window.setTimeout(() => {
      document
        .getElementById("cash-close")
        ?.scrollIntoView({ behavior: "smooth", block: "start" });
    }, 0);

    return () => window.clearTimeout(timeoutId);
  }, [location.hash]);

  const activeCashShift = cashPosition?.activeShift || null;
  const previousCashShift = cashPosition?.previousShift || null;
  const cashShiftIsOpen = Boolean(activeCashShift);
  const cashDayIsFinalized = Boolean(previousCashShift?.isFinalDayClose);
  const finalCloseRecovery = cashPosition?.finalCloseRecovery || null;
  const canCloseActiveShift = Boolean(
    activeCashShift &&
    (user?.admin || activeCashShift.staffUsername === currentUsername),
  );
  const hasPreviousCashShift = Boolean(previousCashShift);
  const previousShiftBelongsToCurrentStaff =
    previousCashShift?.staffUsername === currentUsername;
  const cashCloseIsComplete =
    !activeCashShift &&
    hasPreviousCashShift &&
    previousShiftBelongsToCurrentStaff;
  const cashCloseIsCollapsed = cashCloseIsComplete && !cashCloseExpanded;
  const operatingExpectedCash = activeCashShift?.operatingExpectedCash || 0;
  const operatingVariance =
    operatingActualCash === ""
      ? 0
      : Number(operatingActualCash || 0) - operatingExpectedCash;
  const ordinaryCloseVarianceNeedsNote = Boolean(
    cashPosition && Math.abs(operatingVariance) > cashPosition.threshold,
  );
  const finalDayCloseCashIsInvalid =
    operatingActualCash === "" ||
    !Number.isFinite(Number(operatingActualCash)) ||
    Number(operatingActualCash) < 0;
  const openingVarianceNeedsNote = Boolean(
    cashPosition &&
    Math.abs(
      Number(operatingOpeningCash || 0) - cashPosition.handoff.operatingCash,
    ) > cashPosition.threshold,
  );
  const activeShiftStaffName =
    activeCashShift?.staff?.name ||
    resolveStaffName(activeCashShift?.staffUsername);
  const previousShiftStaffName =
    previousCashShift?.staff?.name ||
    resolveStaffName(previousCashShift?.staffUsername);
  const cashShiftTitle = activeCashShift
    ? `กะของ ${activeShiftStaffName} เปิดอยู่`
    : cashDayIsFinalized
      ? "ปิดยอดวันนี้แล้ว"
      : hasPreviousCashShift
        ? `รับต่อจาก ${previousShiftStaffName || "กะก่อนหน้า"}`
        : "เริ่มกะแรกของวันนี้";
  const cashShiftSubtitle = activeCashShift
    ? ""
    : cashDayIsFinalized
      ? finalCloseRecovery?.eligible
        ? "หากมีเงินสดเข้าหลังปิดยอด ให้เปิดกะเดิมอีกครั้งแล้วปิดยอดใหม่"
        : finalCloseRecovery?.denialReason?.message ||
          "ไม่สามารถเปิดกะเพิ่มในวันที่ปิดยอดสุดท้ายแล้ว"
      : hasPreviousCashShift
        ? "รับยอดปิดกะก่อนหน้า หรือเลือกนับใหม่ถ้าเงินไม่ตรง"
        : "นับเงินสดทั่วไปก่อนเริ่มรับผิดชอบกะ";
  const cashShiftActionTitle = activeCashShift
    ? "ปิดกะ"
    : cashDayIsFinalized
      ? finalCloseRecovery?.eligible
        ? "เปิดกะอีกครั้ง"
        : "ปิดยอดวันนี้แล้ว"
      : hasPreviousCashShift && !recountHandoff
        ? "รับส่งเงิน"
        : "นับเงินเริ่มกะ";

  const startCashShift = async (
    openingMode: "counted" | "accepted_handoff",
  ) => {
    setCashValidationAttempted(true);
    if (
      openingMode === "counted" &&
      openingVarianceNeedsNote &&
      !closeNote.trim()
    ) {
      throw new Error("กรุณาระบุหมายเหตุเมื่อยอดรับส่งเงินไม่ตรงกัน");
    }
    setCashCloseSaving(true);
    try {
      await axios.post(
        `${API_URL}/finance/cash-shifts/start`,
        {
          openingMode,
          operatingOpeningCash: Number(operatingOpeningCash || 0),
          note: closeNote.trim(),
        },
        { withCredentials: true },
      );
      await fetchCashClose();
      setCashValidationAttempted(false);
    } finally {
      setCashCloseSaving(false);
    }
  };

  const closeCashShift = async (
    closeDay = false,
    depositReminder?: { calculationToken: string },
  ) => {
    setCashValidationAttempted(true);
    if (!activeCashShift) {
      throw new Error("ยังไม่มีกะเงินสดที่เปิดอยู่");
    }
    if (!canCloseActiveShift) {
      throw new Error("เฉพาะผู้รับผิดชอบกะหรือผู้ดูแลระบบเท่านั้นที่ปิดกะได้");
    }
    if (operatingActualCash === "") {
      throw new Error("กรุณากรอกยอดเงินสดที่นับได้");
    }

    if (
      cashPosition &&
      Math.abs(operatingVariance) > cashPosition.threshold &&
      !closeNote.trim()
    ) {
      throw new Error("กรุณาระบุหมายเหตุเมื่อยอดเงินสดไม่ตรงกัน");
    }

    setCashCloseSaving(true);
    try {
      await axios.post(
        `${API_URL}/finance/cash-shifts/${activeCashShift._id}/close`,
        {
          operatingActualCash: Number(operatingActualCash || 0),
          closeDay,
          note: closeNote.trim(),
          ...(closeDay && depositReminder
            ? {
                depositReminderToken: depositReminder.calculationToken,
              }
            : {}),
        },
        { withCredentials: true },
      );
      await fetchCashClose();
    } finally {
      setCashCloseSaving(false);
    }
  };

  const reopenFinalCashShift = async (input: {
    reason: string;
    expectedLedgerRevision: number;
    idempotencyKey: string;
  }) => {
    if (!finalCloseRecovery) throw new Error("ไม่พบยอดปิดที่เปิดใหม่ได้");
    setCashCloseSaving(true);
    try {
      await axios.post(
        `${API_URL}/finance/cash-shifts/${finalCloseRecovery.shiftId}/reopen-final`,
        {
          reason: input.reason,
          expectedLedgerRevision: input.expectedLedgerRevision,
        },
        {
          withCredentials: true,
          headers: { "Idempotency-Key": input.idempotencyKey },
        },
      );
      await fetchCashClose();
      toast.success("เปิดกะอีกครั้งแล้ว");
    } catch (err) {
      if (axios.isAxiosError(err)) {
        throw new Error(
          err.response?.data?.message || "ไม่สามารถเปิดกะอีกครั้งได้",
        );
      }
      throw err;
    } finally {
      setCashCloseSaving(false);
    }
  };

  const unpaidArrivals = arrivals.filter(
    (booking) => roomChargeOutstandingAmount(booking) > 0,
  ).length;
  const statCards = [
    {
      label: "เช็คอินวันนี้",
      value: arrivals.length,
    },
    {
      label: "เช็คเอาท์วันนี้",
      value: departures.length,
    },
    {
      label: "เตียงที่เช็คอินอยู่ตอนนี้",
      value: occupancy,
      helperText: dashboardHelpText.checkedInBeds,
    },
    {
      label: "ค้างชำระ",
      value: unpaidArrivals,
      helperText: dashboardHelpText.unpaid,
    },
    // {
    //   label: "มัดจำที่ต้องคืน (฿)",
    //   value: depositToReturn,
    // },
    {
      label: "ต้องตรวจสอบ",
      value: bookingsThatNeedReview.length,
      valueColor: "var(--red)",
    },
  ];
  const todayServiceHighlights = [
    ...(todayRevenueStats?.todayServiceHighlights || []),
  ]
    .filter((service) => service.count > 0)
    .sort((first, second) => {
      const firstPriority = priorityTodayServiceTypes.indexOf(first.type);
      const secondPriority = priorityTodayServiceTypes.indexOf(second.type);
      const normalizedFirstPriority =
        firstPriority === -1 ? Number.MAX_SAFE_INTEGER : firstPriority;
      const normalizedSecondPriority =
        secondPriority === -1 ? Number.MAX_SAFE_INTEGER : secondPriority;

      return (
        normalizedFirstPriority - normalizedSecondPriority ||
        second.total - first.total
      );
    })
    .slice(0, 6);

  const appendToBookings = (
    _created: booking,
    options?: { keepOpen?: boolean },
  ) => {
    if (!options?.keepOpen) setAddBookingIsOpen(false);
    refreshDashboard().catch((err) => toast.error(getFetchErrorMessage(err)));
  };

  const openBookingInMaster = (booking: booking) => {
    navigate(`/master?bookingId=${encodeURIComponent(booking.bookingId)}`);
  };

  const openArrivalBooking = (booking: booking) => {
    navigate(`/arrivals?bookingId=${encodeURIComponent(booking.bookingId)}`);
  };

  const openDepartureBooking = (booking: booking) => {
    navigate(`/departures?bookingId=${encodeURIComponent(booking.bookingId)}`);
  };

  return (
    <main className="home main">
      <ModalRoot
        open={depositReminderIsOpen}
        onClose={() => setDepositReminderIsOpen(false)}
      >
        {cashPosition ? (
          <DepositReturnReminderModal
            businessDate={cashPosition.businessDate}
            closingCashAmount={Number(operatingActualCash)}
            dateFormat={dateFormat}
            onClose={() => setDepositReminderIsOpen(false)}
            onConfirm={(calculationToken) =>
              closeCashShift(true, { calculationToken })
            }
          />
        ) : (
          <div />
        )}
      </ModalRoot>
      <ModalRoot
        open={reopenFinalShiftIsOpen}
        onClose={() => setReopenFinalShiftIsOpen(false)}
      >
        {finalCloseRecovery ? (
          <ReopenFinalCashShiftModal
            recovery={finalCloseRecovery}
            onClose={() => setReopenFinalShiftIsOpen(false)}
            onConfirm={reopenFinalCashShift}
          />
        ) : (
          <div />
        )}
      </ModalRoot>
      <ModalRoot
        open={addBookingIsOpen}
        onClose={() =>
          requestUnsavedModalClose(
            addBookingIsDirty,
            () => setAddBookingIsOpen(false),
            () =>
              setPendingUnsavedClose(() => () => setAddBookingIsOpen(false)),
          )
        }
      >
        <AddBooking
          appendToBookings={appendToBookings}
          onClose={() => setAddBookingIsOpen(false)}
          onDirtyChange={setAddBookingIsDirty}
        />
      </ModalRoot>
      <ModalRoot
        open={standaloneSaleIsOpen}
        onClose={() => setStandaloneSaleIsOpen(false)}
      >
        <StandaloneSaleModal
          onClose={() => setStandaloneSaleIsOpen(false)}
          onSaved={() => {
            void refreshDashboard();
          }}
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
      <ModalRoot
        open={financialBreakdownOpen}
        onClose={() => {
          setFinancialBreakdownOpen(false);
          setFinancialBreakdownType(null);
        }}
      >
        <FinancialBreakdown
          key={`today-${financialBreakdownType || "all"}`}
          mode="today"
          initialType={financialBreakdownType}
          onClose={() => {
            setFinancialBreakdownOpen(false);
            setFinancialBreakdownType(null);
          }}
        />
      </ModalRoot>
      <PageHeader
        title={fullFormattedDate}
        lastUpdated={lastUpdated}
        onRefresh={refreshDashboard}
      />

      <section className="main__actions">
        <ActionButton
          text="เพิ่มการจองใหม่"
          icon="bx-plus"
          onClick={() => setAddBookingIsOpen(true)}
          highlight
        />
        <ActionButton
          text="เพิ่มรายการใช้จ่ายแขกนอก"
          icon="bx-dollar"
          onClick={() => setStandaloneSaleIsOpen(true)}
          // highlight
        />
      </section>

      <section className="main__statsGrid">
        {statCards.map((stat) => (
          <div className="main__statCard" key={stat.label}>
            <StatCard
              label={stat.label}
              value={stat.value}
              loading={loading && !lastUpdated}
              helperText={stat.helperText}
              valueColor={stat.valueColor}
            />
          </div>
        ))}
      </section>

      <section className="main__todayFinanceSection" aria-label="ภาพรวมวันนี้">
        <section
          className="main__adminPanel main__todayRevenue"
          onClick={() => {
            setFinancialBreakdownType(null);
            setFinancialBreakdownOpen(true);
          }}
          onKeyDown={(event) => {
            if (event.target !== event.currentTarget) return;
            if (event.key !== "Enter" && event.key !== " ") return;
            event.preventDefault();
            setFinancialBreakdownType(null);
            setFinancialBreakdownOpen(true);
          }}
          role="button"
          tabIndex={0}
          aria-label="ดูรายละเอียดรายได้วันนี้"
          aria-busy={todayRevenueLoading || undefined}
        >
          <div className="main__todayRevenueHeader">
            <div className="main__panelHeadingGroup">
              <h2 title={dashboardHelpText.todayRevenue}>รายได้วันนี้</h2>
              <ZoomiesLoader
                active={todayRevenueLoading && Boolean(todayRevenueStats)}
                width="sm"
                delayMs={160}
              />
            </div>
            {todayRevenueLoading && !todayRevenueStats ? (
              <SkeletonBox width="7.5rem" height="2rem" radius="0.45rem" />
            ) : (
              <strong>
                {formatMoney(todayRevenueStats?.todayRevenue || 0)} ฿
              </strong>
            )}
          </div>
          <div className="main__todayRevenueBreakdown">
            <div>
              <span>การจองที่เช็คอินวันนี้</span>
              {todayRevenueLoading && !todayRevenueStats ? (
                <SkeletonBox width="4.5rem" height="1rem" radius="0.35rem" />
              ) : (
                <strong>
                  {formatMoney(todayRevenueStats?.todayArrivalRevenue || 0)} ฿
                </strong>
              )}
            </div>
            <div>
              <span>บริการเสริมวันนี้</span>
              {todayRevenueLoading && !todayRevenueStats ? (
                <SkeletonBox width="4rem" height="1rem" radius="0.35rem" />
              ) : (
                <strong>
                  {formatMoney(todayRevenueStats?.todayExtrasRevenue || 0)} ฿
                </strong>
              )}
            </div>
            <div>
              <span>คืนเงิน/รายการลดวันนี้</span>
              {todayRevenueLoading && !todayRevenueStats ? (
                <SkeletonBox width="4rem" height="1rem" radius="0.35rem" />
              ) : (
                <strong className="main__todayRevenueReduction">
                  −{formatMoney(todayRevenueStats?.todayReductions || 0)} ฿
                </strong>
              )}
            </div>
            <div>
              <span title={dashboardHelpText.todayCollectedRevenue}>
                รับแล้วสำหรับเช็คอินวันนี้
              </span>
              {todayRevenueLoading && !todayRevenueStats ? (
                <SkeletonBox width="4.5rem" height="1rem" radius="0.35rem" />
              ) : (
                <strong className="main__todayCollectedRevenue">
                  {formatMoney(todayRevenueStats?.todayCollectedRevenue || 0)} ฿
                </strong>
              )}
            </div>
          </div>
          {todayServiceHighlights.length > 0 && (
            <div className="main__todayServiceStrip">
              <div className="main__todayServiceChips">
                {todayServiceHighlights.map((service) => {
                  const meta = serviceHighlightMeta[service.type] || {
                    label: formatServiceType(service.type),
                    icon: "bx-receipt",
                    color: "var(--primary-color)",
                  };

                  return (
                    <button
                      className="main__todayServiceChip"
                      key={service.type}
                      type="button"
                      onClick={(event) => {
                        event.stopPropagation();
                        setFinancialBreakdownType(service.type);
                        setFinancialBreakdownOpen(true);
                      }}
                      style={
                        {
                          "--service-color": meta.color,
                        } as React.CSSProperties
                      }
                    >
                      <i className={`bx ${meta.icon}`} />
                      <span>{meta.label}</span>
                      <strong>{service.count}</strong>
                    </button>
                  );
                })}
              </div>
              <span className="main__todayDetailsLink">รายละเอียด ›</span>
            </div>
          )}
        </section>
      </section>

      <section className="main__cashCloseSection" id="cash-close">
        <div className="main__cashCloseHero">
          <div
            className={
              cashCloseIsComplete
                ? "main__cashCloseHeroIcon main__cashCloseHeroIcon--complete"
                : "main__cashCloseHeroIcon"
            }
          >
            <i
              className={
                cashCloseIsComplete ? "bx bx-check" : "bx bx-currency-notes"
              }
            />
          </div>
          <div>
            <h2>{cashCloseIsComplete ? "ปิดกะเงินสดแล้ว" : cashShiftTitle}</h2>
            {!cashCloseIsComplete && cashShiftSubtitle ? (
              <span>{cashShiftSubtitle}</span>
            ) : null}
          </div>
          <div className="main__cashCloseHeroMeta">
            <strong
              className={
                cashCloseIsComplete
                  ? "main__cashCloseBadge main__cashCloseBadge--complete"
                  : cashShiftIsOpen
                    ? "main__cashCloseBadge main__cashCloseBadge--open"
                    : "main__cashCloseBadge"
              }
            >
              {cashCloseIsComplete
                ? "เรียบร้อย"
                : cashShiftIsOpen
                  ? "เปิดกะ"
                  : "พร้อมเริ่ม"}
            </strong>
            {activeCashShift && activeShiftStaffName ? (
              <div className="main__cashCloseStaffChip">
                <img
                  src={profilePictureUrl(
                    activeCashShift.staff?.profilePictureUrl,
                  )}
                  alt=""
                />
                <span>{activeShiftStaffName}</span>
              </div>
            ) : null}
          </div>
        </div>

        {cashCloseIsCollapsed ? (
          <button
            className="main__cashCloseExpandButton"
            type="button"
            onClick={() => setCashCloseExpanded(true)}
          >
            <span>ต้องแก้ไขหรือทำรายการเงินสดเพิ่ม?</span>
            <strong>เปิดรายละเอียด</strong>
            <i className="bx bx-chevron-down" />
          </button>
        ) : (
          <div className="main__cashCloseGrid">
            <div className="main__cashCloseOverview">
              <div className="main__cashCloseTile main__cashCloseTile--operating">
                <div className="main__cashCloseTileHeader">
                  <i className="bx bx-wallet" />
                  <span>รายได้เงินสด</span>
                  <ZoomiesLoader
                    active={cashCloseLoading && Boolean(cashPosition)}
                    width="sm"
                    delayMs={160}
                  />
                </div>
                {cashCloseLoading && !cashPosition ? (
                  <SkeletonBox width="7rem" height="2rem" radius="0.45rem" />
                ) : (
                  <strong>
                    {formatMoney(cashPosition?.current.operatingCash || 0)} ฿
                  </strong>
                )}
              </div>
            </div>

            <div className="main__cashCloseActionPanel">
              <div className="main__cashCloseActionHeader">
                <p>ขั้นตอนต่อไป</p>
                <h3>{cashShiftActionTitle}</h3>
              </div>
              <div className="main__cashCloseForm">
                {activeCashShift ? (
                  <label>
                    <span>เงินสดที่นับได้</span>
                    <input
                      className="boxInput"
                      type="number"
                      min="0"
                      disabled={!canCloseActiveShift}
                      value={operatingActualCash}
                      aria-invalid={cashValidationAttempted && Boolean(activeCashShift) && operatingActualCash === ""}
                      aria-describedby={cashValidationAttempted && Boolean(activeCashShift) && operatingActualCash === "" ? "cash-actual-error" : undefined}
                      placeholder={`${formatMoney(operatingExpectedCash)} คาดไว้`}
                      onChange={(event) =>
                        setOperatingActualCash(event.target.value)
                      }
                    />
                    {cashValidationAttempted && operatingActualCash === "" && <span id="cash-actual-error" className="formField__error">กรุณากรอกยอดเงินสดที่นับได้</span>}
                  </label>
                ) : !cashDayIsFinalized ? (
                  <label>
                    <span>เงินสดเริ่มกะ</span>
                    <input
                      className="boxInput"
                      type="number"
                      min="0"
                      value={operatingOpeningCash}
                      disabled={hasPreviousCashShift && !recountHandoff}
                      onChange={(event) =>
                        setOperatingOpeningCash(event.target.value)
                      }
                    />
                  </label>
                ) : null}
                {!cashDayIsFinalized &&
                  (ordinaryCloseVarianceNeedsNote ||
                    openingVarianceNeedsNote) && (
                    <label className="main__cashCloseNote">
                      <span>หมายเหตุยอดต่าง</span>
                      <input
                        className="boxInput"
                        aria-invalid={cashValidationAttempted && !closeNote.trim() && (activeCashShift ? ordinaryCloseVarianceNeedsNote : openingVarianceNeedsNote)}
                        aria-describedby={cashValidationAttempted && !closeNote.trim() && (activeCashShift ? ordinaryCloseVarianceNeedsNote : openingVarianceNeedsNote) ? "cash-note-error" : undefined}
                        type="text"
                        value={closeNote}
                        placeholder="เช่น รับส่งเงินไม่ตรง / พบเงินเกิน"
                        onChange={(event) => setCloseNote(event.target.value)}
                      />
                      {cashValidationAttempted && !closeNote.trim() && (activeCashShift ? ordinaryCloseVarianceNeedsNote : openingVarianceNeedsNote) && <span id="cash-note-error" className="formField__error">กรุณาระบุหมายเหตุเมื่อยอดเงินสดไม่ตรงกัน</span>}
                    </label>
                  )}
                {!activeCashShift &&
                  !cashDayIsFinalized &&
                  hasPreviousCashShift && (
                    <label className="checkbox main__cashCloseToggle">
                      นับใหม่แทนรับส่ง
                      <input
                        type="checkbox"
                        checked={recountHandoff}
                        onChange={(event) => {
                          setRecountHandoff(event.target.checked);
                          if (!event.target.checked && cashPosition) {
                            setOperatingOpeningCash(
                              String(cashPosition.handoff.operatingCash || 0),
                            );
                          }
                        }}
                      />
                      <span className="box"></span>
                    </label>
                  )}
                <div className="main__cashCloseActions">
                  <ActionButton
                    text={
                      activeCashShift
                        ? "ปิดเฉพาะกะ"
                        : cashDayIsFinalized
                          ? finalCloseRecovery?.eligible
                            ? "เปิดกะอีกครั้ง"
                            : "ปิดยอดวันนี้แล้ว"
                          : hasPreviousCashShift && !recountHandoff
                            ? "รับส่งเงินและเริ่มกะ"
                            : "เริ่มกะเงินสด"
                    }
                    icon={
                      cashDayIsFinalized && finalCloseRecovery?.eligible
                        ? "bx-undo"
                        : "bx-save"
                    }
                    highlight
                    loading={cashCloseSaving}
                    loadingLabel="กำลังบันทึกกะเงินสด"
                    disabled={
                      cashCloseLoading ||
                      (cashDayIsFinalized && !finalCloseRecovery?.eligible) ||
                      Boolean(activeCashShift && !canCloseActiveShift)
                    }
                    onClick={() => {
                      if (cashDayIsFinalized && finalCloseRecovery?.eligible) {
                        setReopenFinalShiftIsOpen(true);
                        return;
                      }
                      toast.promise(
                        activeCashShift
                          ? closeCashShift(false)
                          : startCashShift(
                              hasPreviousCashShift && !recountHandoff
                                ? "accepted_handoff"
                                : "counted",
                            ),
                        {
                          loading: "กำลังบันทึกกะเงินสด",
                          success: "บันทึกกะเงินสดเรียบร้อย",
                          error: (err) => {
                            if (axios.isAxiosError(err)) {
                              return (
                                err.response?.data?.message ||
                                "เกิดข้อผิดพลาดในการบันทึกกะเงินสด"
                              );
                            }
                            if (err instanceof Error) return err.message;
                            return "เกิดข้อผิดพลาดในการบันทึกกะเงินสด";
                          },
                        },
                      );
                    }}
                  />
                  {activeCashShift && (
                    <ActionButton
                      text="ปิดยอดวันนี้"
                      icon="bx-moon"
                      disabled={
                        cashCloseSaving ||
                        !canCloseActiveShift ||
                        finalDayCloseCashIsInvalid
                      }
                      onClick={() => setDepositReminderIsOpen(true)}
                    />
                  )}
                </div>
              </div>
            </div>
          </div>
        )}
      </section>

      <div className="main__todayGrid">
        {bookingsThatNeedReview.length > 0 ? (
          <TodayList
            title="ต้องตรวจสอบ"
            icon="bx-alert-circle"
            bookings={bookingsThatNeedReview}
            emptyText="ไม่มีรายการจองที่ต้องตรวจสอบ"
            isBookingsThatNeedReview={true}
            onBookingClick={openBookingInMaster}
            dateFormat={dateFormat}
            loading={loading && !lastUpdated}
          />
        ) : (
          <TodayList
            title="เช็คอินวันนี้"
            icon="bx-arrow-to-left"
            bookings={arrivals}
            emptyText="ไม่มีเช็คอินที่ต้องจัดการวันนี้"
            onBookingClick={openArrivalBooking}
            dateFormat={dateFormat}
            loading={loading && !lastUpdated}
          />
        )}
        <div className="main__todayStack">
          {bookingsThatNeedReview.length > 0 && (
            <TodayList
              title="เช็คอินวันนี้"
              icon="bx-arrow-to-left"
              bookings={arrivals}
              emptyText="ไม่มีเช็คอินที่ต้องจัดการวันนี้"
              onBookingClick={openArrivalBooking}
              dateFormat={dateFormat}
              loading={loading && !lastUpdated}
            />
          )}
          <TodayList
            title="เช็คเอาท์วันนี้"
            icon="bx-arrow-from-left"
            bookings={departures}
            emptyText="ไม่มีเช็คเอาท์ที่ต้องจัดการวันนี้"
            onBookingClick={openDepartureBooking}
            dateFormat={dateFormat}
            loading={loading && !lastUpdated}
          />
        </div>
      </div>
    </main>
  );
};

export default Main;
