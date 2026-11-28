import type { Metadata } from "next";
import { Suspense } from "react";
import { LoadingSkeleton } from "@/components/ui";
import { ContentPage } from "@/components/templates";

export const metadata: Metadata = { title: "Terms of sale" };

export default function Page() {
  return (
    <Suspense fallback={<div className="container" style={{ paddingTop: 24 }}><LoadingSkeleton rows={5} /></div>}>
      <ContentPage slug="terms" fallbackTitle="Terms of sale" fallbackBody="By placing an order you agree to the terms of sale, return policy and warranty policy in force at purchase. Prices are verified by the server at checkout; availability is not guaranteed until the order is confirmed." />
    </Suspense>  );
}
