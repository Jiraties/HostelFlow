// Encode the raw reference exactly once, only when building a URL path.
export const bookingIdSegment = (bookingId: string | undefined) => {
  // Browsers normalize dot segments even when the dots are percent-encoded.
  if (!bookingId || bookingId === "." || bookingId === "..") {
    throw new Error("Invalid booking reference");
  }
  return encodeURIComponent(bookingId);
};

export const bookingDetailsPath = (bookingId: string | undefined) =>
  `/bookings/getBookingById/${bookingIdSegment(bookingId)}`;
