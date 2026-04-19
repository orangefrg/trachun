import { NextResponse } from "next/server";
import { z } from "zod";
import { getEnv } from "@/lib/env";
import { consumeLinkToken } from "@/lib/repos/link-tokens";
import { linkTelegramChat } from "@/lib/repos/users";

const bodySchema = z.object({
  token: z.string().min(4),
  chatId: z.string().min(1),
});

export async function POST(req: Request) {
  const expected = getEnv().TELEGRAM_WEBHOOK_SECRET;
  const secret = req.headers.get("x-trachun-bot-secret");
  if (!expected || secret !== expected) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }
  const body = bodySchema.parse(await req.json());
  const userId = await consumeLinkToken(body.token);
  if (!userId) return NextResponse.json({ error: "Invalid token" }, { status: 400 });
  await linkTelegramChat(userId, body.chatId);
  return NextResponse.json({ ok: true });
}
