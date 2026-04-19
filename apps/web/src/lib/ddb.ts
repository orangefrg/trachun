import {
  CreateTableCommand,
  DynamoDBClient,
  ResourceInUseException,
} from "@aws-sdk/client-dynamodb";
import { DynamoDBDocumentClient } from "@aws-sdk/lib-dynamodb";
import { getEnv, tableName } from "./env";

let docClient: DynamoDBDocumentClient | null = null;
let ensureLocalTable: Promise<void> | null = null;

/**
 * When using DynamoDB Local, create the single-table layout if missing (same schema as
 * `scripts/create-ddb-tables.mjs`). Skipped in production or when using real AWS (no endpoint).
 */
async function ensureLocalMainTableIfNeeded(): Promise<void> {
  const env = getEnv();
  if (process.env.NODE_ENV === "production" || !env.DYNAMODB_ENDPOINT) {
    return;
  }
  const raw = new DynamoDBClient({
    region: env.AWS_REGION,
    endpoint: env.DYNAMODB_ENDPOINT,
    credentials: { accessKeyId: "local", secretAccessKey: "local" },
  });
  try {
    await raw.send(
      new CreateTableCommand({
        TableName: tableName(),
        BillingMode: "PAY_PER_REQUEST",
        KeySchema: [
          { AttributeName: "pk", KeyType: "HASH" },
          { AttributeName: "sk", KeyType: "RANGE" },
        ],
        AttributeDefinitions: [
          { AttributeName: "pk", AttributeType: "S" },
          { AttributeName: "sk", AttributeType: "S" },
        ],
      }),
    );
  } catch (e) {
    if (e instanceof ResourceInUseException) return;
    throw e;
  }
}

function scheduleEnsureLocalTable(): Promise<void> {
  if (!ensureLocalTable) {
    ensureLocalTable = ensureLocalMainTableIfNeeded().catch((err) => {
      ensureLocalTable = null;
      throw err;
    });
  }
  return ensureLocalTable;
}

export async function getDocClient(): Promise<DynamoDBDocumentClient> {
  await scheduleEnsureLocalTable();
  if (docClient) return docClient;
  const env = getEnv();
  const client = new DynamoDBClient({
    region: env.AWS_REGION,
    ...(env.DYNAMODB_ENDPOINT
      ? {
          endpoint: env.DYNAMODB_ENDPOINT,
          credentials: { accessKeyId: "local", secretAccessKey: "local" },
        }
      : {}),
  });
  docClient = DynamoDBDocumentClient.from(client, {
    marshallOptions: { removeUndefinedValues: true },
  });
  return docClient;
}
