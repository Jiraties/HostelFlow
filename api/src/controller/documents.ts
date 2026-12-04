import ExcelJs from "exceljs";
import {
  buildBookingExportRows,
  buildOperationalCheckInExportRows,
  type BookingExportRow,
} from "../helpers/bookingExportRows";
import {
  ExportFilterError,
  exportPlatformMap,
  hasEmptyExportDimension,
  parseExportFilters,
  type ExportFilters,
} from "../helpers/exportFilters";
import {
  BUSINESS_DAY_MS,
  businessDateKey,
  isValidBusinessDateKey,
} from "../helpers/businessDateHelpers";
import {
  canonicalRevenueBookingQuery,
  canonicalRevenueStandaloneSaleQuery,
  fromSatang,
  toSatang,
} from "../helpers/canonicalRevenue";
import Booking, {
  ADDITIONAL_GUEST_SENSITIVE_SELECT,
  PASSPORT_SENSITIVE_SELECT,
  type booking,
} from "../models/booking";
import StandaloneSale from "../models/standaloneSale";
import User from "../models/user";
import crypto from "crypto";
import path from "path";
import {
  formatDestinationCountryForReport,
  formatNationalityToIcao,
  formatNationalityToReportThaiName,
  formatNationalityToReportNumber,
  formatRoomIdToReportNumber,
  isThaiNationality,
  nationalitySheetName,
  splitPassportName,
} from "../helpers/passportHelpers";

import type { Request, Response } from "express";
import type { EncryptedField } from "../models/booking";
import { formatDateAD } from "../helpers/dateHelpers";
import {
  bookingsReportCheckInMonthBounds,
  bookingsReportDepositCollectedTotal,
  bookingsReportTransactionAmount,
  bookingsReportUnpaidCancellationAdjustments,
} from "../helpers/bookingsReportHelpers";
import { getPrimaryRoomId } from "../helpers/roomStayHelpers";
import { logActivityStrict } from "../services/activityServices";
import {
  commercialRoomSlices,
  effectiveCommercialSegments,
  transactionPlatformId,
} from "../helpers/commercialSegmentHelpers";
import {
  effectiveBookingTransactions,
} from "../services/transactionCorrections";

const setSensitiveDownloadHeaders = (res: Response) => {
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("Pragma", "no-cache");
};

const platformMap = exportPlatformMap;

const transactionMap: Record<string, string> = {
  deposit: "รับมัดจำ",
  adjustment: "ปรับราคา",
  depositRefund: "คืนมัดจำ",
  cancellationRefund: "คืนเงินยกเลิก",
  roomRefund: "คืนค่าห้อง",
  roomChargeWriteOff: "ปิดยอดค่าห้องที่เหลือ",
  cancelledUnpaidBalance: "หักยอดค้างรับที่ยกเลิก",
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
  cardSurcharge: "ค่าธรรมเนียมบัตร 3%",
  noShowFee: "ค่าธรรมเนียม No-Show",
  cancellationFee: "ค่าธรรมเนียมยกเลิก",
};

const hotelAccommodationHeaders = [
  "ลำดับ",
  "วันที่เข้าพัก",
  "เวลาเข้าพัก",
  "ห้องพัก",
  "คำนำหน้าชื่อไทย",
  "ชื่อไทย",
  "ชื่อกลางไทย",
  "นามสกุลไทย",
  "คำนำหน้าชื่ออังกฤษ",
  "ชื่ออังกฤษ",
  "ชื่อกลางอังกฤษ",
  "นามสกุลอังกฤษ",
  "สัญชาติ",
  "เลขหนังสือเดินทาง",
  "ออกให้โดย",
  "ที่อยู่",
  "ประเทศที่อยู่",
  "อาชีพ",
  "มาจาก",
  "มาจากประเทศ",
  "จะไปที่อำเภอจังหวัดหรือประเทศใด",
  "จะไปประเทศ",
  "วันที่ออก",
  "เวลาออก",
  "สถานะข้อมูล",
  "หมายเหตุ",
];

const statusMap: Record<
  string,
  { label: string; backgroundColor: string; textColor: string }
> = {
  booked: {
    label: "ยังไม่ Check-In",
    backgroundColor: "FFFDECEF",
    textColor: "FFFD4169",
  },
  checkedIn: {
    label: "Check-In แล้ว",
    backgroundColor: "FFE9FAF3",
    textColor: "FF1ECB83",
  },
  checkedOut: {
    label: "Check-Out แล้ว",
    backgroundColor: "FFFFF2E6",
    textColor: "FFFFA500",
  },
  cancelled: {
    label: "ถูกยกเลิก",
    backgroundColor: "FFFEE2E2",
    textColor: "FFDC2626",
  },
  noShow: {
    label: "No-Show",
    backgroundColor: "FFF3F4F6",
    textColor: "FF4B5563",
  },
  standalone: {
    label: "ขายหน้าร้าน",
    backgroundColor: "FFE0F2FE",
    textColor: "FF0369A1",
  },
};

const formatInputDate = (date: Date) => {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1);
  const day = String(date.getDate());

  return `${year}/${month}/${day}`;
};

const formatReportTime = (date?: Date) => {
  if (!date) return "";

  const hours = String(date.getHours()).padStart(2, "0");
  const minutes = String(date.getMinutes()).padStart(2, "0");

  return `${hours}.${minutes}`;
};

const dateQuery = (date: string) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return null;

  const start = new Date(`${date}T00:00:00`);
  const end = new Date(start);
  end.setDate(start.getDate() + 1);

  return { start, end };
};

