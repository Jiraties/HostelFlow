export type AnalyticsPreset =
  | "month"
  | "this_month"
  | "last_month"
  | "last_3m"
  | "last_6m"
  | "last_12m"
  | "ytd"
  | "custom";

export type AnalyticsCompareMode = "previous" | "yoy" | "none";
export type AnalyticsGranularity = "day" | "week" | "month";
export type AnalyticsTab = "overview" | "revenue" | "occupancy" | "channels";
export type AnalyticsTrendMetric = "revenue" | "occupancy" | "adr" | "revpab";

export type AnalyticsQuery = {
  preset: AnalyticsPreset;
  startDate: string;
  endDate: string;
  compare: AnalyticsCompareMode;
};

export type AnalyticsTrendPoint = {
  key: string;
  label: string;
  startDate: string;
  endDate: string;
  revenue: number;
  collectedRevenue: number;
  unpaidRevenue: number;
  occupancy: number;
  adr: number;
  revpab: number;
  previousRevenue: number | null;
  previousOccupancy: number | null;
  previousAdr: number | null;
  previousRevpab: number | null;
  previousStartDate: string | null;
  previousEndDate: string | null;
  isPartial: boolean;
  isFuture: boolean;
};

export type AnalyticsMonthlyTrendPoint = {
  month: string;
  revenue: number;
  collectedRevenue: number;
  unpaidRevenue: number;
  occupancy: number;
  revpab: number;
  adr: number;
  bookings: number;
  isPartial: boolean;
  previousMonth: string | null;
  previousStartDate: string | null;
  previousEndDate: string | null;
  previousRevenue: number | null;
  previousOccupancy: number | null;
  previousAdr: number | null;
  previousRevpab: number | null;
};

export type AnalyticsChannelItem = {
  id: string;
  name: string;
  bookings: number;
  previousBookings: number | null;
  revenue: number;
  previousRevenue: number;
  revenueChange: number | null;
  averageNights: number;
  adr: number;
  change: number | null;
  cancellations: number;
  noShows: number;
  cancellationRate: number;
};

export type AnalyticsInventoryItem = {
  id: string;
  name: string;
  occupancy: number;
  roomOccupancy: number;
  previousOccupancy: number | null;
  revenue: number;
  previousRevenue: number | null;
  rateLabel: string;
  rate: number;
  previousRate: number | null;
  adr: number;
  soldBedNights: number;
  availableBedNights: number;
  soldUnits: number;
  availableUnits: number;
  unitLabel: "room-nights" | "bed-nights";
  changes: (number | null)[];
  trend: { date: string; value: number }[];
};

export type AnalyticsRoomGroupItem = {
  id: string;
  name: string;
  category: "private" | "dorm";
  capacity: number;
  roomCount: number;
  soldBedNights: number;
  availableBedNights: number;
  soldUnits: number;
  availableUnits: number;
  unitLabel: "room-nights" | "bed-nights";
  occupancy: number;
  previousOccupancy: number | null;
  occupancyChange: number | null;
  revenue: number;
  rateLabel: string;
  rate: number;
  adr: number;
};

export type AnalyticsPaidMethodItem = {
  method: "OTA" | "Cash" | "Card" | "Transfer";
  amount: number;
  share: number;
  previousAmount: number | null;
  change: number | null;
};

export type AnalyticsPaymentMethodItem = {
  method: "OTA" | "Cash" | "Card" | "Transfer" | "Unpaid";
  amount: number;
  share: number;
  previousAmount: number;
  change: number | null;
};

export type AnalyticsServiceItem = {
  type: string;
  label: string;
  category: "tours" | "rentals" | "extras";
  count: number;
  revenue: number;
  share: number;
  previousRevenue: number;
  change: number | null;
};

export type AnalyticsUpcomingMonth = {
  month: string;
  isCurrentMonth: boolean;
  startDate: string;
  endDate: string;
  remainingStartDate: string;
  bookedOccupancy: number;
  remainingOccupancy: number;
  reservedBedNights: number;
  availableBedNights: number;
  remainingAvailableBedNights: number;
  fullMonthReservedBedNights: number;
  fullMonthAvailableBedNights: number;
  calendarDate: string;
  bars: number[];
};

export type AnalyticsOnTheBooks = {
  startDate: string;
  endDate: string;
  days: number;
  stayRevenue: number;
  occupancy: number;
  reservedBedNights: number;
  availableBedNights: number;
  remainingAvailableBedNights: number;
  bookingsCount: number;
};

type AnalyticsMonthOutlookMetrics = {
  totalRevenue: number;
  collectedRevenue: number;
  outstandingBalance: number;
  collectionRate: number;
  roomRevenue: number;
  serviceRevenue: number;
  otherRevenue: number;
  occupancy: number;
  adr: number;
  revpab: number;
};

