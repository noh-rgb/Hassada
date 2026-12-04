// End-to-end tests on a real PostgreSQL engine (PGlite in memory, or TEST_DATABASE_URL).
// The demo data (scripts/seed.js) is loaded first, so the screens are checked against the Figma numbers.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import request from 'supertest';
import { config } from '../src/config.js';
import { initDb, closeDb, q } from '../src/db.js';
import { migrate } from '../src/migrate.js';
import { createApp } from '../src/app.js';
import { parseIntent } from '../src/lib/voice.js';
import { setWeatherFetcher } from '../src/lib/weather.js';
import { signToken } from '../src/lib/auth.js';
import { seed, DEMO_PASSWORD } from '../scripts/seed.js';

let app, demo;
const tok = {};
const PW = 'zahra2026';
const api = (method, url, who) => {
  const r = request(app)[method](url);
  return who ? r.set('Authorization', `Bearer ${tok[who]}`) : r;
};

before(async () => {
  config.weatherEnabled = false;
  config.databaseUrl = process.env.TEST_DATABASE_URL || '';
  await initDb({ memory: !config.databaseUrl });
  if (config.databaseUrl) await q('DROP SCHEMA public CASCADE; CREATE SCHEMA public;').catch(() => {});
  await migrate();
  demo = await seed();
  await seed(); // running it twice must not duplicate anything
  app = createApp();
  tok.admin = signToken({ id: demo.admin, role: 'admin' });
  for (const [who, phone, role, extra] of [
    ['nour', '20 000 011', 'worker', { governorate: 'Ben Arous', delegation: 'مرناق', favorite_crops: ['tomato'] }],
    ['rim', '+21620000012', 'worker', { governorate: 'ben arous' }],
    ['hiba', '0021620000013', 'worker', { governorate: 'ben arous' }],
    ['buyer', '50000011', 'buyer', { company: 'Test Buyer SARL', favorite_crops: ['Tomato'], regions: ['ben arous'] }],
  ]) {
    const res = await api('post', '/api/auth/register').send({ phone, password: PW, name: `${who} Test`, role, accept_terms: true, ...extra });
    assert.equal(res.status, 201, JSON.stringify(res.body));
    tok[who] = res.body.token;
  }
});
after(closeDb);

test('meta: lists for the sign-up screen', async () => {
  const m = await api('get', '/api/meta');
  assert.equal(m.body.governorates.length, 24);
  assert.ok(m.body.governorates.find(g => g.key === 'nabeul').delegations.includes('قربة'));
  assert.equal(m.body.crops.length, 6);
  assert.equal(m.body.qualities[0].name_ar, 'ممتازة');
});

test('auth: password rules, terms, duplicates, login', async () => {
  const base = { phone: '20000099', name: 'Test', password: PW, accept_terms: true };
  assert.equal((await api('post', '/api/auth/register').send({ ...base, accept_terms: false })).status, 400);
  assert.equal((await api('post', '/api/auth/register').send({ ...base, password: 'short1' })).status, 400);
  assert.equal((await api('post', '/api/auth/register').send({ ...base, password: 'onlyletters' })).status, 400);
  assert.equal((await api('post', '/api/auth/register').send({ ...base, followed_market_ids: [crypto.randomUUID()] })).status, 400);
  assert.equal((await api('post', '/api/auth/register').send({ ...base, phone: '20000011' })).status, 409);
  const ok = await api('post', '/api/auth/login').send({ phone: '+216 20 000 001', password: DEMO_PASSWORD });
  assert.equal(ok.status, 200);
  assert.equal(ok.body.user.name, 'فاطمة بن سالم');
  assert.equal(ok.body.user.password_hash, undefined);
  tok.fatma = ok.body.token;
  assert.equal((await api('post', '/api/auth/login').send({ phone: '20000001', password: 'wrong1234' })).status, 401);
  assert.equal((await api('get', '/api/me')).status, 401);
  assert.equal((await api('post', '/api/auth/logout')).status, 204);
});

test('home screen (الرئيسية) for Fatma', async () => {
  const h = (await api('get', '/api/home', 'fatma')).body;
  assert.equal(h.greeting.title_ar, 'عسلامة يا فاطمة');
  assert.equal(h.location.label_ar, 'نابل · قربة');
  assert.equal(h.today_prices.market, 'بئر القصعة');
  assert.deepEqual(h.today_prices.items.map(i => i.crop), ['tomato', 'potato', 'pepper']);
  assert.equal(h.today_prices.items[0].price_avg, 2.4);
  assert.equal(Math.round(h.stats.favorite_change.change_pct), 8);
  assert.equal(h.stats.markets_to_compare, 4);
  assert.equal(h.stats.cart.current_net_kg, 36.5);
  assert.equal(h.shortcuts.alerts_unread, 3);
  assert.equal(h.seasonal_tip.card_title_ar === undefined, false);
  assert.equal(h.weather, null); // weather switched off in tests
});

