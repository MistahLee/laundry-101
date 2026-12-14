export type Period = "morning" | "afternoon" | "evening";
export type SlotStatus = "open" | "taken" | "past";

export type SlotJson = {
  slotIso: string;
  label: string;
  fullLabel: string;
  period: Period;
  status: SlotStatus;
};

export type DayJson = {
  date: string;
  label: string;
  shortLabel: string;
  slots: SlotJson[];
};

export type ScheduleJson = {
  timeZone: string;
  datesLabel: string;
  hoursLabel: string;
  quickNames: string[];
  hostName: string;
  placeName: string;
  placeDetail: string;
  days: DayJson[];
};

export type BookingJson = {
  token: string;
  name: string;
  slot: string;
  slotIso: string;
  phone: string | null;
};

export type WebhookPayload = {
  name: string;
  slot: string;
  slotIso: string;
  phone?: string;
  manageUrl: string;
};
