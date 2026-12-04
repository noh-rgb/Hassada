import { config } from './config.js';
import { initDb, closeDb, db } from './db.js';
import { migrate } from './migrate.js';
import { createApp } from './app.js';

await initDb();
await migrate({ log: m => console.log(`[db] ${m}`) });
const server = createApp().listen(config.port, () => {
  console.log(`HASSADA API on http://localhost:${config.port}/api (database: ${db().kind})`);
});

for (const sig of ['SIGINT', 'SIGTERM']) {
  process.on(sig, () => server.close(async () => { await closeDb(); process.exit(0); }));
}
