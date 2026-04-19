import type { ParsedReceipt } from "@trachun/shared";
import { randomUUID } from "crypto";
import { CATEGORIES, DEFAULT_CATEGORY_ID } from "@/config/categories";
import { mergeReceiptItemsByNormalizedName } from "../receipt/merge-lines";
import { saveZenmoneyTagMap, type UserRecord, type ZenmoneyTokens } from "../repos/users";
import { resolveTransactionPostingIds } from "./accounts";
import { getEnv } from "../env";
import { resolveZenmoneyBearer, zenmoneyPostDiff } from "./bearer";
import { ensureZenmoneyTagsForAppCategories, resolveTagIdForCategory } from "./category-sync";
import {
  fetchZenmoneyTagsAndMerchants,
  filterExpenseCapableTags,
  findOrCreateMerchantId,
  type ZenmoneyTag,
} from "./tags-merchants";

function nowSec() {
  return Math.floor(Date.now() / 1000);
}

/** Unix seconds from receipt `purchasedAt` (ISO or anything Date.parse accepts); falls back to now. */
function receiptTimeSec(purchasedAt: string): number {
  const ms = Date.parse(purchasedAt);
  return Number.isFinite(ms) ? Math.floor(ms / 1000) : nowSec();
}

/**
 * Zenmoney `date` is a calendar day; use the receipt instant's **local** Y-M-D so Serbian wall times
 * from `parsePursDisplayDateTime` stay on the correct fiscal day.
 */
function receiptCalendarDate(purchasedAt: string): string {
  const ms = Date.parse(purchasedAt);
  if (!Number.isFinite(ms)) return new Date().toISOString().slice(0, 10);
  const d = new Date(ms);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

export type PushZenmoneyResult = {
  response: unknown;
  /** Present when OAuth tokens were refreshed during the call */
  updatedOAuthTokens?: ZenmoneyTokens;
};

function parseOutcomeAmount(amount: string): number {
  const n = Number(String(amount).replace(",", ".").trim());
  return Number.isFinite(n) ? n : 0;
}

function categoryDefForLine(categoryId: string | undefined) {
  const id = categoryId?.trim() || DEFAULT_CATEGORY_ID;
  return CATEGORIES.find((c) => c.id === id) ?? CATEGORIES.find((c) => c.id === DEFAULT_CATEGORY_ID)!;
}

function resolveLineTagId(
  line: { categoryId?: string },
  tagMap: Record<string, string>,
  expenseTags: ZenmoneyTag[],
): string | null {
  const cat = categoryDefForLine(line.categoryId);
  const direct = tagMap[cat.id]?.trim();
  if (direct) {
    const exists = expenseTags.some((t) => t.id === direct);
    if (exists) return direct;
  }
  return resolveTagIdForCategory(cat, expenseTags, tagMap);
}

async function postMergedLinesTransactionDiff(
  bearer: string,
  receipt: ParsedReceipt,
  lines: ReturnType<typeof mergeReceiptItemsByNormalizedName>,
  merchantId: string,
  tagMap: Record<string, string>,
  expenseTags: ZenmoneyTag[],
  opts: { outcomeAccountId: string; instrumentId: number; ledgerUserId: number; bankCompanyId: number },
) {
  const ts = nowSec();
  const receiptSec = receiptTimeSec(receipt.purchasedAt);
  const date = receiptCalendarDate(receipt.purchasedAt);
  const inst = Math.trunc(opts.instrumentId);
  const bankIdStr = String(opts.bankCompanyId > 0 ? Math.trunc(opts.bankCompanyId) : 0);

  if (getEnv().ZENMONEY_DEBUG_HTTP) {
    console.log("[zenmoney] receipt → transaction time", {
      purchasedAt: receipt.purchasedAt,
      receiptSec,
      date,
      lineCount: lines.length,
    });
  }

  const txs = lines.map((line) => {
    const outcome = parseOutcomeAmount(line.total.amount);
    const tagId = resolveLineTagId(line, tagMap, expenseTags);
    const itemLabel = line.name.trim().slice(0, 4000);
    return {
      id: randomUUID(),
      changed: receiptSec,
      created: receiptSec,
      user: opts.ledgerUserId,
      deleted: false,
      hold: false,
      date,
      incomeBankID: bankIdStr,
      outcomeBankID: bankIdStr,
      income: 0,
      incomeInstrument: inst,
      incomeAccount: opts.outcomeAccountId,
      outcome,
      outcomeInstrument: inst,
      outcomeAccount: opts.outcomeAccountId,
      tag: tagId ? [tagId] : null,
      merchant: merchantId,
      payee: itemLabel.slice(0, 500),
      originalPayee: null,
      comment: itemLabel,
      mcc: null,
      reminderMarker: null,
      opIncome: 0,
      opIncomeInstrument: inst,
      opOutcome: 0,
      opOutcomeInstrument: inst,
      latitude: null,
      longitude: null,
      qrCode: null,
      parent: null,
    };
  });

  return zenmoneyPostDiff(bearer, {
    currentClientTimestamp: ts,
    serverTimestamp: 0,
    forceFetch: [],
    transaction: txs,
  });
}

/**
 * Posts receipt lines to Zenmoney: one transaction per distinct item name (merged), with merchant and category tags.
 */
export async function pushReceiptForZenmoneyUser(
  user: UserRecord,
  receipt: ParsedReceipt,
  opts: { outcomeAccountId: string; instrumentId: number; ledgerUserId?: number },
): Promise<PushZenmoneyResult> {
  if (!receipt.items.length) {
    throw new Error("Receipt has no line items to post.");
  }

  const { bearer, updatedOAuth } = await resolveZenmoneyBearer(user);
  const { ledgerUserId, bankCompanyId } = await resolveTransactionPostingIds(
    bearer,
    opts.outcomeAccountId,
    opts.ledgerUserId ?? null,
  );

  const { tagMap: ensuredMap } = await ensureZenmoneyTagsForAppCategories(bearer, ledgerUserId, user.zenmoneyTagMap);
  await saveZenmoneyTagMap(user.userId, ensuredMap);

  const { tags, merchants } = await fetchZenmoneyTagsAndMerchants(bearer);
  const expenseTags = filterExpenseCapableTags(tags, ledgerUserId);
  const merchantId = await findOrCreateMerchantId(bearer, ledgerUserId, receipt.shopName, merchants);

  const merged = mergeReceiptItemsByNormalizedName(receipt);
  const response = await postMergedLinesTransactionDiff(
    bearer,
    receipt,
    merged,
    merchantId,
    ensuredMap,
    expenseTags,
    {
      outcomeAccountId: opts.outcomeAccountId,
      instrumentId: opts.instrumentId,
      ledgerUserId,
      bankCompanyId,
    },
  );

  return { response, updatedOAuthTokens: updatedOAuth };
}
