import { initDb, closeDb } from '../src/db.js';
import { migrate } from '../src/migrate.js';

await initDb();
await migrate({ log: m => console.log(m) });
console.log('Database is up to date');
await closeDb();
