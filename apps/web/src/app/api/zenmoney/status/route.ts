import { NextResponse } from "next/server";
import { getUserById, userHasZenmoneyAccountSelected, userHasZenmoneyAuth } from "@/lib/repos/users";
import { getSessionUserId } from "@/lib/session";

export async function GET() {
  const userId = await getSessionUserId();
  if (!userId) {
    return NextResponse.json({
      configured: false,
      mode: null as string | null,
      accountSelected: false,
      accountId: null as string | null,
      accountTitle: null as string | null,
    });
  }
  const user = await getUserById(userId);
  const configured = userHasZenmoneyAuth(user);
  const mode = user?.zenmoneyApiToken ? "api" : user?.zenmoney ? "oauth" : null;
  const accountSelected = userHasZenmoneyAccountSelected(user);
  const accountId = user?.zenmoneyOutcomeAccountId ?? null;
  const accountTitle = user?.zenmoneyOutcomeAccountTitle ?? null;
  return NextResponse.json({ configured, mode, accountSelected, accountId, accountTitle });
}