test('market prices (أسعار السوق): filters, tabs and search', async () => {
  const p = (await api('get', `/api/prices?market_id=${demo.markets.birKassaa}`, 'fatma')).body;
  assert.equal(p.count, 5);
  const tomato = p.prices.find(x => x.crop === 'tomato');
  assert.deepEqual([tomato.price_min, tomato.price_avg, tomato.price_max], [2, 2.4, 2.8]);
  assert.equal(p.prices.find(x => x.crop === 'potato').change_pct, -4);
  assert.equal(p.prices.find(x => x.crop === 'dates').change_pct, 0);
  assert.equal((await api('get', `/api/prices?market_id=${demo.markets.birKassaa}&category=fruits`, 'fatma')).body.count, 2);
  assert.equal((await api('get', `/api/prices?q=${encodeURIComponent('طماطم')}`, 'fatma')).body.count, 4);
  assert.equal((await api('get', '/api/prices?governorate=nabeul', 'fatma')).body.count, 3);
  const h = await api('get', '/api/prices/history?crop=tomato&days=7', 'fatma');
  assert.equal(h.body.history.length, 8);
});

test('market comparison (مقارنة الأسواق): best market and the gap with mine', async () => {
  const c = (await api('get', '/api/prices/markets?crop=tomato', 'fatma')).body;
  assert.deepEqual(c.markets.map(m => m.market), ['نابل', 'سوسة', 'بئر القصعة', 'صفاقس']);
  assert.equal(c.insight.title_ar, 'نابل: أعلى متوسط سعر');
  assert.equal(c.insight.reference_market, 'بئر القصعة');
  assert.equal(c.insight.diff_tnd, 0.2);
  assert.match(c.insight.body_ar, /2,60 د\.ت \/ كغ، أعلى بـ 0,20 د\.ت من بئر القصعة/);
  assert.equal(c.scale_max_tnd, 3);
  const v = (await api('get', '/api/prices/compare?crop=tomato&price=2.0', 'fatma')).body.comparison;
  assert.equal(v.verdict, 'below_market');
  assert.equal((await api('get', '/api/prices/compare?crop=mango&price=2', 'fatma')).body.comparison.verdict, 'no_data');
});

test('alerts (التنبيهات): tabs, groups, read state', async () => {
  const a = (await api('get', '/api/alerts', 'fatma')).body;
  assert.deepEqual(a.counts, { all: 5, unread: 3, tips: 1, weather: 1 });
  const [today, earlier] = a.groups;
  assert.deepEqual(today.items.map(i => i.type), ['price', 'weather', 'market']);
  assert.equal(today.items[0].title_ar, 'الطماطم طلعت بـ 8٪');
  assert.equal(today.items[0].time_label, '08:30');
  assert.equal(today.items[0].action_ar, 'قارني الأسواق');
  assert.equal(earlier.items[0].time_label, 'أمس · 16:00');
  assert.equal(earlier.items[0].read, true);
  assert.equal((await api('get', '/api/alerts?filter=unread', 'fatma')).body.groups[0].items.length, 3);
  await api('post', `/api/alerts/${today.items[0].id}/read`, 'fatma').expect(200);
  assert.equal((await api('post', `/api/alerts/${today.items[0].id}/read`, 'nour')).status, 404);
  assert.equal((await api('post', '/api/alerts/read-all', 'fatma')).body.marked, 2);
  assert.equal((await api('get', '/api/alerts', 'fatma')).body.unread_count, 0);
});

