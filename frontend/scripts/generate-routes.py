#!/usr/bin/env python3
"""Generate page.tsx for every §15 route template not yet hand-written.

Reads the spec manifest, classifies each route, and emits a real route file
using the shared templates (PublicList/PublicDetail/ContentPage/AccountPage/
AdminListPage/AdminDetailPage/AdminFormPage, CatalogPage, account sections).
Every generated page is a server component wrapping the client template in
<Suspense> (required: templates use useSearchParams).
"""
import json
import re
import sys
from pathlib import Path
from string import Template

ROOT = Path(__file__).resolve().parents[1]
APP = ROOT / "src" / "app"
SPEC = Path("/home/hatch/workspace/user/files/SecondBoot_Ultimate_Greenfield_Master_Prompt.md")

text = SPEC.read_text()
sec15 = text.split("## 15. Route manifest")[1].split("## 16.")[0]
routes = sorted(set(re.findall(r"^- `(/[^`]+)`", sec15, flags=re.M)))
print(f"routes in manifest: {len(routes)}")

# ---------------- helpers ----------------
def route_to_path(route: str) -> Path:
    parts = [p for p in route.strip("/").split("/") if p]
    if not parts:
        return APP / "page.tsx"
    return APP.joinpath(*parts) / "page.tsx"

def title_of(route: str) -> str:
    segs = [s for s in route.strip("/").split("/") if s and not s.startswith("[")]
    if not segs:
        return "SecondBoot"
    last = segs[-1].replace("-", " ")
    return last[:1].upper() + last[1:]

def js_str(s: str) -> str:
    return json.dumps(s)

def suspense(inner: str) -> str:
    return (
        '    <Suspense fallback={<div className="container" style={{ paddingTop: 24 }}><LoadingSkeleton rows={5} /></div>}>\n'
        f"      {inner}\n"
        "    </Suspense>"
    )

def page_shell(title: str, inner: str, imports: str, extra: str = "") -> str:
    body = (
        f'import type {{ Metadata }} from "next";\n'
        f'import {{ Suspense }} from "react";\n'
        f'import {{ LoadingSkeleton }} from "@/components/ui";\n'
        f"{imports}\n\n"
        f"export const metadata: Metadata = {{ title: {js_str(title)} }};\n\n"
        f"{extra}"
        f"export default function Page() {{\n"
        f"  return (\n{suspense(inner)}  );\n}}\n"
    )
    return body

def page_shell_async(title: str, inner_fn: str, imports: str, param_type: str) -> str:
    return (
        f'import type {{ Metadata }} from "next";\n'
        f'import {{ Suspense }} from "react";\n'
        f'import {{ LoadingSkeleton }} from "@/components/ui";\n'
        f"{imports}\n\n"
        f"export const metadata: Metadata = {{ title: {js_str(title)} }};\n\n"
        f"export default async function Page({{ params }}: {{ params: Promise<{param_type}> }}) {{\n"
        f"{inner_fn}\n"
        f"  return (\n{suspense('INNER')}\n  );\n}}\n"
    )

# ---------------- admin config ----------------
COLUMNS: dict[str, list[tuple[str, str]]] = {
    "products": [("name", "Model"), ("brand", "Brand"), ("category", "Category"), ("status", "Status"), ("updatedAt", "Updated")],
    "listings": [("name", "Offer"), ("condition", "Condition"), ("priceMinor", "Price"), ("status", "Status"), ("updatedAt", "Updated")],
    "categories": [("title", "Name"), ("parent", "Parent"), ("status", "Status"), ("productCount", "Products"), ("sortOrder", "Order")],
    "brands": [("name", "Name"), ("slug", "Slug"), ("modelCount", "Models"), ("status", "Status")],
    "attributes": [("key", "Key"), ("label", "Label"), ("type", "Type"), ("level", "Level"), ("status", "Status")],
    "attribute-groups": [("name", "Name"), ("key", "Key"), ("sortOrder", "Order")],
    "conditions": [("code", "Code"), ("grade", "Grade"), ("status", "Status")],
    "grading-rules": [("category", "Category"), ("grade", "Grade"), ("status", "Status"), ("createdAt", "Effective")],
    "variants": [("sku", "SKU"), ("model", "Model"), ("trackingMode", "Tracking"), ("status", "Status")],
    "identifiers": [("type", "Type"), ("issuer", "Issuer"), ("maskedValue", "Value"), ("status", "Status")],
    "barcodes": [("sku", "SKU / unit"), ("barcode", "Barcode"), ("labelType", "Label type")],
    "compatibility": [("source", "Source"), ("target", "Target"), ("relation", "Relation"), ("status", "Status")],
    "bundles": [("title", "Bundle"), ("status", "Status"), ("priceMinor", "Price"), ("updatedAt", "Updated")],
    "inventory": [("internalCode", "Unit / batch"), ("sku", "SKU"), ("condition", "Condition"), ("warehouse", "Warehouse"), ("status", "Status")],
    "warehouses": [("code", "Code"), ("name", "Name"), ("status", "Status"), ("onHand", "On-hand")],
    "suppliers": [("name", "Supplier"), ("contact", "Contact"), ("status", "Status"), ("balanceMinor", "Balance")],
    "purchases": [("number", "PO number"), ("supplier", "Supplier"), ("status", "Status"), ("totalMinor", "Total"), ("createdAt", "Date")],
    "receipts": [("number", "Receipt"), ("purchaseOrder", "PO"), ("warehouse", "Warehouse"), ("status", "Status"), ("createdAt", "Date")],
    "supplier-returns": [("number", "Return"), ("supplier", "Supplier"), ("status", "Status"), ("createdAt", "Date")],
    "supplier-payments": [("reference", "Reference"), ("supplier", "Supplier"), ("amountMinor", "Amount"), ("status", "Status"), ("createdAt", "Date")],
    "inspections": [("id", "Inspection"), ("target", "Target"), ("technician", "Technician"), ("status", "Status"), ("createdAt", "Date")],
    "inspection-templates": [("name", "Template"), ("category", "Category"), ("version", "Version"), ("status", "Status")],
    "quality-control": [("target", "Target"), ("inspection", "Inspection"), ("grade", "Grade"), ("status", "Status")],
    "repairs": [("id", "Job"), ("unit", "Unit"), ("technician", "Technician"), ("status", "Status"), ("createdAt", "Date")],
    "parts": [("sku", "Part SKU"), ("name", "Name"), ("warehouse", "Warehouse"), ("onHand", "On-hand"), ("status", "Status")],
    "pricing": [("listing", "Offer"), ("priceMinor", "Current price"), ("status", "Status"), ("updatedAt", "Updated")],
    "promotions": [("name", "Name"), ("status", "Status"), ("createdAt", "Created")],
    "coupons": [("code", "Code"), ("status", "Status"), ("createdAt", "Created")],
    "orders": [("number", "Order"), ("customer", "Customer"), ("totalMinor", "Total"), ("status", "Status"), ("paymentStatus", "Payment"), ("createdAt", "Date")],
    "picking": [("id", "Pick list"), ("order", "Order"), ("warehouse", "Warehouse"), ("status", "Status")],
    "packing": [("id", "Package"), ("order", "Order"), ("status", "Status")],
    "shipments": [("id", "Shipment"), ("order", "Order"), ("provider", "Courier"), ("trackingRef", "Tracking"), ("status", "Status")],
    "delivery-exceptions": [("id", "Exception"), ("shipment", "Shipment"), ("reason", "Reason"), ("status", "Status"), ("createdAt", "Date")],
    "cod": [("shipment", "Shipment"), ("expectedMinor", "Expected"), ("collectedMinor", "Collected"), ("status", "Status")],
    "returns": [("id", "Request"), ("order", "Order"), ("status", "Status"), ("createdAt", "Date")],
    "refunds": [("id", "Refund"), ("payment", "Payment"), ("amountMinor", "Amount"), ("status", "Status")],
    "replacements": [("id", "Replacement"), ("claim", "Claim"), ("status", "Status")],
    "warranty": [("id", "Claim / policy"), ("status", "Status"), ("createdAt", "Date")],
    "service-jobs": [("id", "Job"), ("claim", "Claim"), ("technician", "Technician"), ("status", "Status")],
    "pickups": [("id", "Pickup"), ("claim", "Claim / return"), ("provider", "Provider"), ("status", "Status")],
    "customers": [("name", "Customer"), ("email", "Contact"), ("orderCount", "Orders"), ("status", "Status")],
    "tickets": [("subject", "Subject"), ("customer", "Customer"), ("priority", "Priority"), ("status", "Status"), ("createdAt", "Date")],
    "finance": [("reference", "Reference"), ("amountMinor", "Amount"), ("status", "Status"), ("createdAt", "Date")],
    "reports": [("name", "Report"), ("period", "Period"), ("status", "Status")],
    "cms": [("title", "Title"), ("type", "Type"), ("status", "Status"), ("updatedAt", "Updated")],
    "marketing": [("title", "Title"), ("type", "Type"), ("status", "Status")],
    "staff": [("name", "Staff"), ("email", "Email"), ("role", "Role"), ("status", "Status")],
    "roles": [("name", "Role"), ("status", "Status")],
    "permissions": [("key", "Permission"), ("domain", "Domain"), ("action", "Action")],
    "audit": [("action", "Action"), ("actor", "Actor"), ("entity", "Entity"), ("createdAt", "Time")],
    "settings": [("group", "Group"), ("key", "Setting"), ("updatedAt", "Updated")],
    "integrations": [("provider", "Provider"), ("status", "Status"), ("lastSuccessAt", "Last success")],
}
DEFAULT_COLUMNS = [("name", "Name"), ("status", "Status"), ("createdAt", "Created"), ("updatedAt", "Updated")]

