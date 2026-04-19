import { GetCommand, PutCommand } from "@aws-sdk/lib-dynamodb";
import { getDocClient } from "../ddb";
import { tableName } from "../env";

export async function wasReceiptPosted(userId: string, fingerprint: string): Promise<boolean> {
  const res = await (await getDocClient()).send(
    new GetCommand({
      TableName: tableName(),
      Key: { pk: `USER#${userId}`, sk: `RECEIPT#${fingerprint}` },
    }),
  );
  return Boolean(res.Item?.posted);
}

export async function markReceiptPosted(
  userId: string,
  fingerprint: string,
  meta?: Record<string, unknown>,
): Promise<void> {
  await (await getDocClient()).send(
    new PutCommand({
      TableName: tableName(),
      Item: {
        pk: `USER#${userId}`,
        sk: `RECEIPT#${fingerprint}`,
        posted: true,
        postedAt: new Date().toISOString(),
        ...meta,
      },
    }),
  );
}
