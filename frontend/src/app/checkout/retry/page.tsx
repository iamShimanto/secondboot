"use client";

import Link from "next/link";
import { useState } from "react";
import { useMutateMutation } from "@/services/api";
import { Alert, Button, Input, useToast } from "@/components/ui";

export default function CheckoutRetryPage() {
  const toast = useToast();
  const [orderId, setOrderId] = useState("");
  const [mutate, state] = useMutateMutation();
  return (
    <div className="container" style={{ paddingTop: 24, paddingBottom: 48, maxWidth: 640 }}>
      <h1>Retry payment</h1>
      <p>
        Enter the order number from your confirmation message. A new payment
        attempt is created only if the order is still awaiting payment — the
        server checks the verified order state first.
      </p>
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          try {
            const res = await mutate({
              path: `/orders/${orderId}/payment-attempts`,
              method: "POST",
              body: { method: "sslcommerz" },
            }).unwrap();
            const url = (res as { data?: { redirectUrl?: string } }).data?.redirectUrl;
            if (url) window.location.href = url;
            else toast("Payment attempt created — check your order for the payment link", "success");
          } catch {
            toast("Payment could not be retried. The order may already be paid, cancelled or expired.", "error");
          }
        }}
      >
        <Input label="Order number" required value={orderId} onChange={(e) => setOrderId(e.target.value)} />
        {state.isError ? <Alert tone="error">Retry failed — see the message above.</Alert> : null}
        <Button type="submit" disabled={state.isLoading}>Retry payment</Button>
      </form>
      <p style={{ marginTop: 16 }}><Link href="/track-order">Track order</Link></p>
    </div>
  );
}