const checkedInGuestDateQuery = (date: string) => {
  const bounds = dateQuery(date);
  if (!bounds) return null;

  return {
    status: { $in: ["checkedIn", "checkedOut"] as const },
    voided: { $ne: true },
    $or: [
      { checkedInAt: { $gte: bounds.start, $lt: bounds.end } },
      {
        checkedInAt: null,
        checkIn: { $gte: bounds.start, $lt: bounds.end },
      },
    ],
  };
};

const immigrationDateQuery = (date: string) => {
  return checkedInGuestDateQuery(date);
};

const hotelAccommodationDateQuery = (date: string) => {
  return checkedInGuestDateQuery(date);
};

// Readiness includes expected arrivals; official reports still contain only
// guests who actually checked in on the reporting date.
const passportReadinessDateQuery = (date: string) => {
  const bounds = dateQuery(date);
  if (!bounds) return null;
  return {
    $or: [
      checkedInGuestDateQuery(date)!,
      {
        status: "booked" as const,
        voided: { $ne: true },
        checkIn: { $gte: bounds.start, $lt: bounds.end },
      },
    ],
  };
};

type MaybeEncryptedField = Partial<EncryptedField> | null | undefined;

const encryptedFieldIsComplete = (
  field: MaybeEncryptedField,
): field is EncryptedField =>
  typeof field?.cipherText === "string" &&
  field.cipherText.length > 0 &&
  typeof field.iv === "string" &&
  field.iv.length > 0 &&
  typeof field.authTag === "string" &&
  field.authTag.length > 0;

const passportInfoIsComplete = (
  passport:
    | {
        namePrefix?: string;
        nationality?: string;
        passportNo?: MaybeEncryptedField;
        passportName?: MaybeEncryptedField;
      }
    | undefined,
) =>
  !!passport?.namePrefix &&
  !!passport.nationality &&
  encryptedFieldIsComplete(passport.passportName) &&
  encryptedFieldIsComplete(passport.passportNo);

const isForeignPassport = (
  passport: { nationality?: string } | null | undefined,
) =>
  !passport?.nationality || !isThaiNationality(passport.nationality);

const immigrationEntries = (bookings: any[]) =>
  bookings.flatMap((booking) => {
    const entries: {
      booking: any;
      guestId: string | null;
      guestLabel: string;
      passport: any;
    }[] = [];

    if (isForeignPassport(booking.passport)) {
      entries.push({
        booking,
        guestId: null,
        guestLabel: "ผู้จอง / ผู้เข้าพักหลัก",
        passport: booking.passport,
      });
    }

    (booking.additionalGuests || []).forEach((guest: any, index: number) => {
      if (!isForeignPassport(guest.identityDocument)) return;
      entries.push({
        booking,
        guestId: String(guest._id),
        guestLabel: `ผู้เข้าพักเพิ่มเติม ${index + 1}`,
        passport: guest.identityDocument,
      });
    });

    return entries;
  });

const hotelPassportInfoIssue = (
  passport:
    | {
        namePrefix?: string;
        nationality?: string;
        nextDestinationCountry?: string;
        passportNo?: MaybeEncryptedField;
        passportName?: MaybeEncryptedField;
      }
    | undefined,
) => {
  if (!passport?.namePrefix) return "ขาดคำนำหน้าชื่อ";
  if (!passport.nationality) return "ขาดสัญชาติ";
  if (!passport.nextDestinationCountry) return "ขาดประเทศปลายทางถัดไป";
  if (!encryptedFieldIsComplete(passport.passportName))
    return isThaiNationality(passport.nationality)
      ? "ขาดชื่อ-นามสกุลภาษาไทย"
      : "ขาดชื่อบน Passport";
  if (!encryptedFieldIsComplete(passport.passportNo))
    return isThaiNationality(passport.nationality)
      ? "ขาดเลขประจำตัวประชาชน"
      : "ขาดเลข Passport";

  if (!formatDestinationCountryForReport(passport.nextDestinationCountry)) {
    return `ไม่มีรหัสประเทศปลายทางสำหรับ ${passport.nextDestinationCountry}`;
  }

  if (formatNationalityToReportNumber(passport.nationality) === "") {
    return `ไม่มีรหัสสัญชาติสำหรับ ${passport.nationality}`;
  }

  return null;
};

const formatPassport = (
  rawPassport:
    | {
        namePrefix?: string;
        nationality?: string;
        passportNo?: MaybeEncryptedField;
        passportName?: MaybeEncryptedField;
      }
    | undefined,
  nationalitySheet?: ExcelJs.Worksheet,
  options: { nationalityFormat?: "icao" | "number" } = {},
) => {
  const emptyPassport: {
    namePrefix: string;
    nationality: string | number;
    passportNo: string;
    passportName: string;
  } = {
    namePrefix: "",
    nationality: "",
    passportNo: "",
    passportName: "",
  };

  if (!rawPassport) return emptyPassport;

  const decrypt = ({ cipherText, iv, authTag }: EncryptedField) => {
    const key = Buffer.from(process.env.CRYPTO_SECRET!, "hex");

    const decipher = crypto.createDecipheriv(
      "aes-256-gcm",
      key,
      Buffer.from(iv, "hex"),
    );

    decipher.setAuthTag(Buffer.from(authTag, "hex"));

    let decrypted = decipher.update(cipherText, "hex", "utf8");
    decrypted += decipher.final("utf8");

    return decrypted;
  };

  return {
    namePrefix: rawPassport.namePrefix || "",
    nationality: rawPassport.nationality
      ? options.nationalityFormat === "number"
        ? formatNationalityToReportNumber(rawPassport.nationality)
        : nationalitySheet
          ? formatNationalityToIcao(rawPassport.nationality, nationalitySheet)
          : ""
      : "",
    passportNo: encryptedFieldIsComplete(rawPassport.passportNo)
      ? decrypt(rawPassport.passportNo)
      : "",
    passportName: encryptedFieldIsComplete(rawPassport.passportName)
      ? decrypt(rawPassport.passportName)
      : "",
  };
};