test('markets map (خريطة الأسواق): public cards, follow, admin update alerts followers', async () => {
  const pub = (await api('get', '/api/markets?near=36.57,10.86')).body;
  assert.equal(pub.markets.length, 72); // 70 from the official list + demo Nabeul and Beni Khiar
  assert.equal(new Set(pub.markets.map(m => m.governorate)).size, 21); // all except Tunis, Jendouba, Tozeur
  assert.equal(pub.markets[0].short_name_ar, 'قربة');
  assert.equal(pub.markets[0].is_followed, false);
  const mine = (await api('get', '/api/markets', 'fatma')).body.markets.find(m => m.id === demo.markets.birKassaa);
  assert.equal(mine.is_followed, true);
  assert.equal(mine.price.price_avg, 2.4);
  assert.equal(mine.hours.opens_at, '04:00');
  assert.match(mine.hours.note_ar, /توقيت توضيحي/);
  assert.equal(mine.location_ar, 'المدينة الجديدة، ولاية بن عروس');
  await api('post', `/api/markets/${demo.markets.sousse}/follow`, 'nour').expect(200);
  assert.equal((await api('post', `/api/markets/${demo.markets.sousse}/follow`)).status, 401);
  assert.equal((await api('patch', `/api/markets/${demo.markets.sousse}`, 'nour').send({ closes_at: '13:00' })).status, 403);
  await api('patch', `/api/markets/${demo.markets.sousse}`, 'admin').send({ closes_at: '13:00' }).expect(200);
  const n = (await api('get', '/api/alerts', 'nour')).body.groups[0].items[0];
  assert.equal(n.title_ar, 'تحديث بطاقة سوق سوسة');
  await api('delete', `/api/markets/${demo.markets.sousse}/follow`, 'nour').expect(200);
});

test('inventory (المخزون) and add harvest (إضافة محصول جديد)', async () => {
  const inv = (await api('get', '/api/inventory', 'fatma')).body.items;
  assert.equal(inv.find(i => i.crop === 'tomato').available_kg, 110);
  const pot = inv.find(i => i.crop === 'potato');
  assert.equal(pot.available_kg, 150);
  assert.equal(pot.quality, 'excellent');
  assert.equal(pot.market_price.market, 'بئر القصعة');
  const add = await api('post', '/api/batches', 'nour').send({ crop: 'potato', gross_kg: 150, source: 'manual', quality: 'excellent', recorded_at: '2026-11-28T08:00:00Z' });
  assert.equal(add.status, 201, JSON.stringify(add.body));
  assert.equal(add.body.batch.quality, 'excellent');
  // "أضيفي محصولك للبيع": cannot sell more than the stock
  const tooMuch = await api('post', '/api/listings', 'nour').send({ crop: 'potato', quantity_kg: 200, market_id: demo.markets.birKassaa });
  assert.equal(tooMuch.body.error.code, 'not_enough_stock');
  const l = await api('post', '/api/listings', 'nour').send({ crop: 'potato', quantity_kg: 100, asking_price_tnd: 1.8, quality: 'excellent', market_id: demo.markets.birKassaa });
  assert.equal(l.status, 201, JSON.stringify(l.body));
  assert.equal(l.body.listing.governorate, 'ben arous');
  const after = (await api('get', '/api/inventory', 'nour')).body.items.find(i => i.crop === 'potato');
  assert.equal(after.available_kg, 50);
  assert.equal(after.for_sale_kg, 100);
  await api('patch', `/api/listings/${l.body.listing.id}`, 'nour').send({ status: 'withdrawn' });
});

test('farm weather (الطقس الفلاحي) and the rain alert job', async () => {
  const today = new Date();
  const dates = [0, 1, 2, 3, 4].map(i => new Date(today.getTime() + i * 864e5).toISOString().slice(0, 10));
  setWeatherFetcher(async () => ({ ok: true, json: async () => ({
    current: { temperature_2m: 22.4, relative_humidity_2m: 64, wind_speed_10m: 18, weather_code: 2 },
    daily: { time: dates, weather_code: [2, 61, 3, 0, 0], temperature_2m_max: [22, 19, 20, 23, 24],
      temperature_2m_min: [13, 12, 11, 12, 13], precipitation_sum: [0, 12.3, 2, 0, 0], precipitation_probability_max: [10, 70, 30, 0, 0] },
  }) }));
  config.weatherEnabled = true;
  try {
    const w = (await api('get', '/api/weather', 'fatma')).body.weather;
    assert.equal(w.location.governorate_ar, 'نابل');
    assert.equal(w.location.delegation, 'قربة');
    assert.equal(w.current.temperature_c, 22);
    assert.equal(w.current.humidity_pct, 64);
    assert.deepEqual(w.days.map(d => d.label_ar).slice(0, 2), ['اليوم', 'غدوة']);
    assert.equal(w.days.length, 5);
    assert.equal(w.alerts[0].title_ar, 'أمطار محتملة غدوة');
    assert.match(w.alerts[0].body_ar, /70٪، حوالي 12 مم/);
    assert.equal(w.task.title_ar, 'خدمة اليوم: الجني صباحًا');
    assert.equal(w.rainfall[1].mm, 12.3);
    const h = (await api('get', '/api/home', 'fatma')).body;
    assert.equal(h.weather.temperature_c, 22);
    assert.equal(h.weather_alert.type, 'rain');
    const sent = (await api('post', '/api/alerts/jobs/weather', 'admin')).body.alerts_sent;
    assert.ok(sent >= 5, `sent ${sent}`);
    assert.equal((await api('post', '/api/alerts/jobs/weather', 'admin')).body.alerts_sent, 0); // no duplicates
    assert.equal((await api('get', '/api/alerts?filter=weather', 'fatma')).body.counts.weather, 2);
    setWeatherFetcher(async () => ({ ok: false }));
    assert.equal((await api('get', '/api/weather', 'fatma')).status, 503);
  } finally {
    config.weatherEnabled = false;
  }
});

