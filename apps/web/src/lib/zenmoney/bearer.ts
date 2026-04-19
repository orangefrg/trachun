import { getEnv } from "../env";
import { refreshAccessToken } from "./oauth";
import type { UserRecord, ZenmoneyTokens } from "../repos/users";
import { isZenmoneyHttpDebug, zenmoneyDebugPretty } from "./http-debug";

function baseUrl(): string {
  const e = getEnv();
  return (e.ZENMONEY_API_BASE ?? "https://api.zenmoney.ru").replace(/\/$/, "");
}

function nowSec() {
  return Math.floor(Date.now() / 1000);
}

async function ensureAccessToken(tokens: ZenmoneyTokens): Promise<ZenmoneyTokens> {
  if (tokens.expiresAtEpochSec > nowSec() + 60) return tokens;
  const refreshed = await refreshAccessToken(tokens.refreshToken);
  return {
    accessToken: refreshed.access_token,
    refreshToken: refreshed.refresh_token ?? tokens.refreshToken,
    expiresAtEpochSec: nowSec() + (refreshed.expires_in ?? 3600),
  };
}

export type BearerResolution = {
  bearer: string;
  /** Persist OAuth rotation when present */
  updatedOAuth?: ZenmoneyTokens;
};

export async function resolveZenmoneyBearer(user: UserRecord): Promise<BearerResolution> {
  const t = user.zenmoneyApiToken?.trim();
  if (t) return { bearer: t };
  if (user.zenmoney) {
    const updated = await ensureAccessToken(user.zenmoney);
    return { bearer: updated.accessToken, updatedOAuth: updated };
  }
  throw new Error("Zenmoney is not configured for this user");
}

/** Minimal sync body that Zenmoney accepts for personal API tokens (matches common curl examples). */
export function zenmoneyMinimalDiffBody(): Record<string, number> {
  return {
    currentClientTimestamp: nowSec(),
    serverTimestamp: 0,
  };
}

export class ZenmoneyApiError extends Error {
  readonly status: number;
  readonly body: unknown;
  constructor(message: string, status: number, body: unknown) {
    super(message);
    this.name = "ZenmoneyApiError";
    this.status = status;
    this.body = body;
  }
}

export async function zenmoneyPostDiff(bearer: string, body: Record<string, unknown>): Promise<unknown> {
  const url = `${baseUrl()}/v8/diff/`;
  const payload = JSON.stringify(body);
  if (isZenmoneyHttpDebug()) {
    console.log("[zenmoney] POST", url);
    console.log("[zenmoney] request body:\n", zenmoneyDebugPretty(body));
  }
  const res = await fetch(url, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      authorization: `Bearer ${bearer}`,
    },
    body: payload,
  });
  const json = await res.json().catch(() => ({}));
  if (isZenmoneyHttpDebug()) {
    console.log("[zenmoney] response status:", res.status);
    console.log("[zenmoney] response body:\n", zenmoneyDebugPretty(json));
  }
  if (!res.ok) {
    throw new ZenmoneyApiError(`Zenmoney API error: ${res.status} ${JSON.stringify(json)}`, res.status, json);
  }
  return json;
}
