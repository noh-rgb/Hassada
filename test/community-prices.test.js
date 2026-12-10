// Participatory prices: declarations, one-per-day rule, statistics (median, quartiles, IQR), history, permissions.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import { config } from '../src/config.js';
import { initDb, closeDb, q, db } from '../src/db.js';
import { migrate } from '../src/migrate.js';
import { createApp } from '../src/app.js';
import { signToken } from '../src/lib/auth.js';
import { seed } from '../scripts/seed.js';
import { summarize, quantile, tunisDate } from '../src/lib/priceStats.js';
import { recomputeDay } from '../src/lib/communityPrices.js';
import { normName } from '../src/routes/crops.js';

let app, demo;
const tok = {};
const PW = 'fellaha2026';
const api = (method, url, who) => {
  const r = request(app)[method](url);
  return who ? r.set('Authorization', `Bearer ${tok[who]}`) : r;
};
const today = () => tunisDate();

before(async () => {
  config.weatherEnabled = false;
  config.databaseUrl = process.env.TEST_DATABASE_URL || '';
  config.priceMinContributions = 3;
  await initDb({ memory: !config.databaseUrl });
  if (config.databaseUrl) await q('DROP SCHEMA public CASCADE; CREATE SCHEMA public;').catch(() => {});
  await migrate();
  demo = await seed();
  app = createApp();
  tok.admin = signToken({ id: demo.admin, role: 'admin' });
  const people = [
    ['a', '20 100 001', 'worker', 'ben arous'], ['b', '20 100 002', 'worker', 'ben arous'],
    ['c', '20 100 003', 'worker', 'nabeul'], ['d', '20 100 004', 'worker', 'nabeul'],
    ['e', '20 100 005', 'worker', 'tunis'], ['buyer', '50 100 001', 'buyer', 'tunis'],
  ];
  for (const [who, phone, role, governorate] of people) {
    const res = await api('post', '/api/auth/register').send({
      phone, password: PW, name: `Farmer ${who}`, role, governorate, accept_terms: true,
    });
    assert.equal(res.status, 201, JSON.stringify(res.body));
    tok[who] = res.body.token;
  }
});

after(async () => { await closeDb(); });

// ---------- statistics (pure) ----------

test('6–7. median and quartiles: the brief example', () => {
  const s = summarize([1.5, 1.6, 1.7, 1.8, 3.5], { minCount: 3 });
  assert.equal(s.status, 'ok');
  assert.equal(s.median, 1.7);
  assert.equal(s.q1, 1.6);
  assert.equal(s.q3, 1.8);
  assert.equal(s.min, 1.5);
  assert.equal(s.max, 3.5);
  assert.equal(s.count, 5);
  assert.equal(s.outliers, 1, '3.500 is outside Q3 + 1.5·IQR = 2.100');
  // even count: median between the two middle values; interpolated quartiles
  assert.equal(quantile([1, 2, 3, 4], 0.5), 2.5);
  assert.equal(quantile([1, 2, 3, 4], 0.25), 1.75);
  assert.equal(quantile([1, 2, 3, 4], 0.75), 3.25);
});

test('9. not enough data: 0 → none, 1–2 → insufficient, threshold configurable', () => {
  assert.deepEqual(summarize([], { minCount: 3 }), { status: 'none', count: 0 });
  assert.deepEqual(summarize([2], { minCount: 3 }), { status: 'insufficient', count: 1 });
  assert.deepEqual(summarize([2, 3], { minCount: 3 }), { status: 'insufficient', count: 2 });
  assert.equal(summarize([2, 3], { minCount: 2 }).status, 'ok');
});

test('Tunisia day: 23:30 UTC on 31 Dec is already 1 Jan in Tunis (UTC+1)', () => {
  assert.equal(tunisDate(new Date('2026-12-31T23:30:00Z')), '2027-01-01');
  assert.equal(tunisDate(new Date('2026-12-31T22:30:00Z')), '2026-12-31');
});

