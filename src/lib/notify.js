// Adds an entry to a user's alerts feed (التنبيهات), respecting her alert settings.
import { db } from '../db.js';

const SETTING = { price: 'notify_prices', market: 'notify_prices', weather: 'notify_weather', tip: 'notify_weather' };

export async function notify(userIds, { type, title_ar, body_ar = null, link = null, dedupe_key = null }, t = db()) {
  const ids = [].concat(userIds).filter(Boolean);
  if (!ids.length) return 0;
  const setting = SETTING[type];
  const res = await t.query(
    `INSERT INTO notifications (user_id, type, title_ar, body_ar, link, dedupe_key)
     SELECT u.id, $2, $3, $4, $5::jsonb, $6 FROM users u
     WHERE u.id = ANY($1::uuid[]) ${setting ? `AND u.${setting}` : ''}
     ON CONFLICT (user_id, dedupe_key) DO NOTHING RETURNING id`,
    [ids, type, title_ar, body_ar, link ? JSON.stringify(link) : null, dedupe_key]);
  return res.rows.length;
}
