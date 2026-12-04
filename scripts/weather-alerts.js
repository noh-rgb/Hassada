// Daily job: sends "rain tomorrow" alerts. Schedule it once a day, e.g. cron "0 18 * * *".
import { initDb, closeDb } from '../src/db.js';
import { runWeatherAlerts } from '../src/routes/alerts.js';

await initDb();
console.log(`Weather alerts sent: ${await runWeatherAlerts()}`);
await closeDb();
