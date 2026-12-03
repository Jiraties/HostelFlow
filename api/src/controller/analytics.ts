import type { Request, Response } from "express";
import { withEffectiveTransactions } from "../services/transactionCorrections";
import Booking, { type booking } from "../models/booking";
import StandaloneSale from "../models/standaloneSale";
import RoomBlock from "../models/roomBlock";
import type { OccupancyRoomBlock } from "../helpers/occupancyHelpers";
import {
  businessMonthBounds,
  isValidBusinessDateKey,
} from "../helpers/businessDateHelpers";
import {
  canonicalRevenueBookingQuery,
  canonicalRevenueStandaloneSaleQuery,
} from "../helpers/canonicalRevenue";
import {
  ALLOWED_ANALYTICS_PRESETS,
  MAX_ANALYTICS_RANGE_DAYS,
  resolveAnalyticsPeriod,
  type AnalyticsCompareMode,
  type AnalyticsPreset,
} from "../helpers/analyticsPeriod";
import { buildRangeAnalytics } from "../services/analytics";

export const getAnalytics = async (req: Request, res: Response) => {
  // Same financial visibility as the existing monthly revenue drilldown.
  if (!req.user?.admin) {
    return res
      .status(403)
      .json({ message: "เฉพาะผู้ดูแลระบบเท่านั้นที่สามารถดู Analytics ได้" });
  }

  const rawStartDate = req.query.startDate;
  const rawEndDate = req.query.endDate;
  const rawMonth = req.query.month;
  const rawCompare = req.query.compare;
  const rawPreset = req.query.preset;

  if (
    rawCompare !== undefined &&
    rawCompare !== "previous" &&
    rawCompare !== "yoy" &&
    rawCompare !== "none"
  ) {
    return res
      .status(400)
      .json({ message: "รูปแบบการเปรียบเทียบต้องเป็น previous, yoy หรือ none" });
  }
  const compare: AnalyticsCompareMode =
    rawCompare === "yoy" || rawCompare === "none" ? rawCompare : "previous";

  if (
    rawPreset !== undefined &&
    (typeof rawPreset !== "string" || !ALLOWED_ANALYTICS_PRESETS.has(rawPreset))
  ) {
    return res
      .status(400)
      .json({ message: "รูปแบบช่วงเวลา (preset) ไม่ถูกต้อง" });
  }
  const preset = rawPreset as AnalyticsPreset | undefined;

  let periodInput: {
    startDate?: string;
    endDate?: string;
    month?: string;
    preset?: AnalyticsPreset;
    compare: AnalyticsCompareMode;
    enforceHistoricalCutoff: boolean;
  };

  if (rawStartDate !== undefined || rawEndDate !== undefined) {
    if (
      typeof rawStartDate !== "string" ||
      typeof rawEndDate !== "string" ||
      !isValidBusinessDateKey(rawStartDate) ||
      !isValidBusinessDateKey(rawEndDate) ||
      rawStartDate > rawEndDate ||
      rawStartDate < "1901-01-01" ||
      rawEndDate > "9997-12-31"
    ) {
      return res
        .status(400)
        .json({ message: "กรุณาระบุช่วงวันที่ในรูปแบบ YYYY-MM-DD ที่ถูกต้อง" });
    }
    periodInput = {
      startDate: rawStartDate,
      endDate: rawEndDate,
      preset,
      compare,
      enforceHistoricalCutoff: true,
    };
  } else if (rawMonth !== undefined) {
    if (
      typeof rawMonth !== "string" ||
      !businessMonthBounds(rawMonth) ||
      rawMonth < "1901-01" ||
      rawMonth > "9997-12"
    ) {
      return res
        .status(400)
        .json({ message: "กรุณาระบุเดือนในรูปแบบ YYYY-MM" });
    }
    periodInput = {
      month: rawMonth,
      preset: preset ?? "month",
      compare,
      enforceHistoricalCutoff: true,
    };
  } else {
    periodInput = {
      preset: preset ?? "last_month",
      compare,
      enforceHistoricalCutoff: true,
    };
  }

  const now = new Date();
  let period;
  try {
    period = resolveAnalyticsPeriod(periodInput, now);
  } catch {
    return res.status(400).json({
      message: `ช่วงวันที่ไม่ถูกต้องหรือไม่สามารถเกิน ${MAX_ANALYTICS_RANGE_DAYS} วันได้`,
    });
  }

  const {
    requestedStart,
    requestedEnd,
    start,
    end,
    previousStart,
    previousEnd,
    monthOutlookComparison,
    liveCurrentMonth,
    liveOutlookEnd,
    legacyOutlookEnd,
  } = period;

  const liveCurrentMonthStart = businessMonthBounds(liveCurrentMonth)!.start;

  const bookingOrConditions: Record<string, unknown>[] = [
    canonicalRevenueBookingQuery(requestedStart, requestedEnd),
    { roomStays: { $elemMatch: { from: { $lt: legacyOutlookEnd }, to: { $gt: requestedStart } } } },
    { roomStays: { $elemMatch: { from: { $lt: liveOutlookEnd }, to: { $gt: liveCurrentMonthStart } } } },
    { checkIn: { $gte: requestedStart, $lt: requestedEnd } },
  ];

  const saleOrConditions: Record<string, unknown>[] = [
    canonicalRevenueStandaloneSaleQuery(requestedStart, requestedEnd),
  ];

  const comparisonBounds = monthOutlookComparison ??
    (previousStart && previousEnd ? { start: previousStart, end: previousEnd } : null);
  if (comparisonBounds) {
    const { start: comparisonStart, end: comparisonEnd } = comparisonBounds;
    bookingOrConditions.push(
      canonicalRevenueBookingQuery(comparisonStart, comparisonEnd),
      { roomStays: { $elemMatch: { from: { $lt: comparisonEnd }, to: { $gt: comparisonStart } } } },
      { checkIn: { $gte: comparisonStart, $lt: comparisonEnd } },
    );
    saleOrConditions.push(
      canonicalRevenueStandaloneSaleQuery(comparisonStart, comparisonEnd),
    );
  }

  try {
    const [bookings, sales, blocks] = await Promise.all([
      Booking.find({ $or: bookingOrConditions })
        .select(
          "bookingId platformId status voided checkIn checkOut createdAt roomStays commercialSegments transactions transactionCorrections checkout cancellation resolution passport.nationality",
        )
        .maxTimeMS(15000)
        .lean<booking[]>(),
      StandaloneSale.find({ $or: saleOrConditions })
        .select("saleId transactions transactionCorrections")
        .maxTimeMS(15000)
        .lean(),
      end > start
        ? RoomBlock.find({
            from: { $lt: end },
            to: { $gt: start },
          })
            .select("roomId roomIds from to reason reasonType releasedAt")
            .maxTimeMS(10000)
            .lean<OccupancyRoomBlock[]>()
        : Promise.resolve([] as OccupancyRoomBlock[]),
    ]);

    const standaloneRecords = sales.map(
      (sale) =>
        ({
          bookingId: sale.saleId,
          platformId: "WALK",
          checkIn: new Date(0),
          checkOut: new Date(0),
          transactions: withEffectiveTransactions(sale).transactions,
          saleId: sale.saleId,
          roomStays: [],
          commercialSegments: [],
          status: "checkedOut",
        }) as unknown as booking,
    );

    res.setHeader("Cache-Control", "no-store");
    return res.json(
      buildRangeAnalytics([...bookings, ...standaloneRecords], blocks, periodInput, now),
    );
  } catch {
    return res
      .status(500)
      .json({ message: "ไม่สามารถโหลดข้อมูล Analytics ได้ กรุณาลองใหม่อีกครั้ง" });
  }
};
