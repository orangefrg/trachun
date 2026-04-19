import {
  CreateTableCommand,
  DynamoDBClient,
  ResourceInUseException,
} from "@aws-sdk/client-dynamodb";

const endpoint = process.env.DYNAMODB_ENDPOINT ?? "http://localhost:8000";
const region = process.env.AWS_REGION ?? "us-east-1";
const prefix = process.env.DYNAMODB_TABLE_PREFIX ?? "trachun_";

const client = new DynamoDBClient({
  region,
  endpoint,
  credentials: { accessKeyId: "local", secretAccessKey: "local" },
});

async function createTable(name, keySchema, attrs) {
  const TableName = `${prefix}${name}`;
  try {
    await client.send(
      new CreateTableCommand({
        TableName,
        BillingMode: "PAY_PER_REQUEST",
        KeySchema: keySchema,
        AttributeDefinitions: attrs,
      }),
    );
    console.log("Created", TableName);
  } catch (e) {
    if (e instanceof ResourceInUseException) {
      console.log("Exists", TableName);
      return;
    }
    throw e;
  }
}

await createTable(
  "main",
  [
    { AttributeName: "pk", KeyType: "HASH" },
    { AttributeName: "sk", KeyType: "RANGE" },
  ],
  [
    { AttributeName: "pk", AttributeType: "S" },
    { AttributeName: "sk", AttributeType: "S" },
  ],
);

console.log("Done.");
