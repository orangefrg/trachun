import { NextResponse } from "next/server";
import { z } from "zod";
import { getEnv } from "@/lib/env";
import { getUserByTelegramChatId, saveZenmoneyAccountSelection, userHasZenmoneyAuth } from "@/lib/repos/users";
import { rateLimit } from "@/lib/rate-limit";

const bodySchema = z.object({
  accountId: z.string().min(1),
  instrumentId: z.number().finite(),
  title: z.string().optional(),
  ledgerUserId: z.number().int().optional(),
});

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
  if (!userHasZenmoneyAuth(user)) {
    return NextResponse.json({ error: "Zenmoney token not configured" }, { status: 400 });
  }
  if (!rateLimit(`tg-zm-sel:${chatId}`, 40, 60_000)) {
    return NextResponse.json({ error: "Rate limited" }, { status: 429 });
  }
  const body = bodySchema.parse(await req.json());
  await saveZenmoneyAccountSelection(user.userId, {
    accountId: body.accountId,
    instrumentId: body.instrumentId,
    title: body.title,
    ledgerUserId: body.ledgerUserId,
  });
  return NextResponse.json({ ok: true });
}
