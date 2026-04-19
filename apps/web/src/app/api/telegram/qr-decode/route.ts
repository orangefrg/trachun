import { NextResponse } from "next/server";
import { getEnv } from "@/lib/env";
import { decodeQrRemote } from "@/lib/qr-client";
import { getUserByTelegramChatId } from "@/lib/repos/users";
import { rateLimit } from "@/lib/rate-limit";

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
  if (!rateLimit(`tg-qr:${chatId}`, 40, 60_000)) {
    return NextResponse.json({ error: "Rate limited" }, { status: 429 });
  }
  const ct = req.headers.get("content-type") ?? "";
  if (!ct.includes("multipart/form-data")) {
    return NextResponse.json({ error: "Expected multipart" }, { status: 400 });
  }
  const form = await req.formData();
  const file = form.get("file");
  if (!(file instanceof Blob)) {
    return NextResponse.json({ error: "Missing file" }, { status: 400 });
  }
  const buf = Buffer.from(await file.arrayBuffer());
  const decoded = await decodeQrRemote(buf, file.type || "application/octet-stream");
  return NextResponse.json(decoded);
}