const createHotelAccommodationSheet = (
  workbook: ExcelJs.Workbook,
  date: string,
) => {
  const sheet = workbook.addWorksheet("Sheet1");

  sheet.getCell(1, 1).value = `Hotel Accommodation Report ${date}`;
  sheet.mergeCells(1, 1, 1, hotelAccommodationHeaders.length);

  const titleRow = sheet.getRow(1);
  titleRow.font = { bold: true, size: 14 };
  titleRow.alignment = { horizontal: "center" };

  const headerRow = sheet.getRow(4);
  headerRow.values = ["", ...hotelAccommodationHeaders];
  headerRow.font = { bold: true };
  headerRow.alignment = { horizontal: "center", vertical: "middle" };

  hotelAccommodationHeaders.forEach((header, index) => {
    const column = sheet.getColumn(index + 1);
    column.width = Math.max(12, Math.min(header.length + 4, 28));
  });

  return sheet;
};

const getHotelAccommodationWorkbook = async (
  templatePath: string,
  date: string,
) => {
  const workbook = new ExcelJs.Workbook();

  try {
    await workbook.xlsx.readFile(templatePath);

    const sheet = workbook.getWorksheet("Sheet1") || workbook.worksheets[0];
    if (sheet) return { workbook, sheet };
  } catch (err) {
    console.warn("Unable to read hotel accommodation template", err);
  }

  const fallbackWorkbook = new ExcelJs.Workbook();
  return {
    workbook: fallbackWorkbook,
    sheet: createHotelAccommodationSheet(fallbackWorkbook, date),
  };
};

const cellBorder = {
  top: { style: "thin" as const, color: { argb: "FFE5E7EB" } },
  left: { style: "thin" as const, color: { argb: "FFE5E7EB" } },
  bottom: { style: "thin" as const, color: { argb: "FFE5E7EB" } },
  right: { style: "thin" as const, color: { argb: "FFE5E7EB" } },
};

const applyRowSpacing = (row: ExcelJs.Row) => {
  row.height = 24;
  row.eachCell((cell) => {
    cell.alignment = { vertical: "middle" };
    cell.border = cellBorder;
  });
};

const makeCellBold = (row: ExcelJs.Row, key: string) => {
  const cell = row.getCell(key);
  cell.font = { ...cell.font, bold: true };
};

const applyImportantCellStyle = (row: ExcelJs.Row) => {
  ["name", "rooms", "amount", "depositCollected", "paymentMethods"].forEach(
    (key) => makeCellBold(row, key),
  );
};

const applyStatusCellStyle = (row: ExcelJs.Row, status: string) => {
  const statusMeta = statusMap[status];
  const statusCell = row.getCell("status");

  if (!statusMeta) return;

  statusCell.value = statusMeta.label;
  statusCell.fill = {
    type: "pattern",
    pattern: "solid",
    fgColor: { argb: statusMeta.backgroundColor },
  };
  statusCell.font = { color: { argb: statusMeta.textColor }, bold: true };
  statusCell.alignment = { vertical: "middle", horizontal: "center" };
};

const bookingReportColumns = [
  { header: "Booking ID", key: "bookingId", width: 18 },
  { header: "วันที่เข้า", key: "checkIn", width: 14 },
  { header: "วันที่ออก", key: "checkOut", width: 14 },
  { header: "คืน", key: "nights", width: 8 },
  { header: "ชื่อแขก", key: "name", width: 28 },
  { header: "จองจาก", key: "platformId", width: 12 },
  { header: "สถานะ", key: "status", width: 14 },
  { header: "ห้อง", key: "rooms", width: 24 },
  { header: "ยอดเงิน", key: "amount", width: 14 },
  { header: "เงินมัดจำที่รับ", key: "depositCollected", width: 16 },
  { header: "ชำระเงิน", key: "paymentMethods", width: 20 },
  { header: "Staff", key: "staffName", width: 18 },
  { header: "Note", key: "note", width: 30 },
];

const categoryLabels: Record<BookingExportRow["category"], string> = {
  private: "ห้องพักส่วนตัว",
  dorm: "ห้องพักรวม",
  services: "บริการเสริมและขายหน้าร้าน",
  other: "ค่าธรรมเนียม / ค่าบริการบัตร / ปรับยอด",
  mixed: "Mixed private/dorm — ไม่แบ่งยอด",
  unclassified: "ไม่ทราบประเภทห้อง — ไม่แบ่งยอด",
};

const rowKindLabels: Record<BookingExportRow["kind"], string> = {
  accommodation: "ค่าที่พัก (ช่วงการจอง / ขยายคืน)",
  service: "บริการเสริม / ขายหน้าร้าน",
  other: "ค่าธรรมเนียม No-Show / ยกเลิก / บัตร 3%",
  adjustment: "ปรับยอด / คืนเงิน / ปัดเศษ",
};

