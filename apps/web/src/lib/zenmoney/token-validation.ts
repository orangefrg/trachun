import { zenmoneyMinimalDiffBody, zenmoneyPostDiff, ZenmoneyApiError } from "./bearer";

/**
 * Checks that a personal Zenmoney API token is accepted (Bearer).
 * Uses the same minimal /v8/diff/ body as a plain curl sync (no forceFetch), which Zenmoney accepts reliably for API tokens.
 */
export async function validateZenmoneyApiToken(token: string): Promise<{ ok: true } | { ok: false; detail: string }> {
  const trimmed = token.trim();
  if (trimmed.length < 8) {
    return { ok: false, detail: "Token is too short" };
  }
  try {
    await zenmoneyPostDiff(trimmed, zenmoneyMinimalDiffBody());
  } catch (e) {
    if (e instanceof ZenmoneyApiError) {
      if (e.status === 401 || e.status === 403) {
        return { ok: false, detail: "Zenmoney rejected this token (unauthorized)." };
      }
      return { ok: false, detail: e.message.slice(0, 400) };
    }
    const msg = e instanceof Error ? e.message : String(e);
    return { ok: false, detail: msg.slice(0, 400) };
  }
  return { ok: true };
}
