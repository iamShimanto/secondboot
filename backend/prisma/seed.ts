// SecondBoot seed — idempotent upserts, fictional data ONLY.
// Standalone script: uses PrismaClient from @prisma/client directly (not src/lib).
// Prisma 7 requires a driver adapter, so the pool/adapter are built inline here.
// Run: npm run db:seed  (DATABASE_URL from env or backend/.env)
import "dotenv/config";
import { PrismaPg } from "@prisma/adapter-pg";
import { Prisma, PrismaClient } from "@prisma/client";
import argon2 from "argon2";
import { Pool } from "pg";

if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL is not set");
const pool = new Pool({ connectionString: process.env.DATABASE_URL, max: 10 });
const prisma = new PrismaClient({ adapter: new PrismaPg(pool) });

const STANDARD_ACCOUNTS = [
  { code: "1000", name: "Cash", type: "ASSET" },
  { code: "1100", name: "Accounts Receivable", type: "ASSET" },
  { code: "1200", name: "Inventory", type: "ASSET" },
  { code: "1300", name: "COD Receivable", type: "ASSET" },
  { code: "2000", name: "Accounts Payable", type: "LIABILITY" },
  { code: "4000", name: "Sales Revenue", type: "REVENUE" },
  { code: "5000", name: "Cost of Goods Sold", type: "EXPENSE" },
  { code: "6000", name: "Operating Expenses", type: "EXPENSE" },
  { code: "6100", name: "Courier Fees", type: "EXPENSE" },
] as const;

// Permission registry duplicated here on purpose: seed must not import src/*.
const PERMISSIONS = [
  "catalog.read", "catalog.create", "catalog.update", "catalog.publish", "catalog.archive",
  "inventory.read", "inventory.create", "inventory.update", "inventory.adjust", "inventory.approve", "inventory.transfer",
  "purchasing.read", "purchasing.create", "purchasing.update", "purchasing.approve", "purchasing.receive",
  "quality.read", "quality.create", "quality.update", "quality.approve", "quality.repair",
  "pricing.read", "pricing.create", "pricing.update",
  "orders.read", "orders.create", "orders.update", "orders.confirm", "orders.cancel",
  "payments.read", "payments.refund", "payments.reconcile",
  "fulfillment.read", "fulfillment.create", "fulfillment.update", "fulfillment.dispatch", "fulfillment.cod",
  "aftersales.read", "aftersales.create", "aftersales.update", "aftersales.approve",
  "finance.read", "finance.create", "finance.update", "finance.approve", "finance.export",
  "crm.read", "crm.create", "crm.update",
  "support.read", "support.create", "support.update",
  "content.read", "content.create", "content.update", "content.publish",
  "admin.read", "admin.staff", "admin.roles", "admin.settings", "admin.audit", "admin.integrations", "admin.jobs",
  "files.read", "files.upload",
] as const;

const ROLE_PERMISSIONS: Record<string, string[]> = {
  owner: [...PERMISSIONS],
  inventory: ["catalog.read", "inventory.read", "inventory.create", "inventory.update", "inventory.adjust", "inventory.transfer", "orders.read", "fulfillment.read"],
  purchasing: ["catalog.read", "inventory.read", "purchasing.read", "purchasing.create", "purchasing.update", "purchasing.approve", "purchasing.receive", "finance.read"],
  technician: ["catalog.read", "inventory.read", "quality.read", "quality.create", "quality.update", "quality.repair", "aftersales.read"],
  fulfillment: ["orders.read", "orders.update", "orders.confirm", "fulfillment.read", "fulfillment.create", "fulfillment.update", "fulfillment.dispatch", "fulfillment.cod", "inventory.read"],
  finance: ["orders.read", "payments.read", "payments.reconcile", "finance.read", "finance.create", "finance.update", "finance.approve", "finance.export", "fulfillment.cod"],
  support: ["orders.read", "crm.read", "crm.create", "crm.update", "support.read", "support.create", "support.update", "aftersales.read", "aftersales.create", "aftersales.update"],
  content: ["catalog.read", "content.read", "content.create", "content.update", "content.publish"],
};

