import { cookies } from "next/headers";

export const SESSION_COOKIE = "trachun_uid";

export async function getSessionUserId(): Promise<string | undefined> {
  const c = await cookies();
  return c.get(SESSION_COOKIE)?.value;
}
