import { NextResponse } from "next/server";
import { z } from "zod";
import { categorizeReceiptItems } from "@/lib/receipt/categorize-receipt-items";
import { fetchAndParseReceipt } from "@/lib/receipt/fetch";
import { rateLimit } from "@/lib/rate-limit";
import { getSessionUserId } from "@/lib/session";

const bodySchema = z.object({ url: z.string().url() });

export async function POST(req: Request) {
  const userId = await getSessionUserId();
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!rateLimit(`parse:${userId}`, 30, 60_000)) {
    return NextResponse.json({ error: "Rate limited" }, { status: 429 });
  }
  const json = bodySchema.parse(await req.json());
  const parsed = await fetchAndParseReceipt(json.url);
  const receipt = await categorizeReceiptItems(userId, parsed);
  return NextResponse.json({ receipt });
}
