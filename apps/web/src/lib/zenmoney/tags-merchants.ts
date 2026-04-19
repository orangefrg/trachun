import { randomUUID } from "crypto";
import type { CategoryDefinition } from "@trachun/shared";
import { zenmoneyPostDiff } from "./bearer";
import { normalizeZenTitle } from "./text";

function nowSec() {
  return Math.floor(Date.now() / 1000);
}

function asRecord(v: unknown): Record<string, unknown> | null {
  return v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : null;
}

export type ZenmoneyTag = {
  id: string;
  title: string;
  user?: number;
  deleted?: boolean;
  showIncome?: boolean;
  showOutcome?: boolean;
};

export type ZenmoneyMerchant = {
  id: string;
  title: string;
  user?: number;
  deleted?: boolean;
};

function asBool(v: unknown): boolean | undefined {
  if (v === true || v === false) return v;
  if (v === 1 || v === 0) return Boolean(v);
  return undefined;
}

export function parseTagsFromDiffResponse(json: unknown): ZenmoneyTag[] {
  const root = asRecord(json);
  if (!root) return [];
  const raw = root.tag;
  if (!Array.isArray(raw)) return [];
  const out: ZenmoneyTag[] = [];
  for (const item of raw) {
    const t = asRecord(item);
    if (!t) continue;
    if (t.deleted === true) continue;
    const id = t.id != null ? String(t.id) : "";
    if (!id) continue;
    const title = t.title != null ? String(t.title) : "";
    const zu = t.user != null && t.user !== "" ? Number(t.user) : NaN;
    out.push({
      id,
      title,
      user: Number.isFinite(zu) ? zu : undefined,
      deleted: t.deleted === true,
      showIncome: asBool(t.showIncome),
      showOutcome: asBool(t.showOutcome),
    });
  }
  return out;
}

export function parseMerchantsFromDiffResponse(json: unknown): ZenmoneyMerchant[] {
  const root = asRecord(json);
  if (!root) return [];
  const raw = root.merchant;
  if (!Array.isArray(raw)) return [];
  const out: ZenmoneyMerchant[] = [];
  for (const item of raw) {
    const m = asRecord(item);
    if (!m) continue;
    if (m.deleted === true) continue;
    const id = m.id != null ? String(m.id) : "";
    if (!id) continue;
    const title = m.title != null ? String(m.title) : "";
    const zu = m.user != null && m.user !== "" ? Number(m.user) : NaN;
    out.push({
      id,
      title,
      user: Number.isFinite(zu) ? zu : undefined,
      deleted: m.deleted === true,
    });
  }
  return out;
}

/** Tags that can be used for expenses (ignore income-only categories). */
export function filterExpenseCapableTags(tags: ZenmoneyTag[], ledgerUserId: number): ZenmoneyTag[] {
  const zuid = Math.trunc(ledgerUserId);
  return tags.filter((t) => {
    if (t.user != null && Number.isFinite(t.user) && Math.trunc(t.user) !== zuid) return false;
    if (t.showIncome === true && t.showOutcome === false) return false;
    return t.showOutcome !== false;
  });
}

export async function fetchZenmoneyTagsAndMerchants(bearer: string): Promise<{
  tags: ZenmoneyTag[];
  merchants: ZenmoneyMerchant[];
}> {
  const ts = nowSec();
  const json = await zenmoneyPostDiff(bearer, {
    currentClientTimestamp: ts,
    serverTimestamp: 0,
    forceFetch: ["tag", "merchant"],
  });
  return {
    tags: parseTagsFromDiffResponse(json),
    merchants: parseMerchantsFromDiffResponse(json),
  };
}

export function newOutcomeTagRecord(
  cat: CategoryDefinition,
  ledgerUserId: number,
  ts: number,
): Record<string, unknown> {
  return {
    id: randomUUID(),
    changed: ts,
    user: Math.trunc(ledgerUserId),
    title: cat.label.slice(0, 500),
    parent: null,
    icon: null,
    picture: null,
    color: null,
    showIncome: false,
    showOutcome: true,
    budgetIncome: false,
    budgetOutcome: true,
    required: null,
  };
}

export function newMerchantRecord(title: string, ledgerUserId: number, ts: number): Record<string, unknown> {
  return {
    id: randomUUID(),
    changed: ts,
    user: Math.trunc(ledgerUserId),
    title: title.trim().slice(0, 500),
  };
}

function merchantBelongsToLedger(m: ZenmoneyMerchant, ledgerUserId: number): boolean {
  if (m.user == null || !Number.isFinite(m.user)) return true;
  return Math.trunc(m.user) === Math.trunc(ledgerUserId);
}

/**
 * Finds a merchant by title for this ledger user, or creates one and returns its id (client-generated UUID).
 */
export async function findOrCreateMerchantId(
  bearer: string,
  ledgerUserId: number,
  shopTitle: string,
  merchants: ZenmoneyMerchant[],
): Promise<string> {
  const zuid = Math.trunc(ledgerUserId);
  const key = normalizeZenTitle(shopTitle);
  const hit = merchants.find((m) => merchantBelongsToLedger(m, zuid) && normalizeZenTitle(m.title) === key);
  if (hit) return hit.id;
  const ts = nowSec();
  const rec = newMerchantRecord(shopTitle, zuid, ts);
  await zenmoneyPostDiff(bearer, {
    currentClientTimestamp: ts,
    serverTimestamp: 0,
    merchant: [rec],
  });
  return String(rec.id);
}
