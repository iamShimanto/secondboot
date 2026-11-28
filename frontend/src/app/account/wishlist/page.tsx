import type { Metadata } from "next";
import { Suspense } from "react";
import { LoadingSkeleton } from "@/components/ui";
import { WishlistSection } from "@/components/account-sections";

export const metadata: Metadata = { title: "Wishlist" };

export default function Page() {
  return (
    <Suspense fallback={<div className="container" style={{ paddingTop: 24 }}><LoadingSkeleton rows={5} /></div>}>
      <WishlistSection />
    </Suspense>  );
}