FIELDS: dict[str, list[dict]] = {
    "products": [
        {"name": "name", "label": "Model name", "required": True},
        {"name": "slug", "label": "Slug", "required": True},
        {"name": "brandId", "label": "Brand ID", "required": True, "help": "Select the brand from the brand search control in the full editor."},
        {"name": "categoryId", "label": "Category ID", "required": True},
        {"name": "description", "label": "Description", "type": "textarea"},
    ],
    "categories": [
        {"name": "title", "label": "Title", "required": True},
        {"name": "slug", "label": "Slug", "required": True},
        {"name": "parentId", "label": "Parent category ID", "help": "Leave empty for a top-level category."},
        {"name": "description", "label": "Description", "type": "textarea"},
    ],
    "brands": [
        {"name": "name", "label": "Brand name", "required": True},
        {"name": "slug", "label": "Slug", "required": True},
        {"name": "description", "label": "Description", "type": "textarea"},
    ],
    "attributes": [
        {"name": "key", "label": "Stable key", "required": True},
        {"name": "label", "label": "Label", "required": True},
        {"name": "type", "label": "Value type", "type": "select", "options": [{"value": "text", "label": "Text"}, {"value": "integer", "label": "Integer"}, {"value": "decimal", "label": "Decimal"}, {"value": "boolean", "label": "Boolean"}, {"value": "single-select", "label": "Single select"}, {"value": "multi-select", "label": "Multi select"}], "required": True},
        {"name": "unit", "label": "Unit"},
    ],
    "conditions": [
        {"name": "code", "label": "Code", "required": True},
        {"name": "name", "label": "Name", "required": True},
        {"name": "grade", "label": "Grade", "required": True},
        {"name": "description", "label": "Public description", "type": "textarea"},
    ],
    "variants": [
        {"name": "sku", "label": "SKU", "required": True},
        {"name": "modelId", "label": "Model ID", "required": True},
        {"name": "trackingMode", "label": "Tracking mode", "type": "select", "options": [{"value": "SERIALIZED", "label": "Serialized"}, {"value": "QUANTITY", "label": "Quantity"}], "required": True},
    ],
    "listings": [
        {"name": "variantId", "label": "Variant ID", "required": True},
        {"name": "conditionId", "label": "Condition ID", "required": True},
        {"name": "priceMinor", "label": "Price (paisa, integer)", "type": "number", "required": True, "help": "Enter integer paisa. 100000 paisa = ৳1,000."},
        {"name": "warrantyPolicyVersionId", "label": "Warranty policy version ID"},
        {"name": "publicDisclosure", "label": "Public disclosure", "type": "textarea"},
    ],
    "suppliers": [
        {"name": "name", "label": "Supplier name", "required": True},
        {"name": "contactName", "label": "Contact name"},
        {"name": "email", "label": "Email"},
        {"name": "phone", "label": "Phone"},
        {"name": "terms", "label": "Terms", "type": "textarea"},
    ],
    "promotions": [
        {"name": "name", "label": "Promotion name", "required": True},
        {"name": "discountType", "label": "Discount type", "type": "select", "options": [{"value": "percent", "label": "Percent"}, {"value": "fixed", "label": "Fixed amount (paisa)"}]},
        {"name": "discountValue", "label": "Discount value", "type": "number"},
        {"name": "minSpendMinor", "label": "Minimum spend (paisa)", "type": "number"},
    ],
    "coupons": [
        {"name": "code", "label": "Coupon code", "required": True},
        {"name": "discountType", "label": "Discount type", "type": "select", "options": [{"value": "percent", "label": "Percent"}, {"value": "fixed", "label": "Fixed amount (paisa)"}]},
        {"name": "discountValue", "label": "Discount value", "type": "number"},
        {"name": "globalLimit", "label": "Global use limit", "type": "number"},
    ],
    "warehouses": [
        {"name": "code", "label": "Code", "required": True},
        {"name": "name", "label": "Name", "required": True},
        {"name": "address", "label": "Address", "type": "textarea"},
    ],
    "parts": [
        {"name": "sku", "label": "Part SKU", "required": True},
        {"name": "name", "label": "Part name", "required": True},
        {"name": "reorderPoint", "label": "Reorder point", "type": "number"},
    ],
    "roles": [
        {"name": "name", "label": "Role name", "required": True},
        {"name": "description", "label": "Description", "type": "textarea"},
    ],
    "staff": [
        {"name": "name", "label": "Full name", "required": True},
        {"name": "email", "label": "Email", "required": True},
        {"name": "role", "label": "Role", "type": "select", "options": [{"value": "inventory", "label": "Inventory / warehouse"}, {"value": "purchasing", "label": "Purchasing"}, {"value": "technician", "label": "Technician"}, {"value": "fulfillment", "label": "Fulfillment"}, {"value": "finance", "label": "Finance"}, {"value": "support", "label": "Support"}, {"value": "content", "label": "Content / marketing"}]},
    ],
}
DEFAULT_FIELDS = [
    {"name": "name", "label": "Name", "required": True},
    {"name": "description", "label": "Description", "type": "textarea"},
]