test('tips (النصائح الفلاحية): article, save, publish with alert', async () => {
  const list = (await api('get', '/api/tips?month=11', 'fatma')).body.tips;
  const olive = list.find(t => t.crop === 'olive');
  assert.equal(olive.card_title_ar, 'زيتونك يستحقّ العناية');
  const full = (await api('get', `/api/tips/${olive.id}`, 'fatma')).body.tip;
  assert.equal(full.title_ar, 'من الشجرة للمعصرة، حافظي على زيتونك');
  assert.equal(full.steps_ar.length, 3);
  assert.match(full.label_ar, /3 دقائق قراءة/);
  await api('post', `/api/tips/${olive.id}/save`, 'fatma').expect(200);
  assert.equal((await api('get', '/api/tips/saved', 'fatma')).body.tips[0].saved, true);
  assert.equal((await api('post', '/api/tips', 'fatma').send({ title_ar: 'xxx' })).status, 403);
  const pub = await api('post', '/api/tips', 'admin').send({ crop: 'tomato', title_ar: 'سقي الطماطم في الشتاء', steps_ar: ['اسقي الصباح.'] });
  assert.equal(pub.status, 201);
  assert.ok(pub.body.alerts_sent >= 2); // Fatma, Amel, Salma, Nour have tomato as favourite
});

test('account (حسابي): profile, preferences, password', async () => {
  const p = (await api('get', '/api/me', 'fatma')).body;
  assert.equal(p.subtitle_ar, 'فلاحة من قربة، نابل');
  assert.deepEqual(p.land.activities.map(a => a.name_ar), ['خضروات', 'زيتون']);
  assert.equal(p.land.farm_area_ha, 2);
  assert.deepEqual(p.favorite_crops.map(c => c.name_ar), ['طماطم', 'بطاطا', 'فلفل أخضر']);
  assert.deepEqual(p.followed_markets.map(m => m.short_name_ar), ['بئر القصعة', 'نابل']);
  assert.deepEqual(p.alerts, { prices: true, weather_and_seasons: true });
  const u = await api('patch', '/api/me', 'fatma').send({ favorite_crops: ['tomato', 'potato', 'pepper', 'pomegranate'], notify_weather: false });
  assert.equal(u.status, 200);
  assert.equal(u.body.alerts.weather_and_seasons, false);
  const fav = (await api('get', '/api/alerts', 'fatma')).body.groups[0].items[0];
  assert.equal(fav.title_ar, 'رمان في قائمة متابعتك');
  assert.equal((await api('patch', '/api/me', 'nour').send({ new_password: 'newpass2026', current_password: 'nope' })).status, 403);
  await api('patch', '/api/me', 'nour').send({ new_password: 'newpass2026', current_password: PW }).expect(200);
  assert.equal((await api('post', '/api/auth/login').send({ phone: '20000011', password: 'newpass2026' })).status, 200);
});

let cartId, batchId;
test('cart: pair and live reading with corner checks', async () => {
  const c = await api('post', '/api/carts', 'nour').send({ ble_id: 'HASSADA-T1', capacity_kg: 40 });
  assert.equal(c.status, 201);
  cartId = c.body.cart.id;
  const r = await api('post', `/api/carts/${cartId}/readings`, 'nour').send({ corners_kg: [10, 10, 10, 10.5], tare_kg: 2, stable: true });
  assert.equal(r.body.reading.gross_kg, 40.5);
  assert.equal(r.body.reading.net_kg, 38.5);
  assert.equal(r.body.over_capacity, true);
  const bad = await api('post', `/api/carts/${cartId}/readings`, 'nour').send({ corners_kg: [-1, 30, 5, 5], stable: true });
  assert.ok(bad.body.reading.warnings.includes('negative_corner'));
  assert.ok(bad.body.reading.warnings.includes('uneven_load'));
  assert.equal((await api('post', `/api/carts/${cartId}/readings`, 'rim').send({ corners_kg: [1, 1, 1, 1], stable: true })).status, 404);
});

