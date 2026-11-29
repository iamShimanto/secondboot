// SecondBoot seed — idempotent upserts, fictional data ONLY.
// Standalone script: uses PrismaClient from @prisma/client directly (not src/lib).
// Prisma 7 requires a driver adapter, so the pool/adapter are built inline here.
// Run: npm run db:seed  (DATABASE_URL from env or backend/.env)
// SEED_MODE=minimal seeds ONLY owner + CMS pages + operational config
// (shipping/ledger/settings) — no demo catalogue, listings, orders or
// customers. Use it for production. Default (unset) seeds the full local
// demo dataset.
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
  async function seedCmsPages(ownerId: string): Promise<void> {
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
          data: { slug: p.slug, title: p.title, status: "PUBLISHED", revisions: { create: { bodyHtml: p.body, version: 1, createdById: ownerId } } },
        });
      } else {
        if (page.status !== "PUBLISHED") await prisma.cMSPage.update({ where: { id: page.id }, data: { status: "PUBLISHED" } });
        const revision = await prisma.cMSRevision.findFirst({ where: { pageId: page.id } });
        if (!revision) {
          await prisma.cMSRevision.create({ data: { pageId: page.id, bodyHtml: p.body, version: 1, createdById: ownerId } });
        }
      }
    }

  }

  async function seedShipping(): Promise<void> {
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

  }

  async function seedLedgerAccounts(): Promise<void> {
    // ---------- Ledger accounts ----------
    for (const a of STANDARD_ACCOUNTS) {
      await prisma.ledgerAccount.upsert({ where: { code: a.code }, update: {}, create: a });
    }

  }

  async function seedAppSettings(): Promise<void> {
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

  }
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

  // ---------- Minimal production seed (SEED_MODE=minimal) ----------
  // Seeds ONLY the owner account, CMS pages and the operational config a
  // fresh shop needs (shipping, ledger, settings). No demo catalogue,
  // listings, orders, customers or fixtures — those stay local-only.
  if (process.env.SEED_MODE === "minimal") {
    await seedCmsPages(owner.id);
    await seedShipping();
    await seedLedgerAccounts();
    await seedAppSettings();
    const minimalCounts = {
      users: await prisma.user.count(),
      roles: await prisma.role.count(),
      permissions: await prisma.permission.count(),
      cmsPages: await prisma.cMSPage.count(),
      shippingZones: await prisma.shippingZone.count(),
      ledgerAccounts: await prisma.ledgerAccount.count(),
      appSettings: await prisma.appSetting.count(),
      featureFlags: await prisma.featureFlag.count(),
    };
    console.log("Seed complete (minimal):", JSON.stringify(minimalCounts));
    return;
  }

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

  await seedCmsPages(owner.id);
  await seedShipping();
  await seedLedgerAccounts();
  await seedAppSettings();
  // ---------- Bug H fixtures (2026-11-28) ----------
  // Minimal REAL fictional records so the 54 "unresolvable-id" routes from
  // docs/MANUAL_TEST.md have ids to resolve. Everything is guarded by
  // findFirst/findUnique so re-seeding is a no-op. Only models that exist
  // are seeded — see the Bug H report for the models that do not exist
  // (grading rules, barcodes, activity/alerts, tasks, admin search, ...).
  const seedBuyerHash = await argon2.hash("Customer123!Seed", { type: argon2.argon2id });
  const seedBuyer = await prisma.user.upsert({
    where: { emailNormalized: "seed-buyer@secondboot.test" },
    update: {},
    create: { email: "seed-buyer@secondboot.test", emailNormalized: "seed-buyer@secondboot.test", passwordHash: seedBuyerHash, status: "ACTIVE" },
  });
  await prisma.customerProfile.upsert({
    where: { userId: seedBuyer.id },
    update: {},
    create: { userId: seedBuyer.id, fullName: "Seed Buyer" },
  });
  // Seed address (for /account/addresses/:id/edit) + banner (for /admin/cms/banners/:id).
  let seedAddressRow = await prisma.address.findFirst({ where: { userId: seedBuyer.id, recipient: "Seed Buyer" } });
  if (!seedAddressRow) {
    seedAddressRow = await prisma.address.create({
      data: { userId: seedBuyer.id, type: "HOME", recipient: "Seed Buyer", phone: "01700000001", division: "Dhaka", district: "Dhaka", area: "Uttara", lines: "House 1, Road 1, Uttara", postalCode: "1230", isDefault: true },
    });
  }
  let seedBanner = await prisma.banner.findFirst({ where: { title: "Seed Banner — Winter Sale" } });
  if (!seedBanner) {
    seedBanner = await prisma.banner.create({
      data: { title: "Seed Banner — Winter Sale", linkUrl: "/deals", position: "HOME_HERO", status: "PUBLISHED" },
    });
  }

  let seedSupplier = await prisma.supplier.findFirst({ where: { name: "Seed Supplier Ltd" } });
  if (!seedSupplier) {
    seedSupplier = await prisma.supplier.create({ data: { name: "Seed Supplier Ltd", contactName: "Seed Contact", email: "supplier@seed.test", phone: "01700000000" } });
  }

  // Integration configs (read-only status rows for /admin/integrations/*).
  for (const provider of ["sslcommerz", "courier", "email", "sms"]) {
    await prisma.integrationConfig.upsert({
      where: { provider },
      update: {},
      create: { provider, status: "DISABLED", secretReference: provider === "sslcommerz" ? "env:SSLCOMMERZ_STORE_ID" : null, config: {} },
    });
  }

  // Attribute group (for /admin/attribute-groups/:id).
  let seedGroup = await prisma.attributeGroup.findFirst({ where: { name: "General" } });
  if (!seedGroup) seedGroup = await prisma.attributeGroup.create({ data: { name: "General", sortOrder: 0 } });
  const cpuAttrId = attributeByKey.get("cpu");
  if (cpuAttrId) {
    await prisma.attributeDefinition.updateMany({ where: { id: cpuAttrId, groupId: null }, data: { groupId: seedGroup.id } });
  }

  // Bundle (for /bundles/[slug] + /admin/bundles/:id).
  const seedBundle = await prisma.bundle.upsert({
    where: { slug: "laptop-starter-bundle" },
    update: { status: "PUBLISHED" },
    create: { name: "Laptop Starter Bundle", slug: "laptop-starter-bundle", description: "Seed fixture bundle: laptop + USB-C cable.", status: "PUBLISHED" },
  });
  for (const variantId of [laptopVariant.id, cableVariant.id]) {
    await prisma.bundleItem.upsert({
      where: { bundleId_variantId: { bundleId: seedBundle.id, variantId } },
      update: {},
      create: { bundleId: seedBundle.id, variantId, quantity: 1 },
    });
  }

  // Guide (BlogPost, category "guides") + help article (FAQ).
  const guidesCategory = await prisma.blogCategory.upsert({
    where: { slug: "guides" },
    update: {},
    create: { slug: "guides", name: "Guides" },
  });
  await prisma.blogPost.upsert({
    where: { slug: "how-to-check-a-used-laptop" },
    update: { status: "PUBLISHED" },
    create: { categoryId: guidesCategory.id, slug: "how-to-check-a-used-laptop", title: "How to check a used laptop", bodyHtml: "<h1>How to check a used laptop</h1><p>Seed fixture guide: check the screen, battery health, ports and warranty before you buy.</p>", status: "PUBLISHED", publishedAt: new Date() },
  });
  const seedFaq = await prisma.fAQ.findFirst({ where: { question: "How do I track my order?" } });
  if (!seedFaq) {
    await prisma.fAQ.create({ data: { question: "How do I track my order?", answer: "Enter your order number and tracking token on the Track order page.", category: "orders", status: "PUBLISHED" } });
  }
  await prisma.policyVersion.upsert({
    where: { type_version: { type: "RETURN", version: 1 } },
    update: {},
    create: { type: "RETURN", version: 1, bodyHtml: "<h1>Return Policy v1</h1><p>Seed fixture policy version.</p>" },
  });

  // Scheduled listing (publishAt in the future) for /admin/listings/scheduled.
  await prisma.productListing.upsert({
    where: { slug: "usb-c-cable-1m-future" },
    update: { publishAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000) },
    create: { variantId: cableVariant.id, conditionId: newConditionId, slug: "usb-c-cable-1m-future", title: "USB-C Cable — 1m (scheduled)", description: "Seed fixture: scheduled listing.", status: "DRAFT", priceMinor: 45000n, currency: "BDT", publishAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000) },
  });

  // Second warehouse (transfer destination).
  const warehouse2 = await prisma.warehouse.upsert({
    where: { code: "WH-CTG-01" },
    update: {},
    create: { code: "WH-CTG-01", name: "Chattogram Warehouse", address: "Chattogram, Bangladesh", status: "ACTIVE" },
  });

  // ---------- Fixture orders ----------
  // Order A (PLACED, seed buyer): invoice, shipment + pick/pack/courier/
  // exception/COD collection, return, warranty entitlement + claim,
  // service job + pickup + replacement, refund, credit note, COD settlement.
  // Order B (CANCELLED): cancellation request.
  const laptopListing = await prisma.productListing.findUnique({ where: { slug: "dell-latitude-5420-like-new-001" } });
  const seedAddress = { recipient: "Seed Buyer", phone: "01700000001", division: "Dhaka", district: "Dhaka", lines: "House 1, Road 1, Uttara" };
  const seedContact = { name: "Seed Buyer", email: "seed-buyer@secondboot.test", phone: "01700000001" };
  let orderA = await prisma.order.findUnique({ where: { number: "SB-20261128-900001" } });
  if (!orderA && laptopListing) {
    orderA = await prisma.order.create({
      data: {
        number: "SB-20261128-900001",
        customerId: seedBuyer.id,
        status: "PLACED",
        paymentStatus: "UNPAID",
        paymentMethod: "COD",
        currency: "BDT",
        subtotalMinor: 8500000n,
        discountMinor: 0n,
        shippingMinor: 6000n,
        taxMinor: 0n,
        totalMinor: 8506000n,
        addressSnapshot: seedAddress as Prisma.InputJsonValue,
        contactSnapshot: seedContact as Prisma.InputJsonValue,
        termsVersion: "terms-v1",
        items: {
          create: {
            listingId: laptopListing.id,
            unitId: laptopUnitId,
            variantId: laptopVariant.id,
            quantity: 1,
            unitPriceMinor: 8500000n,
            discountMinor: 0n,
            taxMinor: 0n,
            lineTotalMinor: 8500000n,
            productSnapshot: { title: laptopListing.title, slug: laptopListing.slug, variantSku: laptopVariant.sku } as Prisma.InputJsonValue,
          },
        },
        statusHistory: { create: { fromStatus: null, toStatus: "PLACED", note: "Seed fixture order" } },
      },
    });
    await prisma.payment.create({ data: { orderId: orderA.id, method: "COD", status: "UNPAID", amountMinor: 8506000n, currency: "BDT" } });
    const invoiceA = await prisma.invoice.create({
      data: {
        orderId: orderA.id, number: "INV-20261128-900001", status: "DRAFT",
        subtotalMinor: 8500000n, taxMinor: 0n, totalMinor: 8506000n, currency: "BDT",
        lines: { create: { description: laptopListing.title, quantity: 1, unitPriceMinor: 8500000n, lineTotalMinor: 8500000n } },
      },
    });
    await prisma.creditNote.create({ data: { invoiceId: invoiceA.id, number: "CN-20261128-900001", amountMinor: 450000n, reason: "Seed fixture: goodwill credit" } });
    const orderItemA = await prisma.orderItem.findFirst({ where: { orderId: orderA.id } });
    const paymentA = await prisma.payment.findFirst({ where: { orderId: orderA.id } });
    if (orderItemA && paymentA) {
      await prisma.refund.create({
        data: {
          paymentId: paymentA.id, status: "PENDING_APPROVAL", amountMinor: 450000n, reason: "Seed fixture: partial refund",
          allocations: { create: { orderItemId: orderItemA.id, quantity: 1, amountMinor: 450000n } },
        },
      });
      const shipmentA = await prisma.shipment.create({
        data: {
          orderId: orderA.id, warehouseId: warehouse.id, provider: "manual", status: "PENDING", trackingRef: "TRK-SEED-001",
          items: { create: { orderItemId: orderItemA.id, quantity: 1 } },
        },
      });
      const pickList = await prisma.pickList.create({ data: { shipmentId: shipmentA.id, status: "PENDING" } });
      await prisma.pickLine.create({ data: { pickListId: pickList.id, orderItemId: orderItemA.id, quantity: 1, picked: false } });
      await prisma.packingRecord.create({ data: { shipmentId: shipmentA.id, packedById: owner.id, weightGrams: 2200, dimensions: "40x30x8cm" } });
      await prisma.courierEvent.create({ data: { shipmentId: shipmentA.id, provider: "manual", eventKey: "seed-courier-001", status: "BOOKED", payload: { note: "Seed fixture courier event" } } });
      await prisma.deliveryException.create({ data: { shipmentId: shipmentA.id, reason: "Seed fixture: recipient unreachable on first attempt" } });
      const codCollection = await prisma.cODCollection.create({ data: { shipmentId: shipmentA.id, orderId: orderA.id, amountMinor: 8506000n, status: "EXPECTED" } });
      const settlement = await prisma.cODSettlement.create({ data: { status: "EXPECTED", periodStart: new Date(), periodEnd: new Date(), totalMinor: 8506000n } });
      await prisma.cODSettlementLine.create({ data: { settlementId: settlement.id, collectionId: codCollection.id, amountMinor: 8506000n } });
      await prisma.cODCollection.update({ where: { id: codCollection.id }, data: { settlementId: settlement.id } });
      const returnA = await prisma.returnRequest.create({
        data: {
          orderId: orderA.id, status: "REQUESTED", reason: "Seed fixture: changed mind",
          items: { create: { orderItemId: orderItemA.id, quantity: 1, requestedResolution: "REFUND" } },
        },
      });
      void returnA;
      const entitlement = await prisma.warrantyEntitlement.create({
        data: {
          orderItemId: orderItemA.id, policyVersionId: warrantyVersion.id,
          startAt: new Date(), endAt: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
          snapshot: { policy: "Standard 30-day" } as Prisma.InputJsonValue,
        },
      });
      const claim = await prisma.warrantyClaim.create({
        data: {
          entitlementId: entitlement.id, status: "OPEN", issue: "Seed fixture: screen flicker",
          items: { create: { description: "Screen flickers intermittently" } },
        },
      });
      const serviceJob = await prisma.serviceJob.create({ data: { claimId: claim.id, status: "OPEN", diagnosis: "Seed fixture: suspected loose display cable" } });
      await prisma.pickupRequest.create({ data: { serviceJobId: serviceJob.id, addressSnapshot: seedAddress as Prisma.InputJsonValue, status: "REQUESTED" } });
      await prisma.replacementAllocation.create({ data: { serviceJobId: serviceJob.id, unitId: monitorUnitId, quantity: 1 } });
    }
  }
  let orderB = await prisma.order.findUnique({ where: { number: "SB-20261128-900002" } });
  if (!orderB && laptopListing) {
    orderB = await prisma.order.create({
      data: {
        number: "SB-20261128-900002",
        customerId: seedBuyer.id,
        status: "CANCELLED",
        paymentStatus: "CANCELLED",
        paymentMethod: "COD",
        currency: "BDT",
        subtotalMinor: 45000n,
        discountMinor: 0n,
        shippingMinor: 6000n,
        taxMinor: 0n,
        totalMinor: 51000n,
        addressSnapshot: seedAddress as Prisma.InputJsonValue,
        contactSnapshot: seedContact as Prisma.InputJsonValue,
        termsVersion: "terms-v1",
        statusHistory: { create: { fromStatus: "PLACED", toStatus: "CANCELLED", note: "Seed fixture cancellation" } },
      },
    });
    await prisma.cancellationRequest.create({ data: { orderId: orderB.id, reason: "Seed fixture: customer changed mind", status: "REQUESTED" } });
  }

  // Repair job on the laptop unit (for /admin/repairs/:id).
  const existingRepair = await prisma.repairJob.findFirst({ where: { unitId: laptopUnitId, diagnosis: "Seed fixture: screen flicker" } });
  if (!existingRepair) {
    await prisma.repairJob.create({ data: { unitId: laptopUnitId, status: "OPEN", diagnosis: "Seed fixture: screen flicker" } });
  }

  // Support ticket from the seed buyer (for /admin/tickets/:id).
  const existingTicket = await prisma.ticket.findFirst({ where: { customerId: seedBuyer.id, subject: "Seed fixture: delivery question" } });
  if (!existingTicket) {
    await prisma.ticket.create({ data: { customerId: seedBuyer.id, subject: "Seed fixture: delivery question", status: "OPEN", priority: "MEDIUM" } });
  }

  // Inventory ops: adjustment, count, transfer (for their detail routes).
  const existingAdjustment = await prisma.stockAdjustment.findFirst({ where: { batchId: cableBatch.id, reason: "Seed fixture: damaged cable" } });
  if (!existingAdjustment) {
    await prisma.stockAdjustment.create({ data: { batchId: cableBatch.id, warehouseId: warehouse.id, quantityDelta: -1, reason: "Seed fixture: damaged cable", status: "REQUESTED", requestedById: owner.id } });
  }
  let seedCount = await prisma.stockCount.findFirst({ where: { warehouseId: warehouse.id, status: "DRAFT" } });
  if (!seedCount) {
    seedCount = await prisma.stockCount.create({ data: { warehouseId: warehouse.id, status: "DRAFT", createdById: owner.id } });
    await prisma.stockCountLine.create({ data: { countId: seedCount.id, batchId: cableBatch.id, systemQty: 50, countedQty: 49 } });
  }
  let seedTransfer = await prisma.transfer.findFirst({ where: { sourceWarehouseId: warehouse.id, destinationWarehouseId: warehouse2.id } });
  if (!seedTransfer) {
    seedTransfer = await prisma.transfer.create({ data: { sourceWarehouseId: warehouse.id, destinationWarehouseId: warehouse2.id, status: "DRAFT" } });
    await prisma.transferLine.create({ data: { transferId: seedTransfer.id, batchId: cableBatch.id, quantity: 5 } });
  }

  // Part + stock + movement (for /admin/parts/:id flows).
  let seedPart = await prisma.part.findUnique({ where: { sku: "PART-SCR-14IN" } });
  if (!seedPart) {
    seedPart = await prisma.part.create({ data: { sku: "PART-SCR-14IN", name: "14in Laptop Screen", unitCost: 1200000n } });
  }
  await prisma.partStock.upsert({
    where: { partId_warehouseId: { partId: seedPart.id, warehouseId: warehouse.id } },
    update: {},
    create: { partId: seedPart.id, warehouseId: warehouse.id, onHand: 3 },
  });
  const existingPartMovement = await prisma.partMovement.findFirst({ where: { partId: seedPart.id, reason: "SEED" } });
  if (!existingPartMovement) {
    await prisma.partMovement.create({ data: { partId: seedPart.id, quantity: 3, reason: "SEED" } });
  }

  // Finance: expense, reconciliation (+discrepancy), export job.
  const existingExpense = await prisma.expense.findFirst({ where: { category: "Courier", description: "Seed fixture: courier fees" } });
  if (!existingExpense) {
    await prisma.expense.create({ data: { category: "Courier", description: "Seed fixture: courier fees", amountMinor: 6000n, currency: "BDT", approvalStatus: "DRAFT" } });
  }
  let seedRecon = await prisma.paymentReconciliation.findFirst({ where: { provider: "sslcommerz", status: "PENDING" } });
  if (!seedRecon) {
    seedRecon = await prisma.paymentReconciliation.create({
      data: {
        provider: "sslcommerz", periodStart: new Date(Date.now() - 7 * 24 * 60 * 60 * 1000), periodEnd: new Date(),
        providerTotalMinor: 8506000n, systemTotalMinor: 8506000n, status: "PENDING",
      },
    });
    await prisma.reconciliationDiscrepancy.create({ data: { reconciliationId: seedRecon.id, reference: "SEED-REF-001", providerAmountMinor: 1000n, systemAmountMinor: null, note: "Seed fixture discrepancy" } });
  }
  const existingExport = await prisma.exportJob.findFirst({ where: { type: "orders", status: "COMPLETED", requestedById: owner.id } });
  if (!existingExport) {
    await prisma.exportJob.create({ data: { type: "orders", status: "COMPLETED", requestedById: owner.id } });
  }

  // Integration event + job execution (for /admin/integrations/events + /jobs).
  await prisma.providerEvent.upsert({
    where: { eventKey: "seed-sslcommerz-evt-001" },
    update: {},
    create: { provider: "sslcommerz", eventKey: "seed-sslcommerz-evt-001", payloadHash: "seed", payload: { note: "Seed fixture provider event" }, status: "VERIFIED", verifiedAt: new Date() },
  });
  const existingJob = await prisma.jobExecution.findFirst({ where: { jobName: "expire-promotions", status: "SUCCESS" } });
  if (!existingJob) {
    await prisma.jobExecution.create({ data: { jobName: "expire-promotions", status: "SUCCESS", detail: { note: "Seed fixture job run" }, finishedAt: new Date() } });
  }

  // Marketing notification (for /admin/marketing/notifications/:id).
  const existingNotification = await prisma.notification.findFirst({ where: { userId: seedBuyer.id, subject: "Seed marketing: Winter Sale" } });
  if (!existingNotification) {
    await prisma.notification.create({ data: { userId: seedBuyer.id, channel: "EMAIL", subject: "Seed marketing: Winter Sale", body: "Seed fixture marketing notification." } });
  }

  // Supplier payment + supplier return (for /admin/supplier-payments/:id + /supplier-returns/:id).
  const existingSupplierPayment = await prisma.supplierPayment.findFirst({ where: { supplierId: seedSupplier.id, reference: "SEED-PAY-001" } });
  if (!existingSupplierPayment) {
    await prisma.supplierPayment.create({ data: { supplierId: seedSupplier.id, amountMinor: 1000000n, currency: "BDT", method: "BANK_TRANSFER", reference: "SEED-PAY-001", paidAt: new Date() } });
  }
  const existingSupplierReturn = await prisma.supplierReturn.findFirst({ where: { supplierId: seedSupplier.id, reason: "Seed fixture: faulty batch" } });
  if (!existingSupplierReturn) {
    await prisma.supplierReturn.create({
      data: {
        supplierId: seedSupplier.id, status: "REQUESTED", reason: "Seed fixture: faulty batch",
        lines: { create: { batchId: cableBatch.id, quantity: 2, amountMinor: 30000n } },
      },
    });
  }

  // Purchase order + goods receipt (for /admin/purchase-orders/:id + receipts).
  const existingPo = await prisma.purchaseOrder.findUnique({ where: { number: "PO-SEED-001" } });
  if (!existingPo) {
    const po = await prisma.purchaseOrder.create({
      data: {
        number: "PO-SEED-001", supplierId: seedSupplier.id, warehouseId: warehouse.id,
        status: "APPROVED", currency: "BDT", subtotalMinor: 150000n, totalMinor: 150000n,
        lines: { create: { variantId: cableVariant.id, orderedQty: 10, unitCost: 15000n } },
      },
      include: { lines: true },
    });
    await prisma.goodsReceipt.create({
      data: {
        poId: po.id, warehouseId: warehouse.id, status: "RECEIVED", receivedById: owner.id,
        lines: { create: { poLineId: po.lines[0].id, acceptedQty: 10, rejectedQty: 0, batchCode: "BATCH-CBL-001" } },
      },
    });
  }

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