test('product names compare without accents, Arabic variants or plural s', () => {
  assert.equal(normName('Tomates'), normName('tomate'));
  assert.equal(normName('Pêche'), normName('peche'));
  assert.equal(normName('طماطم'), normName(' طماطم '));
});

// ---------- API ----------

test('1. add a new product: search first, duplicate refused, then created', async () => {
  const search = await api('get', '/api/crops?q=courg', 'a');
  assert.equal(search.status, 200);
  assert.equal(search.body.count, 0);

  const dup = await api('post', '/api/crops', 'a').send({ name: 'Tomates', category: 'vegetables', unit: 'kg' });
  assert.equal(dup.status, 409);
  assert.equal(dup.body.error.code, 'crop_exists');
  assert.equal(dup.body.error.details.crop.key, 'tomato');

  const res = await api('post', '/api/crops', 'a').send({ name: 'Courgette', name_ar: 'قرع', category: 'vegetables', unit: 'kg' });
  assert.equal(res.status, 201, JSON.stringify(res.body));
  assert.equal(res.body.crop.key, 'courgette');
  assert.equal(res.body.crop.added_by_farmer, true);

  const again = await api('post', '/api/crops', 'b').send({ name: 'courgettes', category: 'vegetables' });
  assert.equal(again.status, 409, 'plural spelling is the same product');

  const withKey = await api('post', '/api/crops', 'b').send({ key: 'onion', name: 'Oignons', name_ar: 'بصل', category: 'vegetables', unit: 'kg' });
  assert.equal(withKey.status, 201);
  assert.equal(withKey.body.crop.key, 'onion', 'the app keeps its own key');
  assert.equal((await api('post', '/api/crops', 'b').send({ key: 'Bad Key!', name: 'Navet', category: 'vegetables' })).status, 400);

  const bad = await api('post', '/api/crops', 'a').send({ name: 'X', category: 'cars', unit: 'ton' });
  assert.equal(bad.status, 400);
  assert.equal((await api('post', '/api/crops', 'buyer').send({ name: 'Lentilles', category: 'grains' })).status, 403);
});

test('2–4. declare a price; same product twice the same day refused; another product accepted', async () => {
  const first = await api('post', '/api/contributions', 'a').send({ crop: 'tomato', price: 1.8, unit: 'kg' });
  assert.equal(first.status, 201, JSON.stringify(first.body));
  assert.equal(first.body.contribution.price, 1.8);
  assert.equal(first.body.contribution.contribution_date, today());
  assert.equal(first.body.contribution.governorate, 'ben arous', 'taken from the account, not the request');
  assert.equal(first.body.today.status, 'insufficient');

  const second = await api('post', '/api/contributions', 'a').send({ crop: 'tomato', price: 2.0, unit: 'kg' });
  assert.equal(second.status, 409);
  assert.equal(second.body.error.code, 'already_declared');

  const other = await api('post', '/api/contributions', 'a').send({ crop: 'potato', price: 1.2, unit: 'kg' });
  assert.equal(other.status, 201);

  const mine = await api('get', '/api/contributions/mine', 'a');
  assert.deepEqual(mine.body.contributions.map(c => c.crop).sort(), ['potato', 'tomato']);
  assert.equal((await q(`SELECT count(*)::int AS n FROM price_contributions WHERE crop = 'tomato'`)).rows[0].n, 1, 'the refused price was not stored');
});

test('requests sent at the same moment: only one declaration is stored', async () => {
  const [r1, r2] = await Promise.all([
    api('post', '/api/contributions', 'e').send({ crop: 'pepper', price: 2.5 }),
    api('post', '/api/contributions', 'e').send({ crop: 'pepper', price: 2.6 }),
  ]);
  assert.deepEqual([r1.status, r2.status].sort(), [201, 409]);
  assert.equal((await q(`SELECT count(*)::int AS n FROM price_contributions WHERE crop = 'pepper'`)).rows[0].n, 1);
});

