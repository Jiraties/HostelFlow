export const REVIEW_QUEUE_UPDATED_EVENT =
  "hostelflow:review-queue-updated";

export const notifyReviewQueueUpdated = () => {
  window.dispatchEvent(new Event(REVIEW_QUEUE_UPDATED_EVENT));
};

// Shared only during the initial render. Never reuse a settled count or
// satisfy a mutation, focus refresh or poll from an earlier list request.
let openingList: { userId: string; count: Promise<number | null> } | undefined;

export const offerDashboardCount = (
  userId: string,
  list: Promise<{ data: { lateCheckIns: unknown[]; lateCheckOuts: unknown[] } }>,
) => {
  const count = list.then(({ data }) =>
    Array.isArray(data.lateCheckIns) && Array.isArray(data.lateCheckOuts)
      ? data.lateCheckIns.length + data.lateCheckOuts.length
      : null,
  ).catch(() => null);
  openingList = { userId, count };
  void count.then(() => {
    if (openingList?.count === count) openingList = undefined;
  });
};

export const openingDashboardCount = (userId: string) =>
  openingList?.userId === userId ? openingList.count : undefined;
