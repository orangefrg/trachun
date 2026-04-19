import { NextResponse } from "next/server";
import { z } from "zod";
import { rateLimit } from "@/lib/rate-limit";
import { getSessionUserId } from "@/lib/session";
import { saveZenmoneyApiToken } from "@/lib/repos/users";
import { validateZenmoneyApiToken } from "@/lib/zenmoney/token-validation";

const bodySchema = z.object({
  token: z.string().min(8).max(4096),
});

export async function POST(req: Request) {
  const userId = await getSessionUserId();
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!rateLimit(`zenmoney-token:${userId}`, 15, 60_000)) {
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
  await saveZenmoneyApiToken(userId, token);
  return NextResponse.json({ ok: true });
}