test('5–8. several farmers: median, quartiles, outlier flagged but kept, units never mixed', async () => {
  // a already declared 1.800. Brief example: 1.500, 1.600, 1.700, 1.800, 3.500
  for (const [who, price] of [['b', 1.5], ['c', 1.6], ['d', 1.7]]) {
    assert.equal((await api('post', '/api/contributions', who).send({ crop: 'tomato', price })).status, 201);
  }
  const outlier = await api('post', '/api/contributions', 'e').send({ crop: 'tomato', price: 3.5 });
  assert.equal(outlier.status, 201);
  assert.equal(outlier.body.today.median, 1.7);

  // the same product sold by the piece by someone else: separate statistics
  await q(`INSERT INTO price_contributions (user_id, crop, unit, price, contribution_date)
           SELECT id, 'tomato', 'pcs', 0.2, $1 FROM users WHERE phone = '+21650100001'`, [today()]);

  const list = await api('get', '/api/prices/community', 'b');
  assert.equal(list.status, 200);
  assert.match(list.body.note, /not official/);
  const tomato = list.body.prices.find(p => p.crop === 'tomato' && p.unit === 'kg');
  assert.equal(tomato.status, 'ok');
  assert.equal(tomato.contributions, 5);
  assert.equal(tomato.median, 1.7);
  assert.equal(tomato.q1, 1.6);
  assert.equal(tomato.q3, 1.8);
  assert.equal(tomato.min, 1.5);
  assert.equal(tomato.max, 3.5);
  assert.equal(tomato.outliers, 1);
  assert.ok(tomato.updated_at);

  const flagged = (await q(`SELECT price, is_outlier, status FROM price_contributions WHERE crop = 'tomato' AND unit = 'kg' ORDER BY price`)).rows;
  assert.equal(flagged.length, 5, 'nothing deleted');
  assert.deepEqual(flagged.map(r => r.is_outlier), [false, false, false, false, true]);

  // per governorate: ben arous has 2 declarations (a, b) → insufficient there
  const local = await api('get', '/api/prices/community?governorate=ben%20arous', 'b');
  assert.equal(local.body.prices.find(p => p.crop === 'tomato').status, 'insufficient');

  // search and category filter
  const search = await api('get', '/api/prices/community?q=طماطم', 'b');
  assert.ok(search.body.prices.every(p => p.crop === 'tomato'));
  const fruits = await api('get', '/api/prices/community?category=fruits', 'b');
  assert.ok(fruits.body.prices.length > 0 && fruits.body.prices.every(p => p.category === 'fruits'));
});

test('9. a product with no declaration shows no price at all', async () => {
  const res = await api('get', '/api/prices/community', 'a');
  const dates = res.body.prices.find(p => p.crop === 'dates');
  assert.equal(dates.status, 'none');
  assert.equal(dates.contributions, 0);
  assert.equal(dates.median, null);
  const potato = res.body.prices.find(p => p.crop === 'potato');
  assert.equal(potato.status, 'insufficient');
  assert.equal(potato.median, null, 'no estimate published below the threshold');
});

