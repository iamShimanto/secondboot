export interface ApiListMeta {
  total?: number;
  page?: number;
  limit?: number;
  cursor?: string | null;
  nextCursor?: string | null;
}

export interface ApiResponse<T> {
  data: T;
  meta?: ApiListMeta;
}

export interface ApiErrorBody {
  code: string;
  message: string;
  fieldErrors?: Record<string, string[]>;
  requestId?: string;
}

export interface Category {
  id: string;
  slug: string;
  title: string;
  description?: string | null;
  parentId?: string | null;
  status?: string;
  sortOrder?: number;
  productCount?: number;
  imageUrl?: string | null;
  children?: Category[];
}

export interface Brand {
  id: string;
  slug: string;
  name: string;
  description?: string | null;
  logoUrl?: string | null;
  status?: string;
  modelCount?: number;
}

export interface ProductAttribute {
  key: string;
  label: string;
  value: string | number | boolean | string[] | null;
  unit?: string | null;
}

export interface Product {
  id: string;
  slug: string;
  name: string;
  model?: string | null;
  brand?: Brand | string | null;
  brandName?: string | null;
  category?: Category | string | null;
  categoryName?: string | null;
  categorySlug?: string | null;
  description?: string | null;
  condition?: string | null;
  conditionLabel?: string | null;
  priceMinor?: number | null;
  compareAtMinor?: number | null;
  currency?: string;
  status?: string;
  availability?: string;
  stockQty?: number | null;
  warrantyMonths?: number | null;
  warrantySummary?: string | null;
  images?: { url: string; alt?: string }[] | string[];
  attributes?: ProductAttribute[];
  specs?: Record<string, string>;
  defects?: { severity: string; description: string }[];
  inspectionSummary?: string | null;
  rating?: never;
  createdAt?: string;
  updatedAt?: string;
}

export interface CartItem {
  id: string;
  listingId: string;
  productSlug?: string | null;
  name: string;
  priceMinor: number;
  quantity: number;
  condition?: string | null;
  imageUrl?: string | null;
}

export interface Cart {
  id: string;
  items: CartItem[];
  subtotalMinor: number;
  discountMinor: number;
  shippingMinor: number;
  taxMinor: number;
  totalMinor: number;
}

export interface Order {
  id: string;
  number: string;
  status: string;
  paymentStatus: string;
  totalMinor: number;
  currency?: string;
  createdAt: string;
  items?: { name: string; quantity: number; unitPriceMinor: number }[];
}

export interface Me {
  id: string;
  email: string;
  name?: string | null;
  phone?: string | null;
  role?: string;
  roles?: string[];
  permissions?: string[];
  emailVerified?: boolean;
  mfaEnabled?: boolean;
  isStaff?: boolean;
}

export interface ContentPage {
  slug: string;
  title: string;
  bodyHtml?: string | null;
  content?: string | null;
  excerpt?: string | null;
  updatedAt?: string;
  version?: number;
}

/** Backend listing shape (verified live 2026-11-28):
 *  { id, slug, title, priceMinor: string, compareAtMinor: string|null,
 *    condition: {code,label,grade}, variant: {sku,name,trackingMode},
 *    model: {slug,name}, brand: {slug,name}, category: {slug,title},
 *    description?, media: [], specs: [], warrantyPolicyVersion?: {durationDays},
 *    stock?: {kind, unitStatus, available} }
 *  Normalize it into the flat Product shape the UI uses. */
export function normalizeProduct(raw: unknown): Product {
  const r = (raw ?? {}) as Record<string, unknown>;
  const obj = (v: unknown): Record<string, unknown> | null =>
    v && typeof v === "object" ? (v as Record<string, unknown>) : null;
  const brand = obj(r.brand);
  const category = obj(r.category);
  const condition = obj(r.condition);
  const model = obj(r.model);
  const variant = obj(r.variant);
  const warranty = obj(r.warrantyPolicyVersion);
  const stock = obj(r.stock);
  const specList = Array.isArray(r.specs)
    ? (r.specs as Record<string, unknown>[]).map((sp) => ({
        key: String(sp.key ?? sp.label ?? ""),
        label: String(sp.label ?? sp.key ?? ""),
        value: (sp.value ?? null) as string | number | boolean | string[] | null,
        unit: (sp.unit as string | null) ?? null,
      }))
    : [];
  const media = Array.isArray(r.media)
    ? (r.media as Record<string, unknown>[])
        .map((m) => ({ url: String(m.url ?? m.storageKey ?? ""), alt: String(m.alt ?? "") }))
        .filter((m) => m.url.startsWith("http") || m.url.startsWith("/"))
    : [];
  return {
    id: String(r.id ?? r.slug ?? ""),
    slug: String(r.slug ?? ""),
    name: String(
      r.title ?? model?.name ?? variant?.name ?? r.name ?? r.slug ?? "",
    ),
    brand: brand ? String(brand.name ?? "") : typeof r.brand === "string" ? r.brand : null,
    brandName: brand ? String(brand.name ?? "") : undefined,
    category: category ? String(category.title ?? "") : null,
    categoryName: category ? String(category.title ?? "") : undefined,
    categorySlug: category ? String(category.slug ?? "") : undefined,
    description: typeof r.description === "string" ? r.description : null,
    condition: condition ? String(condition.code ?? "") : typeof r.condition === "string" ? r.condition : null,
    conditionLabel: condition ? String(condition.label ?? "") : undefined,
    priceMinor: r.priceMinor === null || r.priceMinor === undefined ? null : Number(r.priceMinor),
    compareAtMinor:
      r.compareAtMinor === null || r.compareAtMinor === undefined
        ? null
        : Number(r.compareAtMinor),
    currency: typeof r.currency === "string" ? r.currency : "BDT",
    status: typeof r.status === "string" ? r.status : stock ? String(stock.unitStatus ?? "") : undefined,
    // stock.available is a BOOLEAN for SERIALIZED units but a NUMBER (available qty)
    // for QUANTITY stock — `50 === true` is false, which wrongly sold out every
    // quantity listing. Fixed 2026-11-28 (manual crawl): numeric = qty > 0.
    availability: stock
      ? typeof stock.available === "number"
        ? stock.available > 0
          ? "in_stock"
          : "sold_out"
        : stock.available === true
          ? "in_stock"
          : "sold_out"
      : undefined,
    stockQty:
      typeof stock?.onHand === "number"
        ? stock.onHand
        : typeof stock?.available === "number"
          ? stock.available
          : undefined,
    warrantyMonths:
      warranty && typeof warranty.durationDays === "number"
        ? Math.round(warranty.durationDays / 30)
        : typeof r.warrantyMonths === "number"
          ? r.warrantyMonths
          : null,
    warrantySummary:
      warranty && typeof warranty.durationDays === "number"
        ? `${warranty.durationDays} days warranty`
        : typeof r.warrantySummary === "string"
          ? r.warrantySummary
          : null,
    images: media.length > 0 ? media : (Array.isArray(r.images) ? (r.images as Product["images"]) : []),
    attributes: specList.length > 0 ? specList : (Array.isArray(r.attributes) ? (r.attributes as ProductAttribute[]) : []),
    specs: undefined,
    defects: Array.isArray(r.defects) ? (r.defects as { severity: string; description: string }[]) : [],
    inspectionSummary: typeof r.inspectionSummary === "string" ? r.inspectionSummary : null,
    createdAt: typeof r.createdAt === "string" ? r.createdAt : undefined,
    updatedAt: typeof r.updatedAt === "string" ? r.updatedAt : undefined,
  };
}