ACTIONS: dict[str, list[dict]] = {
    "listings:detail": [
        {"label": "Publish", "path": "{ep}/publish", "confirm": "Publish this listing? Eligibility (QC, stock, required attributes) is checked by the server.", "reason": False},
        {"label": "Unpublish", "path": "{ep}/unpublish", "confirm": "Unpublish this listing?", "reason": True},
    ],
    "products:detail": [
        {"label": "Archive", "path": "{ep}/archive", "confirm": "Archive this product? Published listings must be unpublished first.", "reason": True, "danger": True},
    ],
    "orders:detail": [
        {"label": "Confirm order", "path": "{ep}/confirm", "confirm": "Confirm this order and start fulfilment?"},
        {"label": "Cancel order", "path": "{ep}/cancel", "confirm": "Cancel this order? Stock reservations are released.", "reason": True, "danger": True},
    ],
    "purchases:approve": [{"label": "Approve purchase order", "path": "{ep}/approve", "confirm": "Approve this purchase order?", "reason": True}],
    "purchases:receive": [{"label": "Record receipt", "path": "{ep}/receive", "confirm": "Record receipt of the received lines? Stock is created atomically.", "reason": False}],
    "inspections:results": [{"label": "Submit results", "path": "{ep}/results", "confirm": "Submit inspection results?"}],
    "inspections:review": [{"label": "Approve inspection (QC)", "path": "{ep}/approve", "confirm": "Approve this inspection and set the grade?", "reason": True}],
    "quality-control:detail": [{"label": "Approve QC", "path": "{ep}/approve", "confirm": "Approve QC for this unit?", "reason": True}],
    "shipments:dispatch": [{"label": "Dispatch shipment", "path": "{ep}/dispatch", "confirm": "Dispatch this shipment? The courier is notified where configured."}],
    "returns:review": [{"label": "Approve return", "path": "{ep}/approve", "confirm": "Approve this return request?", "reason": True}],
    "returns:resolution": [{"label": "Mark resolved", "path": "{ep}/resolve", "confirm": "Mark this return resolved?", "reason": True}],
    "warranty:review": [{"label": "Approve claim", "path": "{ep}/approve", "confirm": "Approve this warranty claim?", "reason": True}],
    "warranty:resolution": [{"label": "Mark resolved", "path": "{ep}/resolve", "confirm": "Mark this claim resolved?", "reason": True}],
    "refunds:detail": [{"label": "Approve refund", "path": "{ep}/approve", "confirm": "Approve this refund? The provider refund is started by the server.", "reason": True}],
    "replacements:detail": [{"label": "Allocate replacement", "path": "{ep}/allocate", "confirm": "Allocate a replacement unit/quantity?"}],
    "transfers:receive": [{"label": "Receive transfer", "path": "{ep}/receive", "confirm": "Receive this transfer into the destination warehouse?"}],
    "adjustments:detail": [{"label": "Approve adjustment", "path": "{ep}/approve", "confirm": "Approve this stock adjustment? A stock movement is posted.", "reason": True}],
    "counts:detail": [{"label": "Approve count", "path": "{ep}/approve", "confirm": "Approve this stock count and post differences?", "reason": True}],
    "staff:detail": [{"label": "Revoke sessions", "path": "{ep}/revoke-sessions", "confirm": "Revoke all sessions for this staff member?", "reason": True, "danger": True}],
    "roles:detail": [{"label": "Revoke affected sessions", "path": "{ep}/revoke-sessions", "confirm": "Revoke sessions of users with this role?", "reason": True}],
    "supplier-returns:detail": [{"label": "Record credit", "path": "{ep}/credit", "confirm": "Record supplier credit for this return?", "reason": True}],
    "supplier-payments:detail": [{"label": "Post payment", "path": "{ep}/post", "confirm": "Post this supplier payment to the ledger?", "reason": True}],
    "expenses:detail": [{"label": "Approve expense", "path": "{ep}/approve", "confirm": "Approve this expense?", "reason": True}],
    "journals:detail": [{"label": "Reverse journal", "path": "{ep}/reverse", "confirm": "Reverse this posted journal with a reversing entry? Posted entries are never edited.", "reason": True, "danger": True}],
    "reconciliation:detail": [{"label": "Mark reconciled", "path": "{ep}/reconcile", "confirm": "Mark this reconciliation complete?", "reason": True}],
    "cod:detail": [{"label": "Reconcile settlement", "path": "{ep}/reconcile", "confirm": "Reconcile this COD settlement?", "reason": True}],
    "tickets:detail": [{"label": "Close ticket", "path": "{ep}/close", "confirm": "Close this ticket?", "reason": True}],
    "customers:detail": [{"label": "Suspend customer", "path": "{ep}/suspend", "confirm": "Suspend this customer account?", "reason": True, "danger": True}],
    "integrations:detail": [{"label": "Test connection", "path": "{ep}/test", "confirm": "Test the connection to this provider?"}],
}

def resource_key(route: str) -> str:
    segs = [s for s in route.split("/") if s and not s.startswith("[")]
    # /admin/<...>
    parts = segs[1:]
    # drop trailing action-ish segments for key lookup
    return "/".join(parts)

def columns_for(route: str) -> list[tuple[str, str]]:
    key = resource_key(route)
    if key in COLUMNS:
        return COLUMNS[key]
    parts = key.split("/")
    for p in reversed(parts):
        if p in COLUMNS:
            return COLUMNS[p]
    return DEFAULT_COLUMNS

def fields_for(route: str) -> list[dict]:
    key = resource_key(route)
    parts = key.split("/")
    for p in parts:
        if p in FIELDS:
            return FIELDS[p]
    return DEFAULT_FIELDS

def perm_for(route: str) -> str:
    segs = [s for s in route.split("/") if s and not s.startswith("[")]
    if len(segs) >= 2:
        return f"{segs[1]}.read"
    return "admin.read"