test('10. history over several days; past days are not rewritten', async () => {
  const users = (await q(`SELECT id FROM users WHERE role = 'worker' AND phone LIKE '+2162010000%' ORDER BY phone`)).rows.map(r => r.id);
  const day = n => { const d = new Date(); d.setUTCDate(d.getUTCDate() - n); return tunisDate(d); };
  for (const [n, prices] of [[2, [1.2, 1.3, 1.4]], [1, [1.4, 1.5, 1.6, 1.7]]]) {
    await db().tx(async t => {
      for (const [i, p] of prices.entries()) {
        await t.query(`INSERT INTO price_contributions (user_id, crop, unit, price, contribution_date) VALUES ($1,'tomato','kg',$2,$3)`, [users[i], p, day(n)]);
      }
      await recomputeDay(t, 'tomato', 'kg', day(n));
    });
  }
  const before = (await q(`SELECT median, computed_at FROM daily_price_stats WHERE crop='tomato' AND unit='kg' AND scope='all' AND stat_date=$1`, [day(1)])).rows[0];
  assert.equal(before.median, 1.55);

  // a new declaration today must not touch yesterday
  const res = await api('post', '/api/contributions', 'a').send({ crop: 'truffle', price: 0.9 });
  assert.equal(res.status, 404, 'unknown product');
  await api('post', '/api/contributions', 'b').send({ crop: 'potato', price: 1.3 });
  const after = (await q(`SELECT median, computed_at FROM daily_price_stats WHERE crop='tomato' AND unit='kg' AND scope='all' AND stat_date=$1`, [day(1)])).rows[0];
  assert.deepEqual(after, before);

  const h = await api('get', '/api/prices/community/history?crop=tomato&unit=kg&days=7', 'a');
  assert.equal(h.status, 200);
  assert.deepEqual(h.body.history.map(r => r.date), [day(2), day(1), today()]);
  assert.deepEqual(h.body.history.map(r => r.median), [1.3, 1.55, 1.7]);
  assert.deepEqual(h.body.history.map(r => r.contributions), [3, 4, 5]);
  assert.ok(h.body.history.every(r => r.q1 !== null && r.q3 !== null));
});

test('11. permissions and validation', async () => {
  assert.equal((await api('post', '/api/contributions').send({ crop: 'tomato', price: 1 })).status, 401);
  assert.equal((await api('post', '/api/contributions', 'buyer').send({ crop: 'tomato', price: 1 })).status, 403, 'buyers cannot declare');
  assert.equal((await api('post', '/api/contributions', 'admin').send({ crop: 'potato', price: 1 })).status, 403);
  assert.equal((await api('post', '/api/contributions', 'c').send({ crop: 'potato', price: 0 })).status, 400, 'price must be positive');
  assert.equal((await api('post', '/api/contributions', 'c').send({ crop: 'potato', price: -2 })).status, 400);
  assert.equal((await api('post', '/api/contributions', 'c').send({ crop: 'potato', price: 1, unit: 'ton' })).status, 400, 'unknown unit');
  // the farmer id always comes from the token: a user_id in the body is ignored
  const other = (await q(`SELECT id FROM users WHERE phone = '+21620100001'`)).rows[0].id;
  const res = await api('post', '/api/contributions', 'c').send({ crop: 'pomegranate', price: 3, user_id: other });
  assert.equal(res.status, 201);
  const owner = (await q('SELECT user_id FROM price_contributions WHERE id = $1', [res.body.contribution.id])).rows[0].user_id;
  assert.notEqual(owner, other);
  assert.equal((await api('get', '/api/prices/community')).status, 401);
  assert.equal((await api('get', '/api/contributions/flagged', 'a')).status, 403, 'moderation is for admins');
});

test('controlled correction: a moderator rejects a declaration (kept), then the farmer may declare again', async () => {
  const flagged = await api('get', '/api/contributions/flagged', 'admin');
  assert.equal(flagged.status, 200);
  const odd = flagged.body.contributions.find(c => c.crop === 'tomato');
  assert.ok(odd && odd.price === 3.5);

  const rej = await api('patch', `/api/contributions/${odd.id}/review`, 'admin').send({ status: 'rejected', reason: 'Typing error, confirmed by phone' });
  assert.equal(rej.status, 200);
  const kept = (await q('SELECT price, status, review_reason FROM price_contributions WHERE id = $1', [odd.id])).rows[0];
  assert.deepEqual(kept, { price: 3.5, status: 'rejected', review_reason: 'Typing error, confirmed by phone' });

  const stats = (await api('get', '/api/prices/community', 'e')).body.prices.find(p => p.crop === 'tomato' && p.unit === 'kg');
  assert.equal(stats.contributions, 4);
  assert.equal(stats.median, 1.65);

  const redo = await api('post', '/api/contributions', 'e').send({ crop: 'tomato', price: 1.75 });
  assert.equal(redo.status, 201, 'the slot is free again after the rejection');
  assert.equal((await api('post', '/api/contributions', 'e').send({ crop: 'tomato', price: 1.8 })).status, 409, 'but only once');
});
