import { NextResponse } from "next/server";
import { CATEGORIES } from "@/config/categories";
import { resolveLedgerUserIdForUser } from "@/lib/zenmoney/accounts";
import { resolveZenmoneyBearer } from "@/lib/zenmoney/bearer";
import { computeCategoryZenmoneyDiff } from "@/lib/zenmoney/category-sync";
import { fetchZenmoneyTagsAndMerchants } from "@/lib/zenmoney/tags-merchants";
import { getUserById, saveZenmoneyTagMap, saveZenmoneyTokens, userHasZenmoneyAuth } from "@/lib/repos/users";
import { rateLimit } from "@/lib/rate-limit";
import { getSessionUserId } from "@/lib/session";

export async function GET() {
  const userId = await getSessionUserId();
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!rateLimit(`zm-cat-diff:${userId}`, 30, 60_000)) {
    return NextResponse.json({ error: "Rate limited" }, { status: 429 });
  }
  const user = await getUserById(userId);
  if (!userHasZenmoneyAuth(user)) {
    return NextResponse.json({ error: "Zenmoney token not configured" }, { status: 400 });
  }
  try {
    const { bearer, updatedOAuth } = await resolveZenmoneyBearer(user!);
    if (updatedOAuth) await saveZenmoneyTokens(userId, updatedOAuth);
    const ledgerUserId = await resolveLedgerUserIdForUser(user!, bearer);
    const { tags } = await fetchZenmoneyTagsAndMerchants(bearer);
    const diff = computeCategoryZenmoneyDiff(CATEGORIES, tags, ledgerUserId, user!.zenmoneyTagMap);
    const prev = JSON.stringify(user!.zenmoneyTagMap ?? {});
    const next = JSON.stringify(diff.tagMap);
    if (prev !== next) await saveZenmoneyTagMap(userId, diff.tagMap);
    return NextResponse.json(diff);
  } catch (e) {
    const msg = e instanceof Error ? e.message : "Failed to load Zenmoney categories";
    return NextResponse.json({ error: msg }, { status: 502 });
  }
}
