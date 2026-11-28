import { Router } from "express";
import { asyncHandler, notFound, pageMeta, pagination, unprocessable } from "../../lib/http";
import { requireAuth, requirePermission } from "../../middleware/auth";
import {
  createCreditNote,
  createExpense,
  createExportJob,
  createJournal,
  createLedgerAccount,
  createPeriod,
  closePeriod,
  decideExpense,
  exportJobFilePath,
  getExpense,
  getInvoice,
  issueInvoice,
  listCreditNotes,
  listExpenses,
  listExportJobs,
  listInvoices,
  listJournals,
  listLedgerAccounts,
  listPeriods,
  postJournal,
  reportMargins,
  reportSummary,
  reverseJournal,
  supplierBalances,
} from "./service";
import { creditNoteSchema, expenseSchema, exportJobSchema, financialPeriodSchema, journalSchema, ledgerAccountSchema } from "./schemas";

export const financeRouter = Router();

function parseRange(req: { query: Record<string, unknown> }): { from?: Date; to?: Date } {
  const fromRaw = typeof req.query.from === "string" ? req.query.from : undefined;
  const toRaw = typeof req.query.to === "string" ? req.query.to : undefined;
  const from = fromRaw ? new Date(fromRaw) : undefined;
  const to = toRaw ? new Date(toRaw) : undefined;
  if ((fromRaw && Number.isNaN(from?.getTime())) || (toRaw && Number.isNaN(to?.getTime()))) {
    throw unprocessable("from/to must be valid ISO dates");
  }
  return { from, to };
}

// ---------- Invoices ----------
financeRouter.get("/admin/invoices", requireAuth, requirePermission("finance.read"), asyncHandler(async (req, res) => {
  const { limit, offset } = pagination(req);
  const status = typeof req.query.status === "string" ? req.query.status : undefined;
  const { rows, total } = await listInvoices(status, limit, offset);
  res.json({ data: rows, meta: pageMeta(total, limit, offset) });
}));

financeRouter.get("/admin/invoices/:id", requireAuth, requirePermission("finance.read"), asyncHandler(async (req, res) => {
  res.json({ data: await getInvoice(req.params.id as string) });
}));

financeRouter.post("/admin/invoices/:id/issue", requireAuth, requirePermission("finance.approve"), asyncHandler(async (req, res) => {
  res.json({ data: await issueInvoice(req.params.id as string, req.userId as string, req.requestId) });
}));

// NOTE: no PATCH /admin/invoices — an issued invoice is immutable by design.

// ---------- Credit notes ----------
financeRouter.post("/admin/credit-notes", requireAuth, requirePermission("finance.create"), asyncHandler(async (req, res) => {
  const body = creditNoteSchema.parse(req.body);
  res.status(201).json({ data: await createCreditNote(body, req.userId as string, req.requestId) });
}));

financeRouter.get("/admin/credit-notes", requireAuth, requirePermission("finance.read"), asyncHandler(async (req, res) => {
  const { limit, offset } = pagination(req);
  const { rows, total } = await listCreditNotes(limit, offset);
  res.json({ data: rows, meta: pageMeta(total, limit, offset) });
}));

// ---------- Expenses ----------
financeRouter.get("/admin/expenses", requireAuth, requirePermission("finance.read"), asyncHandler(async (req, res) => {
  const { limit, offset } = pagination(req);
  const { rows, total } = await listExpenses(limit, offset);
  res.json({ data: rows, meta: pageMeta(total, limit, offset) });
}));

financeRouter.get("/admin/expenses/:id", requireAuth, requirePermission("finance.read"), asyncHandler(async (req, res) => {
  res.json({ data: await getExpense(req.params.id as string) });
}));

financeRouter.post("/admin/expenses", requireAuth, requirePermission("finance.create"), asyncHandler(async (req, res) => {
  const body = expenseSchema.parse(req.body);
  res.status(201).json({ data: await createExpense(body, req.userId as string, req.requestId) });
}));

financeRouter.post("/admin/expenses/:id/approve", requireAuth, requirePermission("finance.approve"), asyncHandler(async (req, res) => {
  res.json({ data: await decideExpense(req.params.id as string, true, req.userId as string, req.requestId) });
}));

financeRouter.post("/admin/expenses/:id/reject", requireAuth, requirePermission("finance.approve"), asyncHandler(async (req, res) => {
  res.json({ data: await decideExpense(req.params.id as string, false, req.userId as string, req.requestId) });
}));

