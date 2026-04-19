import { NextResponse } from "next/server";
import { z } from "zod";
import { getUserById, saveZenmoneyAccountSelection, userHasZenmoneyAuth } from "@/lib/repos/users";
import { rateLimit } from "@/lib/rate-limit";
import { getSessionUserId } from "@/lib/session";

const bodySchema = z.object({
  accountId: z.string().min(1),
  instrumentId: z.number().finite(),
  title: z.string().optional(),
  /** Zenmoney `User.id` from `account.user` in diff (required for posting transactions). */
  ledgerUserId: z.number().int().optional(),
});

export async function POST(req: Request) {
  const userId = await getSessionUserId();
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!rateLimit(`zm-account:${userId}`, 40, 60_000)) {
    return NextResponse.json({ error: "Rate limited" }, { status: 429 });
  }
  const user = await getUserById(userId);
  if (!userHasZenmoneyAuth(user)) {
    return NextResponse.json({ error: "Zenmoney token not configured" }, { status: 400 });
  }
  const body = bodySchema.parse(await req.json());
  await saveZenmoneyAccountSelection(userId, {
    accountId: body.accountId,
    instrumentId: body.instrumentId,
    title: body.title,
    ledgerUserId: body.ledgerUserId,
  });
  return NextResponse.json({ ok: true });
}
