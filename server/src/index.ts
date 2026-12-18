import { MongoClient } from 'mongodb';
import { createApp } from './app.js';
import { readServerConfig } from './config.js';

const config = readServerConfig();
const client = new MongoClient(config.mongodbUri, { serverSelectionTimeoutMS: 5000 });
try {
  await client.connect();
  const app = await createApp(client.db(process.env.MONGODB_DB || 'html_drop'), {
    allowedOrigins: config.allowedOrigins,
    serveClient: config.serveClient,
    trustProxy: config.trustProxy,
  });
  let stopping = false;
  const stop = async () => {
    if (stopping) return;
    stopping = true;
    await app.close();
    await client.close();
    process.exit(0);
  };
  process.on('SIGINT', stop);
  process.on('SIGTERM', stop);
  await app.listen({ port: Number(process.env.PORT || 3001), host: process.env.HOST || '127.0.0.1' });
} catch (error) {
  console.error('Không khởi động được API. Kiểm tra MongoDB hoặc chạy npm run dev từ thư mục html-preview.', error);
  await client.close();
  process.exit(1);
}
