import { NextResponse } from "next/server";
import { z } from "zod";
import type { ParsedReceipt } from "@trachun/shared";
import { receiptFingerprint } from "@/lib/receipt/fingerprint";
import { categorizeReceiptItems } from "@/lib/receipt/categorize-receipt-items";
import { markReceiptPosted, wasReceiptPosted } from "@/lib/repos/receipts";
import {
  getUserById,
  requireZenmoneyAccountSelection,
  saveZenmoneyTokens,
  userHasZenmoneyAuth,
} from "@/lib/repos/users";
import { rateLimit } from "@/lib/rate-limit";
import { getSessionUserId } from "@/lib/session";
import { pushReceiptForZenmoneyUser } from "@/lib/zenmoney/client";

const moneySchema = z.object({ amount: z.string(), currency: z.string() });

const receiptSchema = z.object({
  sourceUrl: z.string(),
  shopName: z.string(),
  shopLocation: z.string().optional(),
  tin: z.string().optional(),
  invoiceNumber: z.string().optional(),
  purchasedAt: z.string(),
  total: moneySchema.optional(),
  items: z.array(
    z.object({
      name: z.string(),
      quantity: z.string(),
      unitPrice: moneySchema.optional(),
      total: moneySchema,
      categoryId: z.string().optional(),
    }),
  ),
  parserVersion: z.string(),
});

const bodySchema = z.object({
  receipt: receiptSchema,
  overrides: z.record(z.string()).optional(),
});

export async function POST(req: Request) {
  const userId = await getSessionUserId();
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!rateLimit(`submit:${userId}`, 20, 60_000)) {
    return NextResponse.json({ error: "Rate limited" }, { status: 429 });
  }

  const { receipt: rIn, overrides } = bodySchema.parse(await req.json());
  let receipt = rIn as ParsedReceipt;

  const fp = receiptFingerprint(receipt);
  if (await wasReceiptPosted(userId, fp)) {
    return NextResponse.json({ ok: true, deduped: true, fingerprint: fp });
  }

  const user = await getUserById(userId);
  if (!userHasZenmoneyAuth(user)) {
    return NextResponse.json({ error: "Zenmoney token not configured" }, { status: 400 });
  }

  receipt = await categorizeReceiptItems(userId, receipt, { overrides });

  const freshUser = (await getUserById(userId))!;
  let posting: { outcomeAccountId: string; instrumentId: number };
  try {
    posting = requireZenmoneyAccountSelection(freshUser);
  } catch (e) {
    const msg = e instanceof Error ? e.message : "Select a Zenmoney account";
    return NextResponse.json({ error: msg }, { status: 400 });
  }
  const { response, updatedOAuthTokens } = await pushReceiptForZenmoneyUser(freshUser, receipt, posting);
  if (updatedOAuthTokens) {
    await saveZenmoneyTokens(userId, updatedOAuthTokens);
  }
  await markReceiptPosted(userId, fp, { parserVersion: receipt.parserVersion, zenmoney: response });

  return NextResponse.json({ ok: true, fingerprint: fp });
}
