import BookingPeek, { type StaySummary } from "../features/bookings/BookingPeek";
import { useBookingPeek } from "../hooks/useBookingPeek";
import PlanningNote, { type NoteDetails, type NoteTarget } from "../features/bookings/PlanningNote";
import CalendarAppearanceControls from "../features/calendar/CalendarAppearanceControls";
import RecentMovesPopover from "../features/calendar/RecentMovesPopover";
import { useRecentCalendarMoves } from "../features/calendar/useRecentCalendarMoves";
import {
  defaultUserSettings,
  type CalendarColorMode,
  type CalendarDensity,
  type UserSettings,
} from "../types/userSettings";
import { useImmediateRoomMove } from "../hooks/useImmediateRoomMove";
import { useRoomSwap } from "../hooks/useRoomSwap";
import { projectSavedMoves, projectSwapBar, type SavedMoves } from "../helpers/calendarSwap";
import CalendarMoveDialog from "../features/bookings/CalendarMoveDialog";
import { useCalendarRoomMove } from "../hooks/useCalendarRoomMove";
import { getImmovableReason, type MovePeriod, type MoveRoom } from "../helpers/calendarRoomMove";
import { bangkokStayDate } from "../helpers/checkoutNights";
import MotionDropdown from "../components/MotionDropdown";
import MonthPickerPanel from "../components/MonthPickerPanel";
import ConfirmationModal from "../components/ConfirmationModal.tsx";
import UnsavedChangesModal from "../components/UnsavedChangesModal.tsx";
import ViewBooking from "../features/bookings/ViewBooking";
import AddBooking from "../features/bookings/AddBooking.tsx";
import RoomBlockModal, {
  type CalendarRoomBlock,
} from "../features/bookings/RoomBlockModal.tsx";
import ExtraSaleAnnotationModal, {
  type CalendarExtraSaleAnnotation,
  type NewExtraSaleAnnotation,
} from "../features/bookings/ExtraSaleAnnotationModal.tsx";
import PageHeader from "../components/PageHeader.tsx";
import axios from "axios";
import toast from "react-hot-toast";

import type { booking, PlatformId } from "../types/bookingTypes";
import { platformMap } from "../helpers/maps.ts";
import { getApiErrorMessage } from "../helpers/apiErrorMessage";
import {
  calendarQueryKey,
  fetchCachedQuery,
  invalidateCalendarQueries,
  invalidateOperationalCaches,
  peekCachedQuery,
  prefetchCachedQuery,
} from "../helpers/queryCache";
import {
  SquircleLoader,
  ZoomiesLoader,
} from "../components/loading/LoadingPrimitives";
import { calendarAnnotationLabel } from "../helpers/calendarAnnotations";
import {
  calendarMonthBoundaries,
  calendarBoundaryAtPointer,
  calendarDragHasMoved,
  calendarDragEndpoint,
  clampCalendarSelectionEnd,
} from "../helpers/calendarSelection";
import { formatDisplayDate } from "../helpers/displayDate";

import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useState,
  useRef,
} from "react";
import { ModalRoot } from "../components/modal/AppModal";
import type { PointerEvent as ReactPointerEvent, ReactNode } from "react";
import { calculateNights } from "../helpers/bookingHelpers";
import { useLocation, useSearchParams } from "react-router";
import { API_URL } from "../config/api.ts";
import { requestUnsavedModalClose } from "../helpers/modalGuards";
import { formatLocalDate } from "../helpers/bookingHelpers";
import { formatCompactRoomNames, formatShortRoomName } from "../helpers/roomStayHelpers";
import usePageTitle from "../hooks/useTitle";
import { useAuth } from "../context/AuthContext";
import { platformOptions } from "../helpers/options";
// import { dummyBooking } from "./test.tsx";

import "./Calendar.css";

type CalendarBooking = {
  details?: NoteDetails;
  peek?: StaySummary;
  singleAssignment?: boolean;
  swapDisplay?: "original" | "retained" | "changed";
  move?: MovePeriod;
  name: string;
  from: Date;
  to: Date;
  bookingId: string;
  platformId: PlatformId;
  status: booking["status"];
  isUnpaid: boolean;
};

type Room = MoveRoom & {
  bookings: CalendarBooking[];
  blocks?: CalendarRoomBlock[];
  extraSaleAnnotations?: CalendarExtraSaleAnnotation[];
};

type CalendarSelection = {
  startRoomIndex: number;
  endRoomIndex: number;
  startIndex: number;
  endIndex: number;
};

type SelectionChooser = {
  selection: CalendarSelection;
  x: number;
  y: number;
};

const calendarDensityMetrics: Record<
  CalendarDensity,
  {
    dayColumnWidth: string;
    roomRowHeight: string;
    showWeekday: boolean;
    minNightsPillSpan: number;
    minStatusChipSpan: number;
  }
> = {
  compact: {
    dayColumnWidth: "2.75rem",
    roomRowHeight: "2.75rem",
    showWeekday: false,
    minNightsPillSpan: 4,
    minStatusChipSpan: 5,
  },
  comfortable: {
    dayColumnWidth: "4rem",
    roomRowHeight: "3rem",
    showWeekday: true,
    minNightsPillSpan: 3,
    minStatusChipSpan: 4,
  },
  spacious: {
    dayColumnWidth: "4.8rem",
    roomRowHeight: "3rem",
    showWeekday: true,
    minNightsPillSpan: 3,
    minStatusChipSpan: 4,
  },
};

const statusLabelMap: Record<booking["status"], string> = {
  booked: "รอเช็คอิน",
  checkedIn: "เข้าพัก",
  checkedOut: "เช็คเอาท์",
  cancelled: "ยกเลิก",
  noShow: "No-show",
};

const statusColorMap: Record<booking["status"], string> = {
  booked: "#00ADEF",
  checkedIn: "var(--green)",
  checkedOut: "#64748b",
  cancelled: "var(--red)",
  noShow: "var(--red)",
};

const roomTypeColorMap: Record<string, string> = {
  balcony: "#f29393",
  window: "#91cfa5",
  "pottery 1": "#eed58a",
  "pottery 2": "#add8e6",
  siesta: "#91b9df",
  marquisette: "#a8ddc3",
  homespan: "#c4c9cf",
  veranda: "#ebb6c8",
  wicker: "#e8cf82",
};

const getRoomTypeKey = (roomId: string) => {
  const roomType = roomId
    .trim()
    .toLowerCase()
    .replace(/\s*\d+$/, "");

  return roomType === "balcony" || roomType === "window"
    ? "balcony-window"
    : roomType;
};

const getRoomTypeColor = (roomId: string) => {
  const normalizedRoomId = roomId.trim().toLowerCase();
  const roomType = normalizedRoomId.replace(/\s+\d+$/, "");

  return (
    roomTypeColorMap[normalizedRoomId] ??
    roomTypeColorMap[roomType] ??
    "#d2ccc3"
  );
};

const getRoomTypeTint = (roomId: string) =>
  `color-mix(in srgb, ${getRoomTypeColor(roomId)} 10%, white)`;

type CalendarLegendItem = {
  label: string;
  color: string;
  type?: "accent";
};

const calendarLegendItems: CalendarLegendItem[] = [
  { label: "รอเช็คอิน", color: "#00ADEF" },
  { label: "เข้าพัก", color: statusColorMap.checkedIn },
  { label: "เช็คเอาท์", color: statusColorMap.checkedOut },
  { label: "ยกเลิก / No-show", color: statusColorMap.cancelled },
  { label: "ค้างชำระ", color: "#ff5269", type: "accent" },
];

const sourceLegendItems: CalendarLegendItem[] = platformOptions.map(
  (platform) => ({
    label: platform.label,
    color: platform.color,
  }),
);

const weekdayFormatter = new Intl.DateTimeFormat("en-US", {
  weekday: "short",
  calendar: "gregory",
});
const dayNumberFormatter = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  calendar: "gregory",
});
const monthLabelFormatter = new Intl.DateTimeFormat("en-GB", {
  month: "long",
  year: "numeric",
  calendar: "gregory",
});

const getDateInMonth = (year: number, month: number) =>
  new Date(year, month + 1, 0).getDate();

// Project API timestamps onto the same date keys used by room availability.
const calendarDate = (value: Date | string) =>
  new Date(`${bangkokStayDate(value)}T00:00:00`);

