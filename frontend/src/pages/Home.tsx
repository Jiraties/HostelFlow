import StatCard from "../features/dashboard/StatCard";
import axios from "axios";
import MasterToolbar from "../features/dashboard/MasterToolbar";
import { defaultMasterFilters, hasMasterCriteria, type MasterFilters } from "../features/dashboard/masterFilters";
import ActionButton from "../components/ActionButton";
import PageHeader from "../components/PageHeader";
import Spreadsheet from "../features/dashboard/Spreadsheet";
import AddBooking from "../features/bookings/AddBooking";
import toast from "react-hot-toast";
import ViewBooking from "../features/bookings/ViewBooking";
import ConfirmationModal from "../components/ConfirmationModal";
import UnsavedChangesModal from "../components/UnsavedChangesModal";

import { useCallback, useEffect, useRef, useState } from "react";
import { ModalRoot } from "../components/modal/AppModal";
import { useLocation, useSearchParams } from "react-router";
import {
  formatBookingDates,
  formatBookingsDates,
  roomChargeOutstandingAmount,
} from "../helpers/bookingHelpers";
import { API_URL } from "../config/api";
import { requestUnsavedModalClose } from "../helpers/modalGuards";
import usePageTitle from "../hooks/useTitle";
import { formatHeaderDate } from "../helpers/displayDate";
import { useAuth } from "../context/AuthContext";
import { invalidateOperationalCaches } from "../helpers/queryCache";

import type { booking } from "../types/bookingTypes";

import "./Home.css";

type HomeStatus = "arrivals" | "departures" | "master";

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

const masterQueryKey = (filters: MasterFilters) => {
  const search = filters.search.trim();
  // Until the minimum is met, neither typing nor changing scope changes the request.
  return JSON.stringify({
    ...filters,
    search: search.length >= 3 ? search : "",
    scope: search.length >= 3 ? filters.scope : "booking",
  });
};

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
  const [resultTotal, setResultTotal] = useState<number>();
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
    defaultMasterFilters,
  );
  const [loadedMasterQueryKey, setLoadedMasterQueryKey] = useState<
    string | null
  >(null);
  const masterFiltersRef = useRef(masterFilters);
  const loadedMasterQueryKeyRef = useRef<string | null>(null);
  const masterAnchorRef = useRef(formatInputDate(new Date()));
  const masterPageRef = useRef(0);
  const masterCursors = useRef<{ forward?: string; backward?: string }>({});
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
      prev.search === bookingIdQuery && prev.scope === "booking"
        ? prev
        : { ...defaultMasterFilters, search: bookingIdQuery },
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
    async function loadMaster(
      filters: MasterFilters,
      options: { append?: "forward" | "backward" } = {},
    ): Promise<void> {
      const append = options.append;
      if (append === "forward" && masterLoadingMoreRef.current) return;
      if (append === "backward" && masterLoadingPreviousRef.current) return;
      const queryKey = masterQueryKey(filters);
      if (append && queryKey !== loadedMasterQueryKeyRef.current) return;
      const normalizedSearch = filters.search.trim();
      const hasGlobalSearch = normalizedSearch.length >= 3;
      const { range, jump } = filters;
      const filtered = hasMasterCriteria(filters);
      const isAnchored = !range && (!!jump || !filtered);
      if (append === "backward" && !isAnchored) return;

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
        masterAnchorRef.current = jump || formatInputDate(new Date());
        setResultTotal(undefined);
        masterPageRef.current = 0;
        masterCursors.current = {};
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
            paramsSerializer: { indexes: null },
            params: {
              room: filters.room,
              channel: filters.channel,
              status: filters.status,
              payment: filters.payment || undefined,
              after: append ? masterCursors.current[append] : undefined,
              ...(filtered && !append ? { includeTotal: "1" } : {}),
              ...(hasGlobalSearch ? { search: normalizedSearch, searchScope: filters.scope } : {}),
              ...(range && { checkInFrom: range.from, checkInTo: range.to, dateMode: range.mode }),
              ...(jump && { jump: "1" }),
              ...(!isAnchored && { allDates: "1" }),
              ...(isAnchored && {
                anchor: masterAnchorRef.current,
                direction: append === "backward" ? "backward" : "forward",
              }),
              page: requestedPage,
              limit: MASTER_BOOKINGS_PAGE_SIZE,
            },
          },
        );

        if (requestId !== masterRequestIdRef.current || queryKey !== masterQueryKey(masterFiltersRef.current)) return;

        masterCursors.current[append || "forward"] = response.data.pagination?.nextAfter;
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
          setResultTotal(response.data.pagination?.total);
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
        if (requestId === masterRequestIdRef.current && queryKey === masterQueryKey(masterFiltersRef.current)) {
          if (append && axios.isAxiosError(err) && err.response?.status === 409 &&
              err.response.data?.code === "MASTER_PAGE_CHANGED") {
            // Restart both directions once, preserving the active filters and jump.
            loadedMasterQueryKeyRef.current = null;
            setLoadedMasterQueryKey(null);
            return loadMaster(filters);
          }
          if (!append) {
            setHasMoreBookings(false);
            setHasPreviousBookings(false);
          }
          throw err;
        }
      } finally {
        if (requestId === masterRequestIdRef.current) {
          if (append === "forward") masterLoadingMoreRef.current = false;
          if (append === "backward") masterLoadingPreviousRef.current = false;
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

    const filters = masterFiltersRef.current;
    const timeoutId = window.setTimeout(() => {
      fetchBookingsWithFilters(filters).catch((err) =>
        toast.error(getFetchErrorMessage(err)),
      );
    }, filters.search.trim().length >= 3 ? 400 : 0);

    return () => window.clearTimeout(timeoutId);
  }, [activeMasterQueryKey, fetchBookingsWithFilters, isMaster]);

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
      <ViewBooking
        open={!!viewBookingBooking}
        booking={viewBookingBooking as booking}
        highlightTransactionId={transactionIdQuery || undefined}
        initialAction={searchActionQuery}
        onInitialActionConsumed={consumeSearchAction}
        onClose={closeViewBookingModal}
        onUpdated={handleViewBookingUpdated}
        removeBookingHandler={removeBookingHandler}
      />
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
      <PageHeader
        title={`${status === "arrivals" ? "Arrivals | " : status === "departures" ? "Departures | " : ""}${fullFormattedDate}`}
        lastUpdated={lastUpdated}
        onRefresh={fetchBookings}
      />
      {isMaster && (
        <MasterToolbar filters={masterFilters} onChange={setMasterFilters}
          total={loadedMasterQueryKey === activeMasterQueryKey ? resultTotal : undefined}
          onAdd={() => setAddBookingIsOpen(true)} />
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
          masterQueryKey={isMaster ? loadedMasterQueryKey : null}
          bookings={bookings}
          loading={loading}
          loadingMore={loadingMore}
          loadingPrevious={loadingPrevious}
          hasMore={hasMoreBookings}
          hasPrevious={hasPreviousBookings}
          onLoadMore={isMaster ? loadMoreMasterBookings : undefined}
          onLoadPrevious={isMaster ? loadPreviousMasterBookings : undefined}
          showMasterTodaySeparator={
            isMaster && !masterFilters.jump && !hasMasterCriteria(masterFilters)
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
