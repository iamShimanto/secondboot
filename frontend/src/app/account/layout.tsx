"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { MeGate } from "@/components/auth-pages";
import styles from "./account.module.css";

const NAV = [
  { href: "/account", label: "Overview" },
  { href: "/account/profile", label: "Profile" },
  { href: "/account/security", label: "Security" },
  { href: "/account/sessions", label: "Sessions" },
  { href: "/account/addresses", label: "Addresses" },
  { href: "/account/preferences", label: "Preferences" },
  { href: "/account/notifications", label: "Notifications" },
  { href: "/account/wishlist", label: "Wishlist" },
  { href: "/account/recently-viewed", label: "Recently viewed" },
  { href: "/account/orders", label: "Orders" },
  { href: "/account/returns", label: "Returns" },
  { href: "/account/warranty", label: "Warranty" },
  { href: "/account/tickets", label: "Support tickets" },
  { href: "/account/refunds", label: "Refunds" },
  { href: "/account/privacy", label: "Privacy" },
];

export default function AccountLayout({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  return (
    <MeGate>
      <div className={`container ${styles.wrap}`}>
        <nav aria-label="Account" className={styles.nav}>
          {NAV.map((n) => (
            <Link
              key={n.href}
              href={n.href}
              aria-current={pathname === n.href ? "page" : undefined}
              className={pathname === n.href ? styles.active : undefined}
            >
              {n.label}
            </Link>
          ))}
        </nav>
        <div className={styles.main}>{children}</div>
      </div>
    </MeGate>
  );
}
