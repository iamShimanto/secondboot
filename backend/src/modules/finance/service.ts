import { createWriteStream } from "node:fs";
import { mkdir, stat } from "node:fs/promises";
import path from "node:path";
import { prisma } from "../../lib/prisma";
import { conflict, notFound, unprocessable } from "../../lib/http";
import { auditLog } from "../../lib/audit";
import type { CreditNoteInput, ExpenseInput, FinancialPeriodInput, JournalInput, LedgerAccountInput } from "./schemas";

export const STANDARD_ACCOUNTS: { code: string; name: string; type: string }[] = [
  { code: "1000", name: "Cash", type: "ASSET" },
  { code: "1100", name: "Accounts Receivable", type: "ASSET" },
  { code: "1200", name: "Inventory", type: "ASSET" },
  { code: "1300", name: "COD Receivable", type: "ASSET" },
  { code: "2000", name: "Accounts Payable", type: "LIABILITY" },
  { code: "4000", name: "Sales Revenue", type: "REVENUE" },
  { code: "5000", name: "Cost of Goods Sold", type: "EXPENSE" },
  { code: "6000", name: "Operating Expenses", type: "EXPENSE" },
  { code: "6100", name: "Courier Fees", type: "EXPENSE" },
];

export async function ensureStandardAccounts(): Promise<void> {
  const count = await prisma.ledgerAccount.count();
  if (count > 0) return;
  for (const a of STANDARD_ACCOUNTS) {
    await prisma.ledgerAccount.upsert({ where: { code: a.code }, update: {}, create: a });
  }
}

function bigintString(v: bigint | null): string {
  return (v ?? 0n).toString();
}

// ---------- Invoices & credit notes ----------

export async function listInvoices(status: string | undefined, limit: number, offset: number) {
  const where = status ? { status: status as "DRAFT" | "ISSUED" | "PAID" | "PARTIALLY_PAID" | "VOIDED" } : {};
  const [rows, total] = await Promise.all([
    prisma.invoice.findMany({ where, include: { lines: true, order: { select: { id: true, number: true, status: true } } }, orderBy: { createdAt: "desc" }, take: limit, skip: offset }),
    prisma.invoice.count({ where }),
  ]);
  return { rows, total };
}

export async function getInvoice(id: string) {
  const invoice = await prisma.invoice.findUnique({
    where: { id },
    include: { lines: true, creditNotes: true, order: { include: { items: { include: { listing: { select: { id: true, slug: true, title: true } } } } } } },
  });
  if (!invoice) throw notFound("Invoice not found");
  return invoice;
}

export async function issueInvoice(id: string, actorId: string, requestId: string) {
  const invoice = await prisma.invoice.findUnique({ where: { id } });
  if (!invoice) throw notFound("Invoice not found");
  if (invoice.status !== "DRAFT") throw conflict(`Only a DRAFT invoice can be issued (current: ${invoice.status})`);
  const updated = await prisma.invoice.update({
    where: { id },
    data: { status: "ISSUED", issuedAt: new Date() },
    include: { lines: true },
  });
  await auditLog({ actorId, action: "invoice.issue", entityType: "Invoice", entityId: id, diff: { number: invoice.number, status: "ISSUED" }, requestId });
  return updated;
}

export async function createCreditNote(input: CreditNoteInput, actorId: string, requestId: string) {
  const invoice = await prisma.invoice.findUnique({ where: { id: input.invoiceId }, include: { creditNotes: true } });
  if (!invoice) throw notFound("Invoice not found");
  if (invoice.status === "VOIDED") throw unprocessable("Cannot credit a voided invoice");
  const prior = invoice.creditNotes.reduce((sum, cn) => sum + cn.amountMinor, 0n);
  const remaining = invoice.totalMinor - prior;
  if (input.amountMinor <= 0n) throw unprocessable("Credit note amount must be greater than zero");
  if (input.amountMinor > remaining) {
    throw unprocessable(`Credit note exceeds the remaining creditable amount (${remaining.toString()} paisa)`);
  }
  const count = await prisma.creditNote.count();
  const number = `CN-${new Date().getFullYear()}-${String(count + 1).padStart(6, "0")}`;
  const created = await prisma.creditNote.create({
    data: { invoiceId: input.invoiceId, number, amountMinor: input.amountMinor, reason: input.reason },
  });
  await auditLog({ actorId, action: "credit_note.create", entityType: "CreditNote", entityId: created.id, diff: { invoiceId: input.invoiceId, number, amountMinor: input.amountMinor.toString() }, requestId });
  return created;
}

