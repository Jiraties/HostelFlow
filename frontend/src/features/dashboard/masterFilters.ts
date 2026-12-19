export type MasterRange = {
  mode: "checkIn" | "checkOut" | "stay";
  from: string;
  to: string;
};

export type MasterFilters = {
  search: string;
  scope: "booking" | "note";
  room: string[];
  channel: string[];
  status: string[];
  payment: "" | "paid" | "unpaid";
  range: MasterRange | null;
  jump: string;
};

export const defaultMasterFilters: MasterFilters = {
  search: "", scope: "booking", room: [], channel: [], status: [],
  payment: "", range: null, jump: "",
};

export const hasMasterCriteria = (filters: MasterFilters) =>
  Boolean(filters.search.trim().length >= 3 || filters.range || filters.payment ||
    filters.room.length || filters.channel.length || filters.status.length);
