-- PriceHistory gains the old price and the effective time of the change, so
-- GET /admin/prices can show a real before/after trail (previously only the
-- new price was stored, with no effectiveAt).
ALTER TABLE "PriceHistory" ADD COLUMN "previousPriceMinor" BIGINT;
ALTER TABLE "PriceHistory" ADD COLUMN "effectiveAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;

-- Coupon gains an optional per-customer redemption cap. NULL = no per-customer
-- cap (only the global usageLimit applies). WELCOME10 is seeded with 1: it is
-- a first-order coupon, so the same customer cannot redeem it twice.
ALTER TABLE "Coupon" ADD COLUMN "perCustomerLimit" INTEGER;
