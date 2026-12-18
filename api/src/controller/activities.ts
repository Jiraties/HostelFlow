import { NextFunction, Request, Response } from "express";
import Activity from "../models/activity";
import type { actionType } from "../models/activity";
import User from "../models/user";

const SENSITIVE_DETAIL_KEYS = new Set([
  "passport",
  "passportNo",
  "passportName",
  "passportHash",
  "identityDocument",
  "operationKeyHash",
  "requestHash",
  "cipherText",
  "authTag",
  "iv",
]);

const sanitizeDetailValue = (value: unknown, depth = 0): unknown => {
  if (depth > 6 || value === null || value === undefined) return value;
  if (value instanceof Date) return value;
  if (Array.isArray(value)) {
    return value.map((item) => sanitizeDetailValue(item, depth + 1));
  }
  if (typeof value === "object") {
    const clean: Record<string, unknown> = {};
    for (const [key, entry] of Object.entries(value as Record<string, unknown>)) {
      if (SENSITIVE_DETAIL_KEYS.has(key)) continue;
      clean[key] = sanitizeDetailValue(entry, depth + 1);
    }
    return clean;
  }
  return value;
};

export const getBookingActivities = async (req: Request, res: Response) => {
  try {
    if (!req.user?.username) {
      return res.status(401).json({ message: "กรุณาเข้าสู่ระบบใหม่" });
    }

    const bookingId =
      typeof req.params.bookingId === "string" ? req.params.bookingId.trim() : "";
    if (!bookingId) {
      return res.status(400).json({ message: "ไม่พบรหัสการจอง" });
    }

    const requestedLimit = Number(req.query.limit) || 50;
    const limit = Math.min(Math.max(requestedLimit, 1), 100);
    const query: Record<string, unknown> = { bookingId };

    if (!req.user.admin) {
      query.action = { $ne: "VIEW_PASSPORT" };
    }

    if (typeof req.query.before === "string" && req.query.before.trim()) {
      const beforeDate = new Date(req.query.before.trim());
      if (!Number.isNaN(beforeDate.getTime())) {
        query.timestamp = { $lt: beforeDate };
      }
    }

    const docs = await Activity.find(query)
      .sort({ timestamp: -1 })
      .limit(limit + 1)
      .lean();

    const hasMore = docs.length > limit;
    const pageDocs = hasMore ? docs.slice(0, limit) : docs;
    const activities = pageDocs.map((doc) => ({
      _id: String(doc._id),
      staffUsername: doc.staffUsername,
      bookingId: "bookingId" in doc ? doc.bookingId : bookingId,
      action: doc.action,
      timestamp: doc.timestamp,
      details: sanitizeDetailValue(doc.details ?? {}),
    }));

    const lastTimestamp = pageDocs[pageDocs.length - 1]?.timestamp;
    const nextBefore =
      hasMore && lastTimestamp ? new Date(lastTimestamp).toISOString() : null;

    return res.status(200).json({
      activities,
      hasMore,
      nextBefore,
    });
  } catch (err) {
    return res.status(500).json({
      message: "ไม่สามารถโหลดประวัติการแก้ไขได้",
      error: (err as Error).message,
    });
  }
};

const buildActivityQuery = (query: Request["query"]) => {
  const activityQuery: Record<string, unknown> = {};
  const { staffUsername, action, from, to } = query;

  if (typeof staffUsername === "string" && staffUsername.trim()) {
    activityQuery.staffUsername = staffUsername.trim();
  }

  if (typeof action === "string" && action.trim()) {
    activityQuery.action = action.trim();
  }

  const timestampQuery: Record<string, Date> = {};

  if (typeof from === "string" && from.trim()) {
    const fromDate = new Date(`${from}T00:00:00`);
    if (!Number.isNaN(fromDate.getTime())) timestampQuery.$gte = fromDate;
  }

  if (typeof to === "string" && to.trim()) {
    const toDate = new Date(`${to}T00:00:00`);
    if (!Number.isNaN(toDate.getTime())) {
      toDate.setDate(toDate.getDate() + 1);
      timestampQuery.$lt = toDate;
    }
  }

  if (Object.keys(timestampQuery).length > 0) {
    activityQuery.timestamp = timestampQuery;
  }

  return activityQuery;
};

