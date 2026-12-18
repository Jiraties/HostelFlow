import type { PaymentMethod, PlatformId } from "./bookingTypes";

export type CalendarColorMode = "status" | "source";
export type Density = "compact" | "comfortable" | "spacious";
export type CalendarDensity = Density;
export const CALENDAR_DENSITY_LEVELS: readonly CalendarDensity[] = [
  "compact",
  "comfortable",
  "spacious",
] as const;
export type DateFormatPreference = "dd/MM/yyyy" | "d MMM yyyy";
export type InitialPage =
  | "/"
  | "/analytics"
  | "/arrivals"
  | "/departures"
  | "/calendar"
  | "/master"
  | "/documents"
  | "/manage";
export type SpreadsheetView = "arrivals" | "departures" | "master";
export type SpreadsheetColumnOrders = Partial<Record<SpreadsheetView, string[]>>;

const ADMIN_ONLY_INITIAL_PAGES = new Set<string>(["/analytics", "/manage"]);

export interface UserSettings {
  initialPage: InitialPage;
  calendarColorMode: CalendarColorMode;
  calendarDensity: CalendarDensity;
  calendarBookingPeek: boolean;
  calendarShowNoteIndicator: boolean;
  calendarHighlightMoved: boolean;
  tableDensity: Density;
  defaultPlatformId: PlatformId | "";
  defaultPaymentMethod: PaymentMethod | "";
  dateFormat: DateFormatPreference;
  spreadsheetColumnOrders: SpreadsheetColumnOrders;
}

export const defaultUserSettings: UserSettings = {
  initialPage: "/",
  calendarColorMode: "source",
  calendarDensity: "comfortable",
  calendarBookingPeek: true,
  calendarShowNoteIndicator: true,
  calendarHighlightMoved: true,
  tableDensity: "comfortable",
  defaultPlatformId: "",
  defaultPaymentMethod: "",
  dateFormat: "dd/MM/yyyy",
  spreadsheetColumnOrders: {},
};

export const resolveInitialPage = (
  initialPage: InitialPage | undefined,
  isAdmin: boolean,
): InitialPage => {
  const fallback: InitialPage = isAdmin ? "/analytics" : "/";
  if (!initialPage) return fallback;
  if (!isAdmin && ADMIN_ONLY_INITIAL_PAGES.has(initialPage)) return "/";
  return initialPage;
};

export const normalizeUserSettings = (
  settings?: Partial<UserSettings>,
): UserSettings => ({
  ...defaultUserSettings,
  ...(settings || {}),
});
