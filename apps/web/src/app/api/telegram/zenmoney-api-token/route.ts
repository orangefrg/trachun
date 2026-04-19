import { NextResponse } from "next/server";
import { z } from "zod";
import { getEnv } from "@/lib/env";
import { getUserByTelegramChatId, saveZenmoneyApiToken } from "@/lib/repos/users";
import { rateLimit } from "@/lib/rate-limit";
import { validateZenmoneyApiToken } from "@/lib/zenmoney/token-validation";

const bodySchema = z.object({
  token: z.string().min(8).max(4096),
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
  if (!rateLimit(`tg-zm-token:${chatId}`, 15, 60_000)) {
    return NextResponse.json({ error: "Rate limited" }, { status: 429 });
  }

  const { token } = bodySchema.parse(await req.json());
  const check = await validateZenmoneyApiToken(token);
  if (!check.ok) {
    return NextResponse.json(
      { ok: false, error: "invalid_token", message: check.detail },
      { status: 400 },
    );
  }
  await saveZenmoneyApiToken(user.userId, token);
  return NextResponse.json({ ok: true });
}