export type AnalyticsMonthOutlook = AnalyticsMonthOutlookMetrics & {
  previous: (AnalyticsMonthOutlookMetrics & { month: string }) | null;
};

export type AnalyticsResponse = {
  month: string;
  previousMonth: string;
  nextMonth: string;
  period: {
    startDate: string;
    endDate: string;
    days: number;
    requestedStartDate: string;
    requestedEndDate: string;
    requestedDays: number;
    today: string;
    latestCompletedDay: string;
    hasCompletedDays: boolean;
    isCappedAtCompletedDay: boolean;
    hasFuturePortion: boolean;
    futureStartDate: string | null;
    futureEndDate: string | null;
    preset: AnalyticsPreset | string;
    compare: AnalyticsCompareMode;
    previousStartDate: string | null;
    previousEndDate: string | null;
    previousDays: number;
  };
  comparison: {
    mode: AnalyticsCompareMode;
    enabled: boolean;
    startDate: string | null;
    endDate: string | null;
    days: number;
    hasData: boolean;
  };
  generatedAt: string;
  capacity: number;
  revenueBasis: "canonical-revenue" | "expected-stay-revenue";
  canonicalRevenue?: {
    totalRevenue: number;
    accommodationRevenue: number;
    byGroup: {
      accommodation: number;
      services: number;
      other: number;
      adjustments: number;
    };
    byCategory: Record<string, number>;
  };
  stats: {
    stayRevenue: number;
    totalRevenue?: number;
    collectedRevenue: number;
    collectionRate: number;
    outstandingBalance: number;
    roomRevenue: number;
    serviceRevenue: number;
    otherRevenue?: number;
    adjustmentsRevenue?: number;
    noShowFeeRevenue?: number;
    cancellationFeeRevenue?: number;
    cardSurchargeRevenue?: number;
    roundingAdjustmentRevenue?: number;
    occupancy: number;
    revpab: number;
    adr: number;
    bookingsCount: number;
    totalNights: number;
    forwardOccupancy: number;
    previous: {
      stayRevenue: number;
      collectedRevenue: number;
      outstandingBalance: number;
      occupancy: number;
      revpab: number;
      adr: number;
      bookingsCount: number;
      cancellationRate: number;
      noShowRate: number;
      extensionRate: number;
    } | null;
    changes: {
      stayRevenue: number | null;
      collectedRevenue: number | null;
      outstandingBalance: number | null;
      occupancy: number | null;
      revpab: number | null;
      adr: number | null;
      bookingsCount: number | null;
    };
  };
  monthOutlook?: AnalyticsMonthOutlook | null;
  onTheBooks: AnalyticsOnTheBooks | null;
  dailyTrend: {
    date: string;
    revenue: number;
    collectedRevenue: number;
    unpaidRevenue: number;
    occupancy: number;
    adr: number;
    revpab: number;
  }[];
  trendSeries: {
    granularity: AnalyticsGranularity;
    todayBoundaryKey: string | null;
    points: AnalyticsTrendPoint[];
  };
  monthlyTrend: AnalyticsMonthlyTrendPoint[];
  channels: AnalyticsChannelItem[];
  inventory: AnalyticsInventoryItem[];
  roomGroups: AnalyticsRoomGroupItem[];
  dayOfWeek: {
    dayIndex: number;
    label: string;
    avgOccupancy: number;
    avgRevenue: number;
    sampleDays: number;
  }[];
  roomBlocksSummary: {
    totalBlockedBedNights: number;
    byReason: { reasonType: string; label: string; bedNights: number }[];
  };
  unallocatedRoomRevenue: number;
  revenueGroups: { label: string; amount: number; color: string; groupKey: string | null }[];
  paymentMethods: AnalyticsPaymentMethodItem[];
  paidPaymentMethods: AnalyticsPaidMethodItem[];
  unpaidSummary: {
    amount: number;
    shareOfStayRevenue: number;
    previousAmount: number | null;
    change: number | null;
  };
  serviceBreakdown: AnalyticsServiceItem[];
  bookingBehavior: {
    totalBookings: number;
    checkInBookings: number;
    totalAttempts: number;
    cancelledCount: number;
    noShowCount: number;
    cancellationRate: number;
    noShowRate: number;
    extensionCount: number;
    extensionRate: number;
    earlyCheckoutCount: number;
    avgLeadTimeDays: number;
    avgLengthOfStay: number;
    lengthOfStayDistribution: { bucket: string; count: number; share: number }[];
  };
  guestOrigins: {
    recordedCount: number;
    totalCount: number;
    completenessRate: number;
    topCountries: { countryCode: string; count: number; share: number }[];
  };
  totalRevenue: number;
  upcomingMonths: AnalyticsUpcomingMonth[];
  outlook: { title: string; startDate: string; endDate: string; occupancy: number; bars: number[] }[];
};
