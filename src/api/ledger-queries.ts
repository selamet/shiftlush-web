/**
 * The ledger (F0): accounts (cari), cash and bank accounts, suppliers, the
 * documents that post money, the statement and the finance summary.
 *
 * Every money document is created with an Idempotency-Key: a press repeated on
 * a poor connection must not take the same payment twice. Nothing here edits
 * or deletes a movement — a document is cancelled, which posts its reversal.
 */
import { queryOptions } from "@tanstack/react-query";
import type { components } from "@/api/generated";
import { api } from "@/api/client";
import type { ListParams, Paginated } from "@/api/queries";

type Schemas = components["schemas"];

export type LedgerAccount = Schemas["AccountRead"];
export type LedgerAccountDetail = Schemas["AccountDetail"];
export type LedgerTotals = { receivables: string; payables: string; net: string };
export type Statement = Schemas["Statement"];
export type StatementRow = Schemas["StatementRow"];
export type OpenInvoice = Schemas["OpenInvoice"];
export type CashAccount = Schemas["CashAccountRead"];
export type CashAccountItem = Schemas["CashAccountListItem"];
export type CashAccountWrite = Schemas["CashAccountWriteRequest"];
export type Movement = Schemas["Movement"];
export type Supplier = Schemas["SupplierRead"];
export type SupplierWrite = Schemas["SupplierWriteRequest"];
export type FinanceSummary = Schemas["FinanceSummary"];
export type FinancePeriod = Schemas["PeriodEnum"];
export type LedgerSettings = Schemas["LedgerSettings"];
export type CollectionCreate = Schemas["CollectionCreateRequest"];
export type PaymentOutCreate = Schemas["PaymentOutCreateRequest"];
export type ManualEntryCreate = Schemas["ManualEntryCreateRequest"];
export type TransferCreate = Schemas["TransferCreateRequest"];
export type OpeningBalanceCreate = Schemas["OpeningBalanceCreateRequest"];
export type OpeningBalance = Schemas["OpeningBalanceRead"];
export type FieldCollection = Schemas["FieldCollectionRead"];
export type FieldCollectionCreate = Schemas["FieldCollectionCreateRequest"];
export type Pocket = Schemas["Pocket"];
export type HandoverCreate = Schemas["HandoverCreateRequest"];

export type AccountPage = Paginated<LedgerAccount> & { totals: LedgerTotals };

export const ledgerKeys = {
  all: ["ledger"] as const,
  accounts: (params: ListParams) => ["ledger", "accounts", params] as const,
  account: (id: string) => ["ledger", "account", id] as const,
  statement: (id: string, start: string, end: string) => ["ledger", "statement", id, start, end] as const,
  openInvoices: (id: string) => ["ledger", "open-invoices", id] as const,
  cashAccounts: ["ledger", "cash-accounts"] as const,
  cashMovements: (id: string, params: ListParams) => ["ledger", "cash-movements", id, params] as const,
  suppliers: (params: ListParams) => ["ledger", "suppliers", params] as const,
  summary: (period: string) => ["ledger", "summary", period] as const,
  settings: ["ledger", "settings"] as const,
  openings: ["ledger", "opening-balances"] as const,
  fieldCollections: (params: ListParams) => ["ledger", "field-collections", params] as const,
  pocket: ["ledger", "pocket"] as const,
} as const;

const ALL = { page_size: 100 };

export function ledgerAccountsQuery(params: ListParams = {}) {
  return queryOptions({
    queryKey: ledgerKeys.accounts(params),
    queryFn: ({ signal }) => api.get<AccountPage>("/ledger/accounts/", { query: params, signal }),
    placeholderData: (previous) => previous,
  });
}

export function ledgerAccountQuery(id: string) {
  return queryOptions({
    queryKey: ledgerKeys.account(id),
    queryFn: ({ signal }) => api.get<LedgerAccountDetail>(`/ledger/accounts/${id}/`, { signal }),
  });
}

export function statementQuery(id: string, start: string, end: string) {
  return queryOptions({
    queryKey: ledgerKeys.statement(id, start, end),
    queryFn: ({ signal }) =>
      api.get<Statement>(`/ledger/accounts/${id}/statement/`, { query: { start, end }, signal }),
    placeholderData: (previous) => previous,
  });
}

export function openInvoicesQuery(id: string) {
  return queryOptions({
    queryKey: ledgerKeys.openInvoices(id),
    queryFn: ({ signal }) => api.get<OpenInvoice[]>(`/ledger/accounts/${id}/open-invoices/`, { signal }),
  });
}

export function fetchStatementPdf(id: string, start: string, end: string) {
  return api.getFile(`/ledger/accounts/${id}/statement.pdf/`, { query: { start, end } });
}

export function fetchStatementCsv(id: string, start: string, end: string) {
  return api.getFile(`/ledger/accounts/${id}/statement.csv/`, { query: { start, end } });
}

export function sendStatement(id: string, start: string, end: string) {
  return api.post<Schemas["StatementSent"]>(`/ledger/accounts/${id}/statement/send/`, { start, end });
}

/** Every cash account the firm has, active or not: a handful, one page. */
export function cashAccountsQuery() {
  return queryOptions({
    queryKey: ledgerKeys.cashAccounts,
    queryFn: ({ signal }) => api.get<Paginated<CashAccountItem>>("/ledger/cash-accounts/", { query: ALL, signal }),
  });
}

