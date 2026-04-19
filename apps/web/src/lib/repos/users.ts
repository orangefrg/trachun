import { GetCommand, PutCommand } from "@aws-sdk/lib-dynamodb";
import { randomUUID } from "crypto";
import { encryptString, decryptString } from "../crypto-tokens";
import { getDocClient } from "../ddb";
import { tableName } from "../env";

export type ZenmoneyTokens = {
  accessToken: string;
  refreshToken: string;
  expiresAtEpochSec: number;
};

export type UserRecord = {
  userId: string;
  createdAt: string;
  /** Personal API token from Zenmoney app settings (preferred). */
  zenmoneyApiToken?: string;
  /** Legacy OAuth tokens (optional). */
  zenmoney?: ZenmoneyTokens;
  /** User-selected Zenmoney account for expenses (from API list). */
  zenmoneyOutcomeAccountId?: string;
  zenmoneyOutcomeInstrumentId?: number;
  zenmoneyOutcomeAccountTitle?: string;
  /** Zenmoney `User.id` for `Transaction.user` (from account.user when saving account). */
  zenmoneyOutcomeLedgerUserId?: number;
  /** App `CategoryDefinition.id` → Zenmoney tag UUID for expense categories. */
  zenmoneyTagMap?: Record<string, string>;
  telegramChatId?: string;
};

function pkUser(userId: string) {
  return `USER#${userId}`;
}

function pkTel(chatId: string) {
  return `TEL#${chatId}`;
}

export function userHasZenmoneyAuth(u: UserRecord | null | undefined): boolean {
  if (!u) return false;
  return Boolean(u.zenmoneyApiToken?.trim() || u.zenmoney);
}

export function userHasZenmoneyAccountSelected(u: UserRecord | null | undefined): boolean {
  if (!u) return false;
  return Boolean(u.zenmoneyOutcomeAccountId && u.zenmoneyOutcomeInstrumentId != null);
}

export function requireZenmoneyAccountSelection(u: UserRecord): {
  outcomeAccountId: string;
  instrumentId: number;
  ledgerUserId?: number;
} {
  const id = u.zenmoneyOutcomeAccountId?.trim();
  const inst = u.zenmoneyOutcomeInstrumentId;
  if (!id || inst == null || !Number.isFinite(inst)) {
    throw new Error("Select a Zenmoney account first (fetch accounts and choose one).");
  }
  return {
    outcomeAccountId: id,
    instrumentId: inst,
    ledgerUserId: u.zenmoneyOutcomeLedgerUserId,
  };
}

export async function getUserById(userId: string): Promise<UserRecord | null> {
  const res = await (await getDocClient()).send(
    new GetCommand({
      TableName: tableName(),
      Key: { pk: pkUser(userId), sk: "PROFILE" },
    }),
  );
  if (!res.Item) return null;
  return deserialize(res.Item);
}

export async function getUserByTelegramChatId(chatId: string): Promise<UserRecord | null> {
  const res = await (await getDocClient()).send(
    new GetCommand({
      TableName: tableName(),
      Key: { pk: pkTel(chatId), sk: "MAP" },
    }),
  );
  if (!res.Item?.userId) return null;
  return getUserById(String(res.Item.userId));
}

export async function upsertUserProfile(user: UserRecord): Promise<void> {
  await (await getDocClient()).send(
    new PutCommand({
      TableName: tableName(),
      Item: serialize(user),
    }),
  );
}

export async function createUser(): Promise<UserRecord> {
  const user: UserRecord = {
    userId: randomUUID(),
    createdAt: new Date().toISOString(),
  };
  await upsertUserProfile(user);
  return user;
}

export async function linkTelegramChat(userId: string, chatId: string): Promise<void> {
  await (await getDocClient()).send(
    new PutCommand({
      TableName: tableName(),
      Item: {
        pk: pkTel(chatId),
        sk: "MAP",
        userId,
        updatedAt: new Date().toISOString(),
      },
    }),
  );
  const u = await getUserById(userId);
  if (!u) throw new Error("User not found");
  u.telegramChatId = chatId;
  await upsertUserProfile(u);
}

export async function saveZenmoneyTokens(userId: string, tokens: ZenmoneyTokens): Promise<void> {
  const u = (await getUserById(userId)) ?? { userId, createdAt: new Date().toISOString() };
  u.zenmoney = tokens;
  u.zenmoneyApiToken = undefined;
  u.zenmoneyTagMap = undefined;
  await upsertUserProfile(u);
}

/** Stores a personal Zenmoney API token (clears legacy OAuth fields on profile). */
export async function saveZenmoneyApiToken(userId: string, plainToken: string): Promise<void> {
  const u = (await getUserById(userId)) ?? { userId, createdAt: new Date().toISOString() };
  u.zenmoneyApiToken = plainToken.trim();
  u.zenmoney = undefined;
  clearZenmoneyAccountSelection(u);
  u.zenmoneyTagMap = undefined;
  await upsertUserProfile(u);
}

export async function saveZenmoneyTagMap(userId: string, map: Record<string, string>): Promise<void> {
  const u = await getUserById(userId);
  if (!u) throw new Error("User not found");
  u.zenmoneyTagMap = map;
  await upsertUserProfile(u);
}

