import { requireZenmoneyEnv } from "../env";
import { isZenmoneyHttpDebug, zenmoneyDebugPretty } from "./http-debug";

const BASE = "https://api.zenmoney.ru";

function redactFormBody(body: URLSearchParams): string {
  const s = body.toString();
  return s.replace(/client_secret=[^&]*/i, "client_secret=***");
}

export function buildAuthorizeUrl(state: string): string {
  const { consumerKey, redirectUri } = requireZenmoneyEnv();
  const u = new URL(`${BASE}/oauth2/authorize/`);
  u.searchParams.set("response_type", "code");
  u.searchParams.set("client_id", consumerKey);
  u.searchParams.set("redirect_uri", redirectUri);
  u.searchParams.set("state", state);
  return u.toString();
}

export async function exchangeAuthorizationCode(code: string): Promise<{
  access_token: string;
  refresh_token: string;
  expires_in: number;
}> {
  const { consumerKey, consumerSecret, redirectUri } = requireZenmoneyEnv();
  const body = new URLSearchParams({
    grant_type: "authorization_code",
    code,
    client_id: consumerKey,
    client_secret: consumerSecret,
    redirect_uri: redirectUri,
  });
  const url = `${BASE}/oauth2/token/`;
  if (isZenmoneyHttpDebug()) {
    console.log("[zenmoney] POST", url);
    console.log("[zenmoney] request (form):", redactFormBody(body));
  }
  const res = await fetch(url, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body,
  });
  const json = await res.json().catch(() => ({}));
  if (isZenmoneyHttpDebug()) {
    console.log("[zenmoney] response status:", res.status);
    console.log("[zenmoney] response body:\n", zenmoneyDebugPretty(json));
  }
  if (!res.ok) {
    throw new Error(`Zenmoney token exchange failed: ${res.status} ${JSON.stringify(json)}`);
  }
  return json as {
    access_token: string;
    refresh_token: string;
    expires_in: number;
  };
}

export async function refreshAccessToken(refreshToken: string): Promise<{
  access_token: string;
  refresh_token?: string;
  expires_in: number;
}> {
  const { consumerKey, consumerSecret } = requireZenmoneyEnv();
  const body = new URLSearchParams({
    grant_type: "refresh_token",
    refresh_token: refreshToken,
    client_id: consumerKey,
    client_secret: consumerSecret,
  });
  const url = `${BASE}/oauth2/token/`;
  if (isZenmoneyHttpDebug()) {
    console.log("[zenmoney] POST", url);
    console.log("[zenmoney] request (form):", redactFormBody(body));
  }
  const res = await fetch(url, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body,
  });
  const json = await res.json().catch(() => ({}));
  if (isZenmoneyHttpDebug()) {
    console.log("[zenmoney] response status:", res.status);
    console.log("[zenmoney] response body:\n", zenmoneyDebugPretty(json));
  }
  if (!res.ok) {
    throw new Error(`Zenmoney refresh failed: ${res.status} ${JSON.stringify(json)}`);
  }
  return json as {
    access_token: string;
    refresh_token?: string;
    expires_in: number;
  };
}