test('batches: save stable weighing, refuse unstable or inconsistent ones', async () => {
  const ok = await api('post', '/api/batches', 'nour').send({ cart_id: cartId, crop: 'Tomato', field: 'North plot', gross_kg: 40, tare_kg: 2, corners_kg: [10, 10, 10, 10], stable: true });
  assert.equal(ok.status, 201, JSON.stringify(ok.body));
  assert.equal(ok.body.batch.net_kg, 38);
  assert.equal(ok.body.batch.crop, 'tomato');
  assert.equal(ok.body.batch.quality, 'good');
  batchId = ok.body.batch.id;
  assert.equal((await api('post', '/api/batches', 'nour').send({ crop: 'tomato', gross_kg: 20, stable: false })).body.error.code, 'unstable_reading');
  assert.equal((await api('post', '/api/batches', 'nour').send({ crop: 'tomato', gross_kg: 20, corners_kg: [1, 1, 1, 1], stable: true })).body.error.code, 'corner_mismatch');
  assert.equal((await api('post', '/api/batches', 'nour').send({ crop: 'tomato', gross_kg: 2, tare_kg: 5 })).status, 400);
  await api('post', '/api/batches', 'nour').send({ crop: 'olive', gross_kg: 12.5, source: 'manual' }).expect(201);
  assert.equal((await api('get', `/api/batches/${batchId}`, 'rim')).status, 404);
});

test('receipts: signed batch slip, public check, tamper and revoke', async () => {
  const r = await api('post', `/api/batches/${batchId}/receipt`, 'nour');
  assert.equal(r.status, 201);
  assert.match(r.body.receipt.qr_data_url, /^data:image\/png;base64,/);
  assert.equal((await api('post', `/api/batches/${batchId}/receipt`, 'nour')).body.receipt.code, r.body.receipt.code);
  const code = r.body.receipt.code;
  const v = await request(app).get(`/api/receipts/verify/${code}`).set('Accept', 'application/json');
  assert.equal(v.body.valid, true);
  assert.equal(v.body.receipt.net_kg, 38);
  assert.match((await request(app).get(`/api/receipts/verify/${code}`).set('Accept', 'text/html')).text, /Valid HASSADA receipt/);
  assert.equal((await api('get', `/api/receipts/${r.body.receipt.id}/qr.png`, 'nour')).headers['content-type'], 'image/png');
  assert.equal((await api('patch', `/api/batches/${batchId}`, 'nour').send({ tare_kg: 1 })).status, 409);
  assert.equal((await api('patch', `/api/batches/${batchId}`, 'nour').send({ note: 'ripe' })).status, 200);
  await q(`UPDATE receipts SET payload = jsonb_set(payload, '{net_kg}', '45') WHERE code = $1`, [code]);
  assert.equal((await request(app).get(`/api/receipts/verify/${code}`)).body.reason, 'tampered');
  await q(`UPDATE receipts SET payload = jsonb_set(payload, '{net_kg}', '38') WHERE code = $1`, [code]);
  assert.equal((await request(app).get(`/api/receipts/verify/${code}`)).body.valid, true);
  await api('post', `/api/receipts/${r.body.receipt.id}/revoke`, 'nour');
  assert.equal((await request(app).get(`/api/receipts/verify/${code}`)).body.reason, 'revoked');
  assert.equal((await request(app).get('/api/receipts/verify/NOPE')).body.reason, 'unknown_code');
});