const parseExportDateBounds = (query: Record<string, unknown>) => {
  const startDate = query.startDate;
  const endDate = query.endDate;
  if (startDate !== undefined || endDate !== undefined) {
    if (
      typeof startDate !== "string" ||
      typeof endDate !== "string" ||
      !isValidBusinessDateKey(startDate) ||
      !isValidBusinessDateKey(endDate) ||
      startDate >= endDate
    ) {
      return null;
    }
    const start = new Date(`${startDate}T00:00:00+07:00`);
    const end = new Date(`${endDate}T00:00:00+07:00`);
    const inclusiveEndKey = businessDateKey(new Date(end.getTime() - BUSINESS_DAY_MS));
    const isSingleMonth =
      startDate.endsWith("-01") &&
      endDate.endsWith("-01") &&
      startDate.slice(0, 7) === inclusiveEndKey.slice(0, 7);
    const periodLabel = isSingleMonth
      ? startDate.slice(0, 7)
      : `${startDate} ถึง ${inclusiveEndKey}`;
    const filenameSlug = isSingleMonth
      ? startDate.slice(0, 7)
      : `${startDate}_to_${inclusiveEndKey}`;
    return { start, end, startDate, inclusiveEndKey, periodLabel, filenameSlug };
  }

  const month = query.month;
  if (typeof month !== "string") return null;
  const bounds = bookingsReportCheckInMonthBounds(month);
  if (!bounds) return null;
  const inclusiveEndKey = businessDateKey(new Date(bounds.end.getTime() - BUSINESS_DAY_MS));
  return {
    start: bounds.start,
    end: bounds.end,
    startDate: businessDateKey(bounds.start),
    inclusiveEndKey,
    periodLabel: month,
    filenameSlug: month,
  };
};

const createFilteredBookingWorkbook = (
  rows: BookingExportRow[],
  filters: ExportFilters,
  periodLabel: string,
  staffName: (username?: string) => string,
  reportMode: "revenue" | "checkIn" = "revenue",
) => {
  const workbook = new ExcelJs.Workbook();
  const sheet = workbook.addWorksheet("Bookings");
  const revenueAmount = (row: BookingExportRow) => row.booking.voided ? 0 : row.amount;
  sheet.columns = [
    ...bookingReportColumns,
    { header: "ประเภทข้อมูล", key: "category", width: 38 },
    { header: "ชนิดแถว", key: "rowKind", width: 34 },
    { header: "รหัสการจองหลัก", key: "parentBookingId", width: 22 },
    { header: "รหัสรายการต้นทาง", key: "sourceId", width: 28 },
    { header: "วันที่รับรู้รายได้", key: "revenueDate", width: 16 },
    { header: "ยอดเดิมของรายการ Void (ตรวจสอบ)", key: "voidAuditAmount", width: 34 },
  ];
  const header = sheet.getRow(1);
  header.font = { bold: true, color: { argb: "FFFFFFFF" } };
  header.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF51D1DC" } };
  header.alignment = { vertical: "middle", horizontal: "center" };
  header.height = 26;
  header.eachCell((cell) => { cell.border = cellBorder; });
  for (const entry of rows) {
    const platform = platformMap[entry.platformId];
    const categoryNote = entry.category === "mixed"
      ? "ประเภทที่พักโดยประมาณ: รวม private/dorm; ยอดเต็มจำนวน ไม่แบ่งยอดตามประเภท"
      : entry.category === "unclassified"
        ? "ไม่สามารถจัดประเภทห้องได้; คงยอดเต็มจำนวน"
        : "";
    const statusValue = entry.sourceType === "standaloneSale"
      ? "standalone"
      : entry.booking.voided
        ? "Void"
        : entry.booking.status;
    const row = sheet.addRow({
      bookingId: entry.channelBookingId,
      checkIn: businessDateKey(entry.from).replace(/-/g, "/"),
      checkOut: businessDateKey(entry.to).replace(/-/g, "/"),
      nights: entry.kind === "accommodation" ? Math.round((entry.to.getTime() - entry.from.getTime()) / 86400000) : "",
      name: entry.booking.name,
      platformId: platform?.label || entry.platformId,
      status: statusValue,
      rooms: entry.transactionType ? transactionMap[entry.transactionType] || entry.transactionType : entry.rooms.join(", "),
      amount: revenueAmount(entry),
      depositCollected: entry.depositCollected,
      paymentMethods: entry.paymentMethod,
      staffName: staffName(entry.createdBy),
      note: [entry.note, categoryNote].filter(Boolean).join(" · "),
      category: categoryLabels[entry.category],
      rowKind: rowKindLabels[entry.kind],
      parentBookingId: entry.booking.bookingId,
      sourceId: entry.sourceId,
      revenueDate: entry.revenueDateKey.replace(/-/g, "/"),
      voidAuditAmount: entry.booking.voided ? entry.amount : undefined,
    });
    applyRowSpacing(row);
    applyImportantCellStyle(row);
    if (!entry.booking.voided) applyStatusCellStyle(row, statusValue);
    row.getCell("platformId").font = { bold: true, color: { argb: `FF${platform?.color || "94A3B8"}` } };
  }
  sheet.getColumn("amount").numFmt = '#,##0.00 "บาท"';
  sheet.getColumn("depositCollected").numFmt = '#,##0.00 "บาท"';
  sheet.getColumn("voidAuditAmount").numFmt = '#,##0.00 "บาท"';
  sheet.views = [{ state: "frozen", ySplit: 1 }];
  sheet.autoFilter = { from: "A1", to: "S1" };

  const info = workbook.addWorksheet("Export Info");
  info.columns = [{ header: "รายการ", key: "label", width: 38 }, { header: "รายละเอียด", key: "value", width: 100 }];
  const satangTotal = (values: number[]) =>
    fromSatang(values.reduce((sum, value) => sum + toSatang(value), 0));
  const groupSum = (group: BookingExportRow["canonicalGroup"]) =>
    satangTotal(rows.filter((row) => row.canonicalGroup === group).map(revenueAmount));
  const details: [string, string | number][] = [
    [
      reportMode === "checkIn"
        ? "เดือน Check-In (Operational Roster)"
        : "ช่วงเวลารับรู้รายได้ (Asia/Bangkok)",
      periodLabel,
    ],
    [
      "โหมดรายงาน",
      reportMode === "checkIn"
        ? "Operational Check-In Roster (ตามวัน Check-In)"
        : "Canonical Revenue Export (ตรงกับ Analytics และ Financial Breakdown)",
    ],
    ["ช่องทาง", filters.bookingChannels.map((value) => platformMap[value]?.label || value).join(", ") || "ไม่ได้เลือก"],
    ["สถานะ", filters.bookingStatuses.map((value) => statusMap[value]?.label || value).join(", ") || "ไม่ได้เลือก"],
    ["วิธีชำระเงิน", filters.paymentMethods.join(", ") || "ไม่ได้เลือก"],
    ["ประเภทข้อมูล", filters.categories.map((value) => categoryLabels[value as keyof typeof categoryLabels] || value).join(", ") || "ไม่ได้เลือก"],
    ["จำนวนการจอง / รายการขายไม่ซ้ำ", new Set(rows.map((row) => row.booking.bookingId)).size],
    ["จำนวนแถวข้อมูล", rows.length],
    ["ยอดรายได้รวมแถวที่เลือก (Total Revenue)", satangTotal(rows.map(revenueAmount))],
    ["เงินมัดจำที่รับ (ไม่ใช่รายได้)", satangTotal(rows.map((row) => Number(row.depositCollected || 0)))],
  ];
  if (reportMode === "revenue") {
    details.push(
      ["  — ค่าที่พัก (Accommodation & Extensions)", groupSum("accommodation")],
      ["  — บริการเสริมและขายหน้าร้าน (Services & Standalone)", groupSum("services")],
      ["  — ค่าธรรมเนียม No-Show / ยกเลิก / บัตร 3% (Other Revenue)", groupSum("other")],
      ["  — ส่วนลด คืนเงิน และปัดเศษเงินสด (Adjustments & Rounding)", groupSum("adjustments")],
    );
  }
  details.push(
    ["การกรอง", "OR ภายในแต่ละช่อง; AND ระหว่างช่อง; ไม่เลือกค่าในช่องใด = ไม่มีข้อมูล"],
    ["เกณฑ์วันที่รับรู้รายได้ (วันที่รับรู้รายได้)", "ค่าห้องเดิมใช้วัน Check-In; ขยายคืนใช้วันเริ่มช่วงขยาย; บริการเสริม/ขายหน้าร้าน/ค่าธรรมเนียมบัตร/ปัดเศษใช้วันที่ทำรายการ; ค่าธรรมเนียม No-Show และยกเลิกใช้วันที่รับรู้รายการ"],
    ["นโยบาย No-Show และยกเลิก", "นับเฉพาะยอดค่าธรรมเนียมที่โฮสเทลมีสิทธิ์เก็บจริง การยกเลิกแบบคืนเงินเต็มจำนวนหรือไม่มีค่าปรับมีรายได้ 0 บาท"],
    ["เงินมัดจำ", "เงินมัดจำที่คืนได้ไม่นับรวมในรายได้รวม แสดงแยกในคอลัมน์เงินมัดจำที่รับเท่านั้น"],
    ["ที่พัก Mixed", "คงยอดเต็มจำนวน 1 แถว ไม่แบ่งหรือประมาณยอดเงิน; เมื่อเลือก private หรือ dorm จะรวมแถว Mixed ไว้ในกลุ่ม Mixed ต่างหาก"],
    ["Pivot", "ใช้ประเภทข้อมูล ชนิดแถว และวันที่รับรู้รายได้จัดกลุ่มยอดเงิน; ใช้ distinct count ของรหัสการจองหลักนับ Booking; คอลัมน์คืนมีค่าเฉพาะแถวที่พัก"],
    ["สถานะ Void", "แสดงยอดเดิมในคอลัมน์ตรวจสอบและแสดงรายได้เป็น 0 บาท"],
  );
  for (const category of Object.keys(categoryLabels) as (keyof typeof categoryLabels)[]) {
    details.push([
      `ยอด ${categoryLabels[category]}`,
      satangTotal(rows.filter((row) => row.category === category).map(revenueAmount)),
    ]);
  }
  for (const [label, value] of details) info.addRow({ label, value });
  info.getRow(1).font = { bold: true };
  info.eachRow((row) => {
    row.alignment = { vertical: "top", wrapText: true };
    row.height = typeof row.getCell(2).value === "string" && String(row.getCell(2).value).length > 80 ? 48 : 30;
  });
  return workbook;
};

