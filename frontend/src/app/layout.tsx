import type { Metadata } from "next";
import { Inter } from "next/font/google";
import Providers from "./providers";
import { SiteFooter, SiteHeader } from "./shell";
import "@/styles/globals.css";

const inter = Inter({
  subsets: ["latin"],
  display: "swap",
  variable: "--font-inter",
});

export const metadata: Metadata = {
  metadataBase: new URL(
    process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000",
  ),
  title: {
    default: "SecondBoot — New, open-box, pre-owned & refurbished electronics",
    template: "%s | SecondBoot",
  },
  description:
    "Bangladesh-first electronics store: inspected, graded and honestly described new, open-box, pre-owned and refurbished devices.",
  openGraph: {
    type: "website",
    siteName: "SecondBoot",
  },
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en" className={inter.variable}>
      <body>
        <a href="#main" className="skip-link">
          Skip to main content
        </a>
        <Providers>
          <SiteHeader />
          <main id="main">{children}</main>
          <SiteFooter />
        </Providers>
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{
            __html: JSON.stringify({
              "@context": "https://schema.org",
              "@type": "Organization",
              name: "SecondBoot",
              url:
                process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000",
            }),
          }}
        />
      </body>
    </html>
  );
}