export async function listCreditNotes(limit: number, offset: number) {
  const [rows, total] = await Promise.all([
    prisma.creditNote.findMany({ include: { invoice: { select: { id: true, number: true, totalMinor: true } } }, orderBy: { createdAt: "desc" }, take: limit, skip: offset }),
    prisma.creditNote.count(),
  ]);
  return { rows, total };
}

// ---------- Expenses ----------

export async function listExpenses(limit: number, offset: number) {
  const [rows, total] = await Promise.all([
    prisma.expense.findMany({ orderBy: { createdAt: "desc" }, take: limit, skip: offset }),
    prisma.expense.count(),
  ]);
  return { rows, total };
}

// Phase C: no single-GET existed, so the expenses [id] page could only show
// the list — approve/reject had nowhere to live. Detail read for the page.
export async function getExpense(id: string) {
  const expense = await prisma.expense.findUnique({ where: { id } });
  if (!expense) throw notFound("Expense not found");
  return expense;
}

export async function createExpense(input: ExpenseInput, actorId: string, requestId: string) {
  if (input.amountMinor <= 0n) throw unprocessable("Expense amount must be greater than zero");
  const created = await prisma.expense.create({ data: { category: input.category, description: input.description, amountMinor: input.amountMinor } });
  await auditLog({ actorId, action: "expense.create", entityType: "Expense", entityId: created.id, diff: { category: input.category, amountMinor: input.amountMinor.toString() }, requestId });
  return created;
}

export async function decideExpense(id: string, approve: boolean, actorId: string, requestId: string) {
  const expense = await prisma.expense.findUnique({ where: { id } });
  if (!expense) throw notFound("Expense not found");
  if (expense.approvalStatus !== "DRAFT" && expense.approvalStatus !== "PENDING_APPROVAL") {
    throw conflict(`Expense is already ${expense.approvalStatus}`);
  }
  const updated = await prisma.expense.update({
    where: { id },
    data: { approvalStatus: approve ? "APPROVED" : "REJECTED", approvedById: actorId },
  });
  await auditLog({ actorId, action: approve ? "expense.approve" : "expense.reject", entityType: "Expense", entityId: id, diff: { approvalStatus: updated.approvalStatus }, requestId });
  return updated;
}

// ---------- Ledger ----------

export async function listLedgerAccounts(limit: number, offset: number) {
  await ensureStandardAccounts();
  const [rows, total] = await Promise.all([
    prisma.ledgerAccount.findMany({ orderBy: { code: "asc" }, take: limit, skip: offset }),
    prisma.ledgerAccount.count(),
  ]);
  return { rows, total };
}

export async function createLedgerAccount(input: LedgerAccountInput, actorId: string, requestId: string) {
  const existing = await prisma.ledgerAccount.findUnique({ where: { code: input.code } });
  if (existing) throw conflict(`Ledger account code ${input.code} already exists`);
  const created = await prisma.ledgerAccount.create({ data: input });
  await auditLog({ actorId, action: "ledger_account.create", entityType: "LedgerAccount", entityId: created.id, diff: { code: input.code, name: input.name }, requestId });
  return created;
}

export async function listJournals(limit: number, offset: number) {
  const [rows, total] = await Promise.all([
    prisma.journalEntry.findMany({ include: { lines: { include: { account: { select: { id: true, code: true, name: true, type: true } } } } }, orderBy: { createdAt: "desc" }, take: limit, skip: offset }),
    prisma.journalEntry.count(),
  ]);
  return { rows, total };
}

function validateBalanced(lines: { debitMinor: bigint; creditMinor: bigint }[]): void {
  const debit = lines.reduce((s, l) => s + l.debitMinor, 0n);
  const credit = lines.reduce((s, l) => s + l.creditMinor, 0n);
  if (debit <= 0n || credit <= 0n) throw unprocessable("Journal totals must be greater than zero");
  if (debit !== credit) throw unprocessable(`Journal is unbalanced: debit ${debit.toString()} != credit ${credit.toString()}`);
  for (const l of lines) {
    if (l.debitMinor < 0n || l.creditMinor < 0n) throw unprocessable("Journal line amounts must not be negative");
    if (l.debitMinor > 0n && l.creditMinor > 0n) throw unprocessable("A journal line must be debit-only or credit-only");
  }
}

