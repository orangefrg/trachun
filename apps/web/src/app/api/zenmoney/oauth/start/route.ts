import { NextResponse } from "next/server";
import { buildAuthorizeUrl } from "@/lib/zenmoney/oauth";
import { getSessionUserId } from "@/lib/session";
import { requireZenmoneyEnv } from "@/lib/env";

export async function GET() {
  const userId = await getSessionUserId();
  if (!userId) {
    return NextResponse.json({ error: "Missing session" }, { status: 401 });
  }
  try {
    requireZenmoneyEnv();
  } catch {
    return NextResponse.json(
      {
        error: "Zenmoney OAuth app is not configured",
        hint: "Use a personal API token from the Zenmoney app instead (see web UI).",
      },
      { status: 501 },
    );
  }
  const url = buildAuthorizeUrl(userId);
  return NextResponse.redirect(url);
}