def actions_for(route: str, endpoint: str) -> str:
    segs = [s for s in route.split("/") if s and not s.startswith("[")]
    last = segs[-1] if segs else ""
    key = None
    res = segs[1] if len(segs) > 1 else ""
    if "[id]" in route and last not in ("edit",):
        key = f"{res}:detail"
    cand = f"{res}:{last}"
    if cand in ACTIONS:
        key = cand
    if key is None or key not in ACTIONS:
        return "[]"
    out = []
    for a in ACTIONS[key]:
        out.append(
            "{ label: %s, path: %s, method: \"POST\"%s%s%s }"
            % (
                js_str(a["label"]),
                js_str(a["path"].replace("{ep}", endpoint)),
                f', confirm: {js_str(a["confirm"])}' if a.get("confirm") else "",
                f', reason: {str(a.get("reason", False)).lower()}' if a.get("reason") else "",
                ', danger: true' if a.get("danger") else "",
            )
        )
    return "[" + ", ".join(out) + "]"

# ---------------- content fallbacks ----------------
CONTENT: dict[str, tuple[str, str]] = {
    "/about": ("About SecondBoot", "SecondBoot is a Bangladesh-first electronics store for new, open-box, pre-owned and refurbished devices. Every used device is inspected and graded before it is listed, with defects disclosed and warranty terms stated on the listing."),
    "/shipping-policy": ("Shipping policy", "Orders are dispatched from our warehouse in Bangladesh. Delivery times depend on the shipping zone for your address and are shown at checkout. COD is available across Bangladesh. Shipping fees are calculated by the server quote at checkout."),
    "/return-policy": ("Return policy", "Returns are accepted within the period stated on each listing and the return policy version in force at purchase. Returned devices are inspected before any refund, replacement or repair is issued. Parts-only devices carry the restrictions disclosed on their listing."),
    "/warranty-policy": ("Warranty policy", "Warranty duration and coverage are stated on each listing and recorded in the warranty entitlement for your order item. Warranty claims are reviewed item by item; prior claims, deadlines and evidence are checked before approval."),
    "/privacy-policy": ("Privacy policy", "We collect only the personal data needed to fulfil orders, provide after-sales service and meet legal retention duties. Financial records are retained for the legally required period. You may request an export or deletion of your data from your account privacy page."),
    "/terms": ("Terms of sale", "By placing an order you agree to the terms of sale, return policy and warranty policy in force at purchase. Prices are verified by the server at checkout; availability is not guaranteed until the order is confirmed."),
    "/accessibility": ("Accessibility", "SecondBoot aims to meet WCAG AA: keyboard navigation, visible focus, labelled controls, reduced-motion support and text alternatives for images. If you find an accessibility barrier, contact us and we will fix it."),
    "/condition-guide": ("Condition guide", "New: unused, sealed. Open-box: unused, box opened. Like-new: minimal signs of use. Refurbished: professionally restored and tested. Used A/B/C: graded by cosmetic and functional condition. Parts-only: sold for parts or repair, with functionality limits disclosed on the listing."),
    "/inspection-guide": ("Inspection guide", "Every serialized device is inspected against a versioned checklist for its category: power-on, display, battery health where applicable, ports, buttons, cameras, storage health and cosmetic grading. Defects found are disclosed on the listing; failed units are quarantined and never sold."),
}

# ---------------- account map ----------------
ACCOUNT: dict[str, tuple[str, str]] = {
    "/account": ("overview", ""),
    "/account/profile": ("section", "ProfileSection"),
    "/account/security": ("section", "SecuritySection"),
    "/account/sessions": ("section", "SessionsSection"),
    "/account/preferences": ("section", "PreferencesSection"),
    "/account/notifications": ("section", "NotificationsSection"),
    "/account/wishlist": ("section", "WishlistSection"),
    "/account/recently-viewed": ("section", "RecentlyViewedSection"),
    "/account/privacy": ("section", "PrivacySection"),
    "/account/addresses/new": ("address-form", ""),
    "/account/addresses/[id]/edit": ("address-form-edit", ""),
    "/account/addresses": ("list", "/account/addresses"),
    "/account/orders": ("list", "/account/orders"),
    "/account/returns": ("list", "/account/returns"),
    "/account/warranty": ("list", "/account/warranty-claims"),
    "/account/tickets": ("list", "/account/tickets"),
    "/account/refunds": ("list", "/account/refunds"),
    "/account/orders/[id]": ("record", "/account/orders/{id}"),
    "/account/orders/[id]/tracking": ("record", "/account/orders/{id}/tracking"),
    "/account/orders/[id]/invoice": ("record", "/account/orders/{id}/invoice"),
    "/account/orders/[id]/cancel": ("cancel", ""),
    "/account/returns/new": ("form", "/account/returns"),
    "/account/returns/[id]": ("record", "/account/returns/{id}"),
    "/account/warranty/new": ("form", "/account/warranty-claims"),
    "/account/warranty/[id]": ("record", "/account/warranty-claims/{id}"),
    "/account/tickets/new": ("form", "/account/tickets"),
    "/account/tickets/[id]": ("record", "/account/tickets/{id}"),
    "/account/refunds/[id]": ("record", "/account/refunds/{id}"),
}

ACCOUNT_COLUMNS: dict[str, list[tuple[str, str]]] = {
    "/account/addresses": [("recipient", "Recipient"), ("phone", "Phone"), ("division", "Division"), ("district", "District"), ("isDefault", "Default")],
    "/account/orders": [("number", "Order"), ("status", "Status"), ("paymentStatus", "Payment"), ("totalMinor", "Total"), ("createdAt", "Date")],
    "/account/returns": [("id", "Request"), ("order", "Order"), ("status", "Status"), ("createdAt", "Date")],
    "/account/warranty": [("id", "Claim"), ("status", "Status"), ("createdAt", "Date")],
    "/account/tickets": [("subject", "Subject"), ("status", "Status"), ("priority", "Priority"), ("createdAt", "Date")],
    "/account/refunds": [("id", "Refund"), ("amountMinor", "Amount"), ("status", "Status"), ("createdAt", "Date")],
}

ACCOUNT_FORMS: dict[str, tuple[str, list[dict], str]] = {
    "/account/returns/new": ("New return request", [
        {"name": "orderId", "label": "Order ID", "required": True, "help": "The order this item belongs to."},
        {"name": "orderItemId", "label": "Order item ID", "required": True},
        {"name": "quantity", "label": "Quantity", "type": "number", "required": True},
        {"name": "reason", "label": "Reason", "type": "textarea", "required": True},
        {"name": "requestedResolution", "label": "Requested resolution", "type": "select", "options": [{"value": "refund", "label": "Refund"}, {"value": "replacement", "label": "Replacement"}, {"value": "repair", "label": "Repair"}], "required": True},
    ], "/account/returns"),
    "/account/warranty/new": ("New warranty claim", [
        {"name": "orderItemId", "label": "Order item ID", "required": True},
        {"name": "issue", "label": "Describe the issue", "type": "textarea", "required": True},
    ], "/account/warranty"),
    "/account/tickets/new": ("New support ticket", [
        {"name": "subject", "label": "Subject", "required": True},
        {"name": "category", "label": "Category", "type": "select", "options": [{"value": "order", "label": "Order"}, {"value": "payment", "label": "Payment"}, {"value": "return", "label": "Return / warranty"}, {"value": "product", "label": "Product"}, {"value": "other", "label": "Other"}]},
        {"name": "orderId", "label": "Related order ID", "help": "Optional."},
        {"name": "message", "label": "Message", "type": "textarea", "required": True},
    ], "/account/tickets"),
}

