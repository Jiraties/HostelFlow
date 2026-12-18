import axios from "axios";
import { API_URL } from "../../config/api";
import { bookingIdSegment } from "../../helpers/bookingPaths";
import type { booking } from "../../types/bookingTypes";

type Change =
  | { note: string; expectedNote: string }
  | { pinned: boolean; expectedPinned: boolean };

export const updateBookingNoteOrPin = (bookingId: string, change: Change) => {
  const action = "note" in change ? "updateBookingNote" : "pinBooking";
  return axios.patch<{ booking: booking }>(
    `${API_URL}/bookings/${action}/${bookingIdSegment(bookingId)}`,
    change,
    { withCredentials: true },
  );
};