export async function createJournal(input: JournalInput, actorId: string, requestId: string) {
  validateBalanced(input.lines);
  const accountIds = [...new Set(input.lines.map((l) => l.accountId))];
  const found = await prisma.ledgerAccount.findMany({ where: { id: { in: accountIds } }, select: { id: true } });
  if (found.length !== accountIds.length) throw unprocessable("One or more journal line accounts do not exist");
  const created = await prisma.journalEntry.create({
    data: {
      sourceType: input.sourceType,
      sourceId: input.sourceId,
      memo: input.memo,
      status: "DRAFT",
      lines: { create: input.lines.map((l) => ({ accountId: l.accountId, debitMinor: l.debitMinor, creditMinor: l.creditMinor })) },
    },
    include: { lines: true },
  });
  await auditLog({ actorId, action: "journal.create", entityType: "JournalEntry", entityId: created.id, diff: { sourceType: input.sourceType, sourceId: input.sourceId }, requestId });
  return created;
}

export async function postJournal(id: string, actorId: string, requestId: string) {
  const entry = await prisma.journalEntry.findUnique({ where: { id }, include: { lines: true } });
  if (!entry) throw notFound("Journal entry not found");
  if (entry.status !== "DRAFT") throw conflict(`Only a DRAFT journal can be posted (current: ${entry.status})`);
  validateBalanced(entry.lines);
  const updated = await prisma.journalEntry.update({ where: { id }, data: { status: "POSTED" }, include: { lines: true } });
  await auditLog({ actorId, action: "journal.post", entityType: "JournalEntry", entityId: id, diff: { status: "POSTED" }, requestId });
  return updated;
}

export async function reverseJournal(id: string, actorId: string, requestId: string) {
  const entry = await prisma.journalEntry.findUnique({ where: { id }, include: { lines: true } });
  if (!entry) throw notFound("Journal entry not found");
  if (entry.status !== "POSTED") throw conflict(`Only a POSTED journal can be reversed (current: ${entry.status})`);
  const reversing = await prisma.$transaction(async (tx) => {
    const created = await tx.journalEntry.create({
      data: {
        sourceType: "REVERSAL",
        sourceId: entry.id,
        memo: `Reversal of journal ${entry.id}${entry.memo ? `: ${entry.memo}` : ""}`,
        status: "POSTED",
        reversesId: entry.id,
        lines: { create: entry.lines.map((l) => ({ accountId: l.accountId, debitMinor: l.creditMinor, creditMinor: l.debitMinor })) },
      },
      include: { lines: true },
    });
    await tx.journalEntry.update({ where: { id }, data: { status: "REVERSED" } });
    return created;
  });
  await auditLog({ actorId, action: "journal.reverse", entityType: "JournalEntry", entityId: id, diff: { status: "REVERSED", reversingEntryId: reversing.id }, requestId });
  return reversing;
}

// ---------- Financial periods ----------

export async function listPeriods() {
  return prisma.financialPeriod.findMany({ orderBy: { startsAt: "desc" } });
}

export async function createPeriod(input: FinancialPeriodInput, actorId: string, requestId: string) {
  const startsAt = new Date(input.startsAt);
  const endsAt = new Date(input.endsAt);
  if (startsAt >= endsAt) throw unprocessable("Financial period startsAt must be before endsAt");
  const existing = await prisma.financialPeriod.findUnique({ where: { name: input.name } });
  if (existing) throw conflict(`Financial period ${input.name} already exists`);
  const created = await prisma.financialPeriod.create({ data: { name: input.name, startsAt, endsAt } });
  await auditLog({ actorId, action: "financial_period.create", entityType: "FinancialPeriod", entityId: created.id, diff: { name: input.name }, requestId });
  return created;
}

export async function closePeriod(id: string, actorId: string, requestId: string) {
  const period = await prisma.financialPeriod.findUnique({ where: { id } });
  if (!period) throw notFound("Financial period not found");
  if (period.closedAt) throw conflict("Financial period is already closed");
  const updated = await prisma.financialPeriod.update({ where: { id }, data: { closedAt: new Date() } });
  await auditLog({ actorId, action: "financial_period.close", entityType: "FinancialPeriod", entityId: id, diff: { name: period.name, closedAt: updated.closedAt?.toISOString() }, requestId });
  return updated;
}