test('offline sync: create, newest edit wins, delete, pull changes', async () => {
  const id = crypto.randomUUID();
  const t1 = new Date(Date.now() - 60000).toISOString();
  const s1 = await api('post', '/api/sync', 'rim').send({ since: null, batches: [
    { id, crop: 'tomato', gross_kg: 30, tare_kg: 1, corners_kg: [7.5, 7.5, 7.5, 7.5], stable: true, recorded_at: t1, client_updated_at: t1 },
    { id: crypto.randomUUID(), crop: 'tomato', gross_kg: 10, stable: false, client_updated_at: t1 },
  ] });
  assert.deepEqual(s1.body.applied, [id]);
  assert.equal(s1.body.conflicts[0].reason, 'unstable_reading');
  const older = new Date(Date.now() - 120000).toISOString();
  assert.equal((await api('post', '/api/sync', 'rim').send({ batches: [{ id, crop: 'pepper', gross_kg: 30, client_updated_at: older }] })).body.conflicts[0].reason, 'server_is_newer');
  assert.equal((await api('post', '/api/sync', 'nour').send({ batches: [{ id, crop: 'pepper', gross_kg: 30, client_updated_at: new Date().toISOString() }] })).body.conflicts[0].reason, 'not_yours');
  const since = s1.body.server_time;
  const s4 = await api('post', '/api/sync', 'rim').send({ since, batches: [{ id, crop: 'tomato', gross_kg: 31, tare_kg: 1, source: 'manual', quality: 'medium', client_updated_at: new Date().toISOString() }] });
  assert.deepEqual(s4.body.applied, [id]);
  const changed = s4.body.changes.find(b => b.id === id);
  assert.equal(changed.net_kg, 30);
  assert.equal(changed.quality, 'medium');
  const s5 = await api('post', '/api/sync', 'rim').send({ since, batches: [{ id, crop: 'tomato', gross_kg: 31, deleted: true, client_updated_at: new Date().toISOString() }] });
  assert.equal(s5.body.changes.find(b => b.id === id).deleted, true);
  await api('post', '/api/sync', 'rim').send({ batches: [{ id, crop: 'tomato', gross_kg: 31, tare_kg: 1, source: 'manual', client_updated_at: new Date().toISOString() }] });
});

test('selling: listing, buyer search, offer, comparison, accept, confirm, receipt, delivery', async () => {
  const listing = await api('post', '/api/listings', 'nour').send({ crop: 'tomato', batch_ids: [batchId], asking_price_tnd: 2.5, market_id: demo.markets.birKassaa });
  assert.equal(listing.status, 201, JSON.stringify(listing.body));
  assert.equal(listing.body.listing.quantity_kg, 38);
  const lid = listing.body.listing.id;
  assert.equal((await api('post', '/api/listings', 'nour').send({ crop: 'tomato', batch_ids: [batchId] })).status, 409);
  assert.equal((await api('post', '/api/listings', 'buyer').send({ crop: 'tomato', quantity_kg: 5 })).status, 403);

  const found = (await api('get', '/api/listings?crop=tomato&governorate=ben%20arous', 'buyer')).body.listings.find(l => l.id === lid);
  assert.equal(found.seller_first_name, 'nour');
  assert.equal(found.crop_ar, 'طماطم');
  assert.equal(found.market, 'سوق الجملة ببئر القصعة');
  assert.equal(found.batches_weighed_by_cart, 1);
  assert.equal(found.phone, undefined);

  const offer = await api('post', `/api/listings/${lid}/offers`, 'buyer').send({ price_tnd: 2.0, message: 'Pickup tomorrow' });
  assert.equal(offer.status, 201);
  assert.equal((await api('post', `/api/listings/${lid}/offers`, 'buyer').send({ price_tnd: 2.1 })).status, 409);
  assert.equal((await api('post', `/api/listings/${lid}/offers`, 'rim').send({ price_tnd: 2.1 })).status, 403);
  const oid = offer.body.offer.id;
  const offerAlert = (await api('get', '/api/alerts', 'nour')).body.groups[0].items.find(i => i.type === 'offer');
  assert.ok(offerAlert);

  const cmp = (await api('get', `/api/offers/${oid}/compare`, 'nour')).body.comparison;
  assert.equal(cmp.market_avg_tnd, 2.425); // (2.6 + 2.5 + 2.4 + 2.2) / 4
  assert.equal(cmp.verdict, 'below_market');

  assert.equal((await api('get', `/api/listings/${lid}`, 'nour')).body.offers[0].buyer_name, 'Test Buyer SARL');
  assert.equal((await api('get', '/api/offers?status=pending', 'nour')).body.offers[0].direction, 'received');
  assert.equal((await api('post', `/api/offers/${oid}/accept`, 'buyer')).status, 403);
  const acc = await api('post', `/api/offers/${oid}/accept`, 'nour');
  assert.equal(acc.status, 200, JSON.stringify(acc.body));
  const tid = acc.body.transaction.id;
  assert.equal(acc.body.transaction.total_tnd, 76);
  assert.equal((await api('post', `/api/transactions/${tid}/confirm`, 'nour')).status, 403);
  const conf = await api('post', `/api/transactions/${tid}/confirm`, 'buyer');
  assert.equal(conf.status, 200);
  assert.equal(conf.body.receipt.payload.total_tnd, 76);
  assert.equal((await request(app).get(`/api/receipts/verify/${conf.body.receipt.code}`)).body.valid, true);
  assert.equal((await api('get', `/api/listings/${lid}`, 'buyer')).body.listing.status, 'sold');
  assert.equal((await api('delete', `/api/batches/${batchId}`, 'nour')).status, 409);

  const sold = (await api('get', '/api/inventory?status=sold', 'nour')).body;
  assert.equal(sold.items[0].buyer_name, 'Test Buyer SARL');
  assert.equal(sold.totals.total_tnd, 76);
  assert.ok(sold.items[0].receipt_id);

  const del = await api('post', `/api/transactions/${tid}/delivery`, 'buyer').send({ pickup_place: 'Farm gate, Mornag', dropoff_place: 'Bir El Kassaa market', scheduled_for: new Date().toISOString(), driver_name: 'Karim' });
  assert.equal(del.status, 201);
  assert.equal((await api('patch', `/api/deliveries/${del.body.delivery.id}`, 'nour').send({ status: 'picked_up' })).body.delivery.status, 'picked_up');
  assert.equal((await api('patch', `/api/deliveries/${del.body.delivery.id}`, 'rim').send({ status: 'delivered' })).status, 404);

  const dash = (await api('get', '/api/buyer/dashboard', 'buyer')).body;
  assert.equal(dash.offers_by_status.accepted, 1);
  assert.equal(dash.totals.total_tnd, 76);
  assert.equal(dash.open_deliveries.length, 1);
  assert.equal((await api('get', '/api/buyer/dashboard', 'nour')).status, 403);
  const b = (await api('get', '/api/buyers?crop=tomato', 'rim')).body.buyers.find(x => x.name === 'Test Buyer SARL');
  assert.equal(b.completed_purchases, 1);
});

