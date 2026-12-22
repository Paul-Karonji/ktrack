import { migrateAndSeed, startApi, startDatabase, testEnv } from './server';

export default async function setup() {
  const db = await startDatabase();
  const env = testEnv(db.url);
  migrateAndSeed(env);
  const api = await startApi(env);
  process.env.TEST_API_URL = api.url;
  process.env.TEST_DB_URL = db.url;
  process.env.TEST_JWT_SECRET = env.JWT_SECRET;
  process.env.TEST_PHOTO_DIR = env.LOCAL_STORAGE_DIR;
  return async () => {
    api.process.kill();
    await db.stop();
  };
}
