import { NextResponse } from "next/server";
import { z } from "zod";
import { CATEGORIES } from "@/config/categories";
import { getEnv } from "@/lib/env";
import { categorizeReceiptItems } from "@/lib/receipt/categorize-receipt-items";
import { fetchAndParseReceipt } from "@/lib/receipt/fetch";
import { getUserByTelegramChatId } from "@/lib/repos/users";
import { rateLimit } from "@/lib/rate-limit";

const bodySchema = z.object({ url: z.string().url() });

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
  if (!rateLimit(`tg-parse:${chatId}`, 30, 60_000)) {
    return NextResponse.json({ error: "Rate limited" }, { status: 429 });
  }
  const { url } = bodySchema.parse(await req.json());
  const parsed = await fetchAndParseReceipt(url);
  const receipt = await categorizeReceiptItems(user.userId, parsed);
  const categoryLabels = Object.fromEntries(CATEGORIES.map((c) => [c.id, c.label]));
  return NextResponse.json({ receipt, userId: user.userId, categoryLabels });
}
