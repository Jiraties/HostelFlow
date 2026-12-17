import type { Request, Response } from "express";
import FinancialCorrectionRequest from "../models/financialCorrectionRequest";
import { countOverdueBookings } from "./booking";
import { countReviewEvents } from "./finance";

export const getAdminSidebarCounts = async (req: Request, res: Response) => {
  if (!req.user?.admin) return res.sendStatus(403);

  // Keep the badges independent. An unavailable count must never read as zero.
  const [booking, finance] = await Promise.allSettled([
    req.query.booking === "omit" ? null : countOverdueBookings(),
    Promise.all([
      countReviewEvents().then((result) => {
        if (!result) throw new Error("Unable to resolve business date");
        return result;
      }),
      FinancialCorrectionRequest.countDocuments({ status: "pending" }),
    ]),
  ]);
  if (booking.status === "rejected" && finance.status === "rejected")
    return res.sendStatus(500);

  return res.json({
    booking: booking.status === "fulfilled" ? booking.value : null,
    finance: finance.status === "fulfilled"
      ? finance.value[0].count + finance.value[1]
      : null,
  });
};
