// Deterministic local payment adapter (dev / demo only).
// No real money moves. "Payment" is confirmed by the local checkout page,
// which flips the PaymentAttempt row to VERIFIED_PAID — verify() simply
// reads that row back, so the result is fully determined by stored state.
import { env } from "../../config/env";
import { prisma } from "../../lib/prisma";
import type { PaymentAdapter, PaymentInitiateInput, PaymentInitiateResult, PaymentRefundResult, PaymentVerifyResult } from "./types";

export const localPaymentAdapter: PaymentAdapter = {
  name: "local",

  async initiate(input: PaymentInitiateInput): Promise<PaymentInitiateResult> {
    return {
      redirectUrl: `${env.APP_URL}/checkout/payment/local?ref=${encodeURIComponent(input.merchantRef)}`,
      providerRef: `LOCAL-${input.merchantRef}`,
    };
  },

  async verify(ref: string): Promise<PaymentVerifyResult> {
    const attempt = await prisma.paymentAttempt.findUnique({
      where: { merchantRef: ref },
      include: { payment: true },
    });
    if (!attempt) {
      return { status: "FAILED", amountMinor: BigInt(0), currency: "BDT", providerRef: null };
    }
    if (attempt.status === "VERIFIED_PAID" && attempt.payment.status === "VERIFIED_PAID") {
      return { status: "VERIFIED_PAID", amountMinor: attempt.payment.amountMinor, currency: attempt.payment.currency, providerRef: attempt.providerRef };
    }
    return { status: "FAILED", amountMinor: attempt.payment.amountMinor, currency: attempt.payment.currency, providerRef: attempt.providerRef };
  },

  async refund(_paymentId: string, _amountMinor: bigint, _reason: string): Promise<PaymentRefundResult> {
    // The local adapter moves no real money, so there is nothing to refund
    // against — refunds go through the audited manual workflow instead.
    return { status: "MANUAL", note: "Local adapter has no refund API; use the audited manual refund workflow." };
  },
};
