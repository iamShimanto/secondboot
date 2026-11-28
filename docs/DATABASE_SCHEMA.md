# SecondBoot — Database Schema

Source of truth: `backend/prisma/schema.prisma` + migration `backend/prisma/migrations/20261128061353_0001_init/migration.sql`.
PostgreSQL 16, Prisma 7.10.1 (driver adapter `@prisma/adapter-pg`), extensions `pg_trgm` + `pgcrypto`.

## Conventions
- Every table: UUID `id` (`@default(uuid())`), `createdAt`/`updatedAt` UTC.
  Prisma DateTime columns are plain `timestamp`, read as UTC wall time — fixtures
  must write UTC (`(now() AT TIME ZONE 'UTC')`), never bare `now()` in a Dhaka session.
- Money: `BigInt` paisa (BDT minor units) everywhere; JSON serializes bigint as a
  decimal string. Never float money. `currency` defaults to `BDT`.
- Optimistic versioning (`version Int`) on `ProductVariant`, `InventoryUnit`,
  `InventoryBalance`, `ProductListing`, `PurchaseOrder`, `StockAdjustment`,
  `CheckoutQuote`, `Order` where concurrent updates matter.
- Single-vendor, tenant-free. `onDelete: Restrict` on historical references;
  archive rather than delete referenced master data.

## Entity groups (152 tables incl. `_prisma_migrations`)
| Group | Models |
|---|---|
| Identity | User, CustomerProfile, StaffProfile, Role, Permission, UserRole, RolePermission, StaffWarehouseScope, Session, MFAFactor, RecoveryCode, VerificationToken |
| Customer | Address, Wishlist, WishlistItem, NotificationPreference, ConsentRecord |
| Catalog | Category, Brand, ProductModel, ProductVariant, ConditionDefinition, AttributeGroup, AttributeDefinition, CategoryAttribute, AttributeOption, ModelAttributeValue, VariantAttributeValue, UnitAttributeValue, ProductIdentifier, CompatibilityMapping, Bundle, BundleItem |
| Inventory | Warehouse, Bin, InventoryUnit, StockBatch, InventoryBalance, StockMovement, StockReservation, StockCount, StockCountLine, StockAdjustment, Transfer, TransferLine |
| Procurement | Supplier, PurchaseOrder, PurchaseOrderLine, PurchaseApproval, GoodsReceipt, GoodsReceiptLine, SupplierReturn, SupplierReturnLine, SupplierPayment, SupplierPaymentAllocation |
| Quality | InspectionTemplate, InspectionTemplateItem, DeviceInspection, InspectionResult, Defect, QCApproval, RepairJob, RepairTask, Part, PartStock, PartMovement, PartUsage, LaborCost, ExternalServiceCost |
| Offers | MediaAsset, ProductListing, ListingMedia, PriceHistory, Promotion, PromotionRule, Coupon, CouponRedemption, BundleOffer |
| Cart / sales | Cart, CartItem, CheckoutQuote, Order, OrderItem, OrderAllocation, OrderStatusHistory, CancellationRequest |
| Payments | Payment, PaymentAttempt, ProviderEvent, Refund, RefundAllocation, PaymentReconciliation, ReconciliationDiscrepancy |
| Fulfillment | ShippingZone, ShippingRate, Shipment, ShipmentItem, PickList, PickLine, PackingRecord, CourierEvent, DeliveryException, CODCollection, CODSettlement, CODSettlementLine, SettlementAdjustment |
| After-sales | WarrantyPolicy, WarrantyPolicyVersion, WarrantyEntitlement, ReturnRequest, ReturnItem, WarrantyClaim, ClaimItem, ServiceJob, PickupRequest, ReturnInspection, ReplacementAllocation, ResolutionHistory |
| Finance | Invoice, InvoiceLine, CreditNote, Expense, LedgerAccount, JournalEntry, JournalLine, CostAllocation, FinancialPeriod, ExportJob |
| Support / content | Ticket, TicketMessage, CustomerNote, CMSPage, CMSRevision, Banner, NavigationItem, HomepageSection, FAQ, BlogCategory, BlogPost, PolicyVersion, SEORecord, SlugRedirect, NotificationTemplate, Notification, NotificationDelivery |
| Platform | AuditLog, OutboxEvent, IdempotencyKey, IntegrationConfig, JobExecution, AppSetting, FeatureFlag |

