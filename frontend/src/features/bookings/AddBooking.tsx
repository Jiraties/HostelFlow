import { BookingReferenceInput } from "./BookingReferenceInput";
import { bookingReferenceError } from "../../helpers/bookingReference";
import { ModalSurface, ModalHeading, ModalFormGrid, ModalFooter } from "../../components/modal/AppModal";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import ActionButton from "../../components/ActionButton";
import CashShiftNudge from "../../components/CashShiftNudge";
import { BookingDateRangePicker } from "./BookingDateRangePicker";
import "./AddBooking.css";
import "./AddTransaction.css";
import Select from "../../components/MotionSelect";
import { type MultiValue, type SingleValue } from "react-select";
import { useAuth } from "../../context/AuthContext";
import toast from "react-hot-toast";
import axios from "axios";
import { invalidateCalendarQueries } from "../../helpers/queryCache";
import { API_URL } from "../../config/api";
import { bookingIdSegment } from "../../helpers/bookingPaths.ts";
import { customStyles } from "../../helpers/selectStyling";
import type { booking, PlatformId } from "../../types/bookingTypes";
import type { OptionType } from "../../helpers/selectStyling";
import {
  formatBookingDates,
  formatLocalDate,
} from "../../helpers/bookingHelpers";
import {
  platformOptions,
  roomIdOptions,
  paymentMethodOptions,
} from "../../helpers/options";
import {
  getRoomStayRoomIds,
  wholeRoomGroups,
} from "../../helpers/roomStayHelpers";
import { generateWalkInBookingId } from "../../helpers/walkInBookingId";

interface BookingFormData {
  name: string;
  checkIn: string;
  checkOut: string;
  platformId: PlatformId | "";
  roomIds: string[];
  price: string; // always string (form input)
  paymentMethod: string;
  bookingId: string;
  staffUsername: string;
  note: string;
}

type BookingFormErrors = Partial<
  Record<
    keyof BookingFormData | "advancePaymentPercentage" | "advancePaymentAmount",
    string
  >
>;
type RoomOptionWithReason = OptionType & {
  disabledReason?: string;
  expandedRoomIds?: string[];
};
type AvailabilityStatus = "idle" | "loading" | "ready" | "error";
type AdvancePaymentCalculationMode = "percentage" | "amount";
const advancePaymentMethodOptions = paymentMethodOptions.filter((option) =>
  ["Cash", "Card", "Transfer"].includes(option.value),
);

const formatCurrency = (amount: number) =>
  new Intl.NumberFormat("th-TH", {
    style: "currency",
    currency: "THB",
    minimumFractionDigits: amount % 1 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  }).format(amount);

const nightsBetween = (checkIn: string, checkOut: string) => {
  if (!checkIn || !checkOut) return "";

  const from = new Date(`${checkIn}T00:00:00`);
  const to = new Date(`${checkOut}T00:00:00`);
  const nights = Math.round((to.getTime() - from.getTime()) / 86400000);

  return nights > 0 ? String(nights) : "";
};

const checkOutAfterNights = (checkIn: string, nights: number) => {
  const date = new Date(`${checkIn}T00:00:00`);
  if (Number.isNaN(date.getTime()) || !Number.isInteger(nights) || nights < 1) {
    return "";
  }

  date.setDate(date.getDate() + nights);
  return formatLocalDate(date);
};