const appendCorrectionWorksheet = (workbook: ExcelJs.Workbook, bookings: Array<{ bookingId: string; transactionCorrections?: import("../models/booking").TransactionCorrection[] }>) => {
  if (!bookings.some((booking) => booking.transactionCorrections?.length)) return;
  const correctionSheet = workbook.addWorksheet("Corrections");
  correctionSheet.columns = [
    { header: "Booking", key: "bookingId", width: 24 }, { header: "Original date", key: "originalBusinessDate", width: 18 },
    { header: "Applied at", key: "appliedAt", width: 26 }, { header: "Original amount", key: "before", width: 18 },
    { header: "Corrected amount", key: "after", width: 18 }, { header: "Original method", key: "beforeMethod", width: 18 },
    { header: "Corrected method", key: "afterMethod", width: 18 }, { header: "Applied by", key: "actor", width: 24 },
    { header: "Reason", key: "reason", width: 40 }, { header: "Request", key: "requestId", width: 28 },
  ];
  bookings.forEach((booking) => (booking.transactionCorrections || []).forEach((c) => correctionSheet.addRow({
    bookingId: booking.bookingId, originalBusinessDate: c.originalBusinessDate, appliedAt: new Date(c.correctedAt).toISOString(),
    before: c.before.amount, after: c.after.amount, beforeMethod: c.before.paymentMethod, afterMethod: c.after.paymentMethod,
    actor: c.correctedBy, reason: c.note, requestId: c.requestId,
  })));
};

