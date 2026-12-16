import { assignmentOverlapCandidates } from "../helpers/businessDateHelpers";

export const ROOM_BLOCKING_BOOKING_FILTER = {
  voided: { $ne: true },
  $or: [
    { status: { $nin: ["cancelled", "checkedOut", "noShow"] as const } },
    { "cancellation.roomReleaseStatus": "blocked" as const },
    { "checkout.roomReleaseStatus": "blocked" as const },
    { "resolution.roomReleaseStatus": "blocked" as const },
  ],
};
const buildRoomConflictQuery = (roomIds: string[], from: string | Date, to: string | Date) => ({
  $or: [
    {
      roomStays: {
        $elemMatch: {
          roomIds: { $in: roomIds },
          ...assignmentOverlapCandidates({ from, to }),
        },
      },
    },
    {
      roomStays: {
        $elemMatch: {
          roomId: { $in: roomIds },
          ...assignmentOverlapCandidates({ from, to }),
        },
      },
    },
  ],
});

export const buildBlockingRoomConflictQuery = (
  roomIds: string[],
  from: string | Date,
  to: string | Date,
) => ({
  $and: [
    ROOM_BLOCKING_BOOKING_FILTER,
    buildRoomConflictQuery(roomIds, from, to),
  ],
});
