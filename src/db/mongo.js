import { getClient, getBaseDbName } from './tenancy.js';
let db;

export async function connectToDb() {
  if (db) return db;
  const client = await getClient();
  db = client.db(getBaseDbName());
  console.log('Connected to MongoDB:', db.databaseName);
  return db;
}

export function getDb() {
  if (!db) throw new Error('Database not initialized.');
  return db;
}
