import { once } from 'node:events';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { createHandler as createLocations } from '../functions/get-locations/index.mjs';
import { createHandler as createSchedules } from '../functions/get-schedules/index.mjs';
import { createHandler as createGraph } from '../functions/get-graph/index.mjs';
import { createHandler as createRoute } from '../functions/get-route/index.mjs';
import { chunk, readSeedRecords } from '../tools/data-extraction/lc3/seed-dynamodb.mjs';

const require = createRequire(new URL('../functions/get-locations/package.json', import.meta.url));
const { CreateTableCommand, DynamoDBClient, ListTablesCommand } = require('@aws-sdk/client-dynamodb');
const { BatchWriteCommand, DynamoDBDocumentClient } = require('@aws-sdk/lib-dynamodb');

const localHost = '127.0.0.1';
const dynamo = new DynamoDBClient({
  endpoint: 'http://127.0.0.1:18080',
  region: 'ap-southeast-1',
  credentials: { accessKeyId: 'local', secretAccessKey: 'local' },
});
const docClient = DynamoDBDocumentClient.from(dynamo);
const fixtures = [
  ['locations', 'SmartFacultyLocations'],
  ['schedules', 'SmartFacultySchedules'],
  ['graph', 'SmartFacultyGraph'],
];

const { TableNames } = await dynamo.send(new ListTablesCommand({}));
if (TableNames.length > 0) {
  throw new Error('Start a fresh in-memory DynamoDB Local container for the benchmark');
}

for (const [type, TableName] of fixtures) {
  const { records, keyAttributes: { pk, sk } } = readSeedRecords(type);
  await dynamo.send(new CreateTableCommand({
    TableName,
    AttributeDefinitions: [pk, sk].filter(Boolean).map(AttributeName => ({ AttributeName, AttributeType: 'S' })),
    KeySchema: [{ AttributeName: pk, KeyType: 'HASH' }, ...(sk ? [{ AttributeName: sk, KeyType: 'RANGE' }] : [])],
    BillingMode: 'PAY_PER_REQUEST',
  }));

  for (const recordsBatch of chunk(records)) {
    const response = await docClient.send(new BatchWriteCommand({
      RequestItems: { [TableName]: recordsBatch.map(Item => ({ PutRequest: { Item } })) },
    }));
    if (response.UnprocessedItems?.[TableName]?.length) {
      throw new Error(`Some fixtures were not written to ${TableName}`);
    }
  }
  console.log(`${TableName}: ${records.length} seed records`);
}

const routes = new Map([
  ['/api/locations', createLocations({ docClient })],
  ['/api/schedules', createSchedules({ docClient })],
  ['/api/graph', createGraph({ docClient })],
  ['/api/route', createRoute({ docClient })],
]);

const server = createServer(async (request, response) => {
  const url = new URL(request.url, 'http://127.0.0.1:18081');
  const handle = routes.get(url.pathname);
  if (!handle || request.method !== 'GET') {
    response.writeHead(404).end();
    return;
  }

  const result = await handle({ queryStringParameters: Object.fromEntries(url.searchParams) });
  response.writeHead(result.statusCode, result.headers).end(result.body);
});

server.listen(18081, localHost);
await once(server, 'listening');
console.log('Ready on http://127.0.0.1:18081');
