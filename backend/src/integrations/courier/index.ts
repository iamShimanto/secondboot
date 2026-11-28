import { env } from "../../config/env";
import { manualCourierAdapter, type CourierAdapter } from "./manual";

export type { CourierAdapter, CourierCancelResult, CourierCreateInput, CourierCreateResult, CourierTrackResult } from "./manual";
export { manualCourierAdapter } from "./manual";

/** Select the courier adapter from env COURIER_ADAPTER ("manual" | "local"). */
export function getCourierAdapter(): CourierAdapter {
  // Both configured values map to the manual adapter today — no courier
  // provider API is integrated yet. Add a real adapter here when one is.
  void env.COURIER_ADAPTER;
  return manualCourierAdapter;
}
