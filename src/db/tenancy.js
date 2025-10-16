import { MongoClient, ObjectId } from 'mongodb';
import dotenv from 'dotenv';
dotenv.config();

let client;
let baseDbName;

export async function getClient() {
  if (!client) {
    client = new MongoClient(process.env.MONGO_URI);
    await client.connect();
  }
  return client;
}

export function getBaseDbName() {
  if (!baseDbName) baseDbName = process.env.MONGO_DB_NAME || 'appdb';
  return baseDbName;
}

export async function getMainDb() {
  const c = await getClient();
  return c.db(getBaseDbName());
}

export async function getWorkspaceDb(workspaceId) {
  const c = await getClient();
  const dbName = `ws_${workspaceId}`;
  return c.db(dbName);
}

export async function initializeWorkspace(workspaceId) {
  const db = await getWorkspaceDb(workspaceId);
  await db.collection('projects').createIndex({ name: 1 }, { unique: true, sparse: true });
  return db;
}