def ts_fields(fields: list[dict]) -> str:
    parts = []
    for f in fields:
        bits = [f'name: {js_str(f["name"])}', f'label: {js_str(f["label"])}']
        if f.get("type"):
            bits.append(f'type: {js_str(f["type"])}')
        if f.get("required"):
            bits.append("required: true")
        if f.get("help"):
            bits.append(f'help: {js_str(f["help"])}')
        if f.get("options"):
            opts = ", ".join("{ value: %s, label: %s }" % (js_str(o["value"]), js_str(o["label"])) for o in f["options"])
            bits.append(f"options: [{opts}]")
        parts.append("{ " + ", ".join(bits) + " }")
    return "[" + ", ".join(parts) + "]"

def ts_columns(cols: list[tuple[str, str]]) -> str:
    return "[" + ", ".join('{ key: %s, label: %s }' % (js_str(k), js_str(v)) for k, v in cols) + "]"

# ---------------- generation ----------------
generated: list[str] = []
skipped: list[str] = []
inventory: list[dict] = []

for route in routes:
    dest = route_to_path(route)
    title = title_of(route)
    if dest.exists():
        skipped.append(route)
        inventory.append({"route": route, "file": str(dest.relative_to(ROOT)), "kind": "hand-written", "api": "—"})
        continue
    dest.parent.mkdir(parents=True, exist_ok=True)
    content = None
    kind = ""
    api_dep = ""

    # ---- admin ----
    if route.startswith("/admin"):
        segs = route.split("/")
        perm = perm_for(route)
        if route.endswith("/new"):
            coll = route[: -len("/new")]
            endpoint = coll
            kind = "admin-form"
            api_dep = f"POST {endpoint}"
            content = page_shell(
                f"New {title}",
                f'<AdminFormPage title={js_str("New " + title)} endpoint={js_str(endpoint)} permission={js_str(perm)} backHref={js_str(coll)} fields={{{ts_fields(fields_for(route))}}} />',
                'import { AdminFormPage } from "@/components/templates";',
            )
        elif "/[id]/edit" in route:
            coll = route.split("/[id]/")[0]
            kind = "admin-form-edit"
            api_dep = f"PATCH {coll}/:id"
            t = Template(
                'import type { Metadata } from "next";\n'
                'import { Suspense } from "react";\n'
                'import { LoadingSkeleton } from "@/components/ui";\n'
                'import { AdminFormPage } from "@/components/templates";\n\n'
                'export const metadata: Metadata = { title: $title };\n\n'
                'export default async function Page({ params }: { params: Promise<{ id: string }> }) {\n'
                '  const { id } = await params;\n'
                '  return (\n'
                '    <Suspense fallback={<div className="container" style={{ paddingTop: 24 }}><LoadingSkeleton rows={5} /></div>}>\n'
                '      <AdminFormPage title={$editTitle} endpoint={`/admin/$res/$${id}`} permission={$perm} backHref={$back} fields={$fields} isEdit />\n'
                '    </Suspense>\n'
                '  );\n}\n'
            )
            content = t.substitute(
                title=js_str(f"Edit {title}"),
                editTitle=js_str(f"Edit {title}"),
                res="/".join([s for s in route.split("/") if s and s not in ("admin", "[id]", "edit")]),
                perm=js_str(perm),
                back=js_str(coll),
                fields=ts_fields(fields_for(route)),
            )
        elif "[id]" in route or "[provider]" in route:
            kind = "admin-detail"
            if "[provider]" in route:
                api_dep = f"GET {route.replace('[provider]', ':provider')}"
                t = Template(
                    'import type { Metadata } from "next";\n'
                    'import { Suspense } from "react";\n'
                    'import { LoadingSkeleton } from "@/components/ui";\n'
                    'import { AdminDetailPage } from "@/components/templates";\n\n'
                    'export const metadata: Metadata = { title: $title };\n\n'
                    'export default async function Page({ params }: { params: Promise<{ provider: string }> }) {\n'
                    '  const { provider } = await params;\n'
                    '  return (\n'
                    '    <Suspense fallback={<div className="container" style={{ paddingTop: 24 }}><LoadingSkeleton rows={5} /></div>}>\n'
                    '      <AdminDetailPage title={$pageTitle} endpoint={`/admin/integrations/$${provider}`} permission={$perm} actions={$actions} />\n'
                    '    </Suspense>\n'
                    '  );\n}\n'
                )
                content = t.substitute(
                    title=js_str(title), pageTitle=js_str(title), perm=js_str(perm),
                    actions=actions_for(route, "/admin/integrations/${provider}"),
                )
            else:
                # endpoint: replace [id] with ${id}; parent route for back links not needed
                ep_parts = [s for s in route.split("/") if s]
                ep = "/" + "/".join(ep_parts).replace("[id]", "${id}")
                api_dep = f"GET {route.replace('[id]', ':id')}"
                t = Template(
                    'import type { Metadata } from "next";\n'
                    'import { Suspense } from "react";\n'
                    'import { LoadingSkeleton } from "@/components/ui";\n'
                    'import { AdminDetailPage } from "@/components/templates";\n\n'
                    'export const metadata: Metadata = { title: $title };\n\n'
                    'export default async function Page({ params }: { params: Promise<{ id: string }> }) {\n'
                    '  const { id } = await params;\n'
                    '  return (\n'
                    '    <Suspense fallback={<div className="container" style={{ paddingTop: 24 }}><LoadingSkeleton rows={5} /></div>}>\n'
                    '      <AdminDetailPage title={$pageTitle} endpoint={`$ep`} permission={$perm} actions={$actions} />\n'
                    '    </Suspense>\n'
                    '  );\n}\n'
                )
                content = t.substitute(
                    title=js_str(title), pageTitle=js_str(title),
                    ep=ep, perm=js_str(perm),
                    actions=actions_for(route, ep.replace("${id}", "${id}")),
                )
        else:
            kind = "admin-list"
            endpoint = route
            api_dep = f"GET {endpoint}"
            detail = route + "/{id}"
            new_href = ""
            # known "new" children
            new_child = route + "/new"
            if new_child in routes:
                new_href = f'newHref={js_str(new_child)} '
            content = page_shell(
                title,
                f'<AdminListPage title={js_str(title)} endpoint={js_str(endpoint)} permission={js_str(perm)} columns={{{ts_columns(columns_for(route))}}} {new_href}detailHref={js_str(detail)} />',
                'import { AdminListPage } from "@/components/templates";',
            )
    # ---- account ----
    elif route.startswith("/account"):
        kind, spec2 = ACCOUNT.get(route, ("list", route))
        if kind == "overview":
            content = page_shell(
                "My account",
                "<AccountOverview />",
                'import { AccountOverview } from "@/components/account-sections";',
            )
            api_dep = "GET /auth/me, GET /account/orders"
        elif kind == "section":
            comp = spec2
            content = page_shell(
                title, f"<{comp} />",
                f'import {{ {comp} }} from "@/components/account-sections";',
            )
            api_dep = "GET /account/*"
        elif kind == "address-form":
            content = page_shell(
                "New address", "<AddressFormSection />",
                'import { AddressFormSection } from "@/components/account-sections";',
            )
            api_dep = "POST /account/addresses"
        elif kind == "address-form-edit":
            t = Template(
                'import type { Metadata } from "next";\n'
                'import { Suspense } from "react";\n'
                'import { LoadingSkeleton } from "@/components/ui";\n'
                'import { AddressFormSection } from "@/components/account-sections";\n\n'
                'export const metadata: Metadata = { title: "Edit address" };\n\n'
                'export default async function Page({ params }: { params: Promise<{ id: string }> }) {\n'
                '  const { id } = await params;\n'
                '  return (\n'
                '    <Suspense fallback={<div className="container" style={{ paddingTop: 24 }}><LoadingSkeleton rows={5} /></div>}>\n'
                '      <AddressFormSection id={id} />\n'
                '    </Suspense>\n'
                '  );\n}\n'
            )
            content = t.substitute()
            api_dep = "GET/PATCH /account/addresses/:id"
        elif kind == "cancel":
            content = page_shell(
                "Cancel order",
                '<AccountRequestForm title="Cancel order" intro="Cancelling releases stock reservations. Refunds for paid orders follow the verified payment record." endpoint="/account/orders/cancel" fields={[{ name: "orderId", label: "Order ID", required: true }, { name: "reason", label: "Reason", type: "textarea", required: true }]} successHref="/account/orders" />',
                'import { AccountRequestForm } from "@/components/account-sections";',
            )
            api_dep = "POST /account/orders/:id/cancel (orderId in body)"
        elif kind == "form":
            fname, fields, href = ACCOUNT_FORMS[route]
            content = page_shell(
                fname,
                f'<AccountRequestForm title={js_str(fname)} endpoint={js_str(spec2)} fields={{{ts_fields(fields)}}} successHref={js_str(href)} />',
                'import { AccountRequestForm } from "@/components/account-sections";',
            )
            api_dep = f"POST {spec2}"
        elif kind == "record":
            ep = spec2
            api_dep = f"GET {ep}"
            t = Template(
                'import type { Metadata } from "next";\n'
                'import { Suspense } from "react";\n'
                'import { LoadingSkeleton } from "@/components/ui";\n'
                'import { AccountRecordDetail } from "@/components/account-sections";\n\n'
                'export const metadata: Metadata = { title: $title };\n\n'
                'export default async function Page({ params }: { params: Promise<{ id: string }> }) {\n'
                '  const { id } = await params;\n'
                '  return (\n'
                '    <Suspense fallback={<div className="container" style={{ paddingTop: 24 }}><LoadingSkeleton rows={5} /></div>}>\n'
                '      <AccountRecordDetail title={$pageTitle} endpoint={`$ep`} />\n'
                '    </Suspense>\n'
                '  );\n}\n'
            )
            content = t.substitute(title=js_str(title), pageTitle=js_str(title), ep=ep.replace("{id}", "${id}"))
        else:  # list
            cols = ACCOUNT_COLUMNS.get(route, [("id", "Reference"), ("status", "Status"), ("createdAt", "Date")])
            detail = route + "/{id}" if "{id}" not in route else route
            new_href = ""
            if route + "/new" in routes:
                new_href = f'newHref={js_str(route + "/new")} '
            content = page_shell(
                title,
                f'<AccountPage title={js_str(title)} endpoint={js_str(spec2)} columns={{{ts_columns(cols)}}} {new_href}detailHref={js_str(detail)} />',
                'import { AccountPage } from "@/components/templates";',
            )
            api_dep = f"GET {spec2}"
    # ---- public ----
    else:
        if route in CONTENT:
            ftitle, fbody = CONTENT[route]
            kind = "content"
            api_dep = f"GET /content/pages/{route.strip('/')}"
            content = page_shell(
                ftitle,
                f'<ContentPage slug={js_str(route.strip("/"))} fallbackTitle={js_str(ftitle)} fallbackBody={js_str(fbody)} />',
                'import { ContentPage } from "@/components/templates";',
            )
        elif route == "/contact":
            kind = "contact"
            api_dep = "GET /content/pages/contact, POST /content/contact"
            content = page_shell(
                "Contact",
                '<div className="container" style={{ paddingTop: 24, paddingBottom: 48, maxWidth: 860 }}><h1>Contact us</h1><p>Questions about an order, a device or a return? Send us a message.</p><ContactForm /></div>',
                'import { ContactForm } from "@/components/contact-form";',
            )
        elif route == "/faq":
            kind = "public-list"
            api_dep = "GET /content/faqs"
            content = page_shell(
                "FAQ",
                '<PublicList title="Frequently asked questions" endpoint="/content/faqs" emptyTitle="No FAQs published yet" emptyBody="Answers to common questions will appear here." renderKind="faq" />',
                'import { PublicList } from "@/components/templates";',
            )
        elif route == "/track-order":
            kind = "track-order"
            api_dep = "GET /orders/guest/track?number=…&token=…"
            content = (
                '"use client";\n\n'
                'import { useState } from "react";\n'
                'import { useGetListQuery } from "@/services/api";\n'
                'import { Alert, Breadcrumb, Button, EmptyState, ErrorState, Input, LoadingSkeleton, StatusBadge } from "@/components/ui";\n'
                'import { asObject, str } from "@/components/templates";\n'
                'import { formatDhakaDate } from "@/lib/format";\n\n'
                'export default function Page() {\n'
                '  const [number, setNumber] = useState("");\n'
                '  const [token, setToken] = useState("");\n'
                '  const [submitted, setSubmitted] = useState<{ number: string; token: string } | null>(null);\n'
                '  const q = useGetListQuery({ path: "/orders/guest/track", params: submitted ? { number: submitted.number, token: submitted.token } : {} }, { skip: !submitted });\n'
                '  const data = asObject((q.data as { data?: unknown } | undefined)?.data);\n'
                '  return (\n'
                '    <div className="container" style={{ paddingTop: 24, paddingBottom: 48, maxWidth: 720 }}>\n'
                '      <Breadcrumb items={[{ label: "Home", href: "/" }, { label: "Track order" }]} />\n'
                '      <h1>Track your order</h1>\n'
                '      <p>Enter your order number and the tracking token from your order confirmation. Guest lookup needs both — an order number alone is not enough.</p>\n'
                '      <form onSubmit={(e) => { e.preventDefault(); setSubmitted({ number: number.trim(), token: token.trim() }); }} style={{ maxWidth: 520 }}>\n'
                '        <Input label="Order number" required value={number} onChange={(e) => setNumber(e.target.value)} />\n'
                '        <Input label="Tracking token" required value={token} onChange={(e) => setToken(e.target.value)} help="From your order confirmation message. Keep it private — it grants access to this order." />\n'
                '        <Button type="submit">Track order</Button>\n'
                '      </form>\n'
                '      {submitted ? (q.isLoading ? <LoadingSkeleton rows={4} /> : q.isError ? <ErrorState message="We could not verify this order. Check the order number and tracking token and try again." onRetry={() => q.refetch()} /> : !data ? <EmptyState title="Order not found" body="No order matches that number and token combination." /> : (\n'
                '        <div style={{ background: "var(--card)", border: "1px solid var(--border)", borderRadius: 12, padding: 20, marginTop: 24 }}>\n'
                '          <p>Order: <strong>{str(data.number ?? data.id)}</strong></p>\n'
                '          <p>Status: <StatusBadge status={str(data.status)} /> · Payment: <StatusBadge status={str(data.paymentStatus ?? "unknown")} /></p>\n'
                '          {data.trackingRef ? <p>Tracking: <strong>{str(data.trackingRef)}</strong></p> : null}\n'
                '          {data.createdAt ? <p>Placed: {formatDhakaDate(str(data.createdAt, ""))}</p> : null}\n'
                '          {Array.isArray(data.timeline) ? (<ol>{(data.timeline as { label: string; at?: string }[]).map((t, i) => (<li key={i}>{t.label}{t.at ? ` — ${formatDhakaDate(t.at)}` : ""}</li>))}</ol>) : null}\n'
                '        </div>\n'
                '      )) : null}\n'
                '      <Alert tone="info">Never share your tracking token publicly — it grants access to this order.</Alert>\n'
                '    </div>\n'
                '  );\n}\n'
            )
        elif route == "/warranty-lookup":
            kind = "warranty-lookup"
            api_dep = "GET /warranty/lookup"
            content = (
                '"use client";\n\n'
                'import { useState } from "react";\n'
                'import { useGetListQuery } from "@/services/api";\n'
                'import { Breadcrumb, Button, EmptyState, ErrorState, Input, LoadingSkeleton, StatusBadge } from "@/components/ui";\n'
                'import { asObject, str } from "@/components/templates";\n'
                'import { formatDhakaDate, maskIdentifier } from "@/lib/format";\n\n'
                'export default function Page() {\n'
                '  const [serial, setSerial] = useState("");\n'
                '  const [submitted, setSubmitted] = useState("");\n'
                '  const q = useGetListQuery({ path: "/warranty/lookup", params: { serial: submitted } }, { skip: !submitted });\n'
                '  const data = asObject((q.data as { data?: unknown } | undefined)?.data);\n'
                '  return (\n'
                '    <div className="container" style={{ paddingTop: 24, paddingBottom: 48, maxWidth: 720 }}>\n'
                '      <Breadcrumb items={[{ label: "Home", href: "/" }, { label: "Warranty lookup" }]} />\n'
                '      <h1>Warranty lookup</h1>\n'
                '      <p>Check the warranty status of a device using its serial number. Full serials are never displayed back to you — only a masked reference.</p>\n'
                '      <form onSubmit={(e) => { e.preventDefault(); setSubmitted(serial.trim()); }} style={{ maxWidth: 520 }}>\n'
                '        <Input label="Serial number" required value={serial} onChange={(e) => setSerial(e.target.value)} help="Found on the device or your invoice." />\n'
                '        <Button type="submit">Check warranty</Button>\n'
                '      </form>\n'
                '      {submitted ? (q.isLoading ? <LoadingSkeleton rows={3} /> : q.isError ? <ErrorState message="Warranty could not be checked right now." onRetry={() => q.refetch()} /> : !data ? <EmptyState title="No warranty found" body="No entitlement matches that serial. Check the serial and try again." /> : (\n'
                '        <div style={{ background: "var(--card)", border: "1px solid var(--border)", borderRadius: 12, padding: 20, marginTop: 24 }}>\n'
                '          <p>Device: {maskIdentifier(str(data.serial ?? submitted))}</p>\n'
                '          <p>Status: <StatusBadge status={str(data.status)} /></p>\n'
                '          {data.endAt ? <p>Warranty until: {formatDhakaDate(str(data.endAt, ""))}</p> : null}\n'
                '          {data.coverage ? <p>Coverage: {str(data.coverage)}</p> : null}\n'
                '        </div>\n'
                '      )) : null}\n'
                '    </div>\n'
                '  );\n}\n'
            )
        elif route == "/compatibility":
            kind = "compatibility"
            api_dep = "GET /catalog/compatibility"
            content = (
                '"use client";\n\n'
                'import { useState } from "react";\n'
                'import Link from "next/link";\n'
                'import { useGetListQuery } from "@/services/api";\n'
                'import { Breadcrumb, Button, EmptyState, ErrorState, Input, LoadingSkeleton } from "@/components/ui";\n'
                'import { asArray, str } from "@/components/templates";\n\n'
                'export default function Page() {\n'
                '  const [source, setSource] = useState("");\n'
                '  const [submitted, setSubmitted] = useState("");\n'
                '  const q = useGetListQuery({ path: "/catalog/compatibility", params: { source: submitted } }, { skip: !submitted });\n'
                '  const items = asArray((q.data as { data?: unknown } | undefined)?.data);\n'
                '  return (\n'
                '    <div className="container" style={{ paddingTop: 24, paddingBottom: 48 }}>\n'
                '      <Breadcrumb items={[{ label: "Home", href: "/" }, { label: "Compatibility" }]} />\n'
                '      <h1>Compatibility checker</h1>\n'
                '      <p>Enter a product slug (for example a laptop model) to see verified compatible accessories and parts.</p>\n'
                '      <form onSubmit={(e) => { e.preventDefault(); setSubmitted(source.trim()); }} style={{ display: "flex", gap: 8, maxWidth: 560 }}>\n'
                '        <Input label="Source product slug" required value={source} onChange={(e) => setSource(e.target.value)} placeholder="e.g. thinkpad-t480" />\n'
                '        <Button type="submit">Check</Button>\n'
                '      </form>\n'
                '      {submitted ? (q.isLoading ? <LoadingSkeleton rows={4} /> : q.isError ? <ErrorState message="Compatibility data could not be loaded." onRetry={() => q.refetch()} /> : items.length === 0 ? <EmptyState title="No verified matches" body="No compatibility records are published for this device yet." /> : (\n'
                '        <ul style={{ marginTop: 24 }}>{items.map((it) => (<li key={str(it.id)}><Link href={`/products/${str(it.targetSlug ?? it.slug)}`}>{str(it.targetName ?? it.name)}</Link> — {str(it.relation)} {it.evidence ? `(evidence: ${str(it.evidence)})` : ""}</li>))}</ul>\n'
                '      )) : null}\n'
                '    </div>\n'
                '  );\n}\n'
            )
        elif route in ("/new-arrivals", "/refurbished", "/pre-owned", "/open-box"):
            cond = {"new-arrivals": "new", "refurbished": "refurbished", "pre-owned": "used-a", "open-box": "open-box"}[route.strip("/")]
            kind = "catalog"
            api_dep = f"GET /catalog/products?condition={cond}"
            content = page_shell(
                title,
                f'<CatalogPage title={js_str(title)} endpoint={js_str(f"/catalog/products?condition={cond}")} condition={js_str(cond)} />',
                'import CatalogPage from "@/components/catalog-page";',
            )
        elif route in ("/collections", "/bundles", "/deals"):
            kind = "public-list"
            ep = {"collections": "/catalog/collections", "bundles": "/catalog/bundles", "deals": "/catalog/deals"}[route.strip("/")]
            api_dep = f"GET {ep}"
            content = page_shell(
                title,
                f'<PublicList title={js_str(title)} endpoint={js_str(ep)} emptyTitle="Nothing here yet" emptyBody="Items in this section will appear here once published." renderKind="tile" itemHref={js_str(route + "/{slug}")} />',
                'import { PublicList } from "@/components/templates";',
            )
        elif route in ("/collections/[slug]", "/bundles/[slug]", "/deals/[slug]"):
            base = route.split("/[slug]")[0]
            epmap = {"/collections": "/catalog/collections", "/bundles": "/catalog/bundles", "/deals": "/catalog/deals"}
            ep = epmap[base]
            kind = "public-detail"
            api_dep = f"GET {ep}/:slug"
            t = Template(
                'import type { Metadata } from "next";\n'
                'import { Suspense } from "react";\n'
                'import { LoadingSkeleton } from "@/components/ui";\n'
                'import { PublicDetail } from "@/components/templates";\n\n'
                'export const metadata: Metadata = { title: $title };\n\n'
                'export default async function Page({ params }: { params: Promise<{ slug: string }> }) {\n'
                '  const { slug } = await params;\n'
                '  return (\n'
                '    <Suspense fallback={<div className="container" style={{ paddingTop: 24 }}><LoadingSkeleton rows={5} /></div>}>\n'
                '      <PublicDetail title={$pageTitle} endpoint={`$ep/$${slug}`} detailKind="collection" />\n'

                '    </Suspense>\n'
                '  );\n}\n'
            )
            content = t.substitute(title=js_str(title), pageTitle=js_str(title), ep=ep, kind=base.strip("/"))
        elif route in ("/guides", "/blog"):
            kind = "public-list"
            ep = "/content/blogs" if route == "/blog" else "/content/blogs?category=guides"
            api_dep = f"GET {ep}"
            content = page_shell(
                title,
                f'<PublicList title={js_str(title)} endpoint={js_str(ep)} emptyTitle="No articles published yet" emptyBody="Guides and articles will appear here once published." renderKind="article" itemHref={js_str(route + "/{slug}")} />',
                'import { PublicList } from "@/components/templates";',
            )
        elif route in ("/guides/[slug]", "/blog/[slug]"):
            kind = "public-detail"
            api_dep = "GET /content/blogs/:slug"
            t = Template(
                'import type { Metadata } from "next";\n'
                'import { Suspense } from "react";\n'
                'import { LoadingSkeleton } from "@/components/ui";\n'
                'import { PublicDetail } from "@/components/templates";\n\n'
                'export const metadata: Metadata = { title: $title };\n\n'
                'export default async function Page({ params }: { params: Promise<{ slug: string }> }) {\n'
                '  const { slug } = await params;\n'
                '  return (\n'
                '    <Suspense fallback={<div className="container" style={{ paddingTop: 24 }}><LoadingSkeleton rows={5} /></div>}>\n'
                '      <PublicDetail title={$pageTitle} endpoint={`/content/blogs/$${slug}`} detailKind="article" />\n'
                '    </Suspense>\n'
                '  );\n}\n'
            )
            content = t.substitute(title=js_str(title), pageTitle=js_str(title))
        elif route == "/blog/category/[slug]":
            kind = "public-list"
            api_dep = "GET /content/blogs?category=:slug"
            t = Template(
                'import type { Metadata } from "next";\n'
                'import { Suspense } from "react";\n'
                'import { LoadingSkeleton } from "@/components/ui";\n'
                'import { PublicList } from "@/components/templates";\n\n'
                'export const metadata: Metadata = { title: "Blog category" };\n\n'
                'export default async function Page({ params }: { params: Promise<{ slug: string }> }) {\n'
                '  const { slug } = await params;\n'
                '  return (\n'
                '    <Suspense fallback={<div className="container" style={{ paddingTop: 24 }}><LoadingSkeleton rows={5} /></div>}>\n'
                '      <PublicList title={`Blog: $${slug}`} endpoint={`/content/blogs?category=$${slug}`} emptyTitle="No articles in this category yet" emptyBody="Articles in this category will appear here once published." renderKind="article" itemHref="/blog/{slug}" />\n'
                '    </Suspense>\n'
                '  );\n}\n'
            )
            content = t.substitute()
        elif route == "/help":
            kind = "public-list"
            api_dep = "GET /content/faqs"
            content = page_shell(
                "Help centre",
                '<PublicList title="Help centre" endpoint="/content/faqs" emptyTitle="No help articles published yet" emptyBody="Help articles will appear here once published." renderKind="tile" itemHref="/help/{slug}" />',
                'import { PublicList } from "@/components/templates";',
            )
        elif route == "/help/[slug]":
            kind = "public-detail"
            api_dep = "GET /content/faqs/:slug"
            t = Template(
                'import type { Metadata } from "next";\n'
                'import { Suspense } from "react";\n'
                'import { LoadingSkeleton } from "@/components/ui";\n'
                'import { PublicDetail } from "@/components/templates";\n\n'
                'export const metadata: Metadata = { title: "Help article" };\n\n'
                'export default async function Page({ params }: { params: Promise<{ slug: string }> }) {\n'
                '  const { slug } = await params;\n'
                '  return (\n'
                '    <Suspense fallback={<div className="container" style={{ paddingTop: 24 }}><LoadingSkeleton rows={5} /></div>}>\n'
                '      <PublicDetail title="Help article" endpoint={`/content/faqs/$${slug}`} detailKind="help" />\n'
                '    </Suspense>\n'
                '  );\n}\n'
            )
            content = t.substitute()
        else:
            kind = "public-list-generic"
            api_dep = "GET /catalog/products"
            content = page_shell(
                title,
                '<PublicList title="Browse" endpoint="/catalog/products" emptyTitle="Nothing here yet" emptyBody="Items will appear here once published." renderKind="tile" itemHref="/products/{slug}" />',
                'import { PublicList } from "@/components/templates";',
            )

    if content is None:
        print(f"WARN no content for {route}", file=sys.stderr)
        continue
    dest.write_text(content)
    generated.append(route)
    inventory.append({"route": route, "file": str(dest.relative_to(ROOT)), "kind": kind, "api": api_dep})

print(f"generated: {len(generated)}, already existed: {len(skipped)}")
(Path(ROOT) / "route-inventory.json").write_text(json.dumps(inventory, indent=2))
