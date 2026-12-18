import { MongoMemoryServer } from 'mongodb-memory-server';
import { mkdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

export async function startMongo() {
  const dbPath = fileURLToPath(new URL('../.local/mongodb', import.meta.url));
  const downloadDir = fileURLToPath(new URL('../node_modules/.cache/mongodb-memory-server', import.meta.url));
  await mkdir(dbPath, { recursive: true });
  await mkdir(downloadDir, { recursive: true });
  const mongo = await MongoMemoryServer.create({
    binary: { version: '8.3.16', downloadDir },
    instance: { ip: '127.0.0.1', port: 27018, dbPath, storageEngine: 'wiredTiger' },
  });
  console.log(`MongoDB local: ${mongo.getUri()} (dữ liệu: .local/mongodb)`);
  return mongo;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const mongo = await startMongo();
  for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, async () => { await mongo.stop(); process.exit(0); });
}
