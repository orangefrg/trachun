import { NextResponse } from "next/server";
import { exchangeAuthorizationCode } from "@/lib/zenmoney/oauth";
import { saveZenmoneyTokens } from "@/lib/repos/users";
import { getSessionUserId, SESSION_COOKIE } from "@/lib/session";

export async function GET(req: Request) {
  const u = new URL(req.url);
  const code = u.searchParams.get("code");
  const state = u.searchParams.get("state");
  const err = u.searchParams.get("error");
  if (err) {
    return NextResponse.redirect(new URL(`/?zenmoney=error&message=${encodeURIComponent(err)}`, u.origin));
  }
  if (!code || !state) {
    return NextResponse.redirect(new URL("/?zenmoney=error&message=missing_code", u.origin));
  }
  const userId = await getSessionUserId();
  if (!userId || userId !== state) {
    return NextResponse.redirect(new URL("/?zenmoney=error&message=state_mismatch", u.origin));
  }
  const tokens = await exchangeAuthorizationCode(code);
  const expiresAt = Math.floor(Date.now() / 1000) + (tokens.expires_in ?? 3600);
  await saveZenmoneyTokens(userId, {
    accessToken: tokens.access_token,
    refreshToken: tokens.refresh_token,
    expiresAtEpochSec: expiresAt,
  });
  const res = NextResponse.redirect(new URL("/?zenmoney=connected", u.origin));
  res.cookies.set(SESSION_COOKIE, userId, {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    maxAge: 60 * 60 * 24 * 400,
  });
  return res;
}
