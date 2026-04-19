import type { UserRecord } from "../repos/users";
import { zenmoneyMinimalDiffBody, zenmoneyPostDiff } from "./bearer";

export type ZenmoneyAccountOption = {
  id: string;
  title: string;
  instrument: number;
  /** Zenmoney `User.id` (integer) — required on `Transaction.user` when posting. */
  ledgerUserId?: number;
  /** Zenmoney `Company.id` (bank) from `account.company` — used for `incomeBankID` / `outcomeBankID`. */
  companyId?: number;
  /** e.g. SimpleAccount, etc. when present */
  role?: string;
};

function asRecord(v: unknown): Record<string, unknown> | null {
  return v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : null;
}

export function parseAccountsFromDiffResponse(json: unknown): ZenmoneyAccountOption[] {
  const root = asRecord(json);
  if (!root) return [];
  const raw = root.account;
  if (!Array.isArray(raw)) return [];
  const out: ZenmoneyAccountOption[] = [];
  for (const item of raw) {
    const a = asRecord(item);
    if (!a) continue;
    if (a.deleted === true) continue;
    const id = a.id != null ? String(a.id) : "";
    if (!id) continue;
    const title = a.title != null ? String(a.title) : "Account";
    const instrument = Number(a.instrument);
    if (!Number.isFinite(instrument)) continue;
    const zu = a.user != null && a.user !== "" ? Number(a.user) : NaN;
    const co = a.company != null && a.company !== "" ? Number(a.company) : NaN;
    out.push({
      id,
      title,
      instrument,
      ledgerUserId: Number.isFinite(zu) ? zu : undefined,
      companyId: Number.isFinite(co) && co > 0 ? Math.trunc(co) : undefined,
      role: a.role != null ? String(a.role) : undefined,
    });
  }
  return out;
}

/**
 * Loads accounts from Zenmoney. Tries the same minimal diff sync as token validation first (often returns `account`
 * in the payload). If that yields no accounts, retries with forceFetch (some clients only populate via forceFetch).
 */
export async function fetchZenmoneyAccounts(bearer: string): Promise<ZenmoneyAccountOption[]> {
  const minimal = await zenmoneyPostDiff(bearer, zenmoneyMinimalDiffBody());
  const fromMinimal = parseAccountsFromDiffResponse(minimal);
  if (fromMinimal.length > 0) return fromMinimal;

  const ts = Math.floor(Date.now() / 1000);
  const withFetch = await zenmoneyPostDiff(bearer, {
    currentClientTimestamp: ts,
    serverTimestamp: 0,
    forceFetch: ["account", "instrument"],
  });
  return parseAccountsFromDiffResponse(withFetch);
}

/** First non-deleted `user` id from a diff payload (family / multi-profile fallback). */
export function parsePrimaryZenmoneyUserId(json: unknown): number | null {
  const root = asRecord(json);
  if (!root) return null;
  const raw = root.user;
  if (!Array.isArray(raw)) return null;
  for (const item of raw) {
    const u = asRecord(item);
    if (!u || u.deleted === true) continue;
    const id = Number(u.id);
    if (Number.isFinite(id)) return id;
  }
  return null;
}

export type ResolvedTransactionIds = {
  ledgerUserId: number;
  /** `Company.id` for bank-linked accounts; `0` for cash / no bank (Zenmoney `incomeBankID` / `outcomeBankID`). */
  bankCompanyId: number;
};

/**
 * Resolves `Transaction.user` and bank company ids for posting. Uses one accounts fetch when possible.
 * Zenmoney validates `incomeBankID` / `outcomeBankID` on new transactions (undocumented; see ZenPlugins #378).
 */
/**
 * Zenmoney tag/merchant entities are scoped by `User.id` (ledger user). Uses saved account when possible.
 */
export async function resolveLedgerUserIdForUser(user: UserRecord, bearer: string): Promise<number> {
  const cached = user.zenmoneyOutcomeLedgerUserId;
  if (cached != null && Number.isFinite(cached)) return Math.trunc(cached);
  const accId = user.zenmoneyOutcomeAccountId?.trim();
  if (accId) {
    const r = await resolveTransactionPostingIds(bearer, accId, null);
    return r.ledgerUserId;
  }
  const minimal = await zenmoneyPostDiff(bearer, zenmoneyMinimalDiffBody());
  const z = parsePrimaryZenmoneyUserId(minimal);
  if (z == null || !Number.isFinite(z)) {
    throw new Error(
      "Could not resolve Zenmoney profile user id. Save an expense account or verify your Zenmoney token.",
    );
  }
  return z;
}

export async function resolveTransactionPostingIds(
  bearer: string,
  outcomeAccountId: string,
  cachedLedgerUserId?: number | null,
): Promise<ResolvedTransactionIds> {
  const accounts = await fetchZenmoneyAccounts(bearer);
  const hit = accounts.find((a) => a.id === outcomeAccountId);

  let ledgerUserId: number | undefined =
    cachedLedgerUserId != null && Number.isFinite(cachedLedgerUserId)
      ? Math.trunc(cachedLedgerUserId)
      : undefined;
  if (ledgerUserId == null && hit?.ledgerUserId != null && Number.isFinite(hit.ledgerUserId)) {
    ledgerUserId = Math.trunc(hit.ledgerUserId);
  }
  if (ledgerUserId == null) {
    const minimal = await zenmoneyPostDiff(bearer, zenmoneyMinimalDiffBody());
    const fromUsers = parsePrimaryZenmoneyUserId(minimal);
    if (fromUsers != null) ledgerUserId = fromUsers;
  }
  if (ledgerUserId == null || !Number.isFinite(ledgerUserId)) {
    throw new Error("Could not resolve Zenmoney ledger user id (account.user missing). Re-save your expense account.");
  }

  const bankCompanyId =
    hit?.companyId != null && Number.isFinite(hit.companyId) && hit.companyId > 0 ? Math.trunc(hit.companyId) : 0;

  return { ledgerUserId, bankCompanyId };
}
