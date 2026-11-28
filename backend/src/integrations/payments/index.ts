import { env } from "../../config/env";
import { localPaymentAdapter } from "./local";
import { sslcommerzAdapter } from "./sslcommerz";
import type { PaymentAdapter } from "./types";

export type { PaymentAdapter, PaymentInitiateInput, PaymentInitiateResult, PaymentRefundResult, PaymentVerifyResult } from "./types";
export { localPaymentAdapter } from "./local";
export { sslcommerzAdapter } from "./sslcommerz";

/** Select the payment adapter from env PAYMENT_ADAPTER ("local" | "sslcommerz"). */
export function getPaymentAdapter(): PaymentAdapter {
  return env.PAYMENT_ADAPTER === "sslcommerz" ? sslcommerzAdapter : localPaymentAdapter;
}
