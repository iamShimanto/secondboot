// Module router registry — static imports so the app mounts identically under
// tsx (dev), compiled dist (prod), and vitest (the old dynamic require() could
// not resolve extensionless .ts files under Vitest and silently skipped every
// router, leaving all /api/v1 routes 404 in tests).
import type { Application, Router } from "express";
import { adminRouter } from "./modules/admin/routes";
import { afterSalesRouter } from "./modules/after-sales/routes";
import { authRouter } from "./modules/auth/routes";
import { cartRouter } from "./modules/cart/routes";
import { catalogRouter } from "./modules/catalog/routes";
import { checkoutRouter } from "./modules/checkout/routes";
import { cmsRouter } from "./modules/cms/routes";
import { crmRouter } from "./modules/crm/routes";
import { filesRouter } from "./modules/files/routes";
import { financeRouter } from "./modules/finance/routes";
import { fulfillmentRouter } from "./modules/fulfillment/routes";
import { inventoryRouter } from "./modules/inventory/routes";
import { ordersRouter } from "./modules/orders/routes";
import { paymentsRouter } from "./modules/payments/routes";
import { pricingRouter } from "./modules/pricing/routes";
import { procurementRouter } from "./modules/procurement/routes";
import { qualityRouter } from "./modules/quality/routes";

interface Mounted {
  path: string;
  router: Router;
}

// Auth + files routers carry relative paths (mounted on a prefix); every other
// router carries its full path under /api/v1.
const MODULE_ROUTES: Mounted[] = [
  { path: "/api/v1/auth", router: authRouter },
  { path: "/api/v1/files", router: filesRouter },
  { path: "/api/v1", router: catalogRouter },
  { path: "/api/v1", router: cartRouter },
  { path: "/api/v1", router: checkoutRouter },
  { path: "/api/v1", router: inventoryRouter },
  { path: "/api/v1", router: procurementRouter },
  { path: "/api/v1", router: qualityRouter },
  { path: "/api/v1", router: pricingRouter },
  { path: "/api/v1", router: ordersRouter },
  { path: "/api/v1", router: paymentsRouter },
  { path: "/api/v1", router: fulfillmentRouter },
  { path: "/api/v1", router: afterSalesRouter },
  { path: "/api/v1", router: financeRouter },
  { path: "/api/v1", router: crmRouter },
  { path: "/api/v1", router: cmsRouter },
  { path: "/api/v1", router: adminRouter },
];

export function mountRouters(app: Application): { mounted: string[]; skipped: string[] } {
  const mounted: string[] = [];
  for (const entry of MODULE_ROUTES) {
    app.use(entry.path, entry.router);
    mounted.push(entry.path);
  }
  return { mounted, skipped: [] };
}
