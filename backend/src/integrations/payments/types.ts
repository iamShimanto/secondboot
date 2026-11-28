// Payment adapter contract. Amounts are paisa (minor units); currency is BDT.
// Adapters never invent provider behaviour: anything a provider cannot do
// throws or returns an explicit MANUAL result — see sslcommerz refund.
export interface PaymentInitiateInput {
  orderId: string;
  orderNumber: string;
  amountMinor: bigint;
  currency: string;
  merchantRef: string;
  customerEmail?: string | null;
  customerName?: string | null;
  customerPhone?: string | null;
  successUrl: string;
  failUrl: string;
  cancelUrl: string;
}

export interface PaymentInitiateResult {
  redirectUrl: string;
  providerRef: string | null;
}

export interface PaymentVerifyResult {
  status: "VERIFIED_PAID" | "FAILED";
  amountMinor: bigint;
  currency: string;
  providerRef: string | null;
}

export interface PaymentRefundResult {
  status: "REFUNDED" | "MANUAL";
  note: string;
}

export interface PaymentAdapter {
  name: string;
  initiate(input: PaymentInitiateInput): Promise<PaymentInitiateResult>;
  /** Verify a payment by merchant ref (local) or validation id (SSLCommerz). */
  verify(ref: string): Promise<PaymentVerifyResult>;
  refund(paymentId: string, amountMinor: bigint, reason: string): Promise<PaymentRefundResult>;
}
