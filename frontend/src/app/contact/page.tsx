import type { Metadata } from "next";
import { Suspense } from "react";
import { LoadingSkeleton } from "@/components/ui";
import { ContactForm } from "@/components/contact-form";

export const metadata: Metadata = { title: "Contact" };

export default function Page() {
  return (
    <Suspense fallback={<div className="container" style={{ paddingTop: 24 }}><LoadingSkeleton rows={5} /></div>}>
      <div className="container" style={{ paddingTop: 24, paddingBottom: 48, maxWidth: 860 }}><h1>Contact us</h1><p>Questions about an order, a device or a return? Send us a message.</p><ContactForm /></div>
    </Suspense>  );
}