const AddBooking = ({
  mode = "add",
  editModeBooking,
  appendToBookings,
  onUpdated,
  onClose,
  clickInfo,
  onDirtyChange,
}: {
  mode?: "add" | "edit";
  editModeBooking?: booking;
  appendToBookings?: (
    booking: booking,
    options?: { keepOpen?: boolean },
  ) => void;
  onUpdated?: (booking: booking) => void;
  onClose?: () => void;
  onDirtyChange?: (isDirty: boolean) => void;
  clickInfo?: {
    checkIn: string | null;
    checkOut?: string | null;
    roomId: string | null;
    roomIds?: string[];
  };
}) => {
  const { user } = useAuth();
  const dateFormat = user?.settings.dateFormat || "dd/MM/yyyy";
  const isEditMode = mode === "edit" && !!editModeBooking;
  const commercialFieldsLocked = Boolean(
    isEditMode &&
      editModeBooking?.commercialSegments?.some(
        (segment) => segment.kind === "extension",
      ),
  );
  const [submittingAction, setSubmittingAction] = useState<
    "save" | "saveAndAdd" | null
  >(null);
  const [reopenStage, setReopenStage] = useState<"idle" | "out" | "in">("idle");
  const reopenTimersRef = useRef<number[]>([]);
  const submitting = submittingAction !== null;
  const nameInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    return () => {
      reopenTimersRef.current.forEach((id) => window.clearTimeout(id));
      reopenTimersRef.current = [];
    };
  }, []);
  const [occupiedRoomIds, setOccupiedRoomIds] = useState<string[]>([]);
  const [availabilityStatus, setAvailabilityStatus] =
    useState<AvailabilityStatus>("idle");
  const [availabilityRangeKey, setAvailabilityRangeKey] = useState("");
  const availabilityRequestIdRef = useRef(0);
  const [formErrors, setFormErrors] = useState<BookingFormErrors>({});
  const fieldId = useId();
  const [reminderIsOpen, setReminderIsOpen] = useState(
    mode === "edit" && editModeBooking && editModeBooking?.roomStays.length > 1,
  );
  const initialFormData = useMemo<BookingFormData>(() => {
    if (editModeBooking) {
      const roomCharge = editModeBooking.transactions.find(
        (t) => t.type === "roomCharge",
      );

      return {
        name: editModeBooking.name,
        checkIn: formatLocalDate(new Date(editModeBooking.checkIn)),
        checkOut: formatLocalDate(new Date(editModeBooking.checkOut)),
        platformId: editModeBooking.platformId,
        roomIds: getRoomStayRoomIds(editModeBooking.roomStays[0] || {}),
        price: roomCharge?.amount?.toString() || "",
        paymentMethod: roomCharge?.paymentMethod || "",
        bookingId: editModeBooking.bookingId,
        staffUsername: user?.username || "",
        note: editModeBooking.note || "",
      };
    }

    const defaultPlatform = user?.settings.defaultPlatformId || "";

    return {
      name: "",
      checkIn: clickInfo?.checkIn || "",
      checkOut: clickInfo?.checkOut || "",
      platformId: defaultPlatform,
      roomIds: clickInfo?.roomIds?.length
        ? clickInfo.roomIds
        : clickInfo?.roomId
          ? [clickInfo.roomId]
          : [],
      price: "",
      paymentMethod:
        defaultPlatform === "TRAV"
          ? "OTA"
          : user?.settings.defaultPaymentMethod || "",
      bookingId: defaultPlatform === "WALK" ? generateWalkInBookingId() : "",
      staffUsername: user?.username || "",
      note: "",
    };
  }, [
    clickInfo?.checkIn,
    clickInfo?.checkOut,
    clickInfo?.roomId,
    clickInfo?.roomIds,
    editModeBooking,
    user?.settings.defaultPaymentMethod,
    user?.settings.defaultPlatformId,
    user?.username,
  ]);
  const [formData, setFormData] = useState<BookingFormData>(initialFormData);
  const [dirtyBaseline, setDirtyBaseline] =
    useState<BookingFormData>(initialFormData);
  const generatedWalkInBookingIdRef = useRef(
    initialFormData.platformId === "WALK" ? initialFormData.bookingId : "",
  );
  const [advancePaymentEnabled, setAdvancePaymentEnabled] = useState(false);
  const [advancePaymentCalculationMode, setAdvancePaymentCalculationMode] =
    useState<AdvancePaymentCalculationMode>("percentage");
  const [advancePaymentPercentage, setAdvancePaymentPercentage] =
    useState("100");
  const [advancePaymentAmountInput, setAdvancePaymentAmountInput] =
    useState("");
  const [nights, setNights] = useState(() =>
    nightsBetween(initialFormData.checkIn, initialFormData.checkOut),
  );
  const hasCashMovement =
    !isEditMode &&
    formData.paymentMethod === "Cash" &&
    Number.isFinite(Number(formData.price)) &&
    Number(formData.price) > 0;
  const roomChargeAmount = Number(formData.price);
  const parsedAdvancePaymentPercentage = Number(advancePaymentPercentage);
  const parsedAdvancePaymentAmount = Number(advancePaymentAmountInput);
  const advancePaymentAmount =
    advancePaymentCalculationMode === "amount"
      ? parsedAdvancePaymentAmount
      : Number.isFinite(roomChargeAmount) &&
          Number.isFinite(parsedAdvancePaymentPercentage)
        ? Number(
            ((roomChargeAmount * parsedAdvancePaymentPercentage) / 100).toFixed(
              2,
            ),
          )
        : 0;
  const visiblePaymentMethodOptions = advancePaymentEnabled
    ? advancePaymentMethodOptions
    : paymentMethodOptions;

  useEffect(() => {
    onDirtyChange?.(
      JSON.stringify(formData) !== JSON.stringify(dirtyBaseline) ||
        advancePaymentEnabled,
    );

    return () => onDirtyChange?.(false);
  }, [advancePaymentEnabled, dirtyBaseline, formData, onDirtyChange]);

  const roomAvailabilityReady =
    !isEditMode &&
    Boolean(formData.checkIn && formData.checkOut) &&
    new Date(formData.checkIn) < new Date(formData.checkOut);
  const selectedAvailabilityRangeKey = roomAvailabilityReady
    ? `${formData.checkIn}|${formData.checkOut}`
    : "";
  const currentAvailabilityStatus =
    availabilityRangeKey === selectedAvailabilityRangeKey
      ? availabilityStatus
      : roomAvailabilityReady
        ? "loading"
        : "idle";

  const roomOptions = useMemo<RoomOptionWithReason[]>(() => {
    const wholeRoomGroupByFirstUnit = new Map(
      wholeRoomGroups.map((group) => [group.roomIds[0], group]),
    );

    return roomIdOptions.flatMap((option) => {
      const group = wholeRoomGroupByFirstUnit.get(option.value);
      const individualOption: RoomOptionWithReason = {
        ...option,
        isDisabled: occupiedRoomIds.includes(option.value),
        disabledReason: occupiedRoomIds.includes(option.value)
          ? "ไม่ว่างในช่วงวันที่เลือก"
          : undefined,
      };

      if (!group) return [individualOption];

      const hasOccupiedUnit = group.roomIds.some((roomId) =>
        occupiedRoomIds.includes(roomId),
      );
      const wholeRoomOption: RoomOptionWithReason = {
        value: group.value,
        label: group.label,
        expandedRoomIds: group.roomIds,
        isDisabled: hasOccupiedUnit,
        disabledReason: hasOccupiedUnit
          ? "มีบางเตียงไม่ว่างในช่วงวันที่เลือก"
          : undefined,
      };

      return [wholeRoomOption, individualOption];
    });
  }, [occupiedRoomIds]);
  const selectedRoomOptions = useMemo<RoomOptionWithReason[]>(() => {
    const selectedRoomIds = new Set(formData.roomIds);
    const representedRoomIds = new Set<string>();
    const selectedWholeRoomValues = new Set<string>();

    wholeRoomGroups.forEach((group) => {
      if (!group.roomIds.every((roomId) => selectedRoomIds.has(roomId))) {
        return;
      }

      selectedWholeRoomValues.add(group.value);
      group.roomIds.forEach((roomId) => representedRoomIds.add(roomId));
    });

    return roomOptions.filter((option) =>
      option.expandedRoomIds
        ? selectedWholeRoomValues.has(option.value)
        : selectedRoomIds.has(option.value) &&
          !representedRoomIds.has(option.value),
    );
  }, [formData.roomIds, roomOptions]);

  useEffect(() => {
    const requestId = ++availabilityRequestIdRef.current;

    if (isEditMode || !formData.checkIn || !formData.checkOut) {
      setOccupiedRoomIds([]);
      setAvailabilityStatus("idle");
      setAvailabilityRangeKey("");
      return;
    }

    if (new Date(formData.checkIn) >= new Date(formData.checkOut)) {
      setOccupiedRoomIds([]);
      setAvailabilityStatus("idle");
      setAvailabilityRangeKey("");
      return;
    }

    const controller = new AbortController();
    const requestRangeKey = `${formData.checkIn}|${formData.checkOut}`;
    setAvailabilityRangeKey(requestRangeKey);
    setAvailabilityStatus("loading");

    axios
      .get(`${API_URL}/bookings/getRoomAvailability`, {
        params: {
          checkIn: formData.checkIn,
          checkOut: formData.checkOut,
        },
        signal: controller.signal,
        withCredentials: true,
      })
      .then((response) => {
        if (requestId !== availabilityRequestIdRef.current) return;

        const nextOccupiedRoomIds = Array.isArray(
          response.data?.occupiedRoomIds,
        )
          ? response.data.occupiedRoomIds
          : [];

        setOccupiedRoomIds(nextOccupiedRoomIds);
        setAvailabilityStatus("ready");
        setFormErrors((prev) => ({ ...prev, roomIds: undefined }));
        setFormData((prev) => ({
          ...prev,
          roomIds: prev.roomIds.filter(
            (roomId) => !nextOccupiedRoomIds.includes(roomId),
          ),
        }));
      })
      .catch((err) => {
        if (
          requestId !== availabilityRequestIdRef.current ||
          axios.isCancel(err) ||
          err.name === "CanceledError"
        ) {
          return;
        }
        setOccupiedRoomIds([]);
        setAvailabilityStatus("error");
        setFormErrors((prev) => ({
          ...prev,
          roomIds:
            "ตรวจสอบห้องว่างไม่สำเร็จ กรุณาลองเลือกวันที่อีกครั้งก่อนบันทึก",
        }));
      });

    return () => controller.abort();
  }, [formData.checkIn, formData.checkOut, isEditMode]);

  const fillDummyData = () => {
    if (submitting) return;

    const names = [
      "John Smith",
      "Emma Johnson",
      "Michael Brown",
      "Olivia Davis",
      "William Garcia",
      "Sophia Martinez",
    ];

    const rooms = [
      "Balcony",
      "Window",
      "Pottery 1",
      "Pottery 2",
      "Siesta 1",
      "Siesta 2",
      "Siesta 3",
      "Siesta 4",
      "Siesta 5",
      "Siesta 6",
      "Siesta 7",
      "Siesta 8",
      "Siesta 9",
      "Siesta 10",
      "Siesta 11",
      "Siesta 12",
      "Siesta 13",
      "Siesta 14",
      "Marquisette 1",
      "Marquisette 2",
      "Marquisette 3",
      "Marquisette 4",
      "Marquisette 5",
      "Marquisette 6",
      "Marquisette 7",
      "Marquisette 8",
      "Homespan 1",
      "Homespan 2",
      "Homespan 3",
      "Homespan 4",
      "Homespan 5",
      "Homespan 6",
      "Homespan 7",
      "Homespan 8",
      "Veranda 1",
      "Veranda 2",
      "Veranda 3",
      "Veranda 4",
      "Veranda 5",
      "Veranda 6",
      "Wicker 1",
      "Wicker 2",
      "Wicker 3",
      "Wicker 4",
      "Wicker 5",
      "Wicker 6",
    ];

    const platforms = platformOptions.map((p) => p.value as PlatformId);
    const payments = paymentMethodOptions.map((p) => p.value);

    const random = <T,>(arr: T[]): T =>
      arr[Math.floor(Math.random() * arr.length)];

    const today = new Date();

    const nights = Math.floor(Math.random() * 4) + 1; // 1–4 nights

    const checkInDate = new Date(today);
    const checkOutDate = new Date(today);
    checkOutDate.setDate(today.getDate() + nights);

    const platform = random(platforms);

    let payment = random(payments);
    if (platform === "BOOK") payment = "OTA";
    if (platform === "HOST") payment = "Unpaid";

    setFormData({
      name: random(names),
      checkIn: formatLocalDate(checkInDate), // ✅ always today
      checkOut: formatLocalDate(checkOutDate),
      platformId: platform,
      roomIds: [random(rooms)],
      price: String((Math.floor(Math.random() * 20) + 10) * 100),
      paymentMethod: payment,
      bookingId: String(Math.floor(1000000000 + Math.random() * 9000000000)),
      staffUsername: user?.username || "",
      note: "",
    });
    setNights(String(nights));
  };

  const formatOptionLabel = ({ label, color }: OptionType) => (
    <div style={{ display: "flex", alignItems: "center" }}>
      <span
        style={{
          width: "10px",
          height: "10px",
          borderRadius: "50%",
          backgroundColor: color || "transparent",
          display: "inline-block",
          marginRight: "8px",
        }}
      />
      {label}
    </div>
  );

  const formDataChangeHandler = (
    field: keyof BookingFormData,
    value: BookingFormData[keyof BookingFormData],
  ) => {
    if (submitting) return;

    let replacementBookingId: string | undefined;
    if (field === "platformId") {
      if (
        value === "WALK" &&
        (!formData.bookingId.trim() ||
          formData.bookingId === generatedWalkInBookingIdRef.current)
      ) {
        replacementBookingId = generateWalkInBookingId();
        generatedWalkInBookingIdRef.current = replacementBookingId;
      } else if (
        value !== "WALK" &&
        formData.bookingId === generatedWalkInBookingIdRef.current
      ) {
        replacementBookingId = "";
        generatedWalkInBookingIdRef.current = "";
      }
    } else if (
      field === "bookingId" &&
      value !== generatedWalkInBookingIdRef.current
    ) {
      generatedWalkInBookingIdRef.current = "";
    }

    setFormData((prev) => {
      const updated = { ...prev, [field]: value };

      if (replacementBookingId !== undefined) {
        updated.bookingId = replacementBookingId;
      }

      if (field === "platformId") {
        const platformId = value as PlatformId | "";
        if (platformId === "BOOK" || platformId === "TRAV") {
          updated.paymentMethod = "OTA";
        }
        if (platformId === "HOST") updated.paymentMethod = "Unpaid";
      }

      return updated;
    });
    if (field === "platformId" && value !== "WALK") {
      setAdvancePaymentEnabled(false);
      setFormErrors((prev) => ({
        ...prev,
        advancePaymentPercentage: undefined,
        advancePaymentAmount: undefined,
      }));
    }
    setFormErrors((prev) => ({ ...prev, [field]: undefined }));
  };

  const advancePaymentChangeHandler = (enabled: boolean) => {
    if (submitting) return;

    setAdvancePaymentEnabled(enabled);
    setFormErrors((prev) => ({
      ...prev,
      advancePaymentPercentage: undefined,
      advancePaymentAmount: undefined,
    }));
    if (
      enabled &&
      !advancePaymentMethodOptions.some(
        (option) => option.value === formData.paymentMethod,
      )
    ) {
      formDataChangeHandler("paymentMethod", "Transfer");
    }
  };

  const advancePaymentCalculationModeChangeHandler = (
    mode: AdvancePaymentCalculationMode,
  ) => {
    if (submitting || mode === advancePaymentCalculationMode) return;

    if (mode === "amount" && !advancePaymentAmountInput) {
      const calculatedAmount =
        Number.isFinite(roomChargeAmount) &&
        Number.isFinite(parsedAdvancePaymentPercentage)
          ? Number(
              (
                (roomChargeAmount * parsedAdvancePaymentPercentage) /
                100
              ).toFixed(2),
            )
          : 0;
      setAdvancePaymentAmountInput(
        calculatedAmount > 0 ? String(calculatedAmount) : "",
      );
    }
    setAdvancePaymentCalculationMode(mode);
    setFormErrors((prev) => ({
      ...prev,
      advancePaymentPercentage: undefined,
      advancePaymentAmount: undefined,
    }));
  };

  const dateRangeChangeHandler = (checkIn: string, checkOut: string) => {
    if (submitting) return;

    setFormData((prev) => ({ ...prev, checkIn, checkOut }));
    setNights(nightsBetween(checkIn, checkOut));
    setFormErrors((prev) => ({
      ...prev,
      checkIn: undefined,
      checkOut: undefined,
    }));
  };

  const checkInInputChangeHandler = (checkIn: string) => {
    const nextNights = Number(nights);
    const checkOut =
      checkIn && Number.isInteger(nextNights) && nextNights > 0
        ? checkOutAfterNights(checkIn, nextNights)
        : formData.checkOut;

    dateRangeChangeHandler(checkIn, checkOut);
  };

  const checkOutInputChangeHandler = (checkOut: string) => {
    dateRangeChangeHandler(formData.checkIn, checkOut);
  };

  const nightsChangeHandler = (value: string) => {
    if (submitting) return;

    setNights(value);
    const nextNights = Number(value);
    if (!formData.checkIn || !Number.isInteger(nextNights) || nextNights < 1) {
      return;
    }

    formDataChangeHandler(
      "checkOut",
      checkOutAfterNights(formData.checkIn, nextNights),
    );
  };

  const validateForm = () => {
    const nextErrors: BookingFormErrors = {};

    if (!formData.name.trim()) {
      nextErrors.name = "กรุณากรอกชื่อผู้เข้าพัก";
    }
    if (!formData.checkIn) {
      nextErrors.checkIn = "กรุณาเลือกวันเช็คอิน";
    }
    if (!formData.checkOut) {
      nextErrors.checkOut = "กรุณาเลือกวันเช็คเอาท์";
    }
    if (
      formData.checkIn &&
      formData.checkOut &&
      new Date(formData.checkIn) >= new Date(formData.checkOut)
    ) {
      nextErrors.checkOut = "วันเช็คเอาท์ต้องอยู่หลังวันเช็คอิน";
    }
    if (!formData.platformId) {
      nextErrors.platformId = "กรุณาเลือกช่องทางการจอง";
    }

    if (!isEditMode) {
      if (roomAvailabilityReady && currentAvailabilityStatus !== "ready") {
        nextErrors.roomIds =
          currentAvailabilityStatus === "loading"
            ? "กำลังตรวจสอบห้องว่าง กรุณารอสักครู่"
            : "ตรวจสอบห้องว่างไม่สำเร็จ กรุณาลองเลือกวันที่อีกครั้งก่อนบันทึก";
      } else if (formData.roomIds.length === 0) {
        nextErrors.roomIds = roomAvailabilityReady
          ? "กรุณาเลือกห้อง/เตียง"
          : "เลือกวันเช็คอิน/เช็คเอาท์ก่อน แล้วเลือกห้อง/เตียง";
      }
      if (!formData.price) {
        nextErrors.price = "กรุณากรอกราคาห้องพัก";
      } else {
        const price = Number(formData.price);
        if (!Number.isFinite(price) || price <= 0) {
          nextErrors.price = "ราคาห้องพักต้องมากกว่า 0";
        }
      }
      if (!formData.paymentMethod) {
        nextErrors.paymentMethod = "กรุณาเลือกช่องทางการชำระเงิน";
      }
      if (
        advancePaymentEnabled &&
        advancePaymentCalculationMode === "percentage" &&
        (!Number.isFinite(parsedAdvancePaymentPercentage) ||
          parsedAdvancePaymentPercentage <= 0 ||
          parsedAdvancePaymentPercentage > 100)
      ) {
        nextErrors.advancePaymentPercentage =
          "เปอร์เซ็นต์ต้องมากกว่า 0 และไม่เกิน 100";
      }
      if (
        advancePaymentEnabled &&
        advancePaymentCalculationMode === "amount" &&
        (!Number.isFinite(parsedAdvancePaymentAmount) ||
          parsedAdvancePaymentAmount <= 0 ||
          parsedAdvancePaymentAmount > roomChargeAmount)
      ) {
        nextErrors.advancePaymentAmount =
          "ยอดเงินต้องมากกว่า 0 และไม่เกินราคาห้องทั้งหมด";
      }
      const referenceError = bookingReferenceError(formData.bookingId);
      if (referenceError) nextErrors.bookingId = referenceError;
    }

    return nextErrors;
  };

  const formatPaymentMethodLabel = ({ label, value }: OptionType) => (
    <div style={value === "Unpaid" ? { color: "red" } : {}}>{label}</div>
  );

  const formatRoomOptionLabel = (option: RoomOptionWithReason) => (
    <div className="addBooking__roomOption">
      <span>{option.label}</span>
      {option.disabledReason && <small>{option.disabledReason}</small>}
    </div>
  );

  const submitHandler = async (keepOpen = false) => {
    if (submitting) return;
    setSubmittingAction(keepOpen ? "saveAndAdd" : "save");

    try {
      const nextErrors = validateForm();
      setFormErrors(nextErrors);

      if (Object.keys(nextErrors).length > 0) {
        throw new Error("กรุณาตรวจสอบข้อมูลที่ไฮไลต์ไว้");
      }

      if (isEditMode && editModeBooking) {
        const response = await axios.patch(
          `${API_URL}/bookings/editBooking/${bookingIdSegment(editModeBooking.bookingId)}`,
          {
            expectedRevision: editModeBooking.revision,
            expectedNote: editModeBooking.note || "",
            booking: {
              name: formData.name,
              checkIn: formData.checkIn,
              checkOut: formData.checkOut,
              platformId: formData.platformId,
              note: formData.note,
            },
          },
          { withCredentials: true },
        );

        if (response.data.booking) {
          onUpdated?.(formatBookingDates(response.data.booking));
        }
        onClose?.();
        return;
      }

      const response = await axios
        .post(
          `${API_URL}/bookings/newBooking`,
          {
            booking: {
              ...formData,
              bookingId: formData.bookingId.trim(),
              ...(advancePaymentEnabled
                ? {
                    advancePayment: {
                      enabled: true,
                      paymentMethod: formData.paymentMethod,
                      calculationMode: advancePaymentCalculationMode,
                      ...(advancePaymentCalculationMode === "amount"
                        ? { amount: parsedAdvancePaymentAmount }
                        : { percentage: parsedAdvancePaymentPercentage }),
                    },
                  }
                : {}),
            },
          },
          { withCredentials: true },
        )
        .catch((err) => {
          if (axios.isAxiosError(err) && err.response?.status === 409) {
            setFormErrors((prev) => ({
              ...prev,
              roomIds:
                err.response?.data?.message ||
                "ห้อง/เตียงนี้ไม่ว่างในวันที่เลือก",
            }));
          }
          throw err;
        });

      const retainedPlatform: PlatformId | "" = keepOpen
        ? formData.platformId
        : "";
      const nextWalkInId =
        keepOpen && retainedPlatform === "WALK" ? generateWalkInBookingId() : "";
      generatedWalkInBookingIdRef.current = nextWalkInId;

      const nextPaymentMethod: BookingFormData["paymentMethod"] =
        retainedPlatform === "BOOK" || retainedPlatform === "TRAV"
          ? "OTA"
          : retainedPlatform === "HOST"
            ? "Unpaid"
            : "";

      const resetFormData: BookingFormData = {
        name: "",
        checkIn: "",
        checkOut: "",
        platformId: retainedPlatform,
        roomIds: [],
        price: "",
        paymentMethod: nextPaymentMethod,
        bookingId: nextWalkInId,
        staffUsername: user?.username || "",
        note: "",
      };

      const created = response.data.booking;
      invalidateCalendarQueries({ from: created.checkIn, to: created.checkOut });
      appendToBookings?.(created, { keepOpen });

      const applyReset = () => {
        setFormData(resetFormData);
        setDirtyBaseline(resetFormData);
        setFormErrors({});
        setOccupiedRoomIds([]);
        setAvailabilityStatus("idle");
        setAvailabilityRangeKey("");
        setAdvancePaymentEnabled(false);
        setAdvancePaymentCalculationMode("percentage");
        setAdvancePaymentPercentage("100");
        setAdvancePaymentAmountInput("");
        setNights("");
      };

      const prefersReducedMotion =
        typeof window !== "undefined" &&
        window.matchMedia("(prefers-reduced-motion: reduce)").matches;

      if (keepOpen && !prefersReducedMotion) {
        reopenTimersRef.current.forEach((id) => window.clearTimeout(id));
        reopenTimersRef.current = [];
        setReopenStage("out");
        const swapTimer = window.setTimeout(() => {
          applyReset();
          setReopenStage("in");
          requestAnimationFrame(() => nameInputRef.current?.focus());
          const doneTimer = window.setTimeout(() => {
            setReopenStage("idle");
          }, 220);
          reopenTimersRef.current.push(doneTimer);
        }, 140);
        reopenTimersRef.current.push(swapTimer);
      } else {
        applyReset();
        if (keepOpen) {
          requestAnimationFrame(() => nameInputRef.current?.focus());
        }
      }
    } finally {
      setSubmittingAction(null);
    }
  };

  const triggerSubmit = (keepOpen = false) => {
    const guestName = formData.name;
    toast.promise(submitHandler(keepOpen), {
      loading: isEditMode
        ? `กำลังแก้ไขการจองของ ${guestName}`
        : `กำลังบันทึกการจองของ ${guestName}`,
      success: isEditMode
        ? `การจองของ ${guestName} ถูกแก้ไขเรียบร้อยแล้ว`
        : keepOpen
          ? `เพิ่มการจองของ ${guestName} แล้ว พร้อมเพิ่มรายการถัดไป`
          : `การจองของ ${guestName} ถูกเพิ่มเรียบร้อยแล้ว`,
      error: (err) => {
        if (err.response?.status === 409) {
          return err.response.data.message;
        }
        return (
          err.response?.data?.message ||
          err.message ||
          (isEditMode
            ? "เกิดข้อผิดพลาดในการแก้ไขการจอง"
            : "เกิดข้อผิดพลาดในการเพิ่มการจอง")
        );
      },
    });
  };

  return (
    <ModalSurface
      as="form"
      spacing="relaxed"
      onClose={onClose}
      className={
        reopenStage !== "idle" ? `addBooking--reopen-${reopenStage}` : undefined
      }
    >
      <ModalHeading className="addBooking__title">
        {mode === "add" ? "เพิ่มการจองใหม่" : "แก้ไขการจอง"}
      </ModalHeading>
      {(reminderIsOpen || hasCashMovement) && (
        <div className="bookingNoticeStack">
          {reminderIsOpen && (
            <div className="editBooking__reminder">
              <div className="editBooking__textAndIcon">
                <i className="bx bx-message-dots" />
                <p>
                  เมื่อยืดวันที่ Check-In
                  ระบบจะเพิ่มวันช่วงพักห้องแรกโดยอัตโนมัติ
                  <br />
                  เมื่อยืดวันที่ Check-Out
                  ระบบจะเพิ่มวันช่วงพักห้องท้ายสุดโดยอัตโนมัติเช่นกัน
                </p>
              </div>
              <i
                className="bx bx-x editBooking__closeReminder"
                onClick={() => setReminderIsOpen(false)}
              />
            </div>
          )}
          {hasCashMovement && <CashShiftNudge />}
        </div>
      )}

      <ModalFormGrid relaxed>
        <div>
          <label className="appModal__fieldLabel" htmlFor={`${fieldId}-name`}>ชื่อ-สกุล</label>
          <input
            id={`${fieldId}-name`}
            ref={nameInputRef}
            type="text"
            className={`boxInput ${formErrors.name ? "boxInput--error" : ""}`}
            value={formData.name}
            maxLength={30}
            aria-invalid={Boolean(formErrors.name)}
            aria-describedby={formErrors.name ? `${fieldId}-name-error` : undefined}
            onChange={(e) => formDataChangeHandler("name", e.target.value)}
            placeholder="เช่น Robert Brown"
          />
          {formErrors.name && (
            <p id={`${fieldId}-name-error`} className="formField__error">{formErrors.name}</p>
          )}
        </div>
        <div>
          <div className="addBooking__dateInputsWithNights">
            <div className="addBooking__dateGroup">
              <div className="addBooking__labels">
                <p className="appModal__fieldLabel">Check-In</p>
                <p className="appModal__fieldLabel">Check-Out</p>
              </div>
              <BookingDateRangePicker
                checkIn={formData.checkIn}
                checkOut={formData.checkOut}
                dateFormat={dateFormat}
                hasError={Boolean(formErrors.checkIn || formErrors.checkOut)}
                errorId={formErrors.checkIn || formErrors.checkOut ? `${fieldId}-dates-error` : undefined}
                disabled={commercialFieldsLocked}
                onChange={dateRangeChangeHandler}
                onCheckInChange={checkInInputChangeHandler}
                onCheckOutChange={checkOutInputChangeHandler}
              />
            </div>
            <div className="addBooking__nightsField">
              <label className="appModal__fieldLabel" htmlFor={`${fieldId}-nights`}>คืน</label>
              <input
                id={`${fieldId}-nights`}
                type="number"
                inputMode="numeric"
                min="1"
                step="1"
                value={nights}
                disabled={commercialFieldsLocked}
                onChange={(e) => nightsChangeHandler(e.target.value)}
                className="boxInput addBooking__nightsInput"
              />
            </div>
          </div>
          {(formErrors.checkIn || formErrors.checkOut) && (
            <p id={`${fieldId}-dates-error`} className="formField__error">
              {formErrors.checkIn || formErrors.checkOut}
            </p>
          )}
        </div>
        {!isEditMode && (
          <div>
            <label className="appModal__fieldLabel" htmlFor={`${fieldId}-rooms`}>ห้อง</label>
            {/* <input
              className="boxInput"
              type="text"
              value={formData.roomIds.join(", ")}
              placeholder="เช่น Pottery 1"
              onChange={(e) =>
                formDataChangeHandler(
                  "roomIds",
                  e.target.value
                    .split(",")
                    .map((roomId) => roomId.trim())
                    .filter(Boolean),
                )
              }
            /> */}
            <Select<RoomOptionWithReason, true>
              inputId={`${fieldId}-rooms`}
              isMulti
              styles={customStyles<OptionType, true>()}
              className={formErrors.roomIds ? "formField--error" : undefined}
              classNamePrefix="rs"
              aria-invalid={Boolean(formErrors.roomIds)}
              aria-errormessage={formErrors.roomIds ? `${fieldId}-rooms-help` : undefined}
              placeholder="เช่น Veranda 1"
              options={roomOptions}
              isOptionDisabled={(option) => option.isDisabled === true}
              isDisabled={
                !roomAvailabilityReady ||
                currentAvailabilityStatus !== "ready" ||
                submitting
              }
              isLoading={currentAvailabilityStatus === "loading"}
              formatOptionLabel={formatRoomOptionLabel}
              value={selectedRoomOptions}
              onChange={(options: MultiValue<RoomOptionWithReason>) =>
                formDataChangeHandler(
                  "roomIds",
                  Array.from(
                    new Set(
                      options
                        .filter((option) => option.isDisabled !== true)
                        .flatMap(
                          (option) => option.expandedRoomIds || [option.value],
                        ),
                    ),
                  ),
                )
              }
            />
            <p
              id={`${fieldId}-rooms-help`}
              className={
                formErrors.roomIds
                  ? "formField__error"
                  : "appModal__helper"
              }
            >
              {formErrors.roomIds ||
                (roomAvailabilityReady
                  ? currentAvailabilityStatus === "loading"
                    ? "กำลังตรวจสอบห้อง/เตียงที่ว่าง..."
                    : occupiedRoomIds.length > 0
                      ? "ห้อง/เตียงที่ถูกจองแล้วจะแสดงเป็นตัวเลือกสีเทา"
                      : "เลือกได้เฉพาะห้อง/เตียงที่ว่างในช่วงวันที่นี้"
                  : "เลือกวันเช็คอินและเช็คเอาท์ก่อน ระบบจะแสดงห้อง/เตียงที่ว่าง")}
            </p>
          </div>
        )}
        <div>
          <label className="appModal__fieldLabel" htmlFor={`${fieldId}-platform`}>ช่องทางการจอง</label>
          <Select<OptionType>
            inputId={`${fieldId}-platform`}
            isDisabled={commercialFieldsLocked}
            styles={customStyles<OptionType>()}
            className={formErrors.platformId ? "formField--error" : undefined}
            classNamePrefix="rs"
            aria-invalid={Boolean(formErrors.platformId)}
            aria-errormessage={formErrors.platformId ? `${fieldId}-platform-error` : undefined}
            options={platformOptions}
            placeholder="เลือกช่องทางการจอง"
            value={
              platformOptions.find(
                (option) => option.value === formData.platformId,
              ) || null
            }
            formatOptionLabel={formatOptionLabel}
            onChange={(option: SingleValue<OptionType>) =>
              formDataChangeHandler("platformId", option?.value || "BOOK")
            }
          />
          {formErrors.platformId && (
            <p id={`${fieldId}-platform-error`} className="formField__error">{formErrors.platformId}</p>
          )}
          {commercialFieldsLocked && (
            <p className="appModal__helper">
              Booking นี้เพิ่มคืนแล้ว กรุณาเปลี่ยนช่วงพักผ่าน เพิ่มคืน
            </p>
          )}
        </div>

        {!isEditMode && (
          <>
            <div>
              <label className="appModal__fieldLabel" htmlFor={`${fieldId}-price`}>
                ราคารวมค่าห้องตลอดการเข้าพัก (฿)
              </label>
              <input
                id={`${fieldId}-price`}
                className={`boxInput ${formErrors.price ? "boxInput--error" : ""}`}
                type="number"
                value={formData.price}
                aria-invalid={Boolean(formErrors.price)}
                aria-describedby={formErrors.price ? `${fieldId}-price-error` : undefined}
                placeholder="เช่น 1000"
                onChange={(e) => formDataChangeHandler("price", e.target.value)}
              />
              {formErrors.price && (
                <p id={`${fieldId}-price-error`} className="formField__error">{formErrors.price}</p>
              )}
            </div>
            <div>
              <label className="appModal__fieldLabel" htmlFor={`${fieldId}-payment-method`}>
                {advancePaymentEnabled ? "ช่องทางรับเงินล่วงหน้า" : "จ่ายผ่าน"}
              </label>
              <Select<OptionType>
                inputId={`${fieldId}-payment-method`}
                styles={customStyles<OptionType>()}
                className={
                  formErrors.paymentMethod ? "formField--error" : undefined
                }
                classNamePrefix="rs"
                aria-invalid={Boolean(formErrors.paymentMethod)}
                aria-errormessage={formErrors.paymentMethod ? `${fieldId}-payment-error` : undefined}
                options={visiblePaymentMethodOptions}
                placeholder="เลือกช่องทางการชำระเงิน"
                formatOptionLabel={formatPaymentMethodLabel}
                value={
                  visiblePaymentMethodOptions.find(
                    (option) => option.value === formData.paymentMethod,
                  ) || null
                }
                onChange={(option: SingleValue<OptionType>) =>
                  formDataChangeHandler("paymentMethod", option?.value || "")
                }
              />
              {formErrors.paymentMethod && (
                <p id={`${fieldId}-payment-error`} className="formField__error">{formErrors.paymentMethod}</p>
              )}
              {formData.platformId === "WALK" && (
                <div className="addBooking__advanceWrap">
                  <label className="checkbox addBooking__advanceOption">
                    <input
                      type="checkbox"
                      checked={advancePaymentEnabled}
                      onChange={(event) =>
                        advancePaymentChangeHandler(event.target.checked)
                      }
                    />
                    <span className="box" aria-hidden="true" />
                    <span className="addBooking__advanceCopy">
                      <span>รับค่าห้องล่วงหน้า</span>
                      <small>ยกเลิกแล้วไม่คืนเงินล่วงหน้า</small>
                    </span>
                  </label>

                  {advancePaymentEnabled && (
                    <>
                      <div
                        className="addBooking__advanceMode"
                        role="group"
                        aria-label="วิธีระบุค่าห้องล่วงหน้า"
                      >
                        <button
                          type="button"
                          className={
                            advancePaymentCalculationMode === "percentage"
                              ? "addBooking__advanceModeButton addBooking__advanceModeButton--active"
                              : "addBooking__advanceModeButton"
                          }
                          aria-pressed={
                            advancePaymentCalculationMode === "percentage"
                          }
                          onClick={() =>
                            advancePaymentCalculationModeChangeHandler(
                              "percentage",
                            )
                          }
                        >
                          เปอร์เซ็นต์
                        </button>
                        <button
                          type="button"
                          className={
                            advancePaymentCalculationMode === "amount"
                              ? "addBooking__advanceModeButton addBooking__advanceModeButton--active"
                              : "addBooking__advanceModeButton"
                          }
                          aria-pressed={
                            advancePaymentCalculationMode === "amount"
                          }
                          onClick={() =>
                            advancePaymentCalculationModeChangeHandler("amount")
                          }
                        >
                          จำนวนเงิน
                        </button>
                      </div>
                      <label className="addBooking__advancePercentage">
                        <span>
                          {advancePaymentCalculationMode === "amount"
                            ? "ยอดเงินที่รับล่วงหน้า"
                            : "เปอร์เซ็นต์ที่รับล่วงหน้า"}
                        </span>
                        <span className="addBooking__advancePercentageInput">
                          <input
                            className={`boxInput ${
                              (
                                advancePaymentCalculationMode === "amount"
                                  ? formErrors.advancePaymentAmount
                                  : formErrors.advancePaymentPercentage
                              )
                                ? "boxInput--error"
                                : ""
                            }`}
                            type="number"
                            inputMode="decimal"
                            min="0.01"
                            max={
                              advancePaymentCalculationMode === "amount"
                                ? formData.price || undefined
                                : "100"
                            }
                            step="0.01"
                            aria-invalid={Boolean(
                              advancePaymentCalculationMode === "amount"
                                ? formErrors.advancePaymentAmount
                                : formErrors.advancePaymentPercentage,
                            )}
                            aria-describedby={
                              (advancePaymentCalculationMode === "amount"
                                ? formErrors.advancePaymentAmount
                                : formErrors.advancePaymentPercentage)
                                ? `${fieldId}-advance-error`
                                : undefined
                            }
                            value={
                              advancePaymentCalculationMode === "amount"
                                ? advancePaymentAmountInput
                                : advancePaymentPercentage
                            }
                            onChange={(event) => {
                              if (advancePaymentCalculationMode === "amount") {
                                setAdvancePaymentAmountInput(
                                  event.target.value,
                                );
                              } else {
                                setAdvancePaymentPercentage(event.target.value);
                              }
                              setFormErrors((prev) => ({
                                ...prev,
                                advancePaymentPercentage: undefined,
                                advancePaymentAmount: undefined,
                              }));
                            }}
                          />
                          <span>
                            {advancePaymentCalculationMode === "amount"
                              ? "฿"
                              : "%"}
                          </span>
                        </span>
                      </label>
                      {(advancePaymentCalculationMode === "amount"
                        ? formErrors.advancePaymentAmount
                        : formErrors.advancePaymentPercentage) && (
                        <p id={`${fieldId}-advance-error`} className="formField__error">
                          {advancePaymentCalculationMode === "amount"
                            ? formErrors.advancePaymentAmount
                            : formErrors.advancePaymentPercentage}
                        </p>
                      )}

                      {advancePaymentAmount > 0 &&
                        advancePaymentAmount <= roomChargeAmount &&
                        (advancePaymentCalculationMode === "amount" ||
                          parsedAdvancePaymentPercentage <= 100) && (
                          <div className="addBooking__advanceSummary">
                            <div>
                              <span>รับตอนนี้</span>
                              <span>
                                {formatCurrency(advancePaymentAmount)}
                              </span>
                            </div>
                            <div>
                              <span>เหลือชำระตอนเช็คอิน</span>
                              <span>
                                {formatCurrency(
                                  Math.max(
                                    roomChargeAmount - advancePaymentAmount,
                                    0,
                                  ),
                                )}
                              </span>
                            </div>
                          </div>
                        )}
                    </>
                  )}
                </div>
              )}
            </div>
            <div>
              <label className="appModal__fieldLabel" htmlFor={`${fieldId}-booking-id`}>
                Booking ID / Confirmation Number
              </label>
              <BookingReferenceInput
                id={`${fieldId}-booking-id`}
                platform={formData.platformId}
                value={formData.bookingId}
                disabled={submitting}
                showRequired={Boolean(formErrors.bookingId)}
                onChange={(value) => formDataChangeHandler("bookingId", value)}
              />
            </div>
          </>
        )}
        <div>
          <label className="appModal__fieldLabel" htmlFor={`${fieldId}-note`}>
            Note
            <span className="addTransaction__optionalLabel">(ไม่บังคับ)</span>
          </label>
          <input
            id={`${fieldId}-note`}
            className="boxInput"
            type="text"
            value={formData.note}
            placeholder="เช่น แขกเดิมพักต่อ 1 คืน"
            onChange={(e) => formDataChangeHandler("note", e.target.value)}
          />
        </div>
      </ModalFormGrid>
      {!isEditMode && import.meta.env.DEV && (
        <ActionButton
          text="DEBUG | Dummy Data"
          icon="bx-test-tube"
          onClick={fillDummyData}
          className="addBooking__submit"
        />
      )}
      <ModalFooter className="addBooking__actions">
        {!isEditMode && (
          <ActionButton
            text="บันทึกและเพิ่มต่อ"
            icon="bx-list-plus"
            disabled={submitting}
            loading={submittingAction === "saveAndAdd"}
            loadingLabel="กำลังบันทึกและเตรียมเพิ่มต่อ..."
            onClick={() => triggerSubmit(true)}
            className="addBooking__submitSecondary"
          />
        )}
        <ActionButton
          text={isEditMode ? "บันทึกการแก้ไข" : "เพิ่มการจอง"}
          icon={isEditMode ? "bx-edit" : "bx-plus"}
          highlight
          disabled={submitting}
          loading={submittingAction === "save"}
          loadingLabel={isEditMode ? "กำลังบันทึกการแก้ไข..." : "กำลังเพิ่มการจอง..."}
          onClick={() => triggerSubmit(false)}
          className="addBooking__submit"
        />
      </ModalFooter>
    </ModalSurface>
  );
};

export default AddBooking;
