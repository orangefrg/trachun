import { getEnv } from "./env";
import type { QrDecodeResponse } from "@trachun/shared";

export async function decodeQrRemote(imageBytes: Buffer, contentType: string): Promise<QrDecodeResponse> {
  const env = getEnv();
  if (!env.QR_SERVICE_URL) {
    return { urls: [], texts: [] };
  }
  const form = new FormData();
  form.append(
    "file",
    new Blob([new Uint8Array(imageBytes)], { type: contentType || "application/octet-stream" }),
  );
  const headers: Record<string, string> = {};
  if (env.QR_SERVICE_SECRET) {
    headers["x-trachun-secret"] = env.QR_SERVICE_SECRET;
  }
  const res = await fetch(`${env.QR_SERVICE_URL.replace(/\/$/, "")}/decode`, {
    method: "POST",
    headers,
    body: form,
  });
  if (!res.ok) {
    const t = await res.text();
    throw new Error(`QR service error: ${res.status} ${t}`);
  }
  return (await res.json()) as QrDecodeResponse;
}
