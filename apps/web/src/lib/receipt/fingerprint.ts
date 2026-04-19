import { createHash } from "crypto";
import type { ParsedReceipt } from "@trachun/shared";

export function receiptFingerprint(r: ParsedReceipt): string {
  const h = createHash("sha256");
  h.update(r.invoiceNumber ?? "");
  h.update("|");
  h.update(r.total?.amount ?? "");
  h.update("|");
  h.update(r.purchasedAt);
  h.update("|");
  h.update(r.sourceUrl);
  return h.digest("hex").slice(0, 32);
}
