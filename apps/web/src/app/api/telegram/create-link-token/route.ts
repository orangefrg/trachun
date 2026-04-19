import { NextResponse } from "next/server";
import { createLinkToken, putLinkToken } from "@/lib/repos/link-tokens";
import { getSessionUserId } from "@/lib/session";

export async function POST() {
  const userId = await getSessionUserId();
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const token = createLinkToken();
  await putLinkToken(token, userId);
  return NextResponse.json({ token });
}