const Calendar = () => {
  usePageTitle("HostelFlow · ปฏิทิน");
  const { user, login } = useAuth();
  const today = calendarDate(new Date());
  const calendarColorMode =
    user?.settings.calendarColorMode || defaultUserSettings.calendarColorMode;
  const calendarDensity: CalendarDensity =
    user?.settings.calendarDensity &&
    user.settings.calendarDensity in calendarDensityMetrics
      ? user.settings.calendarDensity
      : defaultUserSettings.calendarDensity;
  const calendarBookingPeek =
    user?.settings.calendarBookingPeek ?? defaultUserSettings.calendarBookingPeek;
  const calendarShowNoteIndicator =
    user?.settings.calendarShowNoteIndicator ??
    defaultUserSettings.calendarShowNoteIndicator;
  const calendarHighlightMoved =
    user?.settings.calendarHighlightMoved ??
    defaultUserSettings.calendarHighlightMoved;
  const calendarLegend = [
    ...(calendarColorMode === "source"
      ? sourceLegendItems
      : calendarLegendItems),
    { label: "บล็อกห้อง", color: "#64748b" },
  ];
  const densityMetrics = calendarDensityMetrics[calendarDensity];
  const { dayColumnWidth, roomRowHeight } = densityMetrics;
  const dateFormat = user?.settings.dateFormat || "dd/MM/yyyy";

  const timelineRef = useRef<HTMLDivElement>(null);
  const monthPickerRef = useRef<HTMLSpanElement>(null);
  const appearancePickerRef = useRef<HTMLSpanElement>(null);
  const densitySaveTimerRef = useRef<number | undefined>(undefined);
  const densityRollbackUserRef = useRef<typeof user>(null);
  const selectionChooserRef = useRef<HTMLDivElement>(null);
  const selectionChooserFirstActionRef = useRef<HTMLButtonElement>(null);
  const dragRef = useRef<{
    pointerId: number;
    anchorRoomIndex: number;
    currentRoomIndex: number;
    anchorIndex: number;
    currentIndex: number;
    dragged: boolean;
    startX: number;
    startY: number;
  } | null>(null);
  const suppressNextClickRef = useRef(false);
  const location = useLocation();
  const [searchParams] = useSearchParams();
  const targetRoomId = searchParams.get("room")?.trim() || "";
  const targetBookingId = searchParams.get("booking")?.trim() || "";
  const targetDate = searchParams.get("date")?.trim() || "";
  const targetDateParts = useMemo(
    () => targetDate.match(/^(\d{4})-(\d{2})-(\d{2})$/),
    [targetDate],
  );
  const [addBookingIsOpen, setAddBookingIsOpen] = useState(false);
  const [addBookingIsDirty, setAddBookingIsDirty] = useState(false);
  const [pendingUnsavedClose, setPendingUnsavedClose] = useState<
    (() => void) | null
  >(null);
  const [addBookingClickInfo, setAddBookingClickInfo] = useState<{
    checkIn: string | null;
    checkOut?: string | null;
    roomId: string | null;
    roomIds?: string[];
  }>({
    checkIn: null,
    roomId: null,
  });
  const [month, setMonth] = useState(today.getMonth()); // JS MONTH 0=Jan 1=Feb 4=May
  const [year, setYear] = useState(today.getFullYear());
  const [isMonthPickerOpen, setIsMonthPickerOpen] = useState(false);
  const [isAppearanceOpen, setIsAppearanceOpen] = useState(false);
  const [lastUpdated, setLastUpdated] = useState<Date | null>(null);
  const [highlightedRoomDate, setHighlightedRoomDate] = useState("");
  const [searchAnnouncement, setSearchAnnouncement] = useState("");
  const [dragSelection, setDragSelection] = useState<CalendarSelection | null>(
    null,
  );
  const [selectionChooser, setSelectionChooser] =
    useState<SelectionChooser | null>(null);
  const [newRoomBlock, setNewRoomBlock] = useState<{
    roomIds: string[];
    from: string;
    to: string;
  } | null>(null);
  const [viewRoomBlock, setViewRoomBlock] = useState<CalendarRoomBlock | null>(
    null,
  );
  const [newExtraSaleAnnotation, setNewExtraSaleAnnotation] =
    useState<NewExtraSaleAnnotation | null>(null);
  const [viewExtraSaleAnnotation, setViewExtraSaleAnnotation] =
    useState<CalendarExtraSaleAnnotation | null>(null);
  const handledRoomDateRef = useRef("");
  const [viewBookingBooking, setViewBookingBooking] = useState<booking | null>(
    null,
  );
  const [confirmationModalIsOpen, setConfirmationModalIsOpen] = useState<{
    isOpen: boolean;
    booking: booking | null;
  }>({
    isOpen: false,
    booking: null,
  });

  const calendarDays: Date[] = useMemo(() => {
    return Array.from(
      { length: getDateInMonth(year, month) },
      (_, i) => new Date(year, month, i + 1),
    );
  }, [month, year]); // [new Date(1,1,1), new Date(1,1,1), ...]
  const calendarBoundaries = useMemo(
    () => calendarMonthBoundaries(year, month),
    [year, month],
  );

  const todayIndex = calendarDays.findIndex(
    (day) =>
      day.getFullYear() === today.getFullYear() &&
      day.getMonth() === today.getMonth() &&
      day.getDate() === today.getDate(),
  );

  const [rooms, setRooms] = useState<Room[]>([]);
  const roomsRef = useRef<Room[]>(rooms);
  roomsRef.current = rooms;

  const {
    recentMoves,
    recentMoveMap,
    recordMoves,
    clearMoves,
  } = useRecentCalendarMoves();
  const [pulsingBookingId, setPulsingBookingId] = useState<string | null>(null);
  const pulseTimerRef = useRef<number | undefined>(undefined);
  const handledBookingTargetRef = useRef("");

  useEffect(() => {
    return () => {
      window.clearTimeout(pulseTimerRef.current);
    };
  }, []);

  const focusMovedBooking = useCallback((bookingId: string) => {
    const wrapper = timelineRef.current;
    if (!wrapper) return;
    const target = wrapper.querySelector<HTMLElement>(
      `.timeline__bookedRoomItem[data-booking-id="${CSS.escape(bookingId)}"]`,
    );
    if (!target) {
      toast("การจองนี้ไม่ได้อยู่ในเดือนที่กำลังแสดง");
      return;
    }
    target.scrollIntoView({ behavior: "smooth", block: "center", inline: "center" });
    setPulsingBookingId(bookingId);
    window.clearTimeout(pulseTimerRef.current);
    pulseTimerRef.current = window.setTimeout(() => {
      setPulsingBookingId(null);
    }, 1250);
  }, []);

  const [noteTarget, setNoteTarget] = useState<NoteTarget | null>(null);
  const { peek, bindPeek, leavePeek, keepPeek, dismiss: dismissPeek } = useBookingPeek();

  const updateNote = (id: string, details: NoteDetails) => {
    setRooms(current => current.map(room => {
      if (!room.bookings.some(bar => bar.bookingId === id)) return room;
      return {
        ...room,
        bookings: room.bookings.map(bar => bar.bookingId === id ? { ...bar, details } : bar),
      };
    }));
  };

  const [calendarLoading, setCalendarLoading] = useState(true);
  const [loadedMonthKey, setLoadedMonthKey] = useState("");
  const calendarRequestIdRef = useRef(0);
  const activeMonthKey = calendarQueryKey(year, month);
  const [syncFailure, setSyncFailure] = useState<{ attempts: number; projected: boolean } | null>(null);
  const getRooms = useCallback(
    async (options: { force?: boolean; saved?: SavedMoves } = {}) => {
      const { force = false } = options;
      const cacheKey = activeMonthKey;
      const requestId = ++calendarRequestIdRef.current;

      if (!force) {
        const cached = peekCachedQuery<typeof rooms>(cacheKey, 30_000);
        if (cached) {
          setRooms(cached.data);
          setLoadedMonthKey(cacheKey);
          setLastUpdated(new Date(cached.fetchedAt));
          if (cached.isFresh) {
            setSyncFailure(null);
            setCalendarLoading(false);
            return;
          }
        }
      }

      setCalendarLoading(true);
      try {
        const data = await fetchCachedQuery(
          cacheKey,
          async () => {
            const response = await axios.get(
              `${API_URL}/bookings/getMonthCalendar?month=${month}&year=${year}&notes=1&peek=1`,
              { withCredentials: true, timeout: 10000 },
            );
            return response.data;
          },
          { ttlMs: 30_000, force },
        );

        if (requestId !== calendarRequestIdRef.current) {
          return;
        }
        setSyncFailure(null);
        setRooms(data);
        setLoadedMonthKey(cacheKey);
        setLastUpdated(new Date());
      } catch (err) {
        if (axios.isCancel(err) || requestId !== calendarRequestIdRef.current) return;
        const saved = options.saved;
        if (saved) setRooms(current => projectSavedMoves(current, saved));
        setSyncFailure(previous => ({
          attempts: (previous?.attempts ?? 0) + 1,
          projected: !!saved || !!previous?.projected,
        }));
        throw err;
      } finally {
        if (requestId === calendarRequestIdRef.current) {
          setCalendarLoading(false);
        }
      }
    },
    [activeMonthKey, month, setLastUpdated, setRooms, setCalendarLoading, setLoadedMonthKey, year],
  );

  const refreshRooms = useCallback(() => {
    invalidateOperationalCaches();
    return getRooms({ force: true });
  }, [getRooms]);

  const showCalendarLoadError = useCallback((err: unknown) => {
    toast.error(
      getApiErrorMessage(err, "ไม่สามารถโหลดตารางห้องได้ กรุณาลองใหม่อีกครั้ง"),
    );
  }, []);

  const refreshAfterMove = useCallback(async (saved?: SavedMoves) => {
    if (saved?.length) {
      const currentRooms = roomsRef.current;
      recordMoves(saved, (bookingId) => {
        for (const room of currentRooms) {
          const match = room.bookings.find((bar) => bar.bookingId === bookingId);
          if (match) return match.name;
        }
        return undefined;
      });
    }
    invalidateOperationalCaches();
    // Save and refresh are separate outcomes. Only retry the read.
    await getRooms({ force: true, saved }).catch(() => undefined);
  }, [getRooms, recordMoves]);

  const retryCalendar = useCallback(() => {
    void getRooms({ force: true }).catch(() => undefined);
  }, [getRooms]);

  useEffect(() => {
    if (!syncFailure || calendarLoading) return;
    const delay = Math.min(30000, 1500 * 2 ** (syncFailure.attempts - 1));
    const timer = window.setTimeout(retryCalendar, delay);
    window.addEventListener("online", retryCalendar);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("online", retryCalendar);
    };
  }, [syncFailure, calendarLoading, retryCalendar]);

  const { saving: savingMove, saveImmediate, setUndoPaused } = useImmediateRoomMove(refreshAfterMove);
  const { beginMove, rejectMove, attachBar, attachGroupBar, preview, pending, close: closeMove, complete: completeMove, suppressClickRef } =
    useCalendarRoomMove(rooms, !syncFailure && !savingMove && !calendarLoading && loadedMonthKey === activeMonthKey, saveImmediate);
  useLayoutEffect(() => {
    setUndoPaused(!!noteTarget || savingMove || !!pending || !!syncFailure || calendarLoading);
  }, [savingMove, pending, syncFailure, calendarLoading, noteTarget, setUndoPaused]);

  const swapState = useRoomSwap(
    pending ?? (preview && preview.targetRow >= 0 ? preview.move : null), Boolean(pending),
  );
  const swapOption = swapState.option;
  const swapAnchor = swapOption ? (pending ?? preview?.move)?.bookingId : undefined;
  const [modalMovePreview, setModalMovePreview] = useState<{
    roomIds: string[];
    effective: string;
    conflict: boolean | null;
  } | null>(null);
  const businessDay = formatLocalDate(today);

  const selectionDates = (selection: CalendarSelection) => {
    const startIndex = Math.min(selection.startIndex, selection.endIndex);
    const endIndex = Math.max(selection.startIndex, selection.endIndex);
    const startRoomIndex = Math.min(
      selection.startRoomIndex,
      selection.endRoomIndex,
    );
    const endRoomIndex = Math.max(
      selection.startRoomIndex,
      selection.endRoomIndex,
    );
    return {
      roomIds: rooms
        .slice(startRoomIndex, endRoomIndex + 1)
        .map((room) => room.roomId),
      from: formatLocalDate(calendarBoundaries[startIndex]),
      to: formatLocalDate(calendarBoundaries[endIndex]),
    };
  };

  const nightIsUnavailable = (roomId: string, dayIndex: number) => {
    const day = calendarDays[dayIndex];
    const nextDay = new Date(day);
    nextDay.setDate(nextDay.getDate() + 1);
    const room = rooms.find((item) => item.roomId === roomId);
    if (!room) return true;

    return [...room.bookings, ...(room.blocks || [])].some((item) => {
      const from = calendarDate(item.from);
      const to = calendarDate(item.to);
      return from < nextDay && to > day;
    });
  };

  const clampSelectionEnd = (
    roomIds: string[],
    anchorIndex: number,
    requestedIndex: number,
  ) =>
    clampCalendarSelectionEnd(anchorIndex, requestedIndex, (index) =>
      roomIds.some((roomId) => nightIsUnavailable(roomId, index)),
    );

  const selectionRangeIsUnavailable = (
    roomId: string,
    startIndex: number,
    endIndex: number,
  ) => {
    const start = Math.min(startIndex, endIndex);
    const end = Math.max(startIndex, endIndex);
    for (let index = start; index < end; index += 1) {
      if (nightIsUnavailable(roomId, index)) return true;
    }
    return false;
  };

  const clampSelectionRoomIndex = (
    anchorRoomIndex: number,
    requestedRoomIndex: number,
    startIndex: number,
    endIndex: number,
  ) => {
    const direction = requestedRoomIndex >= anchorRoomIndex ? 1 : -1;
    let currentRoomIndex = anchorRoomIndex;

    for (
      let roomIndex = anchorRoomIndex + direction;
      direction > 0
        ? roomIndex <= requestedRoomIndex
        : roomIndex >= requestedRoomIndex;
      roomIndex += direction
    ) {
      const room = rooms[roomIndex];
      if (
        !room ||
        selectionRangeIsUnavailable(room.roomId, startIndex, endIndex)
      ) {
        break;
      }
      currentRoomIndex = roomIndex;
    }

    return currentRoomIndex;
  };

  const dayIndexAtPointer = (clientX: number) => {
    const headers = Array.from(
      timelineRef.current?.querySelectorAll<HTMLElement>("[data-day]") || [],
    );
    return calendarBoundaryAtPointer(
      headers.map((header) => header.getBoundingClientRect()),
      clientX,
    );
  };

  const roomIndexAtPointer = (clientY: number) => {
    const labels = Array.from(
      timelineRef.current?.querySelectorAll<HTMLElement>(
        "[data-selection-room-index]",
      ) || [],
    );
    if (!labels.length) return null;

    const containing = labels.find((label) => {
      const rect = label.getBoundingClientRect();
      return clientY >= rect.top && clientY <= rect.bottom;
    });
    if (containing) return Number(containing.dataset.selectionRoomIndex);

    const firstRect = labels[0].getBoundingClientRect();
    if (clientY < firstRect.top) return 0;
    return labels.length - 1;
  };

  const handleSelectionPointerDown = (
    event: ReactPointerEvent<HTMLDivElement>,
    emptyCell: HTMLDivElement,
    roomIndex: number,
    dayIndex: number,
  ) => {
    if (event.pointerType === "touch" || event.button !== 0) return;
    const roomId = rooms[roomIndex]?.roomId;
    if (!roomId || nightIsUnavailable(roomId, dayIndex)) return;
    suppressNextClickRef.current = false;
    setSelectionChooser(null);
    setDragSelection(null);
    dragRef.current = {
      pointerId: event.pointerId,
      anchorRoomIndex: roomIndex,
      currentRoomIndex: roomIndex,
      anchorIndex: dayIndex,
      currentIndex: dayIndex,
      dragged: false,
      startX: event.clientX,
      startY: event.clientY,
    };
    // Capture on the cell so a stationary click can still be delegated from it.
    emptyCell.setPointerCapture(event.pointerId);
  };

  const handleSelectionPointerMove = (
    event: ReactPointerEvent<HTMLDivElement>,
  ) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    const wasDragged = drag.dragged;
    if (
      !wasDragged &&
      !calendarDragHasMoved(drag.startX, drag.startY, event.clientX, event.clientY)
    ) return;
    drag.dragged = true;
    const boundary = dayIndexAtPointer(event.clientX);
    const requestedRoomIndex = roomIndexAtPointer(event.clientY);
    if (boundary === null || requestedRoomIndex === null) return;
    const requestedIndex = calendarDragEndpoint(drag.anchorIndex, boundary);
    const anchorRoomId = rooms[drag.anchorRoomIndex]?.roomId;
    if (!anchorRoomId) return;

    let currentIndex = clampSelectionEnd(
      [anchorRoomId],
      drag.anchorIndex,
      requestedIndex,
    );
    const currentRoomIndex = clampSelectionRoomIndex(
      drag.anchorRoomIndex,
      requestedRoomIndex,
      drag.anchorIndex,
      currentIndex,
    );
    const selectedRoomIds = rooms
      .slice(
        Math.min(drag.anchorRoomIndex, currentRoomIndex),
        Math.max(drag.anchorRoomIndex, currentRoomIndex) + 1,
      )
      .map((room) => room.roomId);
    currentIndex = clampSelectionEnd(
      selectedRoomIds,
      drag.anchorIndex,
      requestedIndex,
    );
    if (
      wasDragged &&
      drag.currentIndex === currentIndex &&
      drag.currentRoomIndex === currentRoomIndex
    ) {
      return;
    }
    drag.currentIndex = currentIndex;
    drag.currentRoomIndex = currentRoomIndex;
    setDragSelection(
      currentIndex === drag.anchorIndex
        ? null
        : {
            startRoomIndex: drag.anchorRoomIndex,
            endRoomIndex: currentRoomIndex,
            startIndex: drag.anchorIndex,
            endIndex: currentIndex,
          },
    );
  };

  const finishSelection = (event: ReactPointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    dragRef.current = null;

    if (!drag.dragged) {
      setDragSelection(null);
      return;
    }
    suppressNextClickRef.current = true;
    if (drag.currentIndex === drag.anchorIndex) {
      setDragSelection(null);
      return;
    }
    const selection = {
      startRoomIndex: drag.anchorRoomIndex,
      endRoomIndex: drag.currentRoomIndex,
      startIndex: drag.anchorIndex,
      endIndex: drag.currentIndex,
    };
    setDragSelection(selection);
    setSelectionChooser({
      selection,
      x: 0,
      y: 0,
    });
  };

  const cancelSelection = () => {
    dragRef.current = null;
    setDragSelection(null);
  };

  const renderedDayHeaders = useMemo(
    () =>
      calendarDays.map((day, i) => {
        const weekday = weekdayFormatter.format(day);
        const dateLabel = dayNumberFormatter.format(day);

        return (
          <div
            className="timeline__item timeline__dateItem"
            key={i}
            data-day={i}
            data-swap-day={formatLocalDate(day)}
            style={{ gridRow: 1 }}
          >
            <p style={i === todayIndex ? { color: "var(--calendar-today-color)" } : undefined}>
              {dateLabel}
            </p>
            {densityMetrics.showWeekday && (
              <p
                style={
                  i === todayIndex
                    ? { color: "var(--calendar-today-color)", fontWeight: 600 }
                    : { fontWeight: 600 }
                }
              >
                {weekday}
              </p>
            )}
          </div>
        );
      }),
    [calendarDays, densityMetrics.showWeekday, todayIndex],
  );

  const calendarDayMeta = useMemo(
    () =>
      calendarDays.map((day, dayIndex) => ({
        day,
        dayIndex,
        dateKey: formatLocalDate(day),
        titleDate: day.toDateString(),
        isToday: dayIndex === todayIndex,
      })),
    [calendarDays, todayIndex],
  );

  const {
    roomLabelsAndSeparators,
    mergedBookingBlocks,
    roomBlockElements,
    extraSaleAnnotationElements,
    timelineGridRows,
    roomGridRows,
  } = useMemo(() => {
    const nextRoomLabelsAndSeparators: ReactNode[] = [];
    const nextMergedBookingBlocks: ReactNode[] = [];
    // The API sends note text once, even for split stays and multi-bed groups.
    const notes = new Map<string, NoteDetails>();
    const stays = new Map<string, StaySummary>();
    for (const room of rooms) {
      for (const bar of room.bookings) {
        if (bar.peek) stays.set(bar.bookingId, bar.peek);
        if (bar.details) notes.set(bar.bookingId, bar.details);
      }
    }
    const nextRoomBlockElements: ReactNode[] = [];
    const nextExtraSaleAnnotationElements: ReactNode[] = [];
    const nextTimelineGridRows: string[] = [roomRowHeight];
    const nextRoomGridRows: number[] = [];
    let roomTypeSeparatorCount = 0;

    const monthStart = new Date(year, month, 1);
    const monthEnd = new Date(year, month + 1, 1);

    const getVisibleRangePosition = (
      fromValue: string | Date,
      toValue: string | Date,
    ) => {
      const from = calendarDate(fromValue);
      const to = calendarDate(toValue);
      if (to <= monthStart || from >= monthEnd) return null;

      const visibleStart = from < monthStart ? monthStart : from;
      const visibleEnd = to > monthEnd ? monthEnd : to;
      const startingDate = visibleStart.getDate() - 1;
      const span = calculateNights(visibleStart, visibleEnd);
      if (span <= 0) return null;

      return {
        from,
        to,
        startingDate,
        span,
        continuesBefore: from < monthStart,
        continuesAfter: to > monthEnd,
      };
    };

    type VisibleRangePosition = NonNullable<
      ReturnType<typeof getVisibleRangePosition>
    >;

    const roomBlocksById = new Map<
      string,
      { block: CalendarRoomBlock; roomIndex: number; position: VisibleRangePosition }[]
    >();
    const bookingBlocksBySegment = new Map<
      string,
      { booking: CalendarBooking; roomIndex: number; position: VisibleRangePosition }[]
    >();

    rooms.forEach((room, roomIndex) => {
      const startsNewRoomType =
        roomIndex > 0 &&
        getRoomTypeKey(room.roomId) !==
          getRoomTypeKey(rooms[roomIndex - 1].roomId);

      if (startsNewRoomType) {
        roomTypeSeparatorCount += 1;
        nextTimelineGridRows.push("1.1rem");
        nextRoomLabelsAndSeparators.push(
          <div
            className="timeline__roomTypeSeparator"
            key={`room-type-separator-${room.roomId}`}
            style={{
              gridColumn: "1 / -1",
              gridRow: roomIndex + 1 + roomTypeSeparatorCount,
            }}
            aria-hidden="true"
          />,
        );
      }

      nextTimelineGridRows.push(roomRowHeight);
      const gridRow = roomIndex + 2 + roomTypeSeparatorCount;
      nextRoomGridRows.push(gridRow);

      nextRoomLabelsAndSeparators.push(
        <div
          className="timeline__item timeline__roomIdItem"
          data-selection-room-index={roomIndex}
          style={{
            gridColumn: "1",
            gridRow,
            backgroundColor: getRoomTypeTint(room.roomId),
          }}
          key={room.roomId}
        >
          <span
            aria-hidden="true"
            className="timeline__roomColorTab"
            style={{ backgroundColor: getRoomTypeColor(room.roomId) }}
          />
          <p aria-label={room.roomId}>
            <span className="timeline__roomNameFull" aria-hidden="true">
              {room.roomId}
            </span>
            <span className="timeline__roomNameShort" aria-hidden="true">
              {formatShortRoomName(room.roomId)}
            </span>
          </p>
        </div>,
      );

      const addBar = (booking: CalendarBooking, row: number) => {
        const position = getVisibleRangePosition(booking.from, booking.to);
        if (!position) return;
        const segmentKey = [
          booking.bookingId, position.from.getTime(), position.to.getTime(),
          // Preserve the original DOM node and its pointer capture throughout hover.
          booking.swapDisplay === "original" ? "" : booking.swapDisplay ?? "",
        ].join("::");
        const entries = bookingBlocksBySegment.get(segmentKey) ?? [];
        entries.push({ booking, roomIndex: row, position });
        bookingBlocksBySegment.set(segmentKey, entries);
      };

      room.bookings.forEach((booking: CalendarBooking) => {
        const person = swapOption?.people.find(p => p.bookingId === booking.bookingId);
        if (!person) {
          addBar(booking, roomIndex);
          return;
        }
        addBar({ ...booking, swapDisplay: "original" }, roomIndex);
        for (const piece of projectSwapBar(room.roomId, booking, person.legs)) {
          const row = rooms.findIndex(r => r.roomId === piece.roomId);
          if (row >= 0) addBar({
            ...booking, from: new Date(piece.from), to: new Date(piece.to),
            swapDisplay: piece.changed ? "changed" : "retained",
          }, row);
        }
      });

      (room.blocks || []).forEach((block) => {
        const position = getVisibleRangePosition(block.from, block.to);
        if (!position) return;

        const existing = roomBlocksById.get(block.blockId);
        if (existing) {
          existing.push({ block, roomIndex, position });
        } else {
          roomBlocksById.set(block.blockId, [{ block, roomIndex, position }]);
        }
      });

      (room.extraSaleAnnotations || []).forEach((annotation) => {
        const position = getVisibleRangePosition(annotation.from, annotation.to);
        if (!position) return;
        const label = calendarAnnotationLabel(
          annotation.kind,
          annotation.customReason,
        );
        nextExtraSaleAnnotationElements.push(
          <button
            type="button"
            className="timeline__item timeline__extraSaleAnnotation"
            style={{
              gridColumn: `${position.startingDate + 2} / span ${position.span}`,
              gridRow,
              borderTopLeftRadius: position.continuesBefore ? 0 : undefined,
              borderBottomLeftRadius: position.continuesBefore ? 0 : undefined,
              borderTopRightRadius: position.continuesAfter ? 0 : undefined,
              borderBottomRightRadius: position.continuesAfter ? 0 : undefined,
            }}
            key={`${annotation.annotationId}-${room.roomId}`}
            title={`${label} · ${room.roomId}${annotation.note ? ` · ${annotation.note}` : ""}`}
            aria-label={`${label} ห้อง ${room.roomId} ช่วง ${formatDisplayDate(annotation.from, dateFormat)} ถึง ${formatDisplayDate(annotation.to, dateFormat)}`}
            onClick={() => setViewExtraSaleAnnotation(annotation)}
          >
            <span>{label}</span>
          </button>,
        );
      });
    });

    roomBlocksById.forEach((items, blockId) => {
      const sortedItems = [...items].sort((a, b) => a.roomIndex - b.roomIndex);
      const rowGroups: {
        block: CalendarRoomBlock;
        position: VisibleRangePosition;
        roomIndexes: number[];
      }[] = [];

      sortedItems.forEach((item) => {
        const currentGroup = rowGroups[rowGroups.length - 1];
        const previousRoomIndex =
          currentGroup?.roomIndexes[currentGroup.roomIndexes.length - 1];
        if (
          currentGroup &&
          previousRoomIndex !== undefined &&
          nextRoomGridRows[item.roomIndex] ===
            nextRoomGridRows[previousRoomIndex] + 1
        ) {
          currentGroup.roomIndexes.push(item.roomIndex);
        } else {
          rowGroups.push({
            block: item.block,
            position: item.position,
            roomIndexes: [item.roomIndex],
          });
        }
      });

      rowGroups.forEach((group, groupIndex) => {
        const { position } = group;
        nextRoomBlockElements.push(
          <button
            type="button"
            className="timeline__item timeline__roomBlockItem"
            style={{
              gridColumn: `${position.startingDate + 2} / span ${position.span}`,
              gridRow: `${nextRoomGridRows[group.roomIndexes[0]]} / span ${group.roomIndexes.length}`,
              borderTopLeftRadius: position.continuesBefore ? 0 : "0.5rem",
              borderBottomLeftRadius: position.continuesBefore ? 0 : "0.5rem",
              borderTopRightRadius: position.continuesAfter ? 0 : "0.5rem",
              borderBottomRightRadius: position.continuesAfter ? 0 : "0.5rem",
            }}
            key={`${blockId}-${groupIndex}`}
            title={`บล็อก: ${group.block.reason}`}
            onClick={() => setViewRoomBlock(group.block)}
          >
            <i className="bx bx-block" aria-hidden="true" />
            <span>
              บล็อก
              {group.block.roomIds && group.block.roomIds.length > 1
                ? ` · ${group.block.roomIds.length} เตียง`
                : ""}
            </span>
          </button>,
        );
      });
    });

    bookingBlocksBySegment.forEach((items, segmentKey) => {
      const sortedItems = [...items].sort((a, b) => a.roomIndex - b.roomIndex);
      const rowGroups: {
        booking: CalendarBooking;
        position: VisibleRangePosition;
        roomIndexes: number[];
      }[] = [];

      sortedItems.forEach((item) => {
        const currentGroup = rowGroups[rowGroups.length - 1];
        const previousRoomIndex =
          currentGroup?.roomIndexes[currentGroup.roomIndexes.length - 1];

        if (
          currentGroup &&
          previousRoomIndex !== undefined &&
          nextRoomGridRows[item.roomIndex] ===
            nextRoomGridRows[previousRoomIndex] + 1
        ) {
          currentGroup.roomIndexes.push(item.roomIndex);
          return;
        }

        rowGroups.push({
          booking: item.booking,
          position: item.position,
          roomIndexes: [item.roomIndex],
        });
      });

      rowGroups.forEach((group, groupIndex) => {
        const { booking, position } = group;
        const nights = calculateNights(position.from, position.to);
        const gridRow = `${nextRoomGridRows[group.roomIndexes[0]]} / span ${
          group.roomIndexes.length
        }`;
        const { minNightsPillSpan, minStatusChipSpan } = densityMetrics;
        const showStatusChip = position.span >= minStatusChipSpan;
        const showNightsPill = position.span >= minNightsPillSpan;

        const immovableReason = getImmovableReason(
          booking,
          formatLocalDate(monthEnd),
          businessDay,
        );
        const movable = immovableReason === null;
        const details = notes.get(booking.bookingId) ?? { note: "", pinned: false };
        const hasNote = Boolean(details.note.trim());
        const gridColumn = `${position.startingDate + 2} / span ${position.span}`;
        const roomNames = () => formatCompactRoomNames(group.roomIndexes.map(i => rooms[i].roomId));
        const noteFor = (anchor: HTMLElement): NoteTarget => ({
          anchor, details, name: booking.name, bookingId: booking.bookingId,
        });
        const movedEntry = recentMoveMap.get(booking.bookingId);
        const isRecentlyMoved = !booking.swapDisplay && calendarHighlightMoved && Boolean(movedEntry);
        const isMovePulsing = !booking.swapDisplay && pulsingBookingId === booking.bookingId;
        const hover = booking.swapDisplay || !calendarBookingPeek ? {} : bindPeek(() => ({
          name: booking.name, bookingId: booking.bookingId, details, noteFor,
          rooms: roomNames(), status: statusLabelMap[booking.status], statusKey: booking.status,
          channel: platformMap[booking.platformId].label,
          from: bangkokStayDate(booking.from), to: bangkokStayDate(booking.to), nights,
          stay: stays.get(booking.bookingId), unpaid: booking.isUnpaid,
          movedFrom: movedEntry?.fromRooms,
        }));
        nextMergedBookingBlocks.push(
          <div
            role="button"
            tabIndex={booking.swapDisplay ? -1 : 0}
            onKeyDown={(event) => {
              if (event.key === "Enter" || event.key === " ") {
                event.preventDefault();
                event.currentTarget.click();
              }
            }}
            data-movable={movable || undefined}
            data-has-note={!booking.swapDisplay && calendarShowNoteIndicator && hasNote ? "true" : undefined}
            data-recently-moved={isRecentlyMoved ? "true" : undefined}
            data-recent-pulse={isMovePulsing ? "true" : undefined}
            data-swap-display={booking.swapDisplay}
            data-move-preview={booking.swapDisplay === "changed" && booking.bookingId === swapAnchor || undefined}
            aria-hidden={booking.swapDisplay ? true : undefined}
            onPointerDown={
              movable
                ? (event) => beginMove(event, booking)
                : (event) => rejectMove(event, immovableReason)
            }
            className={`timeline__item timeline__bookedRoomItem${
              booking.isUnpaid ? " timeline__bookedRoomItem--unpaid" : ""
            }`}
            data-booking-id={booking.bookingId}
            {...hover}
            aria-label={`${booking.name} · ${statusLabelMap[booking.status]} (${nights} คืน) · ${
              movable ? "ลากขึ้นหรือลงเพื่อย้ายห้อง" : immovableReason
            }`}
            style={{
              gridColumn,
              gridRow,
              backgroundColor:
                calendarColorMode === "source"
                  ? platformMap[booking.platformId].color
                  : statusColorMap[booking.status],
              borderTopLeftRadius: position.continuesBefore ? 0 : "0.5rem",
              borderBottomLeftRadius: position.continuesBefore ? 0 : "0.5rem",
              borderTopRightRadius: position.continuesAfter ? 0 : "0.5rem",
              borderBottomRightRadius: position.continuesAfter ? 0 : "0.5rem",
            }}
            key={`${segmentKey}-${groupIndex}`}
          >
            <p className="timeline__itemText">
              {booking.swapDisplay === "changed" && (
                <i className="bx bx-arrow-right-left timeline__swapIcon" aria-hidden="true" />
              )}
              <span className="timeline__bookingName">{booking.name}</span>
              {showStatusChip && (
                <span className="timeline__statusChip">
                  {statusLabelMap[booking.status]}
                </span>
              )}
              {showNightsPill && (
                <span className="timeline__itemNights">{nights} คืน</span>
              )}
            </p>
          </div>,
        );
        if (!booking.swapDisplay && calendarShowNoteIndicator && hasNote) {
          nextMergedBookingBlocks.push(
            <button
              key={`note-${segmentKey}-${groupIndex}`}
              type="button"
              className="timelineNote"
              style={{ gridColumn, gridRow }}
              aria-label={`ดูโน้ต ${booking.name}`}
              aria-haspopup="dialog"
              {...hover}
              onPointerDown={event => event.stopPropagation()}
              onClick={event => {
                event.stopPropagation();
                setNoteTarget(noteFor(event.currentTarget));
              }}
            />,
          );
        }
      });
    });

    return {
      roomLabelsAndSeparators: nextRoomLabelsAndSeparators,
      mergedBookingBlocks: nextMergedBookingBlocks,
      roomBlockElements: nextRoomBlockElements,
      extraSaleAnnotationElements: nextExtraSaleAnnotationElements,
      timelineGridRows: nextTimelineGridRows,
      roomGridRows: nextRoomGridRows,
    };
  }, [
    beginMove,
    bindPeek,
    setNoteTarget,
    swapOption,
    swapAnchor,
    rejectMove,
    businessDay,
    calendarColorMode,
    calendarBookingPeek,
    calendarShowNoteIndicator,
    calendarHighlightMoved,
    densityMetrics,
    recentMoveMap,
    pulsingBookingId,
    dateFormat,
    month,
    roomRowHeight,
    rooms,
    setViewExtraSaleAnnotation,
    setViewRoomBlock,
    year,
  ]);

  const emptyCellElements = useMemo(() => {
    const cells: ReactNode[] = [];
    rooms.forEach((room, roomIndex) => {
      const gridRow = roomGridRows[roomIndex];
      calendarDayMeta.forEach(({ dayIndex, dateKey, isToday, titleDate }) => {
        const roomDateKey = `${room.roomId}::${dateKey}`;
        const isHighlighted = highlightedRoomDate === roomDateKey;

        cells.push(
          <div
            key={`empty-${room.roomId}-${dayIndex}`}
            className={
              isHighlighted
                ? "timeline__item timeline__emptyCell timeline__emptyCell--searchHighlight"
                : "timeline__item timeline__emptyCell"
            }
            data-room-index={roomIndex}
            data-day-index={dayIndex}
            data-search-room-id={room.roomId}
            data-search-date={dateKey}
            aria-current={isHighlighted ? "true" : undefined}
            style={{
              gridColumn: `${dayIndex + 2}`,
              gridRow,
              backgroundColor: isToday ? "#0000000a" : undefined,
            }}
            title={`Add booking: ${room.roomId} — ${titleDate}`}
          />,
        );
      });
    });
    return cells;
  }, [calendarDayMeta, highlightedRoomDate, roomGridRows, rooms]);

  const selectionGhostElements = useMemo(() => {
    if (!dragSelection) return [];
    const ghosts: ReactNode[] = [];
    const startIndex = Math.min(
      dragSelection.startIndex,
      dragSelection.endIndex,
    );
    const endIndex = Math.max(dragSelection.startIndex, dragSelection.endIndex);
    const startRoomIndex = Math.min(
      dragSelection.startRoomIndex,
      dragSelection.endRoomIndex,
    );
    const endRoomIndex = Math.max(
      dragSelection.startRoomIndex,
      dragSelection.endRoomIndex,
    );
    const selectedNights = endIndex - startIndex;
    const selectedBeds = endRoomIndex - startRoomIndex + 1;
    const rowGroups: number[][] = [];

    for (
      let roomIndex = startRoomIndex;
      roomIndex <= endRoomIndex;
      roomIndex += 1
    ) {
      const currentGroup = rowGroups[rowGroups.length - 1];
      const previousRoomIndex = currentGroup?.[currentGroup.length - 1];
      if (
        currentGroup &&
        previousRoomIndex !== undefined &&
        roomGridRows[roomIndex] === roomGridRows[previousRoomIndex] + 1
      ) {
        currentGroup.push(roomIndex);
      } else {
        rowGroups.push([roomIndex]);
      }
    }

    if (selectedNights > 0) {
      rowGroups.forEach((roomIndexes, groupIndex) => {
        ghosts.push(
          <div
            className="timeline__item timeline__selectionGhost"
            style={{
              gridColumn: `${startIndex + 2} / span ${selectedNights}`,
              gridRow: `${roomGridRows[roomIndexes[0]]} / span ${roomIndexes.length}`,
            }}
            key={`selection-ghost-${groupIndex}`}
            data-selection-ghost
            aria-hidden="true"
          >
            <span className="timeline__selectionGhostLabel">
              <i className="bx bx-fullscreen" aria-hidden="true" />
              <span>
                {selectedBeds > 1 && `${selectedBeds} เตียง · `}
                {selectedNights} คืน
              </span>
            </span>
          </div>,
        );
      });
    }
    return ghosts;
  }, [dragSelection, roomGridRows]);

  const handleTimelinePointerDown = (
    event: ReactPointerEvent<HTMLDivElement>,
  ) => {
    const emptyCell = (event.target as HTMLElement).closest<HTMLDivElement>(
      ".timeline__emptyCell",
    );
    if (!emptyCell) return;
    const roomIndex = Number(emptyCell.dataset.roomIndex);
    const dayIndex = Number(emptyCell.dataset.dayIndex);
    if (Number.isNaN(roomIndex) || Number.isNaN(dayIndex)) return;
    handleSelectionPointerDown(event, emptyCell, roomIndex, dayIndex);
  };

  const handleTimelineClick = (event: React.MouseEvent<HTMLDivElement>) => {
    if (event.detail && suppressClickRef.current) {
      suppressClickRef.current = false;
      return;
    }
    const target = event.target as HTMLElement;
    const bookingEl = target.closest<HTMLElement>("[data-booking-id]");
    if (bookingEl?.dataset.bookingId) {
      setViewBookingBooking({
        bookingId: bookingEl.dataset.bookingId,
      } as booking);
      return;
    }

    const emptyCell = target.closest<HTMLElement>(".timeline__emptyCell");
    if (!emptyCell) return;
    if (suppressNextClickRef.current) {
      suppressNextClickRef.current = false;
      return;
    }
    const roomIndex = Number(emptyCell.dataset.roomIndex);
    const dayIndex = Number(emptyCell.dataset.dayIndex);
    const room = rooms[roomIndex];
    const day = calendarDays[dayIndex];
    if (room && day) {
      handleAddBooking(room.roomId, day);
    }
  };

  const handleAddBooking = (roomId: string, checkIn: Date) => {
    setAddBookingIsOpen(true);
    setAddBookingClickInfo({
      roomId,
      checkIn: formatLocalDate(checkIn),
      checkOut: null,
    });
  };

  const handleAddBookingRange = (selection: CalendarSelection) => {
    const range = selectionDates(selection);
    suppressNextClickRef.current = false;
    setSelectionChooser(null);
    setDragSelection(null);
    setAddBookingClickInfo({
      roomId: range.roomIds[0] || null,
      roomIds: range.roomIds,
      checkIn: range.from,
      checkOut: range.to,
    });
    setAddBookingIsOpen(true);
  };

  const handleCreateRoomBlock = (selection: CalendarSelection) => {
    suppressNextClickRef.current = false;
    setSelectionChooser(null);
    setDragSelection(null);
    setNewRoomBlock(selectionDates(selection));
  };

  const handleCreateExtraSaleAnnotation = (selection: CalendarSelection) => {
    suppressNextClickRef.current = false;
    setSelectionChooser(null);
    setDragSelection(null);
    setNewExtraSaleAnnotation(selectionDates(selection));
  };

  const nextMonth = () => {
    setIsMonthPickerOpen(false);
    if (month < 11) return setMonth(month + 1);

    setYear(year + 1);
    setMonth(0);
  };

  const previousMonth = () => {
    setIsMonthPickerOpen(false);
    if (month - 1 > -1) return setMonth(month - 1);

    setYear(year - 1);
    setMonth(11);
  };

  const updateCalendarSetting = async <
    K extends
      | "calendarBookingPeek"
      | "calendarShowNoteIndicator"
      | "calendarHighlightMoved"
      | "calendarColorMode",
  >(
    key: K,
    value: UserSettings[K],
  ) => {
    if (!user || user.settings[key] === value) return;
    if (key === "calendarBookingPeek" && !value) {
      dismissPeek();
    }

    const previousUser = user;
    login({
      ...user,
      settings: {
        ...user.settings,
        [key]: value,
      },
    });

    try {
      const response = await axios.patch(
        `${API_URL}/auth/me/settings`,
        { [key]: value },
        { withCredentials: true },
      );
      login({
        ...response.data.user,
        settings: {
          ...(response.data.user?.settings || {}),
          [key]: value,
        },
      });
    } catch (error) {
      login(previousUser);
      const message = axios.isAxiosError<{ message?: string }>(error)
        ? error.response?.data.message
        : null;
      toast.error(message || "ไม่สามารถบันทึกการตั้งค่าปฏิทินได้");
    }
  };

  const updateCalendarDensity = (nextDensity: CalendarDensity) => {
    if (!user || nextDensity === calendarDensity) return;
    if (!densityRollbackUserRef.current) {
      densityRollbackUserRef.current = user;
    }

    login({
      ...user,
      settings: {
        ...user.settings,
        calendarDensity: nextDensity,
      },
    });

    window.clearTimeout(densitySaveTimerRef.current);
    densitySaveTimerRef.current = window.setTimeout(async () => {
      const rollbackUser = densityRollbackUserRef.current;
      densityRollbackUserRef.current = null;
      try {
        const response = await axios.patch(
          `${API_URL}/auth/me/settings`,
          { calendarDensity: nextDensity },
          { withCredentials: true },
        );
        login({
          ...response.data.user,
          settings: {
            ...(response.data.user?.settings || {}),
            calendarDensity: nextDensity,
          },
        });
      } catch (error) {
        if (rollbackUser) login(rollbackUser);
        const message = axios.isAxiosError<{ message?: string }>(error)
          ? error.response?.data.message
          : null;
        toast.error(message || "ไม่สามารถบันทึกขนาดปฏิทินได้");
      }
    }, 220);
  };

  useEffect(() => {
    return () => {
      window.clearTimeout(densitySaveTimerRef.current);
    };
  }, []);

  useEffect(() => {
    if (!isAppearanceOpen) return;

    const closeAppearance = (event: MouseEvent) => {
      if (!appearancePickerRef.current?.contains(event.target as Node)) {
        setIsAppearanceOpen(false);
      }
    };
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") setIsAppearanceOpen(false);
    };

    document.addEventListener("mousedown", closeAppearance);
    document.addEventListener("keydown", closeOnEscape);
    return () => {
      document.removeEventListener("mousedown", closeAppearance);
      document.removeEventListener("keydown", closeOnEscape);
    };
  }, [isAppearanceOpen]);

  const selectMonth = (selectedMonth: number) => {
    setMonth(selectedMonth);
    setIsMonthPickerOpen(false);
  };

  useEffect(() => {
    if (!isMonthPickerOpen) return;

    const closeMonthPicker = (event: MouseEvent) => {
      if (!monthPickerRef.current?.contains(event.target as Node)) {
        setIsMonthPickerOpen(false);
      }
    };
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") setIsMonthPickerOpen(false);
    };

    document.addEventListener("mousedown", closeMonthPicker);
    document.addEventListener("keydown", closeOnEscape);
    return () => {
      document.removeEventListener("mousedown", closeMonthPicker);
      document.removeEventListener("keydown", closeOnEscape);
    };
  }, [isMonthPickerOpen]);

  useEffect(() => {
    if (!selectionChooser) return;
    selectionChooserFirstActionRef.current?.focus({ preventScroll: true });

    const dismiss = (event: PointerEvent) => {
      if (!selectionChooserRef.current?.contains(event.target as Node)) {
        suppressNextClickRef.current = false;
        setSelectionChooser(null);
        setDragSelection(null);
      }
    };
    const dismissOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        suppressNextClickRef.current = false;
        setSelectionChooser(null);
        setDragSelection(null);
      }
    };
    document.addEventListener("pointerdown", dismiss);
    document.addEventListener("keydown", dismissOnEscape);
    return () => {
      document.removeEventListener("pointerdown", dismiss);
      document.removeEventListener("keydown", dismissOnEscape);
    };
  }, [selectionChooser]);

  useLayoutEffect(() => {
    if (!selectionChooser || !selectionChooserRef.current) return;
    const ghosts = Array.from(
      timelineRef.current?.querySelectorAll<HTMLElement>(
        "[data-selection-ghost]",
      ) || [],
    );
    if (!ghosts.length) return;

    const ghostRects = ghosts.map((ghost) => ghost.getBoundingClientRect());
    const ghostLeft = Math.min(...ghostRects.map((rect) => rect.left));
    const ghostRight = Math.max(...ghostRects.map((rect) => rect.right));
    const ghostTop = Math.min(...ghostRects.map((rect) => rect.top));
    const ghostBottom = Math.max(...ghostRects.map((rect) => rect.bottom));
    const chooserRect = selectionChooserRef.current.getBoundingClientRect();
    const margin = 8;
    const gap = 10;

    let x = ghostRight + gap;
    if (x + chooserRect.width > window.innerWidth - margin) {
      x = ghostLeft - chooserRect.width - gap;
    }
    x = Math.max(
      margin,
      Math.min(x, window.innerWidth - chooserRect.width - margin),
    );
    const y = Math.max(
      margin,
      Math.min(
        (ghostTop + ghostBottom - chooserRect.height) / 2,
        window.innerHeight - chooserRect.height - margin,
      ),
    );

    setSelectionChooser((current) =>
      current &&
      current.selection === selectionChooser.selection &&
      (current.x !== x || current.y !== y)
        ? { ...current, x, y }
        : current,
    );
  }, [selectionChooser]);

  const activeMonthLabel = useMemo(
    () => monthLabelFormatter.format(new Date(year, month, 1)),
    [month, year],
  );

  const prefetchCalendarMonth = useCallback((targetYear: number, targetMonth: number) => {
    const cacheKey = calendarQueryKey(targetYear, targetMonth);
    prefetchCachedQuery(
      cacheKey,
      async () => {
        const response = await axios.get(
          `${API_URL}/bookings/getMonthCalendar?month=${targetMonth}&year=${targetYear}&notes=1&peek=1`,
          { withCredentials: true },
        );
        return response.data;
      },
      { ttlMs: 30_000 },
    );
  }, []);

  const refreshAfterCalendarMutation = (range?: { from: Date | string; to: Date | string } | null) => {
    invalidateCalendarQueries(range);
    getRooms({ force: true }).catch(showCalendarLoadError);
  };

  useEffect(() => {
    const timeoutId = window.setTimeout(() => {
      getRooms().catch(showCalendarLoadError);
    }, 0);

    return () => {
      window.clearTimeout(timeoutId);
      calendarRequestIdRef.current += 1;
    };
  }, [getRooms, location, showCalendarLoadError]);

  const isfirstRun = useRef(true);
  const hasRooms = rooms.length > 0;
  useEffect(() => {
    const el = timelineRef.current;
    if (!el || !hasRooms || loadedMonthKey !== activeMonthKey || targetDateParts || todayIndex < 0) {
      return;
    }

    const frame = requestAnimationFrame(() => {
      const todayEl = el.querySelector<HTMLElement>(`[data-day="${todayIndex}"]`);
      if (!todayEl) return;
      const roomColWidth =
        el.querySelector<HTMLElement>(".timeline__roomIdItem")?.offsetWidth ?? 0;
      const leadPadding = window.innerWidth <= 760 ? 12 : 40;
      const targetLeft = Math.max(0, todayEl.offsetLeft - roomColWidth - leadPadding);
      el.scrollTo({
        left: targetLeft,
        behavior: isfirstRun.current ? "instant" : "smooth",
      });
      isfirstRun.current = false;
    });

    return () => cancelAnimationFrame(frame);
  }, [activeMonthKey, hasRooms, loadedMonthKey, targetDateParts, todayIndex]);

  useEffect(() => {
    if (!targetDateParts) return;
    const targetYear = Number(targetDateParts[1]);
    const targetMonth = Number(targetDateParts[2]) - 1;
    const targetDay = Number(targetDateParts[3]);
    const validationDate = new Date(targetYear, targetMonth, targetDay);
    if (
      validationDate.getFullYear() !== targetYear ||
      validationDate.getMonth() !== targetMonth ||
      validationDate.getDate() !== targetDay
    ) {
      return;
    }
    const timeoutId = window.setTimeout(() => {
      setYear(targetYear);
      setMonth(targetMonth);
    }, 0);
    return () => window.clearTimeout(timeoutId);
  }, [targetDateParts]);

  useEffect(() => {
    const targetKey = `${targetRoomId}::${targetDate}`;
    if (
      !targetRoomId ||
      !targetDateParts ||
      rooms.length === 0 ||
      handledRoomDateRef.current === targetKey ||
      year !== Number(targetDateParts[1]) ||
      month !== Number(targetDateParts[2]) - 1
    ) {
      return;
    }
    handledRoomDateRef.current = targetKey;
    let highlightTimeoutId = 0;
    const animationFrame = requestAnimationFrame(() => {
      const target = Array.from(
        timelineRef.current?.querySelectorAll<HTMLElement>(
          "[data-search-room-id][data-search-date]",
        ) || [],
      ).find(
        (element) =>
          element.dataset.searchRoomId === targetRoomId &&
          element.dataset.searchDate === targetDate,
      );
      if (!target) {
        setSearchAnnouncement("ไม่พบห้องหรือวันที่ที่ตรงกัน");
        toast.error("ไม่พบห้องหรือวันที่ที่ตรงกัน");
        return;
      }
      setHighlightedRoomDate(targetKey);
      target.scrollIntoView({
        behavior: "smooth",
        block: "center",
        inline: "center",
      });
      setSearchAnnouncement(
        `เลื่อนไปยัง ${targetRoomId} วันที่ ${targetDate} แล้ว`,
      );
      highlightTimeoutId = window.setTimeout(
        () => setHighlightedRoomDate(""),
        4000,
      );
    });
    return () => {
      cancelAnimationFrame(animationFrame);
      window.clearTimeout(highlightTimeoutId);
    };
  }, [month, rooms, targetDate, targetDateParts, targetRoomId, year]);

  useEffect(() => {
    const targetKey = `${location.key}::${targetBookingId}::${targetDate}`;
    if (
      !targetBookingId ||
      rooms.length === 0 ||
      loadedMonthKey !== activeMonthKey ||
      handledBookingTargetRef.current === targetKey ||
      (targetDateParts &&
        (year !== Number(targetDateParts[1]) ||
          month !== Number(targetDateParts[2]) - 1))
    ) {
      return;
    }

    handledBookingTargetRef.current = targetKey;
    const animationFrame = requestAnimationFrame(() => {
      const target = timelineRef.current?.querySelector<HTMLElement>(
        `.timeline__bookedRoomItem[data-booking-id="${CSS.escape(targetBookingId)}"]`,
      );
      if (!target) {
        toast("ไม่พบการจองนี้ในปฏิทินของเดือนที่เลือก");
        return;
      }
      target.scrollIntoView({
        behavior: "smooth",
        block: "center",
        inline: "center",
      });
      setPulsingBookingId(targetBookingId);
      window.clearTimeout(pulseTimerRef.current);
      pulseTimerRef.current = window.setTimeout(() => {
        setPulsingBookingId(null);
      }, 1500);
    });

    return () => cancelAnimationFrame(animationFrame);
  }, [
    activeMonthKey,
    loadedMonthKey,
    location.key,
    month,
    rooms,
    targetBookingId,
    targetDate,
    targetDateParts,
    year,
  ]);

  const closeAllModals = () => {
    setViewBookingBooking(null);
    setConfirmationModalIsOpen({ isOpen: false, booking: null });
    refreshAfterCalendarMutation();
  };

  const removeBookingHandler = (booking: booking) => {
    setConfirmationModalIsOpen({ isOpen: true, booking });
  };

  const closeAddBookingModal = () => {
    requestUnsavedModalClose(
      addBookingIsDirty,
      () => setAddBookingIsOpen(false),
      () => setPendingUnsavedClose(() => () => setAddBookingIsOpen(false)),
    );
  };

  useEffect(() => {
    const wrapper = timelineRef.current;
    if (!wrapper || !pending || !modalMovePreview || modalMovePreview.roomIds.length <= 1) return;
    const targetIndexes = new Set(
      modalMovePreview.roomIds
        .map((roomId) => rooms.findIndex((room) => room.roomId === roomId))
        .filter((index) => index >= 0),
    );
    const highlighted: HTMLElement[] = [];
    wrapper.querySelectorAll<HTMLElement>("[data-selection-room-index]").forEach((label) => {
      const idx = Number(label.dataset.selectionRoomIndex);
      if (targetIndexes.has(idx) && !label.classList.contains("timeline__dropRow")) {
        label.classList.add("timeline__dropRow");
        highlighted.push(label);
      }
    });
    return () => {
      highlighted.forEach((label) => label.classList.remove("timeline__dropRow"));
    };
  }, [modalMovePreview, pending, rooms]);

  return (
    <main className="calendar__main">
      <p className="calendar__searchAnnouncement" aria-live="polite">
        {searchAnnouncement}
      </p>
      {calendarBookingPeek && peek && !noteTarget && !preview && !pending && !calendarLoading && peek.anchor.isConnected &&
        <BookingPeek key={peek.bookingId + peek.from + peek.rooms} target={peek}
          onPointerEnter={keepPeek} onPointerLeave={leavePeek}
          onEdit={(rect) => {
            dismissPeek();
            setNoteTarget({
              ...peek.noteFor(peek.anchor),
              position: rect ? { top: Math.round(rect.top), left: Math.round(rect.left) } : undefined,
            });
          }} />}
      {noteTarget && (
        <PlanningNote target={noteTarget} onClose={() => setNoteTarget(null)} onChange={updateNote} />
      )}
      <CalendarMoveDialog
        swapState={swapState} move={pending} rooms={rooms} gridRows={roomGridRows}
        suggestSwap={preview?.suggestSwap}
        displayedMonthEnd={formatLocalDate(new Date(year, month + 1, 1))}
        previewAnchorKey={
          modalMovePreview
            ? `${modalMovePreview.roomIds.join(",")}:${modalMovePreview.effective}`
            : pending
              ? `${pending.target}:${pending.earliest}`
              : ""
        }
        onClose={closeMove} onSaved={completeMove} onPreviewChange={setModalMovePreview}
        refresh={refreshAfterMove}
      />
      <ModalRoot
        open={!!viewBookingBooking}
        onClose={() => setViewBookingBooking(null)}
      >
        <ViewBooking
          booking={null}
          bookingId={viewBookingBooking?.bookingId}
          onClose={() => setViewBookingBooking(null)}
          onUpdated={() => refreshAfterCalendarMutation()}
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
      <ModalRoot
        open={addBookingIsOpen}
        onClose={closeAddBookingModal}
      >
        <AddBooking
          appendToBookings={(created, options) => {
            if (!options?.keepOpen) setAddBookingIsOpen(false);
            refreshAfterCalendarMutation({ from: created.checkIn, to: created.checkOut });
          }}
          clickInfo={addBookingClickInfo}
          onClose={closeAddBookingModal}
          onDirtyChange={setAddBookingIsDirty}
        />
      </ModalRoot>
      <ModalRoot
        open={!!newRoomBlock}
        onClose={() => setNewRoomBlock(null)}
      >
        <RoomBlockModal
          selection={newRoomBlock}
          onClose={() => setNewRoomBlock(null)}
          onChanged={() => refreshAfterCalendarMutation(newRoomBlock)}
        />
      </ModalRoot>
      <ModalRoot
        open={!!viewRoomBlock}
        onClose={() => setViewRoomBlock(null)}
      >
        <RoomBlockModal
          block={viewRoomBlock}
          onClose={() => setViewRoomBlock(null)}
          onChanged={() => refreshAfterCalendarMutation(viewRoomBlock)}
        />
      </ModalRoot>
      <ModalRoot
        open={!!newExtraSaleAnnotation}
        onClose={() => setNewExtraSaleAnnotation(null)}
      >
        <ExtraSaleAnnotationModal
          key={
            newExtraSaleAnnotation
              ? `${newExtraSaleAnnotation.roomIds.join(",")}-${newExtraSaleAnnotation.from}-${newExtraSaleAnnotation.to}`
              : "closed"
          }
          selection={newExtraSaleAnnotation}
          onClose={() => setNewExtraSaleAnnotation(null)}
          onChanged={() => refreshAfterCalendarMutation(newExtraSaleAnnotation)}
        />
      </ModalRoot>
      <ModalRoot
        open={!!viewExtraSaleAnnotation}
        onClose={() => setViewExtraSaleAnnotation(null)}
      >
        <ExtraSaleAnnotationModal
          key={viewExtraSaleAnnotation?.annotationId || "closed"}
          annotation={viewExtraSaleAnnotation}
          onClose={() => setViewExtraSaleAnnotation(null)}
          onChanged={() => refreshAfterCalendarMutation(viewExtraSaleAnnotation)}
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
        className="calendar__pageHeader"
        title={
          <span className="calendar__monthSelector">
            <button
              className="calendar__monthNavButton"
              type="button"
              aria-label="Previous month"
              onClick={previousMonth}
              onMouseEnter={() => {
                const prevMonth = month === 0 ? 11 : month - 1;
                const prevYear = month === 0 ? year - 1 : year;
                prefetchCalendarMonth(prevYear, prevMonth);
              }}
              onFocus={() => {
                const prevMonth = month === 0 ? 11 : month - 1;
                const prevYear = month === 0 ? year - 1 : year;
                prefetchCalendarMonth(prevYear, prevMonth);
              }}
            >
              <i className="bx bx-caret-left" aria-hidden="true" />
            </button>
            <span className="calendar__monthPicker" ref={monthPickerRef}>
              <button
                className="calendar__monthPickerTrigger"
                type="button"
                aria-expanded={isMonthPickerOpen}
                aria-haspopup="dialog"
                onClick={() => {
                  setIsAppearanceOpen(false);
                  setIsMonthPickerOpen((isOpen) => !isOpen);
                }}
              >
                {activeMonthLabel}
                <i className="bx bx-chevron-down" aria-hidden="true" />
              </button>
              <MotionDropdown open={isMonthPickerOpen} origin="top-center">
                <span role="dialog" aria-label="Choose month" className="calendar__monthDropdown">
                  <MonthPickerPanel
                    year={year}
                    selectedMonth={month}
                    onYearChange={setYear}
                    onMonthChange={selectMonth}
                  />
                </span>
              </MotionDropdown>
            </span>
            <button
              className="calendar__monthNavButton"
              type="button"
              aria-label="Next month"
              onClick={nextMonth}
              onMouseEnter={() => {
                const nextM = month === 11 ? 0 : month + 1;
                const nextY = month === 11 ? year + 1 : year;
                prefetchCalendarMonth(nextY, nextM);
              }}
              onFocus={() => {
                const nextM = month === 11 ? 0 : month + 1;
                const nextY = month === 11 ? year + 1 : year;
                prefetchCalendarMonth(nextY, nextM);
              }}
            >
              <i className="bx bx-caret-right" aria-hidden="true" />
            </button>
          </span>
        }
        lastUpdated={lastUpdated}
        onRefresh={refreshRooms}
      />

      <div className="calendar__legend" aria-label="คำอธิบายสถานะในปฏิทิน">
        {calendarLegend.map((item) => (
          <div className="calendar__legendItem" key={item.label}>
            <span
              className={`calendar__legendDot${
                item.type ? ` calendar__legendDot--${item.type}` : ""
              }`}
              style={{ backgroundColor: item.color }}
            />
            <p>{item.label}</p>
          </div>
        ))}
        <div className="calendar__legendItem">
          <span className="calendar__legendExtraSale" aria-hidden="true" />
          <p>หมายเหตุ</p>
        </div>
        <div className="calendar__legendActions">
          {calendarLoading && rooms.length > 0 && (
            <ZoomiesLoader
              active={calendarLoading}
              width="md"
              delayMs={130}
              label={
                loadedMonthKey !== activeMonthKey
                  ? `กำลังโหลด ${activeMonthLabel}...`
                  : "กำลังอัปเดตปฏิทิน..."
              }
              className="calendar__refreshIndicator"
            />
          )}
          <RecentMovesPopover
            moves={recentMoves}
            highlight={calendarHighlightMoved}
            onClear={clearMoves}
            onSelectBooking={focusMovedBooking}
          />
          <span className="calendar__appearancePicker" ref={appearancePickerRef}>
            <button
              className={`calendar__toolButton${
                isAppearanceOpen ? " is-open" : ""
              }`}
              type="button"
              aria-label="ตั้งค่าการแสดงผลปฏิทิน"
              aria-expanded={isAppearanceOpen}
              aria-haspopup="dialog"
              onClick={() => {
                setIsMonthPickerOpen(false);
                setIsAppearanceOpen((isOpen) => !isOpen);
              }}
            >
              <i className="bx bx-slider-alt" aria-hidden="true" />
              <span>มุมมอง</span>
            </button>
            <MotionDropdown open={isAppearanceOpen} origin="top-right">
              <div
                role="dialog"
                aria-label="การแสดงผลปฏิทิน"
                className="calendar__appearancePanel"
              >
                <div className="calendar__appearanceHeader">
                  <i className="bx bx-calendar" aria-hidden="true" />
                  <span>การแสดงผลปฏิทิน</span>
                </div>
                <CalendarAppearanceControls
                  variant="popover"
                  bookingPeek={calendarBookingPeek}
                  showNoteIndicator={calendarShowNoteIndicator}
                  highlightMoved={calendarHighlightMoved}
                  colorMode={calendarColorMode}
                  density={calendarDensity}
                  onBookingPeekChange={(enabled) =>
                    updateCalendarSetting("calendarBookingPeek", enabled)
                  }
                  onShowNoteIndicatorChange={(enabled) =>
                    updateCalendarSetting("calendarShowNoteIndicator", enabled)
                  }
                  onHighlightMovedChange={(enabled) =>
                    updateCalendarSetting("calendarHighlightMoved", enabled)
                  }
                  onColorModeChange={(mode: CalendarColorMode) =>
                    updateCalendarSetting("calendarColorMode", mode)
                  }
                  onDensityChange={updateCalendarDensity}
                />
              </div>
            </MotionDropdown>
          </span>
        </div>
      </div>

      {syncFailure && (
        <div className="calendar__syncWarning" role="alert">
          <span>{syncFailure.projected && loadedMonthKey === activeMonthKey
            ? "บันทึกแล้ว แต่ข้อมูลห้องอาจยังไม่ล่าสุด กรุณารอให้ปฏิทินอัปเดตก่อนย้ายอีกครั้ง"
            : "ยังโหลดข้อมูลห้องล่าสุดไม่ได้ กำลังลองใหม่อัตโนมัติ"}</span>
          <button type="button" disabled={calendarLoading} onClick={retryCalendar}>
            {calendarLoading ? "กำลังอัปเดต…" : "ลองอีกครั้ง"}
          </button>
        </div>
      )}

      {selectionChooser && !syncFailure && (
        <div
          className="calendar__selectionChooser"
          ref={selectionChooserRef}
          role="menu"
          aria-label="เลือกการทำงานสำหรับช่วงวันที่"
          style={{ left: selectionChooser.x, top: selectionChooser.y }}
        >
          <button
            type="button"
            role="menuitem"
            ref={selectionChooserFirstActionRef}
            onClick={() => handleAddBookingRange(selectionChooser.selection)}
          >
            <i
              className="bx bx-calendar-plus"
              style={{ color: "var(--primary-color)" }}
              aria-hidden="true"
            />
            เพิ่มการจอง
          </button>
          <button
            type="button"
            role="menuitem"
            onClick={() => handleCreateRoomBlock(selectionChooser.selection)}
          >
            <i
              className="bx bx-block"
              style={{ color: "var(--primary-color)" }}
              aria-hidden="true"
            />
            บล็อก วันที่{" "}
            {formatDisplayDate(
              calendarBoundaries[Math.min(
                selectionChooser.selection.startIndex,
                selectionChooser.selection.endIndex,
              )],
              dateFormat,
              { includeYear: false },
            )}
            –
            {formatDisplayDate(
              calendarBoundaries[Math.max(
                selectionChooser.selection.startIndex,
                selectionChooser.selection.endIndex,
              )],
              dateFormat,
              { includeYear: false },
            )}
          </button>
          <button
            type="button"
            role="menuitem"
            onClick={() =>
              handleCreateExtraSaleAnnotation(selectionChooser.selection)
            }
          >
            <i
              className="bx bx-highlight"
              aria-hidden="true"
              style={{ color: "var(--primary-color)" }}
            />
            เพิ่มหมายเหตุ
          </button>
        </div>
      )}

      <div
        className="timeline__wrapper"
        ref={timelineRef}
        aria-busy={calendarLoading || savingMove || undefined}
        inert={savingMove || !!syncFailure}
        hidden={!!syncFailure && (!syncFailure.projected || loadedMonthKey !== activeMonthKey)}
        onPointerMove={handleSelectionPointerMove}
        onPointerUp={finishSelection}
        onPointerCancel={cancelSelection}
      >
        {calendarLoading && rooms.length === 0 ? (
          <div
            className="calendar__initialLoading"
            role="status"
            aria-live="polite"
          >
            <SquircleLoader
              size="lg"
              label="กำลังโหลดปฏิทินห้องพัก..."
              showLabel
              layout="centered"
            />
          </div>
        ) : (
          <div
            className={`timeline ${calendarLoading && loadedMonthKey !== activeMonthKey ? "timeline--stale" : ""}`.trim()}
            data-density={calendarDensity}
            style={{
              gridTemplateColumns: `var(--timeline-room-column-width, 10rem) repeat(${getDateInMonth(year, month)}, ${dayColumnWidth})`,
              gridTemplateRows: timelineGridRows.join(" "),
            }}
            data-notes-disabled={!!(preview || pending || savingMove || calendarLoading || syncFailure) || undefined}
            onPointerDownCapture={() => { suppressClickRef.current = false; }}
            onPointerDown={handleTimelinePointerDown}
            onClick={handleTimelineClick}
          >
            <div
              style={{ gridRow: 1, gridColumn: 1 }}
              className="timeline__item timeline__roomIdItem"
            >
              ห้อง / วัน
            </div>
            {renderedDayHeaders}

            {roomLabelsAndSeparators}
            {emptyCellElements}
            {extraSaleAnnotationElements}
            {mergedBookingBlocks}
            {roomBlockElements}
            {selectionGhostElements}
            {preview && !swapOption && (() => {
              const { move, targetRow, sourceRow } = preview;
              const activeModalPreview = pending ? modalMovePreview : null;
              const previewRoomIds = activeModalPreview?.roomIds ?? [];
              const previewRowIndexes = previewRoomIds
                .map((roomId) => rooms.findIndex((room) => room.roomId === roomId))
                .filter((index) => index >= 0)
                .sort((a, b) => a - b);
              const isGroupPreview = previewRowIndexes.length > 1;
              const conflict = Boolean(swapState.error) || (activeModalPreview?.conflict ?? preview.conflict);
              const effectiveStart = activeModalPreview?.effective ?? move.earliest;
              const start = calendarDayMeta.findIndex(({ dateKey }) => dateKey >= effectiveStart);
              if (start < 0) return null;
              const end = calendarDayMeta.findIndex(({ dateKey }) => dateKey >= move.to);
              const gridColumn = `${start + 2} / ${end < 0 ? -1 : end + 2}`;
              const span = (end < 0 ? calendarDayMeta.length : end) - start;
              const isProposed = Boolean(pending);
              const isSwapChip = !swapState.error && Boolean(move.swap);
              const chipLabel = swapState.error ? "สลับไม่ได้" : isSwapChip ? "สลับเตียง" : conflict
                ? preview.suggestSwap && !pending ? "วางทับเพื่อสลับ" : "ไม่ว่าง"
                : isGroupPreview
                  ? formatCompactRoomNames(previewRoomIds)
                  : formatShortRoomName(move.target);
              return (
                <div
                  key={isGroupPreview ? "group" : "single"}
                  ref={isGroupPreview ? attachGroupBar : attachBar}
                  data-move-preview="true"
                  aria-hidden="true"
                  className={`timeline__item timeline__bookedRoomItem timeline__moveTarget${
                    isGroupPreview ? " timeline__moveTarget--group" : ""
                  }${isProposed ? " timeline__moveTarget--proposed" : ""}`}
                  data-conflict={conflict}
                  style={{
                    gridColumn,
                    gridRow: isGroupPreview
                      ? `${roomGridRows[previewRowIndexes[0]]} / span ${previewRowIndexes.length}`
                      : `${roomGridRows[sourceRow]} / span 1`,
                    backgroundColor: conflict ? "var(--red)" : preview.color,
                  }}
                >
                  <p className="timeline__itemText">
                    <span className="timeline__bookingName">
                      {conflict && span < 3 ? "ไม่ว่าง" : preview.name}
                    </span>
                    {span >= 3 && (targetRow >= 0 || isGroupPreview) && (
                      <span className="timeline__statusChip">
                        {isSwapChip ? (
                          <i className="bx bx-arrow-right-left timeline__swapIcon" aria-hidden="true" />
                        ) : isProposed && !conflict ? (
                          <i className="bx bx-arrow-right-stroke" aria-hidden="true" />
                        ) : null}
                        {chipLabel}
                      </span>
                    )}
                  </p>
                </div>
              );
            })()}
          </div>
        )}
      </div>
    </main>
  );
};

export default Calendar;