// ---------- Reports ----------

export async function reportSummary(from: Date | undefined, to: Date | undefined) {
  const range = from || to ? { gte: from, lte: to } : undefined;
  const postedWhere = { entry: { status: "POSTED" as const }, ...(range ? { createdAt: range } : {}) };
  const revenueAgg = await prisma.journalLine.aggregate({
    where: { ...postedWhere, account: { type: "REVENUE" } },
    _sum: { creditMinor: true, debitMinor: true },
  });
  const cogsAgg = await prisma.journalLine.aggregate({
    where: { ...postedWhere, account: { code: "5000" } },
    _sum: { debitMinor: true, creditMinor: true },
  });
  const revenue = (revenueAgg._sum.creditMinor ?? 0n) - (revenueAgg._sum.debitMinor ?? 0n);
  const cogs = (cogsAgg._sum.debitMinor ?? 0n) - (cogsAgg._sum.creditMinor ?? 0n);
  const ordersCount = await prisma.order.count({ where: range ? { createdAt: range } : {} });
  const refundsAgg = await prisma.refund.aggregate({
    where: { status: "COMPLETED", ...(range ? { createdAt: range } : {}) },
    _sum: { amountMinor: true },
  });
  const codAgg = await prisma.cODCollection.aggregate({
    where: { status: { in: ["EXPECTED", "COLLECTED"] } },
    _sum: { amountMinor: true },
  });
  return {
    from: from?.toISOString() ?? null,
    to: to?.toISOString() ?? null,
    revenueMinor: revenue.toString(),
    cogsMinor: cogs.toString(),
    grossMarginMinor: (revenue - cogs).toString(),
    ordersCount,
    refundsMinor: bigintString(refundsAgg._sum.amountMinor),
    codOutstandingMinor: bigintString(codAgg._sum.amountMinor),
  };
}

export async function reportMargins(from: Date | undefined, to: Date | undefined) {
  const items = await prisma.orderItem.findMany({
    where: { order: rangeWhere(from, to) },
    include: { order: { select: { id: true, number: true, createdAt: true, status: true } }, listing: { select: { id: true, slug: true, title: true } } },
    orderBy: { createdAt: "desc" },
    take: 500,
  });
  const rows = items.map((it) => {
    const revenue = it.lineTotalMinor;
    const cost = (it.costSnapshotMinor ?? 0n) * BigInt(it.quantity);
    return {
      orderItemId: it.id,
      orderId: it.orderId,
      orderNumber: it.order.number,
      listingId: it.listingId,
      listingTitle: it.listing.title,
      quantity: it.quantity,
      revenueMinor: revenue.toString(),
      costMinor: cost.toString(),
      marginMinor: (revenue - cost).toString(),
    };
  });
  const totalRevenue = rows.reduce((s, r) => s + BigInt(r.revenueMinor), 0n);
  const totalCost = rows.reduce((s, r) => s + BigInt(r.costMinor), 0n);
  return {
    from: from?.toISOString() ?? null,
    to: to?.toISOString() ?? null,
    totals: { revenueMinor: totalRevenue.toString(), costMinor: totalCost.toString(), marginMinor: (totalRevenue - totalCost).toString() },
    rows,
  };
}

function rangeWhere(from: Date | undefined, to: Date | undefined): { createdAt?: { gte?: Date; lte?: Date } } {
  if (!from && !to) return {};
  return { createdAt: { ...(from ? { gte: from } : {}), ...(to ? { lte: to } : {}) } };
}

// ---------- Export jobs (CSV) ----------