export const recentActivities = async (
  req: Request,
  res: Response,
  next: NextFunction,
) => {
  try {
    let staffUsername = req.user?.username;

    if (req.params.userId) {
      if (!req.user?.admin) {
        return res.status(403).json({ error: "Admin only" });
      }

      const user = await User.findById(req.params.userId);

      if (!user) {
        return res.status(404).json({ error: "User not found" });
      }

      staffUsername = user.username;
    }

    const page: number = Number(req.query.page) || 1;
    const limit: number = Number(req.query.limit) || 10;
    const skip = (page - 1) * limit;

    if (limit > 20) throw new Error("Max limit is 20");

    const fetchedActivities = await Activity.find({
      staffUsername,
    })
      .sort({ timestamp: -1 })
      .skip(skip)
      .limit(limit);

    const totalActivitycount = await Activity.countDocuments({
      staffUsername,
    });

    res
      .status(200)
      .json({ activities: fetchedActivities, page, limit, totalActivitycount });
  } catch (err: any) {
    res.status(400).json({ error: (err as Error).message });
  }
};

export const adminActivities = async (req: Request, res: Response) => {
  try {
    if (!req.user?.admin) {
      return res.status(403).json({
        message: "เฉพาะผู้ดูแลระบบเท่านั้นที่สามารถดูประวัติทั้งหมดได้",
      });
    }

    const page = Math.max(Number(req.query.page) || 1, 1);
    const requestedLimit = Number(req.query.limit) || 20;
    const limit = Math.min(Math.max(requestedLimit, 1), 50);
    const skip = (page - 1) * limit;
    const activityQuery = buildActivityQuery(req.query);

    const [activities, totalActivityCount] = await Promise.all([
      Activity.find(activityQuery)
        .sort({ timestamp: -1 })
        .skip(skip)
        .limit(limit),
      Activity.countDocuments(activityQuery),
    ]);

    res.status(200).json({
      activities,
      page,
      limit,
      totalActivityCount,
    });
  } catch (err) {
    res.status(500).json({ error: (err as Error).message });
  }
};

export const adminActivityStats = async (req: Request, res: Response) => {
  try {
    if (!req.user?.admin) {
      return res.status(403).json({
        message: "เฉพาะผู้ดูแลระบบเท่านั้นที่สามารถดูสถิติได้",
      });
    }

    const today = new Date();
    const startOfMonth = new Date(today.getFullYear(), today.getMonth(), 1);
    const startOfNextMonth = new Date(
      today.getFullYear(),
      today.getMonth() + 1,
      1,
    );
    const activityQuery = buildActivityQuery({
      ...req.query,
      from:
        typeof req.query.from === "string"
          ? req.query.from
          : startOfMonth.toISOString().slice(0, 10),
      to:
        typeof req.query.to === "string"
          ? req.query.to
          : new Date(startOfNextMonth.getTime() - 86400000)
              .toISOString()
              .slice(0, 10),
    });

    // Parallel groups outperform a single facet on the activity workload.
    const groupBy = (field: string) => Activity.aggregate<{ _id: string; count: number }>([
      { $match: activityQuery },
      { $group: { _id: field, count: { $sum: 1 } } },
      { $sort: { count: -1, _id: 1 } },
    ]);
    const [byStaff, byAction] = await Promise.all([
      groupBy("$staffUsername"),
      groupBy("$action"),
    ]);
    const totalActions = byAction.reduce((total, item) => total + item.count, 0);

    res.status(200).json({
      totalActions,
      byStaff: byStaff.map((item) => ({
        staffUsername: item._id as string,
        count: item.count as number,
      })),
      byAction: byAction.map((item) => ({
        action: item._id as actionType,
        count: item.count as number,
      })),
    });
  } catch (err) {
    res.status(500).json({ error: (err as Error).message });
  }
};
