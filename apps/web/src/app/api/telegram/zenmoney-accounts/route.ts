import { NextResponse } from "next/server";
import { fetchZenmoneyAccounts } from "@/lib/zenmoney/accounts";
import { resolveZenmoneyBearer } from "@/lib/zenmoney/bearer";
import { getEnv } from "@/lib/env";
import { getUserByTelegramChatId, saveZenmoneyTokens, userHasZenmoneyAuth } from "@/lib/repos/users";
import { rateLimit } from "@/lib/rate-limit";

export async function GET(req: Request) {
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
  if (!rateLimit(`tg-zm-acct:${chatId}`, 30, 60_000)) {
    return NextResponse.json({ error: "Rate limited" }, { status: 429 });
  }
  try {
    const { bearer, updatedOAuth } = await resolveZenmoneyBearer(user);
    if (updatedOAuth) await saveZenmoneyTokens(user.userId, updatedOAuth);
    const accounts = await fetchZenmoneyAccounts(bearer);
    return NextResponse.json({ accounts });
  } catch (e) {
    const msg = e instanceof Error ? e.message : "Failed to load accounts";
    return NextResponse.json({ error: msg }, { status: 502 });
  }
}