const getCanonicalBookingsReport = async (req: Request, res: Response) => {
  const bounds = parseExportDateBounds(req.query as Record<string, unknown>);
  if (!bounds) {
    return res.status(400).json({ message: "Invalid month or date range format" });
  }
  const filters = parseExportFilters(req.query as Record<string, unknown>);
  const reportMode = req.query.reportMode === "checkIn" ? "checkIn" : "revenue";

  let rows: BookingExportRow[] = [];
  let correctionSources: Array<{
    bookingId: string;
    transactionCorrections?: import("../models/booking").TransactionCorrection[];
  }> = [];

  if (!hasEmptyExportDimension(filters)) {
    if (reportMode === "checkIn") {
      const normalStatuses = filters.bookingStatuses.filter((status) => status !== "voided");
      const query: Record<string, unknown> = {
        checkIn: { $gte: bounds.start, $lt: bounds.end },
        $and: [
          {
            $or: [
              ...(filters.bookingStatuses.includes("voided") ? [{ voided: true }] : []),
              { voided: { $ne: true }, status: { $in: normalStatuses } },
            ],
          },
          {
            $or: [
              { platformId: { $in: filters.bookingChannels } },
              { "commercialSegments.platformId": { $in: filters.bookingChannels } },
              { "transactions.platformId": { $in: filters.bookingChannels } },
            ],
          },
        ],
      };
      const records = await Booking.find(query).sort({ checkIn: 1, name: 1 });
      rows = buildOperationalCheckInExportRows(records, bounds, filters);
      correctionSources = records.map(({ bookingId, transactionCorrections }) => ({
        bookingId,
        transactionCorrections,
      }));
    } else {
      const bookingQueries: Promise<booking[]>[] = [
        Booking.find(canonicalRevenueBookingQuery(bounds.start, bounds.end)).lean<booking[]>(),
      ];
      if (filters.bookingStatuses.includes("voided")) {
        bookingQueries.push(
          Booking.find({
            voided: true,
            checkIn: { $gte: bounds.start, $lt: bounds.end },
          }).lean<booking[]>(),
        );
      }
      const [bookingResults, standaloneSales] = await Promise.all([
        Promise.all(bookingQueries),
        StandaloneSale.find(
          canonicalRevenueStandaloneSaleQuery(bounds.start, bounds.end),
        ).lean(),
      ]);

      const bookingMap = new Map<string, booking>();
      for (const batch of bookingResults) {
        for (const record of batch) {
          bookingMap.set(record.bookingId || String(record._id), record);
        }
      }
      const bookings = Array.from(bookingMap.values());
      const standaloneViews = standaloneSales.map(
        (sale) =>
          ({
            bookingId: sale.saleId,
            name: sale.customerName || "ลูกค้าทั่วไป (ขายหน้าร้าน)",
            platformId: "WALK",
            checkIn: new Date(0),
            checkOut: new Date(0),
            status: "checkedOut",
            transactions: sale.transactions || [],
            transactionCorrections: sale.transactionCorrections || [],
            staffUsername: sale.createdBy,
            sourceType: "standaloneSale",
            saleId: sale.saleId,
          }) as unknown as booking,
      );

      rows = buildBookingExportRows([...bookings, ...standaloneViews], bounds, filters);
      correctionSources = [
        ...bookings.map(({ bookingId, transactionCorrections }) => ({
          bookingId,
          transactionCorrections,
        })),
        ...standaloneSales.map((sale) => ({
          bookingId: sale.saleId,
          transactionCorrections: sale.transactionCorrections,
        })),
      ];
    }
  }

  const staffUsernames = [
    ...new Set(rows.map((row) => row.createdBy).filter((username): username is string => Boolean(username))),
  ];
  const staff = await User.find({ username: { $in: staffUsernames } }).select("username name").lean();
  const staffNames = new Map(staff.map((member) => [member.username, member.name]));
  const workbook = createFilteredBookingWorkbook(
    rows,
    filters,
    bounds.periodLabel,
    (username) => (username && staffNames.get(username)) || "ไม่ทราบชื่อพนักงาน",
    reportMode,
  );
  const exportedTransactions = new Map<string, Set<string>>();
  for (const row of rows) {
    const bookingId = row.booking.bookingId;
    const ids = exportedTransactions.get(bookingId) ?? new Set<string>();
    row.transactionIds.forEach((id) => ids.add(id));
    exportedTransactions.set(bookingId, ids);
  }
  appendCorrectionWorksheet(
    workbook,
    correctionSources.map(({ bookingId, transactionCorrections }) => ({
      bookingId,
      transactionCorrections: transactionCorrections?.filter((correction) =>
        exportedTransactions.get(bookingId)?.has(correction.targetTransactionId),
      ),
    })),
  );
  setSensitiveDownloadHeaders(res);
  res.setHeader("Content-Type", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
  res.setHeader("Content-Disposition", `attachment; filename=bookings-${bounds.filenameSlug}.xlsx`);
  await workbook.xlsx.write(res);
  res.end();
};

export const getBookingsReport = async (req: Request, res: Response) => {
  if (!req.user?.admin) {
    return res.status(403).json({
      message: "เฉพาะผู้ดูแลระบบเท่านั้นที่สามารถส่งออกรายงานการจองได้",
    });
  }

  try {
    return await getCanonicalBookingsReport(req, res);
  } catch (err) {
    if (err instanceof ExportFilterError) return res.status(400).json({ message: err.message });
    console.error(err);
    res.status(500).json({ message: "Failed to create bookings report" });
  }
};

export const getImmigrationReportStatus = async (
  req: Request,
  res: Response,
) => {
  try {
    const date = (req.query.date || req.query.month) as string;
    const query = passportReadinessDateQuery(date);

    if (!query) {
      return res.status(400).json({ message: "Invalid date format" });
    }

    const bookings = await Booking.find(query)
      .select(
        `bookingId name status checkOut passport.namePrefix passport.nationality ${PASSPORT_SENSITIVE_SELECT} ${ADDITIONAL_GUEST_SENSITIVE_SELECT}`,
      )
      .sort({
        checkIn: 1,
        name: 1,
      })
      .lean();

    const entries = immigrationEntries(bookings);
    const missingBookings = entries
      .filter((entry) => entry.booking.status === "booked" || !passportInfoIsComplete(entry.passport))
      .map((entry) => ({
        bookingId: entry.booking.bookingId,
        name: entry.booking.name,
        checkOut: entry.booking.checkOut,
        guestId: entry.guestId,
        guestLabel: entry.guestLabel,
        reason: entry.booking.status === "booked" ? "ยังไม่ Check-In" : "ข้อมูล Passport ไม่ครบ",
      }));
    const total = entries.length;
    const missing = missingBookings.length;

    res.status(200).json({
      total,
      complete: total - missing,
      missing,
      missingBookings,
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: "Failed to fetch immigration status" });
  }
};

export const getImmigrationReport = async (req: Request, res: Response) => {
  try {
    const date = (req.query.date || req.query.month) as string;
    const query = immigrationDateQuery(date);

    if (!query) {
      return res.status(400).json({ message: "Invalid date format" });
    }

    const bookings = await Booking.find(query)
      .select(
        `bookingId name checkOut passport.namePrefix passport.nationality ${PASSPORT_SENSITIVE_SELECT} ${ADDITIONAL_GUEST_SENSITIVE_SELECT}`,
      )
      .sort({
        checkIn: 1,
        name: 1,
      });

    const entries = immigrationEntries(bookings);

    if (entries.length === 0)
      return res.status(400).json({ message: "ไม่พบรายการจองในวันที่กำหนด" });

    const workbook = new ExcelJs.Workbook();

    const templatePath = path.resolve(
      process.cwd(),
      "uploads",
      "document-templates",
      "Immigration.xlsx",
    );

    await workbook.xlsx.readFile(templatePath);

    const sheet = workbook.getWorksheet("แบบแจ้งที่พัก Inform Accom");
    if (!sheet) return res.status(404).json({ message: "ไม่พบ template ตม" });

    const nationalitySheet = workbook.getWorksheet(nationalitySheetName);
    if (!nationalitySheet) {
      return res.status(404).json({ message: "ไม่พบ worksheet สัญชาติ" });
    }

    const startRow = 2;

    const determineGender = (namePrefix?: string) => {
      if (namePrefix === "Mr") return "M";
      if (["Ms", "Mrs", "Miss"].includes(namePrefix || "")) return "F";
      return "";
    };

    entries.forEach((entry, index) => {
      const { booking, passport } = entry;
      const row = sheet.getRow(startRow + index);

      const formattedPassport = formatPassport(
        passport,
        nationalitySheet,
      );

      const splittedPassportName = splitPassportName(
        formattedPassport.passportName,
      );
      const missingPassportInfo =
        !formattedPassport.passportName ||
        !formattedPassport.passportNo ||
        !formattedPassport.nationality;

      if (missingPassportInfo) {
        const missingCell = row.getCell(1);
        missingCell.value = `MISSING ${booking.name} ${booking.bookingId}${
          entry.guestId ? ` ${entry.guestLabel}` : ""
        }`;
        missingCell.font = {
          ...missingCell.font,
          color: { argb: "FFFF0000" },
        };
      } else {
        row.getCell(1).value = splittedPassportName.firstName;
        row.getCell(2).value = splittedPassportName.middleName;
        row.getCell(3).value = splittedPassportName.lastName;
      }
      row.getCell(4).value = determineGender(passport?.namePrefix);
      row.getCell(5).value = formattedPassport.passportNo;
      row.getCell(6).value = formattedPassport.nationality;
      row.getCell(8).value = formatDateAD(booking.checkOut);

      row.commit();
    });

    res.setHeader(
      "Content-Type",
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    );

    res.setHeader(
      "Content-Disposition",
      `attachment; filename=immigration-${date}.xlsx`,
    );

    await logActivityStrict(req.user?.username, "EXPORT_PASSPORT_REPORT", {
      summary: {
        reportType: "immigration",
        businessDate: date,
        bookingCount: bookings.length,
        passportRowCount: entries.length,
      },
    });
    setSensitiveDownloadHeaders(res);

    await workbook.xlsx.write(res);
    res.end();
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: "Failed to create immigration report" });
  }
};