export function cashMovementsQuery(id: string, params: ListParams = {}) {
  return queryOptions({
    queryKey: ledgerKeys.cashMovements(id, params),
    queryFn: ({ signal }) =>
      api.get<Paginated<Movement>>(`/ledger/cash-accounts/${id}/movements/`, { query: params, signal }),
    placeholderData: (previous) => previous,
  });
}

export function createCashAccount(body: CashAccountWrite) {
  return api.post<CashAccount>("/ledger/cash-accounts/", body);
}

export function updateCashAccount(id: string, body: Partial<CashAccountWrite>) {
  return api.patch<CashAccount>(`/ledger/cash-accounts/${id}/`, body);
}

export function suppliersQuery(params: ListParams = ALL) {
  return queryOptions({
    queryKey: ledgerKeys.suppliers(params),
    queryFn: ({ signal }) => api.get<Paginated<Supplier>>("/ledger/suppliers/", { query: params, signal }),
    placeholderData: (previous) => previous,
  });
}

export function createSupplier(body: SupplierWrite) {
  return api.post<Supplier>("/ledger/suppliers/", body);
}

export function updateSupplier(id: string, body: Partial<SupplierWrite>) {
  return api.patch<Supplier>(`/ledger/suppliers/${id}/`, body);
}

export function financeSummaryQuery(period: FinancePeriod) {
  return queryOptions({
    queryKey: ledgerKeys.summary(period),
    queryFn: ({ signal }) => api.get<FinanceSummary>("/ledger/finance/summary/", { query: { period }, signal }),
    placeholderData: (previous) => previous,
  });
}

export function ledgerSettingsQuery() {
  return queryOptions({
    queryKey: ledgerKeys.settings,
    queryFn: ({ signal }) => api.get<LedgerSettings>("/ledger/settings/", { signal }),
  });
}

export function updateLedgerSettings(body: { closed_through?: string | null; field_collection_limit?: string | null }) {
  return api.patch<LedgerSettings>("/ledger/settings/", body);
}

export function openingBalancesQuery() {
  return queryOptions({
    queryKey: ledgerKeys.openings,
    queryFn: ({ signal }) =>
      api.get<Paginated<OpeningBalance>>("/ledger/opening-balances/", { query: ALL, signal }),
  });
}

export function createCollection(body: CollectionCreate, idempotencyKey: string) {
  return api.post<Schemas["CollectionRead"]>("/ledger/collections/", body, { idempotencyKey });
}

export function createPaymentOut(body: PaymentOutCreate, idempotencyKey: string) {
  return api.post<Schemas["PaymentOutRead"]>("/ledger/payments-out/", body, { idempotencyKey });
}

export function createManualEntry(body: ManualEntryCreate, idempotencyKey: string) {
  return api.post<Schemas["ManualEntryRead"]>("/ledger/manual-entries/", body, { idempotencyKey });
}

export function createTransfer(body: TransferCreate, idempotencyKey: string) {
  return api.post<Schemas["TransferRead"]>("/ledger/transfers/", body, { idempotencyKey });
}

export function createOpeningBalance(body: OpeningBalanceCreate, idempotencyKey: string) {
  return api.post<OpeningBalance>("/ledger/opening-balances/", body, { idempotencyKey });
}

/** The cancel endpoint of each document a movement can come from. */
const CANCEL_PATH: Record<string, string> = {
  "ledger.collection": "collections",
  "ledger.paymentout": "payments-out",
  "ledger.manualentry": "manual-entries",
  "ledger.transfer": "transfers",
  "ledger.openingbalance": "opening-balances",
};

export function cancellableDocument(documentType: string): boolean {
  return documentType in CANCEL_PATH;
}

export function cancelDocument(documentType: string, id: string) {
  const segment = CANCEL_PATH[documentType];
  if (segment === "collections") return api.post<unknown>(`/ledger/collections/${id}/cancel/`);
  if (segment === "payments-out") return api.post<unknown>(`/ledger/payments-out/${id}/cancel/`);
  if (segment === "manual-entries") return api.post<unknown>(`/ledger/manual-entries/${id}/cancel/`);
  if (segment === "transfers") return api.post<unknown>(`/ledger/transfers/${id}/cancel/`);
  if (segment === "opening-balances") return api.post<unknown>(`/ledger/opening-balances/${id}/cancel/`);
  return Promise.reject(new Error(`No cancel for ${documentType}`));
}

// F1: collecting in the field -------------------------------------------------

/** The caller's own collections; whoever reads the ledger gets everyone's. */
export function fieldCollectionsQuery(params: ListParams = {}) {
  return queryOptions({
    queryKey: ledgerKeys.fieldCollections(params),
    queryFn: ({ signal }) => api.get<Paginated<FieldCollection>>("/ledger/field-collections/", { query: params, signal }),
  });
}

/** What the caller holds now, and what they collected today. */
export function pocketQuery() {
  return queryOptions({
    queryKey: ledgerKeys.pocket,
    queryFn: ({ signal }) => api.get<Pocket>("/ledger/field-collections/pocket/", { signal }),
  });
}

/** Sent from the outbox, its entry id as the key, so a retry records it once. */
export function createFieldCollection(body: FieldCollectionCreate, idempotencyKey: string) {
  return api.post<FieldCollection>("/ledger/field-collections/", body, { idempotencyKey });
}

export function fetchReceipt(id: string) {
  return api.getFile(`/ledger/field-collections/${id}/receipt/`);
}

export function recordHandover(body: HandoverCreate, idempotencyKey: string) {
  return api.post<Schemas["TransferRead"]>("/ledger/handovers/", body, { idempotencyKey });
}

