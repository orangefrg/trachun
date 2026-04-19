const ALLOWED_HOSTS = new Set(["suf.purs.gov.rs", "www.suf.purs.gov.rs"]);

export function assertAllowedReceiptUrl(raw: string): URL {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new Error("Invalid URL");
  }
  if (url.protocol !== "https:") throw new Error("Only https URLs are allowed");
  if (!ALLOWED_HOSTS.has(url.hostname)) throw new Error("URL host is not allowlisted");
  return url;
}
