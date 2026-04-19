import { NextResponse } from "next/server";
import { z } from "zod";
import type { ParsedReceipt } from "@trachun/shared";
import { getEnv } from "@/lib/env";
import { receiptFingerprint } from "@/lib/receipt/fingerprint";
import { categorizeReceiptItems } from "@/lib/receipt/categorize-receipt-items";
import { markReceiptPosted, wasReceiptPosted } from "@/lib/repos/receipts";
import {
  getUserByTelegramChatId,
  requireZenmoneyAccountSelection,
  saveZenmoneyTokens,
  userHasZenmoneyAuth,
} from "@/lib/repos/users";
import { rateLimit } from "@/lib/rate-limit";
import { pushReceiptForZenmoneyUser } from "@/lib/zenmoney/client";

const receiptSchema = z.object({
  sourceUrl: z.string(),
  shopName: z.string(),
  shopLocation: z.string().optional(),
  tin: z.string().optional(),
  invoiceNumber: z.string().optional(),
  purchasedAt: z.string(),
  total: z
    .object({ amount: z.string(), currency: z.string() })
    .optional(),
  items: z.array(
    z.object({
      name: z.string(),
      quantity: z.string(),
      unitPrice: z
        .object({ amount: z.string(), currency: z.string() })
        .optional(),
      total: z.object({ amount: z.string(), currency: z.string() }),
      categoryId: z.string().optional(),
    }),
  ),
  parserVersion: z.string(),
});

const bodySchema = z.object({ receipt: receiptSchema });

export async function POST(req: Request) {
  const expected = getEnv().TELEGRAM_WEBHOOK_SECRET;
  const secret = req.headers.get("x-trachun-bot-secret");
  if (!expected || secret !== expected) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }
  const chatId = req.headers.get("x-telegram-chat-id");
  if (!chatId) return NextResponse.json({ error: "Missing chat id" }, { status: 400 });
  const user = await getUserByTelegramChatId(chatId);
  if (!user) return NextResponse.json({ error: "Telegram not linked" }, { status: 403 });
  if (!rateLimit(`tg-submit:${chatId}`, 20, 60_000)) {
    return NextResponse.json({ error: "Rate limited" }, { status: 429 });
  }
  const { receipt: rIn } = bodySchema.parse(await req.json());
  let receipt = rIn as ParsedReceipt;
  const userId = user.userId;

  if (!userHasZenmoneyAuth(user)) {
    return NextResponse.json({ error: "Zenmoney token not configured" }, { status: 400 });
  }

  const fp = receiptFingerprint(receipt);
  if (await wasReceiptPosted(userId, fp)) {
    return NextResponse.json({ ok: true, deduped: true, fingerprint: fp });
  }

  receipt = await categorizeReceiptItems(userId, receipt);

  const fresh = (await getUserByTelegramChatId(chatId))!;
  let posting: { outcomeAccountId: string; instrumentId: number };
  try {
    posting = requireZenmoneyAccountSelection(fresh);
  } catch (e) {
    const msg = e instanceof Error ? e.message : "Select a Zenmoney account";
    return NextResponse.json({ error: msg }, { status: 400 });
  }
  const { response, updatedOAuthTokens } = await pushReceiptForZenmoneyUser(fresh, receipt, posting);
  if (updatedOAuthTokens) {
    await saveZenmoneyTokens(userId, updatedOAuthTokens);
  }
  await markReceiptPosted(userId, fp, { parserVersion: receipt.parserVersion, zenmoney: response });
  return NextResponse.json({ ok: true, fingerprint: fp });
}
