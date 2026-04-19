import { NextResponse } from "next/server";
import { z } from "zod";
import { CATEGORIES } from "@/config/categories";
import { resolveLedgerUserIdForUser } from "@/lib/zenmoney/accounts";
import { resolveZenmoneyBearer } from "@/lib/zenmoney/bearer";
import {
  computeCategoryZenmoneyDiff,
  createZenmoneyTagsForCategories,
  markZenmoneyTagsDeleted,
} from "@/lib/zenmoney/category-sync";
import { fetchZenmoneyTagsAndMerchants, type ZenmoneyTag } from "@/lib/zenmoney/tags-merchants";
import { getUserById, saveZenmoneyTagMap, saveZenmoneyTokens, userHasZenmoneyAuth } from "@/lib/repos/users";
import { rateLimit } from "@/lib/rate-limit";
import { getSessionUserId } from "@/lib/session";

const bodySchema = z.object({
  createMissing: z.boolean().optional(),
  deleteTagIds: z.array(z.string().min(8)).optional(),
});

export async function POST(req: Request) {
  const userId = await getSessionUserId();
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!rateLimit(`zm-cat-sync:${userId}`, 20, 60_000)) {
    return NextResponse.json({ error: "Rate limited" }, { status: 429 });
  }
  const user = await getUserById(userId);
  if (!userHasZenmoneyAuth(user)) {
    return NextResponse.json({ error: "Zenmoney token not configured" }, { status: 400 });
  }
  const body = bodySchema.parse(await req.json());

  try {
    const { bearer, updatedOAuth } = await resolveZenmoneyBearer(user!);
    if (updatedOAuth) await saveZenmoneyTokens(userId, updatedOAuth);
    const ledgerUserId = await resolveLedgerUserIdForUser(user!, bearer);
    let map = { ...(user!.zenmoneyTagMap ?? {}) };

    if (body.createMissing) {
      const { tags } = await fetchZenmoneyTagsAndMerchants(bearer);
      let diff = computeCategoryZenmoneyDiff(CATEGORIES, tags, ledgerUserId, map);
      if (diff.onlyInApp.length > 0) {
        const toCreate = CATEGORIES.filter((c) => diff.onlyInApp.some((o) => o.id === c.id));
        const created = await createZenmoneyTagsForCategories(bearer, ledgerUserId, toCreate);
        map = { ...map, ...created };
      }
    }

    if (body.deleteTagIds?.length) {
      const { tags } = await fetchZenmoneyTagsAndMerchants(bearer);
      const diff = computeCategoryZenmoneyDiff(CATEGORIES, tags, ledgerUserId, map);
      const allowedIds = new Set(diff.onlyInZenmoney.map((r) => r.id.trim().toLowerCase()));
      const requested = body.deleteTagIds.map((id) => id.trim().toLowerCase());
      const okLower = requested.filter((id) => allowedIds.has(id));
      if (requested.length > 0 && okLower.length === 0) {
        return NextResponse.json(
          {
            error:
              "None of the selected tags are on the current “Zenmoney-only” list (or the list changed). Refresh the category diff and select again.",
          },
          { status: 400 },
        );
      }
      const byIdLower = new Map(tags.map((t) => [t.id.trim().toLowerCase(), t] as const));
      const tagObjs: ZenmoneyTag[] = [];
      for (const low of okLower) {
        const t = byIdLower.get(low);
        if (t) tagObjs.push(t);
      }
      if (tagObjs.length) await markZenmoneyTagsDeleted(bearer, ledgerUserId, tagObjs);
    }

    const { tags: tagsFinal } = await fetchZenmoneyTagsAndMerchants(bearer);
    const diffFinal = computeCategoryZenmoneyDiff(CATEGORIES, tagsFinal, ledgerUserId, map);
    await saveZenmoneyTagMap(userId, diffFinal.tagMap);

    return NextResponse.json(diffFinal);
  } catch (e) {
    const msg = e instanceof Error ? e.message : "Category sync failed";
    return NextResponse.json({ error: msg }, { status: 502 });
  }
}