test('cancel a transaction reopens the listing', async () => {
  const l = (await api('post', '/api/listings', 'rim').send({ crop: 'tomato', quantity_kg: 20 })).body.listing;
  const o = (await api('post', `/api/listings/${l.id}/offers`, 'buyer').send({ price_tnd: 2.5 })).body.offer;
  const t = (await api('post', `/api/offers/${o.id}/accept`, 'rim')).body.transaction;
  assert.equal((await api('post', `/api/transactions/${t.id}/cancel`, 'buyer')).body.transaction.status, 'cancelled');
  assert.equal((await api('get', `/api/listings/${l.id}`, 'rim')).body.listing.status, 'open');
});

test('cooperative: pooled totals hide crops shared by fewer than 3 members', async () => {
  const c = await api('post', '/api/coops', 'nour').send({ name: 'Women of Mornag' });
  assert.equal(c.status, 201);
  const coopId = c.body.cooperative.id;
  assert.equal(c.body.cooperative.governorate, 'ben arous');
  await api('post', '/api/coops/join', 'rim').send({ code: c.body.cooperative.join_code.toLowerCase() }).expect(200);
  let s = await api('get', `/api/coops/${coopId}/summary`, 'rim');
  assert.equal(s.body.totals.find(x => x.crop === 'tomato').hidden, true);
  await api('post', '/api/coops/join', 'hiba').send({ code: c.body.cooperative.join_code }).expect(200);
  await api('post', '/api/batches', 'hiba').send({ crop: 'tomato', gross_kg: 25, source: 'manual' }).expect(201);
  s = await api('get', `/api/coops/${coopId}/summary`, 'hiba');
  const tom = s.body.totals.find(x => x.crop === 'tomato');
  assert.equal(tom.contributors, 3);
  assert.equal(tom.net_kg, 38 + 30 + 25);
  assert.equal(s.body.totals.find(x => x.crop === 'olive').hidden, true);
  await api('patch', `/api/coops/${coopId}/me`, 'hiba').send({ share_totals: false }).expect(200);
  assert.equal((await api('get', `/api/coops/${coopId}/summary`, 'nour')).body.totals.find(x => x.crop === 'tomato').hidden, true);
  await api('patch', `/api/coops/${coopId}/me`, 'hiba').send({ share_totals: true }).expect(200);
  assert.equal((await api('get', `/api/coops/${coopId}`, 'rim')).body.cooperative.join_code, undefined);
  assert.equal((await api('post', `/api/coops/${coopId}/listings`, 'rim').send({ crop: 'tomato', quantity_kg: 10 })).status, 403);
  assert.equal((await api('post', `/api/coops/${coopId}/listings`, 'nour').send({ crop: 'tomato', quantity_kg: 500 })).status, 400);
  const pl = await api('post', `/api/coops/${coopId}/listings`, 'nour').send({ crop: 'tomato', quantity_kg: 60, asking_price_tnd: 2.45 });
  assert.equal(pl.status, 201);
  assert.equal((await api('get', `/api/listings/${pl.body.listing.id}`, 'buyer')).body.listing.cooperative, 'Women of Mornag');
  assert.equal((await api('delete', `/api/coops/${coopId}/me`, 'nour')).status, 409);
  // the demo cooperative from the seed already pools Fatma, Amel and Salma's tomatoes
  const demoCoop = (await api('get', `/api/coops/${demo.coop}/summary`, 'fatma')).body.totals.find(x => x.crop === 'tomato');
  assert.equal(demoCoop.contributors, 3);
});