// ---------- Ledger ----------
financeRouter.get("/admin/ledger/accounts", requireAuth, requirePermission("finance.read"), asyncHandler(async (req, res) => {
  const { limit, offset } = pagination(req);
  const { rows, total } = await listLedgerAccounts(limit, offset);
  res.json({ data: rows, meta: pageMeta(total, limit, offset) });
}));

financeRouter.post("/admin/ledger/accounts", requireAuth, requirePermission("finance.create"), asyncHandler(async (req, res) => {
  const body = ledgerAccountSchema.parse(req.body);
  res.status(201).json({ data: await createLedgerAccount(body, req.userId as string, req.requestId) });
}));

financeRouter.get("/admin/ledger/journals", requireAuth, requirePermission("finance.read"), asyncHandler(async (req, res) => {
  const { limit, offset } = pagination(req);
  const { rows, total } = await listJournals(limit, offset);
  res.json({ data: rows, meta: pageMeta(total, limit, offset) });
}));

financeRouter.post("/admin/ledger/journals", requireAuth, requirePermission("finance.create"), asyncHandler(async (req, res) => {
  const body = journalSchema.parse(req.body);
  res.status(201).json({ data: await createJournal(body, req.userId as string, req.requestId) });
}));

financeRouter.post("/admin/ledger/journals/:id/post", requireAuth, requirePermission("finance.approve"), asyncHandler(async (req, res) => {
  res.json({ data: await postJournal(req.params.id as string, req.userId as string, req.requestId) });
}));

financeRouter.post("/admin/ledger/journals/:id/reverse", requireAuth, requirePermission("finance.approve"), asyncHandler(async (req, res) => {
  res.status(201).json({ data: await reverseJournal(req.params.id as string, req.userId as string, req.requestId) });
}));

// ---------- Financial periods ----------
financeRouter.get("/admin/financial-periods", requireAuth, requirePermission("finance.read"), asyncHandler(async (req, res) => {
  res.json({ data: await listPeriods() });
}));

financeRouter.post("/admin/financial-periods", requireAuth, requirePermission("finance.create"), asyncHandler(async (req, res) => {
  const body = financialPeriodSchema.parse(req.body);
  res.status(201).json({ data: await createPeriod(body, req.userId as string, req.requestId) });
}));

financeRouter.post("/admin/financial-periods/:id/close", requireAuth, requirePermission("finance.approve"), asyncHandler(async (req, res) => {
  res.json({ data: await closePeriod(req.params.id as string, req.userId as string, req.requestId) });
}));

// ---------- Reports ----------
financeRouter.get("/admin/reports/summary", requireAuth, requirePermission("finance.read"), asyncHandler(async (req, res) => {
  const { from, to } = parseRange(req);
  res.json({ data: await reportSummary(from, to) });
}));

financeRouter.get("/admin/reports/margins", requireAuth, requirePermission("finance.read"), asyncHandler(async (req, res) => {
  const { from, to } = parseRange(req);
  res.json({ data: await reportMargins(from, to) });
}));

// ---------- Export jobs ----------
financeRouter.get("/admin/export-jobs", requireAuth, requirePermission("finance.read"), asyncHandler(async (req, res) => {
  const { limit, offset } = pagination(req);
  const { rows, total } = await listExportJobs(limit, offset);
  res.json({ data: rows, meta: pageMeta(total, limit, offset) });
}));

financeRouter.post("/admin/export-jobs", requireAuth, requirePermission("finance.export"), asyncHandler(async (req, res) => {
  const body = exportJobSchema.parse(req.body);
  const from = body.from ? new Date(body.from) : undefined;
  const to = body.to ? new Date(body.to) : undefined;
  res.status(201).json({ data: await createExportJob(body.type, from, to, req.userId as string, req.requestId) });
}));

financeRouter.get("/admin/export-jobs/:id/download", requireAuth, requirePermission("finance.export"), asyncHandler(async (req, res) => {
  const filePath = await exportJobFilePath(req.params.id as string);
  res.download(filePath, `${req.params.id}.csv`, (err) => {
    if (err && !res.headersSent) res.status(404).json({ error: { code: "NOT_FOUND", message: "Export file not found", requestId: req.requestId } });
  });
}));

// ---------- Supplier balances (read-only view over procurement data) ----------
financeRouter.get("/admin/finance/supplier-balances", requireAuth, requirePermission("finance.read"), asyncHandler(async (_req, res) => {
  res.json({ data: await supplierBalances() });
}));