export async function saveZenmoneyAccountSelection(
  userId: string,
  sel: { accountId: string; instrumentId: number; title?: string; ledgerUserId?: number },
): Promise<void> {
  const u = await getUserById(userId);
  if (!u) throw new Error("User not found");
  u.zenmoneyOutcomeAccountId = sel.accountId.trim();
  u.zenmoneyOutcomeInstrumentId = sel.instrumentId;
  const t = sel.title?.trim();
  u.zenmoneyOutcomeAccountTitle = t ? t : undefined;
  const lid = sel.ledgerUserId;
  u.zenmoneyOutcomeLedgerUserId = lid != null && Number.isFinite(lid) ? lid : undefined;
  await upsertUserProfile(u);
}

function clearZenmoneyAccountSelection(u: UserRecord) {
  u.zenmoneyOutcomeAccountId = undefined;
  u.zenmoneyOutcomeInstrumentId = undefined;
  u.zenmoneyOutcomeAccountTitle = undefined;
  u.zenmoneyOutcomeLedgerUserId = undefined;
}

function serialize(u: UserRecord) {
  const api = u.zenmoneyApiToken
    ? { z_api: encryptString(u.zenmoneyApiToken) }
    : {};
  const zen =
    u.zenmoney && !u.zenmoneyApiToken
      ? {
          z_access: encryptString(u.zenmoney.accessToken),
          z_refresh: encryptString(u.zenmoney.refreshToken),
          z_exp: u.zenmoney.expiresAtEpochSec,
        }
      : {};
  const acc =
    u.zenmoneyOutcomeAccountId && u.zenmoneyOutcomeInstrumentId != null
      ? {
          zm_out_acc: u.zenmoneyOutcomeAccountId,
          zm_out_inst: u.zenmoneyOutcomeInstrumentId,
          ...(u.zenmoneyOutcomeAccountTitle ? { zm_out_title: u.zenmoneyOutcomeAccountTitle } : {}),
          ...(u.zenmoneyOutcomeLedgerUserId != null && Number.isFinite(u.zenmoneyOutcomeLedgerUserId)
            ? { zm_out_zuid: u.zenmoneyOutcomeLedgerUserId }
            : {}),
        }
      : {};
  const tagMap =
    u.zenmoneyTagMap && Object.keys(u.zenmoneyTagMap).length > 0
      ? { zm_tag_map: JSON.stringify(u.zenmoneyTagMap) }
      : {};
  return {
    pk: pkUser(u.userId),
    sk: "PROFILE",
    userId: u.userId,
    createdAt: u.createdAt,
    telegramChatId: u.telegramChatId,
    ...api,
    ...zen,
    ...acc,
    ...tagMap,
  };
}

function deserialize(item: Record<string, unknown>): UserRecord {
  const apiToken = item.z_api ? decryptString(String(item.z_api)) : undefined;
  const zen =
    item.z_access && item.z_refresh && item.z_exp && !item.z_api
      ? {
          accessToken: decryptString(String(item.z_access)),
          refreshToken: decryptString(String(item.z_refresh)),
          expiresAtEpochSec: Number(item.z_exp),
        }
      : undefined;
  const accId = item.zm_out_acc != null ? String(item.zm_out_acc) : undefined;
  const instRaw = item.zm_out_inst;
  const inst =
    instRaw != null && instRaw !== ""
      ? typeof instRaw === "number"
        ? instRaw
        : Number(instRaw)
      : undefined;
  const title = item.zm_out_title != null ? String(item.zm_out_title) : undefined;
  const zuidRaw = item.zm_out_zuid;
  const zuid =
    zuidRaw != null && zuidRaw !== ""
      ? typeof zuidRaw === "number"
        ? zuidRaw
        : Number(zuidRaw)
      : undefined;
  let zenmoneyTagMap: Record<string, string> | undefined;
  const rawMap = item.zm_tag_map;
  if (rawMap != null && rawMap !== "") {
    try {
      const o = JSON.parse(String(rawMap));
      if (o && typeof o === "object" && !Array.isArray(o)) {
        const m: Record<string, string> = {};
        for (const [k, v] of Object.entries(o as Record<string, unknown>)) {
          if (typeof v === "string" && v.trim()) m[String(k)] = v.trim();
        }
        if (Object.keys(m).length) zenmoneyTagMap = m;
      }
    } catch {
      zenmoneyTagMap = undefined;
    }
  }
  return {
    userId: String(item.userId),
    createdAt: String(item.createdAt ?? ""),
    telegramChatId: item.telegramChatId ? String(item.telegramChatId) : undefined,
    zenmoneyApiToken: apiToken,
    zenmoney: zen,
    zenmoneyOutcomeAccountId: accId,
    zenmoneyOutcomeInstrumentId: Number.isFinite(inst) ? inst : undefined,
    zenmoneyOutcomeAccountTitle: title,
    zenmoneyOutcomeLedgerUserId: Number.isFinite(zuid) ? zuid : undefined,
    zenmoneyTagMap,
  };
}