test('new prices send alerts to followers when the average moves 5% or more', async () => {
  const date = new Date(Date.now() + 864e5).toISOString().slice(0, 10);
  assert.equal((await api('post', '/api/prices', 'fatma').send({ prices: [] })).status, 403);
  assert.equal((await api('post', '/api/prices', 'admin').send({ prices: [{ market_id: demo.markets.birKassaa, crop: 'tomato', price_min: 3, price_avg: 2, price_max: 4 }] })).status, 400);
  const r = await api('post', '/api/prices', 'admin').send({ prices: [
    { market_id: demo.markets.birKassaa, crop: 'pomegranate', price_min: 3.5, price_avg: 4.2, price_max: 4.8, price_date: date },
  ] });
  assert.equal(r.status, 201, JSON.stringify(r.body));
  assert.ok(r.body.alerts_sent >= 1); // Fatma added pomegranate to her favourites above
  const a = (await api('get', '/api/alerts', 'fatma')).body.groups[0].items[0];
  assert.equal(a.title_ar, 'رمان طلعت بـ 11٪');
  assert.match(a.body_ar, /متوسط بئر القصعة وصل 4,20 د\.ت \/ كغ/);
});

test('voice: Tunisian Arabic, Arabizi and French commands', async () => {
  const cases = [
    ['قدّاش الوزن؟', 'read_weight'], ['صفّر الميزان', 'tare'], ['سجّل الطماطم', 'save_batch'],
    ['ابعث الوصل', 'share_receipt'], ['بقدّاش الطماطم اليوم', 'prices'], ['روح لمخزوني', 'navigate'],
    ['9addech el wazn', 'read_weight'], ['sajjel', 'save_batch'], ['prix des tomates', 'prices'],
    ['افتح الأسعار', 'navigate'], ['عاوني', 'help'], ['يا سلام', 'unknown'],
  ];
  for (const [text, intent] of cases) assert.equal(parseIntent(text).intent, intent, text);
  assert.equal(parseIntent('سجّل الطماطم').slots.crop, 'tomato');
  assert.equal(parseIntent('روح لمخزوني').slots.screen, 'inventory');
  const r = await api('post', '/api/voice', 'fatma').send({ text: 'بقداش الطماطم' });
  assert.match(r.body.reply_ar, /2,40 دينار للكيلو في بئر القصعة/);
  assert.equal((await api('post', '/api/voice', 'fatma').send({ text: 'قداش الوزن' })).body.data.net_kg, 36.5);
});

test('data ownership: export and delete account', async () => {
  const ex = await api('get', '/api/me/export', 'hiba');
  assert.equal(ex.body.batches.length, 1);
  assert.equal((await api('delete', '/api/me', 'hiba').send({ password: 'wrong1234' })).status, 403);
  assert.equal((await api('delete', '/api/me', 'hiba').send({ password: PW })).status, 204);
  assert.equal((await api('get', '/api/me', 'hiba')).status, 401);
});

test('unknown endpoint and bad JSON', async () => {
  assert.equal((await api('get', '/api/nothing', 'fatma')).status, 404);
  const bad = await request(app).post('/api/auth/login').set('Content-Type', 'application/json').send('{bad');
  assert.equal(bad.body.error.code, 'bad_json');
});
