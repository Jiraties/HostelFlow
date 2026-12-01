"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.getAnalytics = void 0;
const transactionCorrections_1 = require("../services/transactionCorrections");
const booking_1 = __importDefault(require("../models/booking"));
const standaloneSale_1 = __importDefault(require("../models/standaloneSale"));
const roomBlock_1 = __importDefault(require("../models/roomBlock"));
const businessDateHelpers_1 = require("../helpers/businessDateHelpers");
const expectedStayRevenueHelpers_1 = require("../helpers/expectedStayRevenueHelpers");
const analytics_1 = require("../services/analytics");
const getAnalytics = async (req, res) => {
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
    if (rawCompare !== undefined &&
        rawCompare !== "previous" &&
        rawCompare !== "yoy") {
        return res
            .status(400)
            .json({ message: "รูปแบบการเปรียบเทียบต้องเป็น previous หรือ yoy" });
    }
    const compare = rawCompare === "yoy" ? "yoy" : "previous";
    let startDate;
    let endDate;
    const ALLOWED_PRESETS = new Set(["month", "3m", "6m", "12m", "ytd", "custom"]);
    if (rawPreset !== undefined &&
        (typeof rawPreset !== "string" || !ALLOWED_PRESETS.has(rawPreset))) {
        return res
            .status(400)
            .json({ message: "รูปแบบช่วงเวลา (preset) ไม่ถูกต้อง" });
    }
    let preset = typeof rawPreset === "string" ? rawPreset : undefined;
    if (rawStartDate !== undefined || rawEndDate !== undefined) {
        if (typeof rawStartDate !== "string" ||
            typeof rawEndDate !== "string" ||
            !(0, businessDateHelpers_1.isValidBusinessDateKey)(rawStartDate) ||
            !(0, businessDateHelpers_1.isValidBusinessDateKey)(rawEndDate)) {
            return res
                .status(400)
                .json({ message: "กรุณาระบุช่วงวันที่ในรูปแบบ YYYY-MM-DD" });
        }
        if (rawStartDate > rawEndDate ||
            rawStartDate < "1901-01-01" ||
            rawEndDate > "9997-12-31") {
            return res.status(400).json({ message: "ช่วงวันที่ไม่ถูกต้อง" });
        }
        startDate = rawStartDate;
        endDate = rawEndDate;
    }
    else {
        const month = rawMonth === undefined ? (0, businessDateHelpers_1.businessDateKey)(new Date()).slice(0, 7) : rawMonth;
        if (typeof month !== "string" ||
            !(0, businessDateHelpers_1.businessMonthBounds)(month) ||
            month < "1901-01" ||
            month > "9997-12") {
            return res
                .status(400)
                .json({ message: "กรุณาระบุเดือนในรูปแบบ YYYY-MM" });
        }
        const range = (0, businessDateHelpers_1.businessMonthDateRange)(month);
        startDate = range.startDate;
        endDate = range.endDate;
        preset = preset ?? "month";
    }
    let period;
    try {
        period = (0, analytics_1.resolveAnalyticsPeriod)({ startDate, endDate, compare, preset });
    }
    catch {
        return res.status(400).json({
            message: `ช่วงวันที่ต้องไม่เกิน ${analytics_1.MAX_ANALYTICS_RANGE_DAYS} วัน`,
        });
    }
    const bookingQueryClauses = [
        (0, expectedStayRevenueHelpers_1.expectedStayRevenueBookingQuery)(period.start, period.end),
        (0, expectedStayRevenueHelpers_1.expectedStayRevenueBookingQuery)(period.previousStart, period.previousEnd),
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
                    type: { $in: expectedStayRevenueHelpers_1.EXPECTED_STAY_REVENUE_SERVICE_TYPES },
                    createdAt: { $gte: period.start, $lt: period.end },
                },
            },
        },
        {
            transactions: {
                $elemMatch: {
                    type: { $in: expectedStayRevenueHelpers_1.EXPECTED_STAY_REVENUE_SERVICE_TYPES },
                    createdAt: { $gte: period.previousStart, $lt: period.previousEnd },
                },
            },
        },
    ];
    try {
        const [bookings, sales, blocks] = await Promise.all([
            booking_1.default.find({ $or: bookingQueryClauses })
                .select("bookingId platformId status voided checkIn checkOut createdAt roomStays commercialSegments transactions transactionCorrections checkout passport.nationality")
                .maxTimeMS(15000)
                .lean(),
            standaloneSale_1.default.find({ $or: standaloneQueryClauses })
                .select("saleId transactions transactionCorrections")
                .maxTimeMS(15000)
                .lean(),
            roomBlock_1.default.find({
                from: { $lt: period.end },
                to: { $gt: period.start },
            })
                .select("roomId roomIds from to reason reasonType releasedAt")
                .maxTimeMS(10000)
                .lean(),
        ]);
        const standaloneRecords = sales.map((sale) => ({
            bookingId: sale.saleId,
            platformId: "WALK",
            checkIn: new Date(0),
            checkOut: new Date(0),
            transactions: (0, transactionCorrections_1.withEffectiveTransactions)(sale).transactions,
            saleId: sale.saleId,
            roomStays: [],
            commercialSegments: [],
            status: "checkedOut",
        }));
        res.setHeader("Cache-Control", "no-store");
        return res.json((0, analytics_1.buildRangeAnalytics)([...bookings, ...standaloneRecords], blocks, {
            startDate,
            endDate,
            compare,
            preset,
        }));
    }
    catch {
        return res.status(500).json({
            message: "ไม่สามารถโหลดข้อมูล Analytics ได้ กรุณาลองใหม่อีกครั้ง",
        });
    }
};
exports.getAnalytics = getAnalytics;
//# sourceMappingURL=analytics.js.map