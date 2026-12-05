export const bookingDetailsPath = (bookingId: string | undefined) =>
  `/bookings/getBookingById/${encodeURIComponent(String(bookingId))}`;
