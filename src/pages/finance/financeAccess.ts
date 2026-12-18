import { apiData } from "../../lib/api";

export const financeBase = "/api/v1/finance";
export const financePageSize = 25;
export type FinanceAvailability =
  | { state: "checking" }
  | { state: "error" }
  | { state: "ready"; eligible: boolean; available: boolean };
export type Section = "reconciliation" | "three-way-match" | "exceptions";
export type FinancePage = { items: FinanceRecord[]; limit: number; offset: number; hasMore: boolean };
type ValueKind = "reference" | "identifier" | "status" | "currency" | "decimal" | "time";
export type Field = { name: string; label: string; kind: ValueKind };
export type FinanceRecord = Record<string, string | null> & { id: string };

const field = (name: string, label: string, kind: ValueKind): Field => ({ name, label, kind });
const reference = field("reference", "Reference", "reference");
const status = field("status", "Status", "status");
export const financeSections = {
  reconciliation: {
    title: "Reconciliation logs",
    help: "Review recorded matching outcomes and the score saved for each result.",
    empty: "No reconciliation records have been recorded for this workspace.",
    fields: [reference, status, field("matchedAt", "Matched at", "time"), field("score", "Match score", "decimal")],
  },
  "three-way-match": {
    title: "Three-Way Match",
    help: "Compare recorded provider, ledger, and settlement amounts. Deltas are reported by Core; unrecorded values are not estimated.",
    empty: "No settlement evidence has been recorded for this workspace.",
    fields: [reference, status, field("currency", "Currency", "currency"), field("providerAmount", "Provider", "decimal"),
      field("ledgerAmount", "Ledger", "decimal"), field("settlementAmount", "Settlement", "decimal"),
      field("providerLedgerDelta", "Provider vs ledger", "decimal"), field("providerSettlementDelta", "Provider vs settlement", "decimal"),
      field("asOf", "Evidence as of", "time")],
  },
  exceptions: {
    title: "Exception queue",
    help: "Inspect recorded exceptions and their severity. This queue is read-only; actions remain in the authorized operations workflow.",
    empty: "No exceptions have been recorded for this workspace.",
    fields: [reference, status, field("severity", "Severity", "status"), field("type", "Type", "status"), field("detectedAt", "Detected at", "time")],
  },
} satisfies Record<Section, { title: string; help: string; empty: string; fields: Field[] }>;

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value && typeof value === "object" && !Array.isArray(value));
}
export async function readFinanceAvailability(signal: AbortSignal): Promise<FinanceAvailability> {
  const input = await apiData<unknown>(financeBase + "/availability", { signal });
  if (!isRecord(input) || typeof input.eligible !== "boolean" || typeof input.available !== "boolean"
    || (!input.eligible && input.available)) throw new Error("Unexpected finance availability");
  return { state: "ready", eligible: input.eligible, available: input.available };
}

function checkedColumn(value: unknown, kind: ValueKind): string | null {
  if (value === null) return null;
  if (typeof value === "number" && ((kind === "decimal" && Number.isFinite(value)) || (kind === "identifier" && Number.isSafeInteger(value)))) return String(value);
  if (typeof value !== "string" || !value || value.length > 240 || /[\u0000-\u001f\u007f]/.test(value)) return null;
  if (kind === "decimal" && !/^-?\d+(?:\.\d+)?(?:[Ee][+-]?\d{1,3})?$/.test(value)) return null;
  if (kind === "currency" && !/^[A-Z]{3}$/.test(value)) return null;
  if (kind === "time" && (!/^\d{4}-\d{2}-\d{2}T/.test(value) || !Number.isFinite(Date.parse(value)))) return null;
  if (kind === "status" && !/^[\w .:/()-]+$/.test(value)) return null;
  return value;
}
export function parseFinancePage(input: unknown, section: Section, offset: number): FinancePage {
  if (!isRecord(input) || !Array.isArray(input.items) || input.limit !== financePageSize || input.offset !== offset
    || typeof input.hasMore !== "boolean" || input.items.length > financePageSize
    || (input.hasMore && !input.items.length)) throw new Error("Unexpected finance records response");
  const seen = new Set<string>();
  const items = input.items.map((item): FinanceRecord => {
    if (!isRecord(item)) throw new Error("Invalid finance record");
    const id = checkedColumn(item.id, "identifier");
    if (!id || seen.has(id)) throw new Error("Unusable finance record identifier");
    seen.add(id);
    const result: FinanceRecord = { id };
    for (const column of financeSections[section].fields) result[column.name] = checkedColumn(item[column.name], column.kind);
    return result;
  });
  return { items, limit: financePageSize, offset, hasMore: input.hasMore };
}

export async function verifyFinanceExport(file: Blob, section: Section, format: "csv" | "json"): Promise<void> {
  const mime = file.type.toLowerCase().split(";", 1)[0];
  if (!file.size || file.size > 16 * 1024 * 1024 || (format === "json" ? mime !== "application/json" : !["text/csv", "application/csv"].includes(mime))) {
    throw new Error("Unexpected file format or size");
  }
  const fields = ["id", ...financeSections[section].fields.map((column) => column.name)];
  if (format === "csv") {
    // Developer API projects these exact columns and escapes formula-like strings.
    const header = (await file.slice(0, 1024).text()).split(/\r?\n/, 1)[0];
    if (header !== fields.join(",")) throw new Error("Unexpected export columns");
    return;
  }
  const rows: unknown = JSON.parse(await file.text());
  if (!Array.isArray(rows) || rows.length > 1000 || !rows.every((row) => isRecord(row)
    && (typeof row.id === "string" || (typeof row.id === "number" && Number.isSafeInteger(row.id)))
    && Object.keys(row).every((key) => fields.includes(key) && (row[key] === null || typeof row[key] === "string"
      || (typeof row[key] === "number" && Number.isFinite(row[key])))))) throw new Error("Unexpected export structure");
}
