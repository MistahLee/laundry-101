import type { ScheduleJson } from "../../src/contract";
import { DEFAULT_HOST_NAME, DEFAULT_PLACE_DETAIL, DEFAULT_PLACE_NAME, DEFAULT_QUICK_NAMES } from "../../src/config";
import { placeEyebrow } from "../../src/display";

export function branding(schedule: Pick<ScheduleJson, "hostName" | "placeName" | "placeDetail" | "quickNames"> | null) {
  return {
    hostName: schedule?.hostName || DEFAULT_HOST_NAME,
    placeName: schedule?.placeName || DEFAULT_PLACE_NAME,
    placeDetail: schedule?.placeDetail ?? DEFAULT_PLACE_DETAIL,
    quickNames: schedule?.quickNames?.length ? schedule.quickNames : [...DEFAULT_QUICK_NAMES],
    eyebrow: placeEyebrow(schedule?.placeName || DEFAULT_PLACE_NAME, schedule?.placeDetail ?? DEFAULT_PLACE_DETAIL),
  };
}
