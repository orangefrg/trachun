import { getEnv } from "../env";

export function isZenmoneyHttpDebug(): boolean {
  return Boolean(getEnv().ZENMONEY_DEBUG_HTTP);
}

export function zenmoneyDebugPretty(obj: unknown): string {
  try {
    return JSON.stringify(obj, null, 2);
  } catch {
    return String(obj);
  }
}
