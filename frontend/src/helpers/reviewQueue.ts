export const REVIEW_QUEUE_UPDATED_EVENT =
  "hostelflow:review-queue-updated";

export const notifyReviewQueueUpdated = () => {
  window.dispatchEvent(new Event(REVIEW_QUEUE_UPDATED_EVENT));
};

type DashboardRead = { userId: string; count: Promise<number | null> };
const listeners = new Set<(read: DashboardRead) => void>();

export function observeDashboardReads(listener: (read: DashboardRead) => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

// Only keep the in-flight list for siblings mounting in the same render.
let openingList: DashboardRead | undefined;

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
  for (const listener of listeners) listener(openingList);
  void count.then(() => {
    if (openingList?.count === count) openingList = undefined;
  });
};

export const openingDashboardCount = (userId: string) =>
  openingList?.userId === userId ? openingList.count : undefined;
