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
const analyticsPeriod_1 = require("../helpers/analyticsPeriod");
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
        rawCompare !== "yoy" &&
        rawCompare !== "none") {
        return res
            .status(400)
            .json({ message: "รูปแบบการเปรียบเทียบต้องเป็น previous, yoy หรือ none" });
    }
    const compare = rawCompare === "yoy" || rawCompare === "none" ? rawCompare : "previous";
    if (rawPreset !== undefined &&
        (typeof rawPreset !== "string" || !analyticsPeriod_1.ALLOWED_ANALYTICS_PRESETS.has(rawPreset))) {
        return res
            .status(400)
            .json({ message: "รูปแบบช่วงเวลา (preset) ไม่ถูกต้อง" });
    }
    const preset = rawPreset;
    let periodInput;
    if (rawStartDate !== undefined || rawEndDate !== undefined) {
        if (typeof rawStartDate !== "string" ||
            typeof rawEndDate !== "string" ||
            !(0, businessDateHelpers_1.isValidBusinessDateKey)(rawStartDate) ||
            !(0, businessDateHelpers_1.isValidBusinessDateKey)(rawEndDate) ||
            rawStartDate > rawEndDate ||
            rawStartDate < "1901-01-01" ||
            rawEndDate > "9997-12-31") {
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
    }
    else if (rawMonth !== undefined) {
        if (typeof rawMonth !== "string" ||
            !(0, businessDateHelpers_1.businessMonthBounds)(rawMonth) ||
            rawMonth < "1901-01" ||
            rawMonth > "9997-12") {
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
    }
    else {
        periodInput = {
            preset: preset ?? "last_month",
            compare,
            enforceHistoricalCutoff: true,
        };
    }
    const now = new Date();
    let period;
    try {
        period = (0, analyticsPeriod_1.resolveAnalyticsPeriod)(periodInput, now);
    }
    catch {
        return res.status(400).json({
            message: `ช่วงวันที่ไม่ถูกต้องหรือไม่สามารถเกิน ${analyticsPeriod_1.MAX_ANALYTICS_RANGE_DAYS} วันได้`,
        });
    }
    const { requestedStart, requestedEnd, start, end, previousStart, previousEnd, liveCurrentMonth, liveOutlookEnd, legacyOutlookEnd, } = period;
    const liveCurrentMonthStart = (0, businessDateHelpers_1.businessMonthBounds)(liveCurrentMonth).start;
    const bookingOrConditions = [
        (0, expectedStayRevenueHelpers_1.expectedStayRevenueBookingQuery)(requestedStart, requestedEnd),
        { roomStays: { $elemMatch: { from: { $lt: legacyOutlookEnd }, to: { $gt: requestedStart } } } },
        { roomStays: { $elemMatch: { from: { $lt: liveOutlookEnd }, to: { $gt: liveCurrentMonthStart } } } },
        { checkIn: { $gte: requestedStart, $lt: requestedEnd } },
    ];
    const saleOrConditions = [
        {
            transactions: {
                $elemMatch: {
                    type: { $in: expectedStayRevenueHelpers_1.EXPECTED_STAY_REVENUE_SERVICE_TYPES },
                    createdAt: { $gte: requestedStart, $lt: requestedEnd },
                },
            },
        },
    ];
    if (previousStart && previousEnd) {
        bookingOrConditions.push((0, expectedStayRevenueHelpers_1.expectedStayRevenueBookingQuery)(previousStart, previousEnd), { roomStays: { $elemMatch: { from: { $lt: previousEnd }, to: { $gt: previousStart } } } }, { checkIn: { $gte: previousStart, $lt: previousEnd } });
        saleOrConditions.push({
            transactions: {
                $elemMatch: {
                    type: { $in: expectedStayRevenueHelpers_1.EXPECTED_STAY_REVENUE_SERVICE_TYPES },
                    createdAt: { $gte: previousStart, $lt: previousEnd },
                },
            },
        });
    }
    try {
        const [bookings, sales, blocks] = await Promise.all([
            booking_1.default.find({ $or: bookingOrConditions })
                .select("bookingId platformId status voided checkIn checkOut createdAt roomStays commercialSegments transactions transactionCorrections checkout passport.nationality")
                .maxTimeMS(15000)
                .lean(),
            standaloneSale_1.default.find({ $or: saleOrConditions })
                .select("saleId transactions transactionCorrections")
                .maxTimeMS(15000)
                .lean(),
            end > start
                ? roomBlock_1.default.find({
                    from: { $lt: end },
                    to: { $gt: start },
                })
                    .select("roomId roomIds from to reason reasonType releasedAt")
                    .maxTimeMS(10000)
                    .lean()
                : Promise.resolve([]),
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
        return res.json((0, analytics_1.buildRangeAnalytics)([...bookings, ...standaloneRecords], blocks, periodInput, now));
    }
    catch {
        return res
            .status(500)
            .json({ message: "ไม่สามารถโหลดข้อมูล Analytics ได้ กรุณาลองใหม่อีกครั้ง" });
    }
};
exports.getAnalytics = getAnalytics;
//# sourceMappingURL=analytics.js.map