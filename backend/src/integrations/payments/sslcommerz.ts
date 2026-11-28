// SSLCommerz adapter — written ONLY against the public sandbox documentation.
//   Sandbox init:       https://sandbox.sslcommerz.com/gwprocess/v4/api.php
//   Sandbox validation: https://sandbox.sslcommerz.com/validator/api/validationserverAPI.php
//   (init: POST urlencoded store_id/store_passwd/total_amount/currency/tran_id
//    + success_url/fail_url/cancel_url/cus_*; validation: GET with val_id,
//    store_id, store_passwd, format=json.)
// NOT live-verified: no sandbox credentials have been exercised against these
// endpoints in this repo. Do not point this at production without a verified
// sandbox run first. refund() deliberately throws: SSLCommerz exposes no
// refund API — refunds go through the audited manual refund workflow.
import { env } from "../../config/env";
import { prisma } from "../../lib/prisma";
import { badRequest } from "../../lib/http";
import type { PaymentAdapter, PaymentInitiateInput, PaymentInitiateResult, PaymentRefundResult, PaymentVerifyResult } from "./types";

const SANDBOX_INIT_URL = "https://sandbox.sslcommerz.com/gwprocess/v4/api.php";
const SANDBOX_VALIDATION_URL = "https://sandbox.sslcommerz.com/validator/api/validationserverAPI.php";
const LIVE_INIT_URL = "https://securepay.sslcommerz.com/gwprocess/v4/api.php";
const LIVE_VALIDATION_URL = "https://securepay.sslcommerz.com/validator/api/validationserverAPI.php";

function credentials(): { storeId: string; storePasswd: string } {
  const storeId = env.SSLCOMMERZ_STORE_ID;
  const storePasswd = env.SSLCOMMERZ_STORE_PASSWORD;
  if (!storeId || !storePasswd) {
    throw badRequest("SSLCommerz credentials are not configured");
  }
  return { storeId, storePasswd };
}

function endpoints(): { initUrl: string; validationUrl: string } {
  return env.SSLCOMMERZ_SANDBOX
    ? { initUrl: SANDBOX_INIT_URL, validationUrl: SANDBOX_VALIDATION_URL }
    : { initUrl: LIVE_INIT_URL, validationUrl: LIVE_VALIDATION_URL };
}

/** Paisa -> taka with exactly 2 decimals, as SSLCommerz expects total_amount. */
function toTaka(amountMinor: bigint): string {
  const whole = amountMinor / BigInt(100);
  const frac = amountMinor % BigInt(100);
  return `${whole.toString()}.${frac.toString().padStart(2, "0")}`;
}

interface SslInitResponse {
  status?: string;
  failedreason?: string;
  GatewayPageURL?: string;
  sessionkey?: string;
}

interface SslValidationResponse {
  status?: string;
  tran_id?: string;
  val_id?: string;
  amount?: string;
  currency?: string;
  bank_tran_id?: string;
  card_type?: string;
}

export const sslcommerzAdapter: PaymentAdapter = {
  name: "sslcommerz",

  async initiate(input: PaymentInitiateInput): Promise<PaymentInitiateResult> {
    const { storeId, storePasswd } = credentials();
    const { initUrl } = endpoints();
    const params = new URLSearchParams({
      store_id: storeId,
      store_passwd: storePasswd,
      total_amount: toTaka(input.amountMinor),
      currency: input.currency,
      tran_id: input.merchantRef,
      success_url: input.successUrl,
      fail_url: input.failUrl,
      cancel_url: input.cancelUrl,
      cus_name: input.customerName ?? "SecondBoot Customer",
      cus_email: input.customerEmail ?? "customer@secondboot.local",
      cus_phone: input.customerPhone ?? "01700000000",
      cus_add1: "Dhaka",
      cus_city: "Dhaka",
      cus_country: "Bangladesh",
      shipping_method: "Courier",
      product_name: `SecondBoot order ${input.orderNumber}`,
      product_category: "General",
      product_profile: "general",
    });
    const res = await fetch(initUrl, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: params.toString(),
    });
    if (!res.ok) throw new Error(`SSLCommerz init failed with HTTP ${res.status}`);
    const data = (await res.json()) as SslInitResponse;
    if (data.status !== "SUCCESS" || !data.GatewayPageURL) {
      throw new Error(`SSLCommerz init rejected: ${data.failedreason ?? data.status ?? "unknown error"}`);
    }
    return { redirectUrl: data.GatewayPageURL, providerRef: data.sessionkey ?? null };
  },

  async verify(ref: string): Promise<PaymentVerifyResult> {
    const { storeId, storePasswd } = credentials();
    const { validationUrl } = endpoints();
    // ref is the val_id returned by SSLCommerz on the success callback.
    const url = new URL(validationUrl);
    url.searchParams.set("val_id", ref);
    url.searchParams.set("store_id", storeId);
    url.searchParams.set("store_passwd", storePasswd);
    url.searchParams.set("format", "json");
    const res = await fetch(url.toString(), { method: "GET" });
    if (!res.ok) throw new Error(`SSLCommerz validation failed with HTTP ${res.status}`);
    const data = (await res.json()) as SslValidationResponse;
    const attempt = data.tran_id
      ? await prisma.paymentAttempt.findUnique({ where: { merchantRef: data.tran_id }, include: { payment: true } })
      : null;
    const amountMinor = data.amount ? BigInt(Math.round(Number(data.amount) * 100)) : BigInt(0);
    const currency = data.currency ?? "BDT";
    const validStatus = data.status === "VALID" || data.status === "VALIDATED";
    // Amount and currency must match the order's payment exactly; a mismatch
    // is a failed verification even when SSLCommerz says VALID.
    const matchesOrder = attempt !== null && attempt.payment.amountMinor === amountMinor && attempt.payment.currency === currency;
    if (validStatus && matchesOrder && attempt) {
      return { status: "VERIFIED_PAID", amountMinor, currency, providerRef: data.bank_tran_id ?? data.val_id ?? null };
    }
    return { status: "FAILED", amountMinor: attempt?.payment.amountMinor ?? amountMinor, currency: attempt?.payment.currency ?? currency, providerRef: data.bank_tran_id ?? null };
  },

  async refund(_paymentId: string, _amountMinor: bigint, _reason: string): Promise<PaymentRefundResult> {
    throw new Error("SSLCommerz has no refund API; use audited manual refund workflow");
  },
};
