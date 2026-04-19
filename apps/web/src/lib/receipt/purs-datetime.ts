/**
 * PURS verification pages often show Serbian-style datetimes that `Date.parse` does not handle
 * (e.g. "22.4.2024. 21:15:31"). We parse components and build a Date in the **runtime local** timezone
 * (same as `new Date(y, m-1, d, ...)`), then serialize to ISO for storage.
 */
export function parsePursDisplayDateTime(raw: string): Date | undefined {
  const s = raw.replace(/\u00a0/g, " ").trim();
  if (!s) return undefined;

  const isoTry = new Date(s);
  if (!Number.isNaN(isoTry.getTime())) return isoTry;

  // d.m.yyyy. H:mm:ss (optional trailing dot after year)
  const dmY = s.match(
    /^(\d{1,2})\.(\d{1,2})\.(\d{4})\.?\s+(\d{1,2}):(\d{2}):(\d{2})\s*$/,
  );
  if (dmY) {
    const d = Number(dmY[1]);
    const mo = Number(dmY[2]);
    const y = Number(dmY[3]);
    const h = Number(dmY[4]);
    const mi = Number(dmY[5]);
    const se = Number(dmY[6]);
    const dt = new Date(y, mo - 1, d, h, mi, se);
    if (!Number.isNaN(dt.getTime())) return dt;
  }

  // d.m.yyyy. only (no time)
  const dateOnly = s.match(/^(\d{1,2})\.(\d{1,2})\.(\d{4})\.?\s*$/);
  if (dateOnly) {
    const d = Number(dateOnly[1]);
    const mo = Number(dateOnly[2]);
    const y = Number(dateOnly[3]);
    const dt = new Date(y, mo - 1, d, 12, 0, 0);
    if (!Number.isNaN(dt.getTime())) return dt;
  }

  return undefined;
}

/** Returns ISO string suitable for `ParsedReceipt.purchasedAt`, or undefined if unparseable. */
export function pursLabelToIsoString(raw: string): string | undefined {
  const d = parsePursDisplayDateTime(raw);
  return d ? d.toISOString() : undefined;
}

/**
 * Reads "ПФР време: …" from the fiscal journal `<pre>` when the HTML label is missing or unparsable.
 */
export function extractPurchasedAtFromJournalPre(preText: string): string | undefined {
  for (const line of preText.split(/\r?\n/)) {
    const trimmed = line.replace(/\u00a0/g, " ").trim();
    if (!trimmed.includes("ПФР") || !trimmed.includes("време")) continue;
    const colon = trimmed.indexOf(":");
    const tail = colon >= 0 ? trimmed.slice(colon + 1).trim() : trimmed;
    let iso = pursLabelToIsoString(tail);
    if (!iso) {
      const embedded = trimmed.match(
        /(\d{1,2})\.(\d{1,2})\.(\d{4})\.?\s+(\d{1,2}):(\d{2}):(\d{2})/,
      );
      if (embedded?.[0]) iso = pursLabelToIsoString(embedded[0]);
    }
    if (iso) return iso;
  }
  return undefined;
}
