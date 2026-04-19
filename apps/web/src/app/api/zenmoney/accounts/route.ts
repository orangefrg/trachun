import { NextResponse } from "next/server";
import { fetchZenmoneyAccounts } from "@/lib/zenmoney/accounts";
import { resolveZenmoneyBearer } from "@/lib/zenmoney/bearer";
import { getUserById, saveZenmoneyTokens, userHasZenmoneyAuth } from "@/lib/repos/users";
import { rateLimit } from "@/lib/rate-limit";
import { getSessionUserId } from "@/lib/session";

export async function GET() {
  const userId = await getSessionUserId();
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!rateLimit(`zm-accounts:${userId}`, 30, 60_000)) {
    return NextResponse.json({ error: "Rate limited" }, { status: 429 });
  }
  const user = await getUserById(userId);
  if (!userHasZenmoneyAuth(user)) {
    return NextResponse.json({ error: "Zenmoney token not configured" }, { status: 400 });
  }
  try {
    const { bearer, updatedOAuth } = await resolveZenmoneyBearer(user!);
    if (updatedOAuth) await saveZenmoneyTokens(userId, updatedOAuth);
    const accounts = await fetchZenmoneyAccounts(bearer);
    return NextResponse.json({ accounts });
  } catch (e) {
    const msg = e instanceof Error ? e.message : "Failed to load accounts";
    return NextResponse.json({ error: msg }, { status: 502 });
  }
}
