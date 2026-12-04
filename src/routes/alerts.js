// Alerts screen (التنبيهات · ما يفوتك شي): tabs All / Unread / Tips / Weather, grouped Today / Earlier.
import { Router } from 'express';
import { z } from 'zod';
import { one, many, q } from '../db.js';
import { parse, notFound, uuid } from '../lib/http.js';
import { requireRole } from '../lib/auth.js';
import { weatherFor } from '../lib/weather.js';
import { notify } from '../lib/notify.js';

const r = Router();

const ICON = { price: 'trending', weather: 'rain', market: 'store', tip: 'sprout', favorite: 'heart', offer: 'tag', sale: 'receipt', delivery: 'truck' };
const ACTION_AR = { price: 'قارني الأسواق', weather: 'شوفي الطقس', market: 'شوفي السوق', tip: 'نصائح الجني', offer: 'شوفي العرض', sale: 'شوفي البيع', delivery: 'شوفي التوصيل' };
const FILTER = { all: '', unread: 'AND n.read_at IS NULL', tips: `AND n.type = 'tip'`, weather: `AND n.type = 'weather'` };

const tunisDay = d => new Date(d).toLocaleDateString('en-CA', { timeZone: 'Africa/Tunis' });
const tunisTime = d => new Date(d).toLocaleTimeString('en-GB', { timeZone: 'Africa/Tunis', hour: '2-digit', minute: '2-digit' });

r.get('/', async (req, res) => {
  const f = parse(z.object({ filter: z.enum(['all', 'unread', 'tips', 'weather']).default('all'), limit: z.coerce.number().int().min(1).max(200).default(50) }), req.query);
  const items = await many(`SELECT n.id, n.type, n.title_ar, n.body_ar, n.link, n.created_at, n.read_at
    FROM notifications n WHERE n.user_id = $1 ${FILTER[f.filter]} ORDER BY n.created_at DESC LIMIT $2`, [req.user.id, f.limit]);
  const counts = await one(`SELECT count(*)::int AS "all", count(*) FILTER (WHERE read_at IS NULL)::int AS unread,
      count(*) FILTER (WHERE type = 'tip')::int AS tips, count(*) FILTER (WHERE type = 'weather')::int AS weather
    FROM notifications WHERE user_id = $1`, [req.user.id]);
  const today = tunisDay(new Date());
  const yesterday = tunisDay(Date.now() - 864e5);
  const shape = n => ({
    id: n.id, type: n.type, icon: ICON[n.type], title_ar: n.title_ar, body_ar: n.body_ar,
    link: n.link, action_ar: ACTION_AR[n.type] ?? null, read: !!n.read_at, created_at: n.created_at,
    time_label: tunisDay(n.created_at) === today ? tunisTime(n.created_at)
      : tunisDay(n.created_at) === yesterday ? `أمس · ${tunisTime(n.created_at)}` : tunisDay(n.created_at),
  });
  res.json({
    filter: f.filter, counts, unread_count: counts.unread,
    groups: [
      { key: 'today', label_ar: 'اليوم', items: items.filter(n => tunisDay(n.created_at) === today).map(shape) },
      { key: 'earlier', label_ar: 'قبل اليوم', items: items.filter(n => tunisDay(n.created_at) !== today).map(shape) },
    ],
  });
});

r.post('/read-all', async (req, res) => {
  const out = await q('UPDATE notifications SET read_at = now() WHERE user_id = $1 AND read_at IS NULL', [req.user.id]);
  res.json({ marked: out.rowCount ?? out.affectedRows ?? 0 });
});

r.post('/:id/read', async (req, res) => {
  const n = await one('UPDATE notifications SET read_at = coalesce(read_at, now()) WHERE id = $1 AND user_id = $2 RETURNING id',
    [parse(uuid, req.params.id), req.user.id]);
  if (!n) throw notFound('Alert');
  res.json({ read: true });
});

// Weather alerts ("حضّري روحك لأمطار غدوة") for every governorate where someone wants them.
// Run once a day from a scheduler: POST /api/alerts/jobs/weather (admin) or `npm run weather-alerts`.
export async function runWeatherAlerts() {
  const govs = await many(`SELECT DISTINCT governorate FROM users WHERE notify_weather AND governorate IS NOT NULL`);
  let sent = 0;
  for (const { governorate } of govs) {
    const w = await weatherFor(governorate);
    const rain = w?.alerts.find(a => a.type === 'rain');
    if (!rain) continue;
    const users = (await many('SELECT id FROM users WHERE governorate = $1 AND notify_weather', [governorate])).map(x => x.id);
    sent += await notify(users, {
      type: 'weather', title_ar: 'حضّري روحك لأمطار غدوة',
      body_ar: `في ${w.location.governorate_ar}، ${rain.body_ar}`,
      link: { screen: 'weather' }, dedupe_key: `weather:${governorate}:${w.days[1]?.date}`,
    });
  }
  return sent;
}

r.post('/jobs/weather', requireRole('admin'), async (_req, res) => res.json({ alerts_sent: await runWeatherAlerts() }));

export default r;
