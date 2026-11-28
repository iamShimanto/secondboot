"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";

export default function CheckoutIndex() {
  const router = useRouter();
  useEffect(() => {
    router.replace("/checkout/address");
  }, [router]);
  return <p className="container" style={{ paddingTop: 24 }}>Redirecting to checkout…</p>;
}
