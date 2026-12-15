// Both apps build independently. Keep the entry rules in sync via bookingReference.test.ts.
// Existing references must remain usable, including for edits and check-in.
export function bookingReferenceError(value: unknown): string | undefined {
  const id = typeof value === "string" ? value.trim() : "";
  if (!id) return "กรุณากรอกเลขการจอง";
  if (id.length > 64) return "เลขการจองยาวเกิน 64 ตัวอักษร กรุณาคัดลอกเฉพาะเลขการจอง";
  if (
    /[\s\p{Cc}\p{Cf}@]/u.test(id) ||
    /^(?:[a-z]+:\/\/|www\.|(?:booking|agoda|hostelworld|traveloka)\.com\b)/i.test(id) ||
    !/[\p{L}\p{N}]/u.test(id)
  ) {
    return "กรุณากรอกเฉพาะเลขการจอง โดยไม่มีช่องว่าง ลิงก์ หรือข้อมูลผู้เข้าพัก";
  }
}
