import { z } from "zod";

// Money input: integer paisa as a number or a digit string. Never a float.
export const paisaSchema = z
  .union([z.number().int(), z.string().regex(/^\d+$/, "must be an integer number of paisa")])
  .transform((v) => BigInt(v));

export const creditNoteSchema = z.object({
  invoiceId: z.string().uuid(),
  amountMinor: paisaSchema,
  reason: z.string().trim().min(3).max(500),
});

export const expenseSchema = z.object({
  category: z.string().trim().min(2).max(100),
  description: z.string().trim().max(1000).optional(),
  amountMinor: paisaSchema,
});

export const ledgerAccountSchema = z.object({
  code: z.string().trim().min(1).max(20),
  name: z.string().trim().min(2).max(200),
  type: z.enum(["ASSET", "LIABILITY", "EQUITY", "REVENUE", "EXPENSE"]),
});

export const journalLineSchema = z.object({
  accountId: z.string().uuid(),
  debitMinor: paisaSchema,
  creditMinor: paisaSchema,
});

export const journalSchema = z.object({
  sourceType: z.string().trim().min(2).max(100),
  sourceId: z.string().uuid(),
  memo: z.string().trim().max(1000).optional(),
  lines: z.array(journalLineSchema).min(2, "a journal needs at least two lines"),
});

export const financialPeriodSchema = z.object({
  name: z.string().trim().min(2).max(100),
  startsAt: z.string().datetime(),
  endsAt: z.string().datetime(),
});

export const exportJobSchema = z.object({
  type: z.enum(["orders", "inventory", "finance"]),
  from: z.string().datetime().optional(),
  to: z.string().datetime().optional(),
});

export type CreditNoteInput = z.infer<typeof creditNoteSchema>;
export type ExpenseInput = z.infer<typeof expenseSchema>;
export type LedgerAccountInput = z.infer<typeof ledgerAccountSchema>;
export type JournalInput = z.infer<typeof journalSchema>;
export type FinancialPeriodInput = z.infer<typeof financialPeriodSchema>;
export type ExportJobInput = z.infer<typeof exportJobSchema>;
