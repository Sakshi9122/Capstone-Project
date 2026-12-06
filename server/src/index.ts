import { createApp } from './app';
import { env } from './config/env';
import { createDb } from './db';
import { initializeSchema } from './db/schema';
import { seedDatabase } from './db/seed';

async function main() {
  const db = createDb();
  await initializeSchema(db);
  await seedDatabase(db);

  const app = createApp(db);
  app.listen(env.port, () => {
    console.log(
      `XYZ Events EMS running on http://localhost:${env.port} (${env.nodeEnv}, db=${db.dialect})`
    );
  });
}

main().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
