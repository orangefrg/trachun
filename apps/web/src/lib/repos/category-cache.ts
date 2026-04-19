import { GetCommand, PutCommand } from "@aws-sdk/lib-dynamodb";
import type { CategoryId } from "@trachun/shared";
import { getDocClient } from "../ddb";
import { tableName } from "../env";

export type CachedCategory = {
  categoryId: CategoryId;
  originalName: string;
  updatedAt: string;
};

export async function getCachedCategory(
  userId: string,
  itemKey: string,
): Promise<CachedCategory | null> {
  const res = await (await getDocClient()).send(
    new GetCommand({
      TableName: tableName(),
      Key: { pk: `USER#${userId}`, sk: `ITEM#${itemKey}` },
    }),
  );
  if (!res.Item?.categoryId) return null;
  return {
    categoryId: String(res.Item.categoryId),
    originalName: String(res.Item.originalName ?? ""),
    updatedAt: String(res.Item.updatedAt ?? ""),
  };
}

export async function putCachedCategory(
  userId: string,
  itemKey: string,
  originalName: string,
  categoryId: CategoryId,
): Promise<void> {
  await (await getDocClient()).send(
    new PutCommand({
      TableName: tableName(),
      Item: {
        pk: `USER#${userId}`,
        sk: `ITEM#${itemKey}`,
        originalName,
        categoryId,
        updatedAt: new Date().toISOString(),
      },
    }),
  );
}