export const getHotelAccomodationReport = async (
  req: Request,
  res: Response,
) => {
  try {
    const date = req.query.date as string;
    const query = hotelAccommodationDateQuery(date);

    if (!query) {
      return res.status(400).json({ message: "Invalid date format" });
    }

    if (
      req.query.randomizeDestination !== undefined ||
      req.query.destinationCountry !== undefined
    ) {
      return res.status(400).json({
        code: "DESTINATION_OVERRIDE_NOT_ALLOWED",
        message:
          "รายงาน รร. ต้องใช้ประเทศปลายทางที่บันทึกไว้สำหรับผู้เข้าพักแต่ละราย",
      });
    }

    const bookings = await Booking.find(query)
      .select(
        `bookingId checkIn checkOut checkedInAt roomStays name passport.namePrefix passport.nationality passport.nextDestinationCountry ${PASSPORT_SENSITIVE_SELECT}`,
      )
      .sort({ checkIn: 1, name: 1 });

    if (bookings.length === 0)
      return res.status(400).json({ message: "ไม่พบรายการจองในวันที่กำหนด" });

    const missingBookings = bookings
      .map((booking) => ({
        bookingId: booking.bookingId,
        name: booking.name,
        reason: hotelPassportInfoIssue(booking.passport),
      }))
      .filter(({ reason }) => reason);

    const templatePath = path.resolve(
      process.cwd(),
      "uploads",
      "document-templates",
      "HotelAccommodation.xlsx",
    );

    const { workbook, sheet } = await getHotelAccommodationWorkbook(
      templatePath,
      date,
    );

    sheet.getCell("N2").value = formatDateAD(new Date(`${date}T00:00:00`));

    const startRow = 5;

    bookings.forEach((booking, index) => {
      const row = sheet.getRow(startRow + index);

      const formattedPassport = formatPassport(booking.passport, undefined, {
        nationalityFormat: "number",
      });

      const splittedPassportName = splitPassportName(
        formattedPassport.passportName,
      );
      const thaiGuest = isThaiNationality(
        booking.passport?.nationality || "",
      );

      const destination = formatDestinationCountryForReport(
        booking.passport?.nextDestinationCountry || "",
      );
      const indexCell = row.getCell(1);
      const missingPassportInfo = hotelPassportInfoIssue(booking.passport);

      if (missingPassportInfo) {
        indexCell.value = `MISSING ${booking.name} ${booking.bookingId}`;
        indexCell.font = {
          ...indexCell.font,
          color: { argb: "FFFF0000" },
        };
      } else {
        indexCell.value = index + 1;
      }
      row.getCell(2).value = formatDateAD(booking.checkIn);
      row.getCell(3).value = formatReportTime(
        booking.checkedInAt || booking.checkIn,
      );
      row.getCell(4).value = formatRoomIdToReportNumber(
        getPrimaryRoomId(booking.roomStays[0] || {}),
      );
      row.getCell(5).value = thaiGuest ? formattedPassport.namePrefix : "";
      row.getCell(6).value = thaiGuest
        ? splittedPassportName.firstName
        : "";
      row.getCell(7).value = thaiGuest
        ? splittedPassportName.middleName
        : "";
      row.getCell(8).value = thaiGuest
        ? splittedPassportName.lastName
        : "";
      row.getCell(9).value = thaiGuest ? "" : formattedPassport.namePrefix;
      row.getCell(10).value = thaiGuest
        ? ""
        : splittedPassportName.firstName;
      row.getCell(11).value = thaiGuest
        ? ""
        : splittedPassportName.middleName;
      row.getCell(12).value = thaiGuest
        ? ""
        : splittedPassportName.lastName;
      row.getCell(13).value = formattedPassport.nationality;
      row.getCell(14).value = thaiGuest ? formattedPassport.passportNo : "";
      row.getCell(15).value = thaiGuest ? "" : formattedPassport.passportNo;
      row.getCell(16).value = formattedPassport.nationality;
      row.getCell(17).value = formatNationalityToReportThaiName(
        booking.passport?.nationality || "",
      );
      row.getCell(18).value = formattedPassport.nationality;
      row.getCell(19).value = 146;
      row.getCell(20).value = formatNationalityToReportThaiName(
        booking.passport?.nationality || "",
      );
      row.getCell(21).value = formattedPassport.nationality;
      row.getCell(22).value = destination?.label || "";
      row.getCell(23).value = destination?.code || "";
      row.getCell(24).value = formatDateAD(booking.checkOut);
      row.getCell(25).value = "12.00";
      row.getCell(26).value = 1;

      row.commit();
    });

    res.setHeader(
      "Content-Type",
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    );

    res.setHeader(
      "Content-Disposition",
      `attachment; filename=hotel-accommodation-${date}.xlsx`,
    );

    await logActivityStrict(req.user?.username, "EXPORT_PASSPORT_REPORT", {
      summary: {
        reportType: "hotel_accommodation",
        businessDate: date,
        bookingCount: bookings.length,
        incompleteBookingCount: missingBookings.length,
      },
    });
    setSensitiveDownloadHeaders(res);

    await workbook.xlsx.write(res);
    res.end();
  } catch (err) {
    console.error(err);
    res
      .status(500)
      .json({ message: "Failed to create hotel accommodation report" });
  }
};

export const getHotelAccomodationReportStatus = async (
  req: Request,
  res: Response,
) => {
  try {
    const date = req.query.date as string;
    const query = passportReadinessDateQuery(date);

    if (!query) {
      return res.status(400).json({ message: "Invalid date format" });
    }

    const bookings = await Booking.find(query)
      .select(
        `bookingId name status checkOut passport.namePrefix passport.nationality passport.nextDestinationCountry ${PASSPORT_SENSITIVE_SELECT}`,
      )
      .sort({
        checkIn: 1,
        name: 1,
      })
      .lean();

    const missingBookings = bookings
      .map((booking) => ({
        booking,
        reason: booking.status === "booked" ? "ยังไม่ Check-In" : hotelPassportInfoIssue(booking.passport),
      }))
      .filter(({ reason }) => reason)
      .map(({ booking, reason }) => ({
        bookingId: booking.bookingId,
        name: booking.name,
        checkOut: booking.checkOut,
        reason,
      }));

    res.status(200).json({
      total: bookings.length,
      complete: bookings.length - missingBookings.length,
      missing: missingBookings.length,
      missingBookings,
    });
  } catch (err) {
    console.error(err);
    res
      .status(500)
      .json({ message: "Failed to fetch hotel accommodation status" });
  }
};
