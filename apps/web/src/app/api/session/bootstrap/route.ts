import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { createUser, getUserById } from "@/lib/repos/users";
import { SESSION_COOKIE } from "@/lib/session";

export async function GET() {
  const jar = await cookies();
  const existing = jar.get(SESSION_COOKIE)?.value;
  if (existing) {
    const user = await getUserById(existing);
    if (user) {
      const res = NextResponse.json({ userId: existing });
      res.cookies.set(SESSION_COOKIE, existing, {
        httpOnly: true,
        sameSite: "lax",
        path: "/",
        maxAge: 60 * 60 * 24 * 400,
      });
      return res;
    }
  }
  const u = await createUser();
  const res = NextResponse.json({ userId: u.userId });
  res.cookies.set(SESSION_COOKIE, u.userId, {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    maxAge: 60 * 60 * 24 * 400,
  });
  return res;
}
