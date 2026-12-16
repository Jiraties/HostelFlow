import axios from "axios";
import { API_URL } from "../../config/api";
import { bookingIdSegment } from "../../helpers/bookingPaths";
import type { booking, roomStay } from "../../types/bookingTypes";

export async function fetchOccupiedRooms(
  bookingId: string, checkIn: string, checkOut: string, signal: AbortSignal,
) {
  const { data } = await axios.get<{ occupiedRoomIds: string[] }>(
    `${API_URL}/bookings/getRoomAvailability`,
    { params: { checkIn, checkOut, excludeBookingId: bookingId }, signal, withCredentials: true },
  );
  if (!Array.isArray(data?.occupiedRoomIds)) throw new Error("ตรวจสอบห้องว่างไม่สำเร็จ");
  return data.occupiedRoomIds;
}

export async function saveRoomStays(
  bookingId: string, expectedRevision: number, roomStays: roomStay[], historicalCorrectionReason = "",
) {
  const { data } = await axios.patch<{ booking: booking }>(
    `${API_URL}/bookings/manageRoomStays/${bookingIdSegment(bookingId)}`,
    { roomStays, expectedRevision, historicalCorrectionReason },
    { withCredentials: true },
  );
  if (!data?.booking) throw new Error("กรุณารีเฟรชเพื่อตรวจสอบผลการย้ายห้อง");
  return data.booking;
}
