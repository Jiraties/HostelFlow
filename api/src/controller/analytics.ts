import type { Request, Response } from "express";
import { withEffectiveTransactions } from "../services/transactionCorrections";
import Booking, { type booking } from "../models/booking";
import StandaloneSale from "../models/standaloneSale";
import RoomBlock from "../models/roomBlock";
import {
  businessDateKey,
  businessMonthBounds,
  businessMonthDateRange,
  isValidBusinessDateKey,
} from "../helpers/businessDateHelpers";
import {
  expectedStayRevenueBookingQuery,
  EXPECTED_STAY_REVENUE_SERVICE_TYPES,
} from "../helpers/expectedStayRevenueHelpers";
import {
  buildRangeAnalytics,
  MAX_ANALYTICS_RANGE_DAYS,
  resolveAnalyticsPeriod,
  type AnalyticsCompareMode,
} from "../services/analytics";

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
    rawCompare !== "yoy"
  ) {
    return res
      .status(400)
      .json({ message: "รูปแบบการเปรียบเทียบต้องเป็น previous หรือ yoy" });
  }
  const compare: AnalyticsCompareMode =
    rawCompare === "yoy" ? "yoy" : "previous";

  let startDate: string;
  let endDate: string;
  const ALLOWED_PRESETS = new Set(["month", "3m", "6m", "12m", "ytd", "custom"]);
  if (
    rawPreset !== undefined &&
    (typeof rawPreset !== "string" || !ALLOWED_PRESETS.has(rawPreset))
  ) {
    return res
      .status(400)
      .json({ message: "รูปแบบช่วงเวลา (preset) ไม่ถูกต้อง" });
  }
  let preset: string | undefined =
    typeof rawPreset === "string" ? rawPreset : undefined;

  if (rawStartDate !== undefined || rawEndDate !== undefined) {
    if (
      typeof rawStartDate !== "string" ||
      typeof rawEndDate !== "string" ||
      !isValidBusinessDateKey(rawStartDate) ||
      !isValidBusinessDateKey(rawEndDate)
    ) {
      return res
        .status(400)
        .json({ message: "กรุณาระบุช่วงวันที่ในรูปแบบ YYYY-MM-DD" });
    }
    if (
      rawStartDate > rawEndDate ||
      rawStartDate < "1901-01-01" ||
      rawEndDate > "9997-12-31"
    ) {
      return res.status(400).json({ message: "ช่วงวันที่ไม่ถูกต้อง" });
    }
    startDate = rawStartDate;
    endDate = rawEndDate;
  } else {
    const month =
      rawMonth === undefined ? businessDateKey(new Date()).slice(0, 7) : rawMonth;
    if (
      typeof month !== "string" ||
      !businessMonthBounds(month) ||
      month < "1901-01" ||
      month > "9997-12"
    ) {
      return res
        .status(400)
        .json({ message: "กรุณาระบุเดือนในรูปแบบ YYYY-MM" });
    }
    const range = businessMonthDateRange(month)!;
    startDate = range.startDate;
    endDate = range.endDate;
    preset = preset ?? "month";
  }

  let period: ReturnType<typeof resolveAnalyticsPeriod>;
  try {
    period = resolveAnalyticsPeriod({ startDate, endDate, compare, preset });
  } catch {
    return res.status(400).json({
      message: `ช่วงวันที่ต้องไม่เกิน ${MAX_ANALYTICS_RANGE_DAYS} วัน`,
    });
  }

  const bookingQueryClauses = [
    expectedStayRevenueBookingQuery(period.start, period.end),
    expectedStayRevenueBookingQuery(period.previousStart, period.previousEnd),
    {
      roomStays: {
        $elemMatch: {
          from: { $lt: period.outlookEnd },
          to: { $gt: period.start },
        },
      },
    },
    {
      roomStays: {
        $elemMatch: {
          from: { $lt: period.previousEnd },
          to: { $gt: period.previousStart },
        },
      },
    },
    { checkIn: { $gte: period.start, $lt: period.end } },
  ];

  const standaloneQueryClauses = [
    {
      transactions: {
        $elemMatch: {
          type: { $in: EXPECTED_STAY_REVENUE_SERVICE_TYPES },
          createdAt: { $gte: period.start, $lt: period.end },
        },
      },
    },
    {
      transactions: {
        $elemMatch: {
          type: { $in: EXPECTED_STAY_REVENUE_SERVICE_TYPES },
          createdAt: { $gte: period.previousStart, $lt: period.previousEnd },
        },
      },
    },
  ];

  try {
    const [bookings, sales, blocks] = await Promise.all([
      Booking.find({ $or: bookingQueryClauses })
        .select(
          "bookingId platformId status voided checkIn checkOut createdAt roomStays commercialSegments transactions transactionCorrections checkout passport.nationality",
        )
        .maxTimeMS(15000)
        .lean<booking[]>(),
      StandaloneSale.find({ $or: standaloneQueryClauses })
        .select("saleId transactions transactionCorrections")
        .maxTimeMS(15000)
        .lean(),
      RoomBlock.find({
        from: { $lt: period.end },
        to: { $gt: period.start },
      })
        .select("roomId roomIds from to reason reasonType releasedAt")
        .maxTimeMS(10000)
        .lean(),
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
      buildRangeAnalytics([...bookings, ...standaloneRecords], blocks, {
        startDate,
        endDate,
        compare,
        preset,
      }),
    );
  } catch {
    return res.status(500).json({
      message: "ไม่สามารถโหลดข้อมูล Analytics ได้ กรุณาลองใหม่อีกครั้ง",
    });
  }
};