/** Prefix values that spreadsheet apps would treat as formulas. */
export function escapeCsvValue(value: string): string {
  const v = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
  if (/[",\n\r]/.test(v)) return `"${v.replace(/"/g, '""')}"`;
  return v;
}

function csvRow(values: (string | number)[]): string {
  return values.map((v) => escapeCsvValue(String(v))).join(",");
}

export function exportsDir(): string {
  return path.join(__dirname, "..", "..", "..", "uploads", "exports");
}

export async function listExportJobs(limit: number, offset: number) {
  const [rows, total] = await Promise.all([
    prisma.exportJob.findMany({ orderBy: { createdAt: "desc" }, take: limit, skip: offset }),
    prisma.exportJob.count(),
  ]);
  return { rows, total };
}

export async function createExportJob(type: "orders" | "inventory" | "finance", from: Date | undefined, to: Date | undefined, actorId: string, requestId: string) {
  const job = await prisma.exportJob.create({ data: { type, status: "PENDING", requestedById: actorId } });
  const dir = exportsDir();
  await mkdir(dir, { recursive: true });
  const lines: string[] = [];
  if (type === "orders") {
    lines.push(csvRow(["id", "number", "status", "paymentStatus", "totalMinor", "createdAt"]));
    const orders = await prisma.order.findMany({ where: rangeWhere(from, to), orderBy: { createdAt: "asc" }, take: 5000 });
    for (const o of orders) lines.push(csvRow([o.id, o.number, o.status, o.paymentStatus, o.totalMinor.toString(), o.createdAt.toISOString()]));
  } else if (type === "inventory") {
    lines.push(csvRow(["batchId", "variantSku", "warehouse", "onHand", "reserved", "allocated"]));
    const balances = await prisma.inventoryBalance.findMany({ include: { batch: { include: { variant: { select: { sku: true } } } }, warehouse: { select: { code: true } } }, take: 5000 });
    for (const b of balances) lines.push(csvRow([b.batchId, b.batch.variant.sku, b.warehouse.code, b.onHand, b.reserved, b.allocated]));
  } else {
    lines.push(csvRow(["entryId", "status", "accountCode", "accountName", "debitMinor", "creditMinor", "createdAt"]));
    const entries = await prisma.journalEntry.findMany({
      where: rangeWhere(from, to),
      include: { lines: { include: { account: true } } },
      orderBy: { createdAt: "asc" },
      take: 5000,
    });
    for (const e of entries) {
      for (const l of e.lines) lines.push(csvRow([e.id, e.status, l.account.code, l.account.name, l.debitMinor.toString(), l.creditMinor.toString(), e.createdAt.toISOString()]));
    }
  }
  const filePath = path.join(dir, `${job.id}.csv`);
  await new Promise<void>((resolve, reject) => {
    const stream = createWriteStream(filePath, "utf8");
    stream.on("error", reject);
    stream.on("finish", () => resolve());
    stream.write(lines.join("\n"));
    stream.end();
  });
  const updated = await prisma.exportJob.update({ where: { id: job.id }, data: { status: "COMPLETED", fileKey: `exports/${job.id}.csv` } });
  await auditLog({ actorId, action: "export_job.create", entityType: "ExportJob", entityId: job.id, diff: { type, fileKey: updated.fileKey ?? "" }, requestId });
  return updated;
}

export async function exportJobFilePath(id: string): Promise<string> {
  const job = await prisma.exportJob.findUnique({ where: { id } });
  if (!job || !job.fileKey) throw notFound("Export job not found");
  if (!/^exports\/[A-Za-z0-9-]+\.csv$/.test(job.fileKey)) throw notFound("Export file not found");
  const filePath = path.join(exportsDir(), path.basename(job.fileKey));
  try {
    await stat(filePath);
  } catch {
    throw notFound("Export file not found");
  }
  return filePath;
}

// ---------- Supplier balances ----------

export async function supplierBalances() {
  const [suppliers, poTotals, payments] = await Promise.all([
    prisma.supplier.findMany({ select: { id: true, name: true, status: true }, orderBy: { name: "asc" } }),
    prisma.purchaseOrder.groupBy({ by: ["supplierId"], _sum: { totalMinor: true } }),
    prisma.supplierPayment.groupBy({ by: ["supplierId"], _sum: { amountMinor: true } }),
  ]);
  const poMap = new Map(poTotals.map((p) => [p.supplierId, p._sum.totalMinor ?? 0n]));
  const payMap = new Map(payments.map((p) => [p.supplierId, p._sum.amountMinor ?? 0n]));
  return suppliers.map((s) => {
    const poTotal = poMap.get(s.id) ?? 0n;
    const paid = payMap.get(s.id) ?? 0n;
    return { supplierId: s.id, supplierName: s.name, status: s.status, poTotalMinor: poTotal.toString(), paidMinor: paid.toString(), balanceMinor: (poTotal - paid).toString() };
  });
}
