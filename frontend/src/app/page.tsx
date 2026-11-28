import type { Metadata } from "next";
import Link from "next/link";
import { ProductCard } from "@/components/product-card";
import { Alert, EmptyState, LoadingSkeleton, ErrorState } from "@/components/ui";
import { getJson } from "@/lib/server-fetch";
import type { Category, Product } from "@/lib/types";
import styles from "./home.module.css";

export const metadata: Metadata = {
  title: "SecondBoot — Your next device starts here",
};

async function Section({
  title,
  href,
  endpoint,
}: {
  title: string;
  href: string;
  endpoint: string;
}) {
  const res = await getJson<{ data: Product[] }>(endpoint);
  const items = Array.isArray(res?.data) ? res.data : [];
  return (
    <section aria-labelledby={title.replace(/\s+/g, "-").toLowerCase()} className={styles.section}>
      <div className={styles.sectionHead}>
        <h2 id={title.replace(/\s+/g, "-").toLowerCase()}>{title}</h2>
        <Link href={href}>View all →</Link>
      </div>
      {res === null ? (
        <Alert tone="warning">
          This section could not be loaded — the catalogue service is
          unavailable right now. Please try again later.
        </Alert>
      ) : items.length === 0 ? (
        <EmptyState
          title="Nothing listed here yet"
          body="Verified devices in this section will appear here once they are published."
        />
      ) : (
        <div className={styles.grid}>
          {items.slice(0, 8).map((p) => (
            <ProductCard key={p.id ?? p.slug} product={p} />
          ))}
        </div>
      )}
    </section>
  );
}

export default async function HomePage() {
  const cats = await getJson<{ data: Category[] }>("/catalog/categories?limit=12");
  const catItems = Array.isArray(cats?.data) ? cats.data : [];
  const cms = await getJson<{ data: { sections?: { title: string; body?: string }[] } }>(
    "/content/homepage",
  );
  const sections = cms?.data?.sections ?? [];
  return (
    <div className="container" style={{ paddingTop: 24, paddingBottom: 48 }}>
      <section className={styles.hero} aria-labelledby="hero-title">
        <div>
          <h1 id="hero-title">Your next device starts here</h1>
          <p className={styles.heroSub}>
            New, open-box, pre-owned and refurbished electronics — every device
            inspected, graded and honestly described, with clear warranty terms.
          </p>
          <div className={styles.heroActions}>
            <Link href="/products" className={styles.heroCta}>
              Browse all devices
            </Link>
            <Link href="/condition-guide" className={styles.heroGhost}>
              How grading works
            </Link>
          </div>
        </div>
        <div className={styles.heroCard} aria-label="Service promises">
          <h2>Buying from SecondBoot</h2>
          <ul>
            <li>Every used device is inspected and graded before listing.</li>
            <li>Actual photos and disclosed defects on serialized devices.</li>
            <li>Clear warranty and return terms on every listing.</li>
            <li>Delivery across Bangladesh, COD available.</li>
          </ul>
        </div>
      </section>

      <section aria-labelledby="cats-title" className={styles.section}>
        <h2 id="cats-title">Shop by category</h2>
        {cats === null ? (
          <Alert tone="warning">
            Categories could not be loaded — the catalogue service is
            unavailable right now.
          </Alert>
        ) : catItems.length === 0 ? (
          <EmptyState
            title="No categories published yet"
            body="Categories appear here once the catalogue is published."
          />
        ) : (
          <div className={styles.tiles}>
            {catItems.map((c) => (
              <Link key={c.slug} href={`/categories/${c.slug}`} className={styles.tile}>
                <span className={styles.tileTitle}>{c.title}</span>
                {typeof c.productCount === "number" ? (
                  <span className={styles.tileCount}>{c.productCount} items</span>
                ) : null}
              </Link>
            ))}
          </div>
        )}
      </section>

      <Section title="Featured verified devices" href="/products" endpoint="/catalog/products?featured=true&limit=8" />
      <Section title="New devices" href="/new-arrivals" endpoint="/catalog/products?condition=new&limit=8" />
      <Section title="Refurbished" href="/refurbished" endpoint="/catalog/products?condition=refurbished&limit=8" />
      <Section title="Pre-owned" href="/pre-owned" endpoint="/catalog/products?condition=like-new&limit=8" />
      <Section title="Deals" href="/deals" endpoint="/catalog/deals?limit=8" />

      {sections.length > 0 ? (
        <section aria-label="Guides and service information" className={styles.section}>
          {sections.map((s, i) => (
            <article key={i} className={styles.cmsSection}>
              <h2>{s.title}</h2>
              {s.body ? <p>{s.body}</p> : null}
            </article>
          ))}
        </section>
      ) : null}

      <section aria-labelledby="guides-title" className={styles.section}>
        <h2 id="guides-title">Guides</h2>
        <div className={styles.tiles}>
          <Link href="/condition-guide" className={styles.tile}>
            <span className={styles.tileTitle}>Condition guide</span>
            <span className={styles.tileCount}>What new, open-box and used grades mean</span>
          </Link>
          <Link href="/inspection-guide" className={styles.tile}>
            <span className={styles.tileTitle}>Inspection guide</span>
            <span className={styles.tileCount}>What we check before a device is listed</span>
          </Link>
          <Link href="/guides" className={styles.tile}>
            <span className={styles.tileTitle}>Buying guides</span>
            <span className={styles.tileCount}>Choose the right device</span>
          </Link>
        </div>
      </section>
    </div>
  );
}
