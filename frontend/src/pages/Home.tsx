import StatCard from "../features/dashboard/StatCard";
import axios from "axios";
import Select from "../components/MotionSelect";
import type { SingleValue } from "react-select";

import ActionButton from "../components/ActionButton";
import PageHeader from "../components/PageHeader";
import { PreferredDateInput } from "../components/PreferredDateInput";
import Spreadsheet from "../features/dashboard/Spreadsheet";
import AddBooking from "../features/bookings/AddBooking";
import toast from "react-hot-toast";
import ViewBooking from "../features/bookings/ViewBooking";
import ConfirmationModal from "../components/ConfirmationModal";
import UnsavedChangesModal from "../components/UnsavedChangesModal";

import { useCallback, useEffect, useRef, useState } from "react";
import { ModalRoot, AppModal, ModalBody, ModalHeader } from "../components/modal/AppModal";
import { useLocation, useSearchParams } from "react-router";
import {
  formatBookingDates,
  formatBookingsDates,
  roomChargeOutstandingAmount,
} from "../helpers/bookingHelpers";
import { platformOptions, roomIdOptions } from "../helpers/options";
import { customStyles } from "../helpers/selectStyling";
import { API_URL } from "../config/api";
import { requestUnsavedModalClose } from "../helpers/modalGuards";
import usePageTitle from "../hooks/useTitle";
import { formatDisplayDate, formatHeaderDate } from "../helpers/displayDate";
import { useAuth } from "../context/AuthContext";
import { invalidateOperationalCaches } from "../helpers/queryCache";

import type { booking } from "../types/bookingTypes";
import type { OptionType } from "../helpers/selectStyling";

import "./Home.css";

type HomeStatus = "arrivals" | "departures" | "master";

type MasterFilters = {
  search: string;
  room: string;
  channel: string;
  status: string;
  checkInRange: CheckInRange | null;
};

type CheckInRange = { from: string; to: string };
const emptyCheckInRange: CheckInRange = { from: "", to: "" };

type CashPositionData = {
  activeShift: {
    shiftNumber: number;
    staffUsername: string;
  } | null;
  current: {
    operatingCash: number;
  };
};

const MASTER_BOOKINGS_PAGE_SIZE = 75;

const formatInputDate = (date: Date) => {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");

  return `${year}-${month}-${day}`;
};

const getDefaultMasterFilters = (): MasterFilters => ({
  search: "",
  room: "",
  channel: "",
  status: "",
  checkInRange: null,
});

const masterQueryKey = (filters: MasterFilters) => JSON.stringify(filters);

const bookingStatusOptions: OptionType[] = [
  { value: "", label: "ทุกสถานะ" },
  { value: "booked", label: "ยังไม่ Check-In" },
  { value: "checkedIn", label: "Check-In แล้ว" },
  { value: "checkedOut", label: "Check-Out แล้ว" },
  { value: "cancelled", label: "ยกเลิกแล้ว" },
  { value: "noShow", label: "No-Show" },
];

const getFetchErrorMessage = (err: unknown) => {
  if (axios.isAxiosError(err) && err.response?.data?.message) {
    return err.response.data.message;
  }

  return "เกิดข้อผิดพลาดในการโหลดข้อมูล";
};

const bookingMatchesChannelBookingId = (
  currentBooking: booking,
  bookingId: string,
) => {
  const normalizedBookingId = bookingId.trim().toLocaleLowerCase();
  if (!normalizedBookingId) return false;

  return [
    currentBooking.bookingId,
    ...(currentBooking.commercialSegments || []).map(
      (segment) => segment.channelBookingId || "",
    ),
  ].some(
    (candidate) => candidate.trim().toLocaleLowerCase() === normalizedBookingId,
  );
};