## Raw-SQL constraints (migration 0001_init, Prisma cannot express these)
- **XOR unit-vs-batch**: exactly one of the two FKs must be set, on
  `StockMovement`, `StockReservation` (unit vs balance), `OrderAllocation`,
  `DeviceInspection`, `StockCountLine`, `TransferLine`, `SupplierReturnLine`,
  `ReplacementAllocation`, `CostAllocation`, `StockAdjustment`.
  Enforced as `CHECK (("unitId" IS NULL) <> ("batchId" IS NULL))` (or balance).
- **Non-negative / bucket invariant** on `InventoryBalance`:
  `onHand,reserved,allocated,unavailable >= 0` and
  `reserved + allocated + unavailable <= onHand`.
- `ProductListing.priceMinor >= 0`; `OrderItem.quantity > 0`; `CartItem.quantity > 0`;
  `PartStock.onHand >= 0`.
- **One live sellable offer per physical unit**: partial unique index
  `ProductListing_one_live_per_unit` on `unitId` where status in
  (`DRAFT`,`READY`,`PUBLISHED`,`UNPUBLISHED`).
- **FTS / trigram**: GIN `gin_trgm_ops` indexes on `ProductModel.name`,
  `ProductVariant.name`, `ProductVariant.sku`, `ProductListing.title`,
  `Category.title`, `Brand.name`. Public search only ever returns PUBLISHED listings.
- **Uniqueness**: slugs (Category, Brand, ProductModel, ProductListing, Bundle,
  BlogCategory, BlogPost, CMSPage), SKU (`ProductVariant.sku`), order/invoice/
  credit-note numbers, `ProductIdentifier (type, issuer, normalizedValue)`,
  `ProviderEvent.eventKey`, `IdempotencyKey (actorScope, key)`,
  `CourierEvent.eventKey`, `CouponRedemption (couponId, orderId)`,
  `WarrantyPolicyVersion (policyId, version)`, `InspectionTemplate (categoryId, version)`.

## Invariants enforced in services (not expressible as single-row checks)
- Serialized unit reservation = conditional `UPDATE ... WHERE status='AVAILABLE'`
  (exactly one writer wins); quantity reservation = conditional update on
  available balance (`onHand - reserved - allocated - unavailable >= qty`).
- Checkout: one transaction, deterministic lock order (listing/unit/balance by id),
  idempotency key scoped to actor/guest + canonical payload hash, retry ≤3 on
  serialization/deadlock, rollback on any line failure.
- Balanced journals: `sum(debit) == sum(credit) > 0` checked on create and on post;
  posted entries are reversed by a new entry, never edited.
- No negative part stock: part consumption is a conditional decrement
  (`UPDATE PartStock SET onHand = onHand - ? WHERE onHand >= ?`, 0 rows → 409).
- Category tree cycles rejected in service (walk the parent chain); `parentId`
  FK is `Restrict` on delete.

## Migrations
- `prisma migrate deploy` applies pending migrations (dev + test DBs).
- Prisma 7 CLI needs the schema-engine binary: it cannot be downloaded by the
  CLI's Node TLS stack through the egress proxy (ECONNRESET). Fetch it with curl
  into `~/.cache/prisma-engines/schema-engine` and export
  `PRISMA_SCHEMA_ENGINE_BINARY=$HOME/.cache/prisma-engines/schema-engine`
  (see `backend/prisma.config.ts`; commit `d1b3f377ca835d73fd50954a5e22128b9ebdd6b8`
  for Prisma 7.10.1). The local `secondboot` DB user needs `CREATEDB` (shadow DB)
  and `pg_signal_backend` (migrate dev diagnostics).
- Seed: `backend/prisma/seed.ts` (idempotent upserts; fictional data only).