async function main(): Promise<void> {
  // ---------- Permissions & roles ----------
  const permissionByKey = new Map<string, string>();
  for (const key of PERMISSIONS) {
    const [domain, action] = key.split(".");
    const perm = await prisma.permission.upsert({
      where: { key },
      update: {},
      create: { key, domain: domain ?? key, action: action ?? "", description: `${domain} ${action}` },
    });
    permissionByKey.set(key, perm.id);
  }
  const roleByName = new Map<string, string>();
  for (const [name, keys] of Object.entries(ROLE_PERMISSIONS)) {
    const role = await prisma.role.upsert({
      where: { name },
      update: {},
      create: { name, description: `Seed role: ${name}`, isSystem: name === "owner" },
    });
    roleByName.set(name, role.id);
    for (const key of keys) {
      const permissionId = permissionByKey.get(key);
      if (!permissionId) continue;
      await prisma.rolePermission.upsert({
        where: { roleId_permissionId: { roleId: role.id, permissionId } },
        update: {},
        create: { roleId: role.id, permissionId },
      });
    }
  }

  // ---------- Owner user (MFA NOT enrolled in seed) ----------
  const defaultPassword = process.env.BOOTSTRAP_OWNER_PASSWORD === undefined;
  const ownerPassword = process.env.BOOTSTRAP_OWNER_PASSWORD ?? "Owner123!ChangeMe";
  if (defaultPassword) {
    console.warn("WARNING: BOOTSTRAP_OWNER_PASSWORD not set — seeded owner uses the default password 'Owner123!ChangeMe'. Change it immediately.");
  }
  const ownerHash = await argon2.hash(ownerPassword, { type: argon2.argon2id });
  const owner = await prisma.user.upsert({
    where: { emailNormalized: "owner@secondboot.test" },
    update: {},
    create: { email: "owner@secondboot.test", emailNormalized: "owner@secondboot.test", passwordHash: ownerHash, status: "ACTIVE" },
  });
  await prisma.staffProfile.upsert({
    where: { userId: owner.id },
    update: {},
    create: { userId: owner.id, fullName: "SecondBoot Owner", employeeCode: "OWN-001", mfaRequired: true },
  });
  const ownerRoleId = roleByName.get("owner");
  if (ownerRoleId) {
    await prisma.userRole.upsert({
      where: { userId_roleId: { userId: owner.id, roleId: ownerRoleId } },
      update: {},
      create: { userId: owner.id, roleId: ownerRoleId },
    });
  }
  console.log("NOTE: owner MFA is NOT enrolled in seed — enroll via the staff MFA flow before using the owner account in production.");

  // ---------- Warehouse & bin ----------
  const warehouse = await prisma.warehouse.upsert({
    where: { code: "WH-DHK-01" },
    update: {},
    create: { code: "WH-DHK-01", name: "Dhaka Warehouse", address: "Dhaka, Bangladesh", status: "ACTIVE" },
  });
  await prisma.bin.upsert({
    where: { warehouseId_code: { warehouseId: warehouse.id, code: "A1-01" } },
    update: {},
    create: { warehouseId: warehouse.id, code: "A1-01" },
  });

  // ---------- Categories & brands ----------
  const categorySeed: { slug: string; title: string }[] = [
    { slug: "laptops", title: "Laptops" },
    { slug: "smartphones", title: "Smartphones" },
    { slug: "monitors", title: "Monitors" },
    { slug: "cameras", title: "Cameras" },
    { slug: "consoles", title: "Consoles" },
    { slug: "gpus", title: "GPUs" },
    { slug: "audio", title: "Audio" },
    { slug: "accessories", title: "Accessories" },
    { slug: "appliances", title: "Appliances" },
  ];
  const categoryBySlug = new Map<string, string>();
  for (const c of categorySeed) {
    const cat = await prisma.category.upsert({ where: { slug: c.slug }, update: {}, create: { slug: c.slug, title: c.title, status: "ACTIVE" } });
    categoryBySlug.set(c.slug, cat.id);
  }
  const brandBySlug = new Map<string, string>();
  for (const name of ["Apple", "Samsung", "Dell", "HP", "Lenovo", "Sony", "LG", "ASUS", "Xiaomi", "JBL"]) {
    const brand = await prisma.brand.upsert({ where: { slug: name.toLowerCase() }, update: {}, create: { slug: name.toLowerCase(), name } });
    brandBySlug.set(name.toLowerCase(), brand.id);
  }

  // ---------- Conditions ----------
  const conditionSeed: { code: string; label: string; grade: string }[] = [
    { code: "new", label: "New", grade: "A+" },
    { code: "open-box", label: "Open Box", grade: "A" },
    { code: "like-new", label: "Like New", grade: "A" },
    { code: "refurbished", label: "Refurbished", grade: "B+" },
    { code: "used-a", label: "Used — Grade A", grade: "A-" },
    { code: "used-b", label: "Used — Grade B", grade: "B" },
    { code: "parts-only", label: "Parts Only", grade: "C" },
  ];
  const conditionByCode = new Map<string, string>();
  for (const c of conditionSeed) {
    const cond = await prisma.conditionDefinition.upsert({
      where: { code: c.code },
      update: { label: c.label, grade: c.grade },
      create: { code: c.code, label: c.label, grade: c.grade, active: true },
    });
    conditionByCode.set(c.code, cond.id);
  }

  // ---------- Attributes ----------
  const attributeSeed: { key: string; label: string; type: "TEXT" | "INTEGER" | "DECIMAL" | "MEASUREMENT" }[] = [
    { key: "cpu", label: "CPU", type: "TEXT" },
    { key: "ram_gb", label: "RAM (GB)", type: "INTEGER" },
    { key: "storage_gb", label: "Storage (GB)", type: "INTEGER" },
    { key: "display_size_in", label: "Display Size (in)", type: "MEASUREMENT" },
    { key: "gpu", label: "GPU", type: "TEXT" },
    { key: "chipset", label: "Chipset", type: "TEXT" },
    { key: "battery_mah", label: "Battery (mAh)", type: "INTEGER" },
    { key: "camera_mp", label: "Camera (MP)", type: "DECIMAL" },
    { key: "size_in", label: "Size (in)", type: "DECIMAL" },
    { key: "resolution", label: "Resolution", type: "TEXT" },
    { key: "refresh_hz", label: "Refresh Rate (Hz)", type: "INTEGER" },
    { key: "panel", label: "Panel", type: "TEXT" },
  ];
  const attributeByKey = new Map<string, string>();
  for (const a of attributeSeed) {
    const attr = await prisma.attributeDefinition.upsert({
      where: { key: a.key },
      update: { label: a.label, type: a.type },
      create: { key: a.key, label: a.label, type: a.type },
    });
    attributeByKey.set(a.key, attr.id);
  }
  const categoryAttributes: Record<string, { key: string; required: boolean; filterable: boolean }[]> = {
    laptops: [
      { key: "cpu", required: true, filterable: true },
      { key: "ram_gb", required: false, filterable: true },
      { key: "storage_gb", required: false, filterable: true },
      { key: "display_size_in", required: false, filterable: true },
      { key: "gpu", required: false, filterable: true },
    ],
    smartphones: [
      { key: "chipset", required: false, filterable: true },
      { key: "ram_gb", required: false, filterable: true },
      { key: "storage_gb", required: false, filterable: true },
      { key: "battery_mah", required: false, filterable: false },
      { key: "camera_mp", required: false, filterable: true },
    ],
    monitors: [
      { key: "size_in", required: false, filterable: true },
      { key: "resolution", required: false, filterable: true },
      { key: "refresh_hz", required: false, filterable: true },
      { key: "panel", required: false, filterable: true },
    ],
  };
  for (const [slug, attrs] of Object.entries(categoryAttributes)) {
    const categoryId = categoryBySlug.get(slug);
    if (!categoryId) continue;
    for (const [i, a] of attrs.entries()) {
      const attributeId = attributeByKey.get(a.key);
      if (!attributeId) continue;
      await prisma.categoryAttribute.upsert({
        where: { categoryId_attributeId_level: { categoryId, attributeId, level: "MODEL" } },
        update: { required: a.required, filterable: a.filterable },
        create: { categoryId, attributeId, level: "MODEL", required: a.required, filterable: a.filterable, sortOrder: i },
      });
    }
  }

  // ---------- Models & variants ----------
  const laptopsId = categoryBySlug.get("laptops") as string;
  const smartphonesId = categoryBySlug.get("smartphones") as string;
  const accessoriesId = categoryBySlug.get("accessories") as string;
  const dellId = brandBySlug.get("dell") as string;
  const samsungId = brandBySlug.get("samsung") as string;

  const laptopModel = await prisma.productModel.upsert({
    where: { slug: "dell-latitude-5420" },
    update: {},
    create: { brandId: dellId, categoryId: laptopsId, slug: "dell-latitude-5420", name: "Dell Latitude 5420", status: "ACTIVE" },
  });
  const laptopVariant = await prisma.productVariant.upsert({
    where: { sku: "DL-5420-i5-16-512" },
    update: {},
    create: { modelId: laptopModel.id, sku: "DL-5420-i5-16-512", name: "Latitude 5420 · i5 · 16GB · 512GB", trackingMode: "SERIALIZED", status: "ACTIVE" },
  });
  const phoneModel = await prisma.productModel.upsert({
    where: { slug: "samsung-galaxy-a54" },
    update: {},
    create: { brandId: samsungId, categoryId: smartphonesId, slug: "samsung-galaxy-a54", name: "Samsung Galaxy A54", status: "ACTIVE" },
  });
  const phoneVariant = await prisma.productVariant.upsert({
    where: { sku: "SM-A54-8-128" },
    update: {},
    create: { modelId: phoneModel.id, sku: "SM-A54-8-128", name: "Galaxy A54 · 8GB · 128GB", trackingMode: "SERIALIZED", status: "ACTIVE" },
  });
  const cableModel = await prisma.productModel.upsert({
    where: { slug: "usb-c-cable-1m" },
    update: {},
    create: { brandId: samsungId, categoryId: accessoriesId, slug: "usb-c-cable-1m", name: "USB-C Cable 1m", status: "ACTIVE" },
  });
  const cableVariant = await prisma.productVariant.upsert({
    where: { sku: "CBL-USBC-1M" },
    update: {},
    create: { modelId: cableModel.id, sku: "CBL-USBC-1M", name: "USB-C Cable · 1m", trackingMode: "QUANTITY", status: "ACTIVE" },
  });
  const monitorsId = categoryBySlug.get("monitors") as string;
  const lgId = brandBySlug.get("lg") as string;
  const monitorModel = await prisma.productModel.upsert({
    where: { slug: "lg-ultragear-27gp850" },
    update: {},
    create: { brandId: lgId, categoryId: monitorsId, slug: "lg-ultragear-27gp850", name: "LG UltraGear 27GP850", status: "ACTIVE" },
  });
  const monitorVariant = await prisma.productVariant.upsert({
    where: { sku: "LG-27GP850-165" },
    update: {},
    create: { modelId: monitorModel.id, sku: "LG-27GP850-165", name: "UltraGear 27GP850 · 27in · 165Hz", trackingMode: "SERIALIZED", status: "ACTIVE" },
  });

  // ---------- Model attribute values (real specs, so product detail shows specs) ----------
  // Values are typed per the attribute definition (TEXT / INTEGER / MEASUREMENT /
  // DECIMAL) and upserted idempotently; the keys must be assigned to the model's
  // category at MODEL level in `categoryAttributes` above.
  async function seedModelAttributes(
    modelId: string,
    values: { key: string; valueText?: string; valueInt?: bigint; valueDecimal?: Prisma.Decimal }[],
  ): Promise<void> {
    for (const v of values) {
      await prisma.modelAttributeValue.upsert({
        where: { modelId_attributeKey: { modelId, attributeKey: v.key } },
        update: { valueText: v.valueText ?? null, valueInt: v.valueInt ?? null, valueDecimal: v.valueDecimal ?? null },
        create: {
          modelId,
          attributeKey: v.key,
          valueText: v.valueText ?? null,
          valueInt: v.valueInt ?? null,
          valueDecimal: v.valueDecimal ?? null,
        },
      });
    }
  }
  await seedModelAttributes(laptopModel.id, [
    { key: "cpu", valueText: "Intel Core i5-1135G7" },
    { key: "ram_gb", valueInt: 16n },
    { key: "storage_gb", valueInt: 512n },
    { key: "display_size_in", valueDecimal: new Prisma.Decimal("14") },
    { key: "gpu", valueText: "Intel Iris Xe Graphics" },
  ]);
  await seedModelAttributes(phoneModel.id, [
    { key: "chipset", valueText: "Exynos 1380" },
    { key: "ram_gb", valueInt: 8n },
    { key: "storage_gb", valueInt: 128n },
    { key: "battery_mah", valueInt: 5000n },
    { key: "camera_mp", valueDecimal: new Prisma.Decimal("50") },
  ]);
  await seedModelAttributes(monitorModel.id, [
    { key: "size_in", valueDecimal: new Prisma.Decimal("27") },
    { key: "resolution", valueText: "2560 x 1440 (QHD)" },
    { key: "refresh_hz", valueInt: 165n },
    { key: "panel", valueText: "Nano IPS" },
  ]);

  // ---------- Inspection templates v1 ----------
  const inspectionItems = ["display", "battery_health", "ports", "camera", "speakers"];
  const templateByCategory = new Map<string, { id: string; items: { id: string }[] }>();
  for (const categoryId of [laptopsId, smartphonesId]) {
    let template = await prisma.inspectionTemplate.findUnique({ where: { categoryId_version: { categoryId, version: 1 } } });
    if (!template) {
      template = await prisma.inspectionTemplate.create({
        data: { categoryId, name: "Standard device inspection", version: 1, status: "ACTIVE" },
      });
    }
    const items: { id: string }[] = [];
    for (const [i, key] of inspectionItems.entries()) {
      let item = await prisma.inspectionTemplateItem.findFirst({ where: { templateId: template.id, key } });
      if (!item) {
        item = await prisma.inspectionTemplateItem.create({
          data: { templateId: template.id, key, label: key.replace(/_/g, " "), type: "PASS_FAIL", required: true, sortOrder: i },
        });
      }
      items.push({ id: item.id });
    }
    templateByCategory.set(categoryId, { id: template.id, items });
  }

  // ---------- Warranty policy ----------
  let warrantyPolicy = await prisma.warrantyPolicy.findFirst({ where: { name: "Standard 30-day" } });
  if (!warrantyPolicy) {
    warrantyPolicy = await prisma.warrantyPolicy.create({ data: { name: "Standard 30-day", description: "Standard 30-day warranty covering hardware defects." } });
  }
  const warrantyVersion = await prisma.warrantyPolicyVersion.upsert({
    where: { policyId_version: { policyId: warrantyPolicy.id, version: 1 } },
    update: {},
    create: { policyId: warrantyPolicy.id, version: 1, durationDays: 30, coverage: { hardware: true }, exclusions: { accidentalDamage: true } },
  });

  // ---------- Units (inspected + QC approved, then AVAILABLE) ----------
  const likeNewId = conditionByCode.get("like-new") as string;
  async function seedUnit(internalCode: string, variantId: string, receivedCost: bigint, categoryId: string): Promise<string> {
    let unit = await prisma.inventoryUnit.findUnique({ where: { internalCode } });
    if (!unit) {
      unit = await prisma.inventoryUnit.create({
        data: { variantId, internalCode, conditionId: likeNewId, warehouseId: warehouse.id, status: "QC_APPROVED", receivedCost, currency: "BDT" },
      });
    }
    const template = templateByCategory.get(categoryId);
    if (template) {
      let inspection = await prisma.deviceInspection.findFirst({ where: { unitId: unit.id, templateId: template.id } });
      if (!inspection) {
        inspection = await prisma.deviceInspection.create({
          data: { unitId: unit.id, templateId: template.id, templateVersion: 1, technicianId: owner.id, status: "APPROVED", grade: "like-new", startedAt: new Date(), completedAt: new Date() },
        });
        // Hoist the id: TS cannot narrow a `let` captured inside the .map closure below.
        const inspectionId = inspection.id;
        await prisma.inspectionResult.createMany({
          data: template.items.map((item) => ({ inspectionId, itemId: item.id, value: "PASS", outcome: "PASS" })),
        });
      }
      const approval = await prisma.qCApproval.findFirst({ where: { inspectionId: inspection.id, approverId: owner.id } });
      if (!approval) {
        await prisma.qCApproval.create({ data: { inspectionId: inspection.id, approverId: owner.id, decision: "APPROVED", grade: "like-new" } });
      }
    }
    if (unit.status !== "AVAILABLE") {
      await prisma.inventoryUnit.update({ where: { id: unit.id }, data: { status: "AVAILABLE" } });
    }
    return unit.id;
  }
  const laptopUnitId = await seedUnit("UNIT-DL5420-001", laptopVariant.id, 6500000n, laptopsId);
  const phoneUnitId = await seedUnit("UNIT-SMA54-001", phoneVariant.id, 2400000n, smartphonesId);
  // No inspection template is seeded for monitors, so this unit is created
  // QC_APPROVED by seedUnit and flipped AVAILABLE with no inspection rows.
  const monitorUnitId = await seedUnit("UNIT-LG27GP850-001", monitorVariant.id, 3200000n, monitorsId);

  // ---------- Cable batch ----------
  const newConditionId = conditionByCode.get("new") as string;
  let cableBatch = await prisma.stockBatch.findUnique({ where: { variantId_batchCode: { variantId: cableVariant.id, batchCode: "BATCH-CBL-001" } } });
  if (!cableBatch) {
    cableBatch = await prisma.stockBatch.create({
      data: { variantId: cableVariant.id, conditionId: newConditionId, batchCode: "BATCH-CBL-001", unitCost: 15000n, currency: "BDT" },
    });
  }
  const existingBalance = await prisma.inventoryBalance.findFirst({ where: { batchId: cableBatch.id, warehouseId: warehouse.id } });
  if (!existingBalance) {
    await prisma.inventoryBalance.create({ data: { batchId: cableBatch.id, warehouseId: warehouse.id, onHand: 50, reserved: 0, allocated: 0, unavailable: 0 } });
  } else if (existingBalance.onHand !== 50 || existingBalance.reserved !== 0 || existingBalance.allocated !== 0 || existingBalance.unavailable !== 0) {
    // Re-seed must fully reset the balance: previous runs left `reserved` at 47
    // (orders/reservations that never released), so only 3 units were available
    // and the coupon test failed on re-runs (fixed 2026-11-28, manual crawl).
    await prisma.inventoryBalance.update({ where: { id: existingBalance.id }, data: { onHand: 50, reserved: 0, allocated: 0, unavailable: 0 } });
  }

  // ---------- Listings ----------
  await prisma.productListing.upsert({
    where: { slug: "dell-latitude-5420-like-new-001" },
    update: { priceMinor: 8500000n, status: "PUBLISHED" },
    create: { variantId: laptopVariant.id, unitId: laptopUnitId, conditionId: likeNewId, slug: "dell-latitude-5420-like-new-001", title: "Dell Latitude 5420 — Like New", description: "Like-new Dell Latitude 5420, fully inspected and QC approved.", status: "PUBLISHED", priceMinor: 8500000n, currency: "BDT", warrantyPolicyVersionId: warrantyVersion.id, publishAt: new Date() },
  });
  await prisma.productListing.upsert({
    where: { slug: "samsung-galaxy-a54-like-new-001" },
    update: { priceMinor: 3200000n, status: "PUBLISHED" },
    create: { variantId: phoneVariant.id, unitId: phoneUnitId, conditionId: likeNewId, slug: "samsung-galaxy-a54-like-new-001", title: "Samsung Galaxy A54 — Like New", description: "Like-new Samsung Galaxy A54, fully inspected and QC approved.", status: "PUBLISHED", priceMinor: 3200000n, currency: "BDT", warrantyPolicyVersionId: warrantyVersion.id, publishAt: new Date() },
  });
  await prisma.productListing.upsert({
    where: { slug: "usb-c-cable-1m" },
    update: { priceMinor: 45000n, status: "PUBLISHED" },
    create: { variantId: cableVariant.id, conditionId: newConditionId, slug: "usb-c-cable-1m", title: "USB-C Cable — 1m", description: "Durable USB-C charging and data cable, 1 metre.", status: "PUBLISHED", priceMinor: 45000n, currency: "BDT", publishAt: new Date() },
  });
  await prisma.productListing.upsert({
    where: { slug: "lg-ultragear-27gp850-like-new-001" },
    update: { priceMinor: 4200000n, status: "PUBLISHED" },
    create: { variantId: monitorVariant.id, unitId: monitorUnitId, conditionId: likeNewId, slug: "lg-ultragear-27gp850-like-new-001", title: "LG UltraGear 27GP850 — Like New", description: "Like-new LG UltraGear 27GP850 27in QHD 165Hz gaming monitor, fully inspected and QC approved.", status: "PUBLISHED", priceMinor: 4200000n, currency: "BDT", warrantyPolicyVersionId: warrantyVersion.id, publishAt: new Date() },
  });

  // ---------- Promotion + coupon ----------
  const promotion = await prisma.promotion.upsert({
    where: { code: "WELCOME10" },
    update: { status: "ACTIVE" },
    create: { code: "WELCOME10", title: "Welcome 10% off", description: "10% off your first order.", status: "ACTIVE", discountType: "PERCENT", discountValue: 10n, minSpendMinor: 500000n, maxDiscountMinor: 500000n },
  });
  await prisma.coupon.upsert({
    where: { code: "WELCOME10" },
    // First-order coupon: one redemption per customer (perCustomerLimit 1).
    // Set on update too, so re-seeding a DB created before this field existed
    // still applies the cap.
    update: { status: "ACTIVE", perCustomerLimit: 1 },
    create: { code: "WELCOME10", promotionId: promotion.id, status: "ACTIVE", discountType: "PERCENT", discountValue: 10n, minSpendMinor: 500000n, maxDiscountMinor: 500000n, perCustomerLimit: 1 },
  });

  // ---------- CMS pages (PUBLISHED, one revision each) ----------
  const cmsPages: { slug: string; title: string; body: string }[] = [
    { slug: "about", title: "About SecondBoot", body: "<h1>About SecondBoot</h1><p>SecondBoot sells quality-checked pre-owned devices in Bangladesh.</p>" },
    // Slugs must match the public route slugs (/shipping-policy etc.) — the
    // content page template fetches /content/pages/<route slug>.
    { slug: "shipping-policy", title: "Shipping Policy", body: "<h1>Shipping Policy</h1><p>We deliver across Bangladesh. Dhaka delivery is ৳60 and free above ৳5,000.</p>" },
    { slug: "return-policy", title: "Return Policy", body: "<h1>Return Policy</h1><p>Returns are accepted within the warranty window for eligible items.</p>" },
    { slug: "warranty-policy", title: "Warranty Policy", body: "<h1>Warranty Policy</h1><p>Every device ships with our standard 30-day warranty.</p>" },
    { slug: "privacy-policy", title: "Privacy Policy", body: "<h1>Privacy Policy</h1><p>We only use your data to fulfil your orders and support requests.</p>" },
    { slug: "terms", title: "Terms of Service", body: "<h1>Terms of Service</h1><p>By ordering from SecondBoot you agree to these terms.</p>" },
    { slug: "accessibility", title: "Accessibility", body: "<h1>Accessibility</h1><p>We aim to make SecondBoot usable for everyone. If you hit a barrier, contact us and we will help you complete your order.</p>" },
    { slug: "condition-guide", title: "Condition Guide", body: "<h1>Condition Guide</h1><p>Every listing states its condition: New, Open-box, Like-new, Refurbished, Used (Grade A/B/C) or Parts-only. The grade is set by our inspection, not the seller.</p>" },
    { slug: "inspection-guide", title: "Inspection Guide", body: "<h1>Inspection Guide</h1><p>Every device passes a multi-point inspection — battery health, screen, ports, cameras and warranty status — before it is listed.</p>" },
  ];
  for (const p of cmsPages) {
    let page = await prisma.cMSPage.findUnique({ where: { slug: p.slug } });
    if (!page) {
      page = await prisma.cMSPage.create({
        data: { slug: p.slug, title: p.title, status: "PUBLISHED", revisions: { create: { bodyHtml: p.body, version: 1, createdById: owner.id } } },
      });
    } else {
      if (page.status !== "PUBLISHED") await prisma.cMSPage.update({ where: { id: page.id }, data: { status: "PUBLISHED" } });
      const revision = await prisma.cMSRevision.findFirst({ where: { pageId: page.id } });
      if (!revision) {
        await prisma.cMSRevision.create({ data: { pageId: page.id, bodyHtml: p.body, version: 1, createdById: owner.id } });
      }
    }
  }

  // ---------- Shipping zone + rate ----------
  const zone = await prisma.shippingZone.upsert({
    where: { name: "Dhaka" },
    update: {},
    create: { name: "Dhaka", divisions: ["Dhaka"] },
  });
  const existingRate = await prisma.shippingRate.findFirst({ where: { zoneId: zone.id, active: true } });
  if (!existingRate) {
    await prisma.shippingRate.create({ data: { zoneId: zone.id, version: 1, minOrderMinor: 0n, priceMinor: 6000n, freeAboveMinor: 500000n, active: true } });
  }

  // ---------- Ledger accounts ----------
  for (const a of STANDARD_ACCOUNTS) {
    await prisma.ledgerAccount.upsert({ where: { code: a.code }, update: {}, create: a });
  }

  // ---------- App settings & feature flag ----------
  const settings: [string, Prisma.InputJsonValue][] = [
    ["tax_rate_percent", 0],
    ["shipping_flat_paisa", 6000],
    ["store_name", "SecondBoot"],
    ["cod_enabled", true],
  ];
  for (const [key, value] of settings) {
    await prisma.appSetting.upsert({ where: { key }, update: {}, create: { key, value } });
  }
  await prisma.featureFlag.upsert({
    where: { key: "checkout_cod" },
    update: {},
    create: { key: "checkout_cod", enabled: true, description: "Cash on delivery at checkout" },
  });

  // ---------- Summary ----------
  const counts = {
    users: await prisma.user.count(),
    roles: await prisma.role.count(),
    permissions: await prisma.permission.count(),
    warehouses: await prisma.warehouse.count(),
    categories: await prisma.category.count(),
    brands: await prisma.brand.count(),
    conditions: await prisma.conditionDefinition.count(),
    attributes: await prisma.attributeDefinition.count(),
    models: await prisma.productModel.count(),
    variants: await prisma.productVariant.count(),
    units: await prisma.inventoryUnit.count(),
    batches: await prisma.stockBatch.count(),
    listings: await prisma.productListing.count(),
    promotions: await prisma.promotion.count(),
    coupons: await prisma.coupon.count(),
    cmsPages: await prisma.cMSPage.count(),
    shippingZones: await prisma.shippingZone.count(),
    ledgerAccounts: await prisma.ledgerAccount.count(),
    appSettings: await prisma.appSetting.count(),
    featureFlags: await prisma.featureFlag.count(),
  };
  console.log("Seed complete:", JSON.stringify(counts));
}

main()
  .catch((err: unknown) => {
    console.error("Seed failed:", err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
