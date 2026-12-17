import type { Request, Response } from "express";
import FinancialCorrectionRequest from "../models/financialCorrectionRequest";
import { countOverdueBookings } from "./booking";
import { countReviewEvents } from "./finance";

// Limit how long the HTTP response waits for either independent read.
async function bounded<T>(work: Promise<T>) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      work,
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error("Badge read timed out")), 5000);
      }),
    ]);
  } finally {
    clearTimeout(timer);
  }
}

export const getAdminSidebarCounts = async (req: Request, res: Response) => {
  if (!req.user?.admin) return res.sendStatus(403);

  // Keep the badges independent. An unavailable count must never read as zero.
  const [booking, finance] = await Promise.allSettled([
    req.query?.booking === "omit" ? null : bounded(countOverdueBookings()),
    bounded(Promise.all([
      countReviewEvents().then((result) => {
        if (!result) throw new Error("Unable to resolve business date");
        return result;
      }),
      FinancialCorrectionRequest.countDocuments({ status: "pending" }),
    ])),
  ]);
  if (finance.status === "rejected" && (booking.status === "rejected" || booking.value === null))
    return res.sendStatus(503);

  return res.json({
    booking: booking.status === "fulfilled" ? booking.value : null,
    finance: finance.status === "fulfilled"
      ? finance.value[0].count + finance.value[1]
      : null,
  });
};
