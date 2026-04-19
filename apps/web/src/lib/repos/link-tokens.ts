import { DeleteCommand, GetCommand, PutCommand } from "@aws-sdk/lib-dynamodb";
import { randomBytes } from "crypto";
import { getDocClient } from "../ddb";
import { tableName } from "../env";

export function createLinkToken(): string {
  return randomBytes(6).toString("hex");
}

export async function putLinkToken(token: string, userId: string): Promise<void> {
  const expiresAt = Date.now() + 15 * 60 * 1000;
  await (await getDocClient()).send(
    new PutCommand({
      TableName: tableName(),
      Item: {
        pk: `LINK#${token}`,
        sk: "META",
        userId,
        expiresAt,
      },
    }),
  );
}

export async function consumeLinkToken(token: string): Promise<string | null> {
  const res = await (await getDocClient()).send(
    new GetCommand({
      TableName: tableName(),
      Key: { pk: `LINK#${token}`, sk: "META" },
    }),
  );
  if (!res.Item?.userId) return null;
  if (Number(res.Item.expiresAt) < Date.now()) return null;
  await (await getDocClient()).send(
    new DeleteCommand({
      TableName: tableName(),
      Key: { pk: `LINK#${token}`, sk: "META" },
    }),
  );
  return String(res.Item.userId);
}