const Home = ({ status }: { status: HomeStatus }) => {
  usePageTitle(
    `HostelFlow · ${
      status === "arrivals"
        ? "Arrivals"
        : status === "departures"
          ? "Departures"
          : "รายการทั้งหมด"
    }`,
  );
  const { user, resolveStaffName } = useAuth();
  const dateFormat = user?.settings.dateFormat || "dd/MM/yyyy";
  const location = useLocation();
  const [searchParams, setSearchParams] = useSearchParams();
  const isMaster = status === "master";
  const bookingIdQuery = searchParams.get("bookingId")?.trim() || "";
  const transactionIdQuery = searchParams.get("transactionId")?.trim() || "";
  const searchActionQuery =
    searchParams.get("action") === "addTransaction"
      ? "addTransaction"
      : undefined;
  const [addBookingIsOpen, setAddBookingIsOpen] = useState(false);
  const [addBookingIsDirty, setAddBookingIsDirty] = useState(false);
  const [pendingUnsavedClose, setPendingUnsavedClose] = useState<
    (() => void) | null
  >(null);
  const [viewBookingBooking, setViewBookingBooking] = useState<booking | null>(
    null,
  );
  const [bookings, setBookings] = useState<booking[]>([]);
  const [occupancy, setOccupancy] = useState<number>(0);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [loadingPrevious, setLoadingPrevious] = useState(false);
  const [hasMoreBookings, setHasMoreBookings] = useState(true);
  const [hasPreviousBookings, setHasPreviousBookings] = useState(false);
  const [filtersModalIsOpen, setFiltersModalIsOpen] = useState(false);
  const [checkInDraft, setCheckInDraft] = useState(emptyCheckInRange);
  const [checkInRangeError, setCheckInRangeError] = useState("");
  const [confirmationModalIsOpen, setConfirmationModalIsOpen] = useState<{
    isOpen: boolean;
    booking: booking | null;
  }>({
    isOpen: false,
    booking: null,
  });
  const [lastUpdated, setLastUpdated] = useState<Date | null>(null);
  const [cashPosition, setCashPosition] = useState<CashPositionData | null>(
    null,
  );
  const [masterFilters, setMasterFilters] = useState<MasterFilters>(
    getDefaultMasterFilters,
  );
  const [loadedMasterQueryKey, setLoadedMasterQueryKey] = useState<
    string | null
  >(null);
  const masterFiltersRef = useRef(masterFilters);
  const loadedMasterQueryKeyRef = useRef<string | null>(null);
  const masterAnchorRef = useRef(formatInputDate(new Date()));
  const masterPageRef = useRef(0);
  const masterPreviousPageRef = useRef(0);
  const masterRequestIdRef = useRef(0);
  const masterLoadingMoreRef = useRef(false);
  const masterLoadingPreviousRef = useRef(false);
  const masterAbortControllerRef = useRef<AbortController | null>(null);
  const openedBookingIdFromQueryRef = useRef("");

  useEffect(() => {
    masterFiltersRef.current = masterFilters;
  }, [masterFilters]);

  useEffect(() => {
    if (!isMaster) return;

    openedBookingIdFromQueryRef.current = "";

    if (!bookingIdQuery) return;

    setMasterFilters((prev) =>
      prev.search === bookingIdQuery
        ? prev
        : { ...prev, search: bookingIdQuery },
    );
  }, [bookingIdQuery, isMaster]);

  const fullFormattedDate = formatHeaderDate(new Date(), dateFormat);
  const today = new Date();
  const activeMasterQueryKey = masterQueryKey(masterFilters);
  const bookingCheckInIsToday = (booking: booking) =>
    booking.checkIn.toDateString() === today.toDateString();

  const bookingCheckOutIsToday = (booking: booking) =>
    booking.checkOut.toDateString() === today.toDateString();

  const sumBookingTransactions = (
    booking: booking,
    predicate: (transaction: booking["transactions"][number]) => boolean,
  ) =>
    booking.transactions.reduce(
      (sum, transaction) =>
        predicate(transaction) ? sum + transaction.amount : sum,
      0,
    );

  const arrivalsToday = bookings.filter(bookingCheckInIsToday);
  const departuresToday = bookings.filter(bookingCheckOutIsToday);
  const depositToReturn = departuresToday.reduce((sum, booking) => {
    const deposits = sumBookingTransactions(
      booking,
      (transaction) => transaction.type === "deposit",
    );
    const refundedDeposits = sumBookingTransactions(
      booking,
      (transaction) => transaction.type === "depositRefund",
    );

    return sum + Math.max(deposits - refundedDeposits, 0);
  }, 0);
  const cashRefundedToday = departuresToday.reduce(
    (sum, booking) =>
      sum +
      sumBookingTransactions(
        booking,
        (transaction) =>
          transaction.type === "depositRefund" &&
          transaction.paymentMethod === "Cash",
      ),
    0,
  );

  const stats = {
    arrivalsToday: arrivalsToday.length,
    departuresToday: departuresToday.length,
    unpaidCheckins: isMaster
      ? 0
      : arrivalsToday.filter(
          (booking) => roomChargeOutstandingAmount(booking) > 0,
        ).length,
    cashToReturnToday:
      isMaster || status === "arrivals" ? 0 : cashRefundedToday,
    // revenueToday: bookings.reduce((sum, booking) => {
    //   const tx = roomChargeTransaction(booking);
    //   if (tx.paymentMethod === "Unpaid") return sum;
    //   if (!bookingCheckInIsToday(booking)) return sum;
    //   return sum + (tx.amount ?? 0);
    // }, 0),
    guestsInHouse: occupancy,
    // guestsInHouse: `${Math.trunc((occupancy / 46) * 100)}%`,
    deposit: depositToReturn,
    operatingStash: cashPosition?.current.operatingCash || 0,
  };
  const cashShiftHelperText = cashPosition?.activeShift
    ? `Shift ${cashPosition.activeShift.shiftNumber} · ${resolveStaffName(
        cashPosition.activeShift.staffUsername,
      )}`
    : "ยังไม่เปิดกะเงินสด";

  const statCards = isMaster
    ? []
    : status === "arrivals"
      ? [
          {
            id: "arrivalsToday",
            label: "เช็คอินวันนี้",
            value: stats.arrivalsToday,
          },

          {
            id: "unpaidCheckins",
            label: "ยังไม่ชำระเงิน",
            value: stats.unpaidCheckins,
          },
          // {
          //   id: "revenueToday",
          //   label: "รายได้รวมวันนี้ (฿)",
          //   value: stats.revenueToday,
          // },
          {
            id: "operatingStash",
            label: "รายได้เงินสด (฿)",
            value: stats.operatingStash,
            helperText: cashShiftHelperText,
          },
          {
            id: "guestsInHouse",
            label: "เตียงที่เช็คอินอยู่ตอนนี้",
            value: stats.guestsInHouse,
          },
        ]
      : [
          {
            id: "departuresToday",
            label: "เช็คเอาท์วันนี้",
            value: stats.departuresToday,
          },
          { id: "deposit", label: "มัดจำที่ต้องคืน (฿)", value: stats.deposit },
          {
            id: "operatingStash",
            label: "รายได้เงินสด (฿)",
            value: stats.operatingStash,
            helperText: cashShiftHelperText,
          },
          // {
          //   id: "deposit",
          //   label: "มัดจำที่ต้องคืน (฿)",
          //   value: stats.cashReturn,
          // },
          {
            id: "guestsInHouse",
            label: "เตียงที่เช็คอินอยู่ตอนนี้",
            value: stats.guestsInHouse,
          },
        ];

  // ----------- IMPORTANT FUNCTION: every booking sent from backend needs to be formated here ------------
  // const formatBookingsDates = (bookings: booking[]) =>
  //   bookings.map((booking: booking) => {
  //     booking.checkIn = new Date(booking.checkIn);
  //     booking.checkOut = new Date(booking.checkOut);
  //     return booking;
  //   });

  const appendToBookings = (
    booking: booking,
    options?: { keepOpen?: boolean },
  ) => {
    const formattedBooking = formatBookingsDates([booking])[0];

    if (isMaster) {
      fetchBookings();
    } else if (
      formattedBooking.checkIn.toDateString() === new Date().toDateString() &&
      location.pathname === "/arrivals"
    ) {
      setBookings((prev) => [...prev, formattedBooking]);
    }

    if (!options?.keepOpen) setAddBookingIsOpen(false);
  };

  const closeAllModals = () => {
    setViewBookingBooking(null);
    setConfirmationModalIsOpen({ isOpen: false, booking: null });
    fetchBookings();
  };

  const clearBookingIdQueryParam = () => {
    if (!searchParams.has("bookingId")) return;

    const nextSearchParams = new URLSearchParams(searchParams);
    nextSearchParams.delete("bookingId");
    nextSearchParams.delete("transactionId");
    nextSearchParams.delete("action");
    setSearchParams(nextSearchParams, { replace: true });
  };

  const consumeSearchAction = () => {
    if (!searchParams.has("action")) return;
    const nextSearchParams = new URLSearchParams(searchParams);
    nextSearchParams.delete("action");
    setSearchParams(nextSearchParams, { replace: true });
  };

  const closeViewBookingModal = () => {
    setViewBookingBooking(null);
    clearBookingIdQueryParam();
  };

  const fetchBookingsWithFilters = useCallback(
    async (
      filters: MasterFilters,
      options: { append?: "forward" | "backward" } = {},
    ) => {
      const append = options.append;
      if (append === "forward" && masterLoadingMoreRef.current) return;
      if (append === "backward" && masterLoadingPreviousRef.current) return;
      const queryKey = masterQueryKey(filters);
      if (append && queryKey !== loadedMasterQueryKeyRef.current) return;
      const normalizedSearch = filters.search.trim();
      const hasGlobalSearch = normalizedSearch.length >= 3;
      const { checkInRange } = filters;
      const isAnchored = !hasGlobalSearch && !checkInRange;
      if (append === "backward" && !isAnchored) return;
      const otherFilters = {
        room: filters.room,
        channel: filters.channel,
        status: filters.status,
      };

      const requestId = append
        ? masterRequestIdRef.current
        : masterRequestIdRef.current + 1;
      const requestedPage =
        append === "forward"
          ? masterPageRef.current + 1
          : append === "backward"
            ? masterPreviousPageRef.current + 1
            : 1;

      if (append === "forward") {
        masterLoadingMoreRef.current = true;
        setLoadingMore(true);
      } else if (append === "backward") {
        masterLoadingPreviousRef.current = true;
        setLoadingPrevious(true);
      } else {
        masterAbortControllerRef.current?.abort();
        masterAbortControllerRef.current = new AbortController();
        masterRequestIdRef.current = requestId;
        masterAnchorRef.current = formatInputDate(new Date());
        masterPageRef.current = 0;
        masterPreviousPageRef.current = 0;
        masterLoadingMoreRef.current = false;
        masterLoadingPreviousRef.current = false;
        setLoadingMore(false);
        setLoadingPrevious(false);
        setHasMoreBookings(true);
        setHasPreviousBookings(false);
        setLoading(true);
      }

      try {
        const response = await axios.get(
          `${API_URL}/bookings/getMasterBookings`,
          {
            withCredentials: true,
            signal: append
              ? undefined
              : masterAbortControllerRef.current?.signal,
            params: {
              ...otherFilters,
              ...(hasGlobalSearch ? { search: normalizedSearch } : {}),
              ...(checkInRange && {
                checkInFrom: checkInRange.from,
                checkInTo: checkInRange.to,
              }),
              ...(isAnchored && {
                anchor: masterAnchorRef.current,
                direction: append === "backward" ? "backward" : "forward",
              }),
              page: requestedPage,
              limit: MASTER_BOOKINGS_PAGE_SIZE,
            },
          },
        );

        if (requestId !== masterRequestIdRef.current) return;

        const bookingsData = formatBookingsDates(response.data.bookings);
        const hasMore = response.data.pagination?.hasMore === true;
        setLastUpdated(new Date());
        if (typeof response.data.occupancy === "number") {
          setOccupancy(response.data.occupancy);
        }
        setBookings((currentBookings) => {
          if (!append) return bookingsData;

          const existingBookingIds = new Set(
            currentBookings.map((currentBooking) => currentBooking.bookingId),
          );
          const newUniqueBookings = bookingsData.filter(
            (currentBooking) =>
              !existingBookingIds.has(currentBooking.bookingId),
          );
          return append === "backward"
            ? [...newUniqueBookings, ...currentBookings]
            : [...currentBookings, ...newUniqueBookings];
        });
        if (!append) {
          loadedMasterQueryKeyRef.current = queryKey;
          setLoadedMasterQueryKey(queryKey);
          masterPageRef.current =
            response.data.pagination?.page || requestedPage;
          setHasMoreBookings(hasMore);
          setHasPreviousBookings(
            isAnchored && response.data.pagination?.hasPrevious === true,
          );
        } else if (append === "forward") {
          masterPageRef.current =
            response.data.pagination?.page || requestedPage;
          setHasMoreBookings(hasMore);
        } else {
          masterPreviousPageRef.current =
            response.data.pagination?.page || requestedPage;
          setHasPreviousBookings(hasMore);
        }
      } catch (err) {
        if (axios.isCancel(err)) return;
        if (requestId === masterRequestIdRef.current) {
          if (!append) {
            setHasMoreBookings(false);
            setHasPreviousBookings(false);
          }
          throw err;
        }
      } finally {
        if (append === "forward") masterLoadingMoreRef.current = false;
        if (append === "backward") masterLoadingPreviousRef.current = false;
        if (requestId === masterRequestIdRef.current) {
          if (append === "forward") {
            setLoadingMore(false);
          } else if (append === "backward") {
            setLoadingPrevious(false);
          } else {
            setLoading(false);
          }
        }
      }
    },
    [],
  );

  const fetchBookings = useCallback(async () => {
    if (isMaster) {
      await fetchBookingsWithFilters(masterFiltersRef.current);
      return;
    }

    masterAbortControllerRef.current?.abort();
    const controller = new AbortController();
    masterAbortControllerRef.current = controller;
    const requestId = ++masterRequestIdRef.current;

    setLoading(true);
    try {
      const [response, cashPositionResponse] = await Promise.all([
        axios.get(`${API_URL}/bookings/getTodayBookings/${status}`, {
          withCredentials: true,
          signal: controller.signal,
        }),
        axios.get(`${API_URL}/finance/cash-position`, {
          withCredentials: true,
          signal: controller.signal,
        }),
      ]);

      if (controller.signal.aborted || requestId !== masterRequestIdRef.current) {
        return;
      }

      const bookingsData = response.data.bookings;
      setLastUpdated(new Date());
      setOccupancy(response.data.occupancy);
      setBookings(formatBookingsDates(bookingsData));
      setCashPosition(cashPositionResponse.data);
    } catch (err) {
      if (axios.isCancel(err)) return;
      throw err;
    } finally {
      if (!controller.signal.aborted && requestId === masterRequestIdRef.current) {
        setLoading(false);
      }
    }
  }, [fetchBookingsWithFilters, isMaster, status]);

  const loadMoreMasterBookings = useCallback(() => {
    if (
      !isMaster ||
      loadedMasterQueryKey !== activeMasterQueryKey ||
      loading ||
      loadingMore ||
      !hasMoreBookings ||
      masterLoadingMoreRef.current
    ) {
      return;
    }

    fetchBookingsWithFilters(masterFiltersRef.current, {
      append: "forward",
    }).catch((err) => toast.error(getFetchErrorMessage(err)));
  }, [
    activeMasterQueryKey,
    fetchBookingsWithFilters,
    hasMoreBookings,
    isMaster,
    loadedMasterQueryKey,
    loading,
    loadingMore,
  ]);

  const loadPreviousMasterBookings = useCallback(() => {
    if (
      !isMaster ||
      loadedMasterQueryKey !== activeMasterQueryKey ||
      loading ||
      loadingPrevious ||
      !hasPreviousBookings ||
      masterLoadingPreviousRef.current
    ) {
      return;
    }

    fetchBookingsWithFilters(masterFiltersRef.current, {
      append: "backward",
    }).catch((err) => toast.error(getFetchErrorMessage(err)));
  }, [
    activeMasterQueryKey,
    fetchBookingsWithFilters,
    hasPreviousBookings,
    isMaster,
    loadedMasterQueryKey,
    loading,
    loadingPrevious,
  ]);

  const updateMasterFilter = (key: Exclude<keyof MasterFilters, "checkInRange">, value: string) => {
    setMasterFilters((prev) => ({ ...prev, [key]: value }));
  };

  const openMasterFilters = () => {
    setCheckInDraft(masterFilters.checkInRange ?? emptyCheckInRange);
    setCheckInRangeError("");
    setFiltersModalIsOpen(true);
  };

  const applyCheckInRange = () => {
    if (!checkInDraft.from || !checkInDraft.to) {
      setCheckInRangeError("กรุณาเลือกทั้งวันเริ่มต้นและวันสิ้นสุด");
      return;
    }
    if (checkInDraft.from > checkInDraft.to) {
      setCheckInRangeError("วันเริ่มต้นต้องไม่อยู่หลังวันสิ้นสุด");
      return;
    }
    setMasterFilters((prev) => ({ ...prev, checkInRange: checkInDraft }));
    setFiltersModalIsOpen(false);
  };

  const clearCheckInRange = () => {
    setMasterFilters((prev) => ({ ...prev, checkInRange: null }));
    setFiltersModalIsOpen(false);
  };

  const removeBookingHandler = (booking: booking) => {
    setConfirmationModalIsOpen({ isOpen: true, booking });
  };

  const handleViewBookingUpdated = (booking: booking) => {
    const formattedBooking = formatBookingDates(booking);
    invalidateOperationalCaches();

    setViewBookingBooking(formattedBooking);
    setBookings((prevBookings) =>
      prevBookings.map((prevBooking) =>
        prevBooking.bookingId === formattedBooking.bookingId
          ? formattedBooking
          : prevBooking,
      ),
    );
    fetchBookings();
  };

  useEffect(() => {
    if (isMaster) return;
    fetchBookings().catch((err) => toast.error(getFetchErrorMessage(err)));
  }, [fetchBookings, isMaster, location.pathname]);

  useEffect(() => {
    if (!isMaster) return;

    const timeoutId = window.setTimeout(() => {
      fetchBookingsWithFilters(masterFilters).catch((err) =>
        toast.error(getFetchErrorMessage(err)),
      );
    }, 500);

    return () => window.clearTimeout(timeoutId);
  }, [fetchBookingsWithFilters, isMaster, masterFilters]);

  useEffect(() => {
    if (
      loading ||
      !bookingIdQuery ||
      openedBookingIdFromQueryRef.current === bookingIdQuery
    ) {
      return;
    }

    const bookingToOpen = bookings.find((currentBooking) =>
      bookingMatchesChannelBookingId(currentBooking, bookingIdQuery),
    );

    if (!bookingToOpen) return;

    openedBookingIdFromQueryRef.current = bookingIdQuery;
    setViewBookingBooking(bookingToOpen);
  }, [bookingIdQuery, bookings, loading]);

  const renderMasterFilterFields = ({
    includeSearch = true,
  }: {
    includeSearch?: boolean;
  } = {}) => (
    <div className="home__masterFiltersInner">
      {includeSearch && (
        <div className="home__filterField home__filterField--search">
          <div className="home__filterLabelRow">
            <p className="home__filterLabel">ค้นหาการจอง</p>
          </div>
          <div className="home__searchInput">
            <i className="bx bx-search" aria-hidden="true" />
            <input
              className="boxInput home__filterInput"
              type="search"
              value={masterFilters.search}
              placeholder="ชื่อแขก หรือ Booking ID"
              autoComplete="off"
              onChange={(event) =>
                updateMasterFilter("search", event.target.value)
              }
            />
          </div>
        </div>
      )}
      <div className="home__filterField">
        <p className="home__filterLabel">ห้อง</p>
        <Select<OptionType>
          styles={customStyles<OptionType>()}
          classNamePrefix="rs"
          placeholder="ทุกห้อง"
          isClearable
          menuPortalTarget={document.body}
          options={roomIdOptions}
          value={
            roomIdOptions.find(
              (option) => option.value === masterFilters.room,
            ) || null
          }
          onChange={(option: SingleValue<OptionType>) =>
            updateMasterFilter("room", option?.value || "")
          }
        />
      </div>
      <div className="home__filterField">
        <p className="home__filterLabel">ช่องทางการจอง</p>
        <Select<OptionType>
          styles={customStyles<OptionType>()}
          classNamePrefix="rs"
          placeholder="ทุกช่องทาง"
          isClearable
          menuPortalTarget={document.body}
          options={platformOptions}
          value={
            platformOptions.find(
              (option) => option.value === masterFilters.channel,
            ) || null
          }
          onChange={(option: SingleValue<OptionType>) =>
            updateMasterFilter("channel", option?.value || "")
          }
        />
      </div>
      <div className="home__filterField">
        <p className="home__filterLabel">สถานะ</p>
        <Select<OptionType>
          styles={customStyles<OptionType>()}
          classNamePrefix="rs"
          placeholder="ทุกสถานะ"
          isClearable
          menuPortalTarget={document.body}
          options={bookingStatusOptions}
          value={
            bookingStatusOptions.find(
              (option) => option.value === masterFilters.status,
            ) || null
          }
          onChange={(option: SingleValue<OptionType>) =>
            updateMasterFilter("status", option?.value || "")
          }
        />
      </div>
    </div>
  );

  return (
    <main className={`home${isMaster ? " home--master" : ""}`}>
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
        open={!!viewBookingBooking}
        onClose={closeViewBookingModal}
      >
        <ViewBooking
          booking={viewBookingBooking as booking}
          highlightTransactionId={transactionIdQuery || undefined}
          initialAction={searchActionQuery}
          onInitialActionConsumed={consumeSearchAction}
          onClose={closeViewBookingModal}
          onUpdated={handleViewBookingUpdated}
          removeBookingHandler={removeBookingHandler}
        />
      </ModalRoot>
      <ModalRoot
        open={confirmationModalIsOpen.isOpen}
        onClose={() =>
          setConfirmationModalIsOpen((prev) => ({ ...prev, isOpen: false }))
        }
      >
        <ConfirmationModal
          booking={confirmationModalIsOpen.booking}
          onClose={() =>
            setConfirmationModalIsOpen((prev) => ({ ...prev, isOpen: false }))
          }
          closeAllModals={closeAllModals}
        />
      </ModalRoot>
      <AppModal
        open={filtersModalIsOpen}
        size="compact"
        spacing="tight"
        onClose={() => setFiltersModalIsOpen(false)}
      >
        <ModalHeader title="ตัวกรอง" />
        <ModalBody className="home__mobileFilters">
          <fieldset className="home__checkInFilter">
            <legend>วันที่เข้าพัก</legend>
            <div className="home__checkInDates">
              <div>
                <span className="home__filterLabel">ตั้งแต่วันที่</span>
                <PreferredDateInput
                  value={checkInDraft.from}
                  aria-label="เข้าพักตั้งแต่วันที่"
                  min="1900-01-01"
                  max="9998-12-31"
                  allowClear={false}
                  onChange={(from) => {
                    setCheckInDraft((prev) => ({ ...prev, from }));
                    setCheckInRangeError("");
                  }}
                />
              </div>
              <div>
                <span className="home__filterLabel">ถึงวันที่</span>
                <PreferredDateInput
                  value={checkInDraft.to}
                  aria-label="เข้าพักถึงวันที่"
                  min="1900-01-01"
                  max="9998-12-31"
                  allowClear={false}
                  onChange={(to) => {
                    setCheckInDraft((prev) => ({ ...prev, to }));
                    setCheckInRangeError("");
                  }}
                />
              </div>
            </div>
            {checkInRangeError && (
              <p className="formField__error" role="alert">{checkInRangeError}</p>
            )}
            <div className="home__checkInActions">
              {masterFilters.checkInRange && (
                <ActionButton text="ล้างช่วงวันที่" icon="bx-x" onClick={clearCheckInRange} />
              )}
              <ActionButton text="ใช้ช่วงวันที่" icon="bx-check" highlight onClick={applyCheckInRange} />
            </div>
          </fieldset>
          {renderMasterFilterFields({ includeSearch: false })}
        </ModalBody>
      </AppModal>
      <PageHeader
        title={`${status === "arrivals" ? "Arrivals | " : status === "departures" ? "Departures | " : ""}${fullFormattedDate}`}
        lastUpdated={lastUpdated}
        onRefresh={fetchBookings}
      />
      {isMaster && (
        <>
          <section className="home__masterControls">
            <div className="home__masterFilters">
              {renderMasterFilterFields()}
            </div>
            <div className="home__masterActions">
              <label className="home__mobileNameSearch">
                <i className="bx bx-search" aria-hidden="true" />
                <input
                  type="search"
                  value={masterFilters.search}
                  placeholder="ชื่อแขก หรือ Booking ID"
                  aria-label="ค้นหาด้วยชื่อแขกหรือ Booking ID"
                  autoComplete="off"
                  onChange={(event) =>
                    updateMasterFilter("search", event.target.value)
                  }
                />
              </label>
              <ActionButton
                text="ตัวกรอง"
                icon="bx-filter"
                className="home__mobileFilterAction"
                highlight={Boolean(masterFilters.checkInRange)}
                onClick={openMasterFilters}
              />
              <ActionButton
                text={masterFilters.checkInRange
                  ? `${formatDisplayDate(masterFilters.checkInRange.from, dateFormat)} – ${formatDisplayDate(masterFilters.checkInRange.to, dateFormat)}`
                  : "วันที่เข้าพัก"}
                icon="bx-calendar"
                className="home__desktopCheckInAction"
                highlight={Boolean(masterFilters.checkInRange)}
                onClick={openMasterFilters}
              />
              <ActionButton
                text="เพิ่มการจองใหม่"
                icon="bx-plus"
                className="home__addBookingAction"
                onClick={() => setAddBookingIsOpen(true)}
              />
            </div>
          </section>
        </>
      )}
      {!isMaster && (
        <div className="home__statsAndActions">
          <div className="home__stats">
            {statCards.map((stat) => (
              <StatCard
                key={stat.label}
                loading={loading && !lastUpdated}
                label={stat.label}
                value={stat.value ? stat.value : 0}
                helperText={stat.helperText}
              />
            ))}
          </div>
          <div className="home__actions">
            {/* <ActionButton
              text="เรียกเก็บเงิน"
              icon="bx-dollar"
              onClick={() => {}}
            /> */}
            <ActionButton
              text="เพิ่มการจองใหม่"
              icon="bx-plus"
              className="home__addBookingAction"
              onClick={() => setAddBookingIsOpen(true)}
            />
          </div>
        </div>
      )}
      <div className="home__gridArea">
        <Spreadsheet
          bookings={bookings}
          loading={loading}
          loadingMore={loadingMore}
          loadingPrevious={loadingPrevious}
          hasMore={hasMoreBookings}
          hasPrevious={hasPreviousBookings}
          onLoadMore={isMaster ? loadMoreMasterBookings : undefined}
          onLoadPrevious={isMaster ? loadPreviousMasterBookings : undefined}
          showMasterTodaySeparator={
            isMaster && !masterFilters.checkInRange && masterFilters.search.trim().length < 3
          }
          status={status}
          setViewBookingBooking={setViewBookingBooking}
        />
        <ActionButton
          text="เพิ่มการจองใหม่"
          icon="bx-plus"
          className="home__gridFab"
          onClick={() => setAddBookingIsOpen(true)}
        />
      </div>
      {/* <button onClick={logoutHandler}>logout</button> */}
    </main>
  );
};

export default Home;
