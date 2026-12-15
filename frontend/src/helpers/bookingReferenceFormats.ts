import type { PlatformId } from "../types/bookingTypes.tsx";

// Common shapes, not contractual limits. Never reject solely on a platform mismatch.
const formats: Record<PlatformId, { pattern: RegExp; hint: string }> = {
  BOOK: { pattern: /^\d{9,10}$/, hint: "Booking.com มักใช้ตัวเลข 9–10 หลัก" },
  HOST: { pattern: /^\d{6}-\d{8,9}$/, hint: "Hostelworld มักใช้ตัวเลข 6 หลัก ตามด้วย - และตัวเลข 8–9 หลัก" },
  AGOD: { pattern: /^\d{9,10}$/, hint: "Agoda มักใช้ตัวเลข 9–10 หลัก" },
  TRAV: { pattern: /^\d{14}$/, hint: "Traveloka มักใช้ตัวเลข 14 หลัก" },
  WALK: { pattern: /^\d{12}$/, hint: "เลข Walk-In ที่ระบบสร้างมี 12 หลัก" },
};

export function bookingReferenceWarning(platform: PlatformId | "", value: string) {
  const id = value.trim();
  if (!platform || !id || formats[platform].pattern.test(id)) return;
  return `ตรวจสอบเลขการจองอีกครั้ง · ${formats[platform].hint}`;
}
