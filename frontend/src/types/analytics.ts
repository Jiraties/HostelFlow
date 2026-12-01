export type AnalyticsPreset = "month" | "3m" | "6m" | "12m" | "ytd" | "custom";
export type AnalyticsCompareMode = "previous" | "yoy";
export type AnalyticsGranularity = "day" | "week" | "month";
export type AnalyticsTab = "overview" | "revenue" | "occupancy" | "channels";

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
  previousRevenue: number | null;
  previousOccupancy: number | null;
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
  previousMonth: string | null;
  previousRevenue: number | null;
  previousOccupancy: number | null;
};

export type AnalyticsChannelItem = {
  id: string;
  name: string;
  bookings: number;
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
  revenue: number;
  rateLabel: string;
  rate: number;
  adr: number;
  soldBedNights: number;
  availableBedNights: number;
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
  occupancy: number;
  previousOccupancy: number;
  occupancyChange: number;
  revenue: number;
  rateLabel: string;
  rate: number;
  adr: number;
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

export type AnalyticsResponse = {
  month: string;
  previousMonth: string;
  nextMonth: string;
  period: {
    startDate: string;
    endDate: string;
    days: number;
    preset: AnalyticsPreset | string;
    compare: AnalyticsCompareMode;
    previousStartDate: string;
    previousEndDate: string;
  };
  generatedAt: string;
  capacity: number;
  revenueBasis: "expected-stay-revenue";
  stats: {
    stayRevenue: number;
    collectedRevenue: number;
    collectionRate: number;
    outstandingBalance: number;
    roomRevenue: number;
    serviceRevenue: number;
    occupancy: number;
    revpab: number;
    adr: number;
    bookingsCount: number;
    totalNights: number;
    forwardOccupancy: number;
    changes: {
      stayRevenue: number | null;
      collectedRevenue: number | null;
      outstandingBalance: number | null;
      occupancy: number;
      revpab: number | null;
      adr: number | null;
      bookingsCount: number | null;
    };
  };
  dailyTrend: {
    date: string;
    revenue: number;
    collectedRevenue: number;
    unpaidRevenue: number;
    occupancy: number;
  }[];
  trendSeries: {
    granularity: AnalyticsGranularity;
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
  serviceBreakdown: AnalyticsServiceItem[];
  bookingBehavior: {
    totalBookings: number;
    checkInBookings: number;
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
    topCountries: { countryCode: string; count: number; share: number }[];
  };
  totalRevenue: number;
  outlook: { title: string; startDate: string; endDate: string; occupancy: number; bars: number[] }[];
};
