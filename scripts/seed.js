// Demo data matching the HASSADA Figma screens. Every value here is an example, not real data.
// Run: npm run seed   (safe to run twice)
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';
import bcrypt from 'bcryptjs';
import crypto from 'node:crypto';
import { initDb, closeDb, db } from '../src/db.js';
import { migrate } from '../src/migrate.js';

export const DEMO_PASSWORD = 'hassada2026';

export async function seed() {
  const hash = await bcrypt.hash(DEMO_PASSWORD, 10);
  return db().tx(async t => {
    const run = (sql, p) => t.query(sql, p);

    // Crops
    for (const [key, ar, fr, cat] of [
      ['tomato', 'طماطم', 'Tomate', 'vegetables'], ['potato', 'بطاطا', 'Pomme de terre', 'vegetables'],
      ['pepper', 'فلفل أخضر', 'Poivron vert', 'vegetables'], ['pomegranate', 'رمان', 'Grenade', 'fruits'],
      ['dates', 'دقلة نور', 'Dattes Deglet Nour', 'fruits'], ['olive', 'زيتون', 'Olive', 'olives'],
    ]) await run(`INSERT INTO crops (key, name_ar, name_fr, category) VALUES ($1,$2,$3,$4) ON CONFLICT (key) DO NOTHING`, [key, ar, fr, cat]);

    // Markets (approximate positions, hours not confirmed)
    const market = async (name, short, gov, city, lat, lng) => (await run(
      `INSERT INTO markets (name_ar, short_name_ar, governorate, city_ar, lat, lng, opens_at, closes_at)
       VALUES ($1,$2,$3,$4,$5,$6,'04:00','12:00') ON CONFLICT (name_ar) DO UPDATE SET short_name_ar = EXCLUDED.short_name_ar, city_ar = EXCLUDED.city_ar,
         opens_at = coalesce(markets.opens_at, EXCLUDED.opens_at), closes_at = coalesce(markets.closes_at, EXCLUDED.closes_at)
       RETURNING id`, [name, short, gov, city, lat, lng])).rows[0].id;
    const M = {
      nabeul: await market('سوق الجملة بنابل', 'نابل', 'nabeul', 'نابل', 36.452, 10.735),
      birKassaa: await market('سوق الجملة ببئر القصعة', 'بئر القصعة', 'ben arous', 'المدينة الجديدة', 36.739, 10.233),
      sousse: await market('سوق الجملة بسوسة', 'سوسة', 'sousse', 'سوسة', 35.81, 10.6),
      sfax: await market('سوق الجملة بصفاقس', 'صفاقس', 'sfax', 'صفاقس', 34.76, 10.74),
      korba: await market('سوق الجملة بقربة', 'قربة', 'nabeul', 'قربة', 36.578, 10.858),
      beniKhiar: await market('سوق بني خيار', 'بني خيار', 'nabeul', 'بني خيار', 36.468, 10.78),
    };

    // Prices, medium quality: today and yesterday (as on the prices and comparison screens)
    const price = async (m, crop, today, yesterday) => {
      for (const [[mn, av, mx], ago] of [[today, 0], [yesterday, 1]]) {
        await run(`INSERT INTO market_prices (market_id, crop, price_min, price_avg, price_max, price_date, source)
          VALUES ($1,$2,$3,$4,$5,current_date - $6::int,'demo') ON CONFLICT DO NOTHING`, [m, crop, mn, av, mx, ago]);
      }
    };
    await price(M.birKassaa, 'tomato', [2.0, 2.4, 2.8], [1.85, 2.222, 2.6]);
    await price(M.birKassaa, 'potato', [1.5, 1.8, 2.1], [1.55, 1.875, 2.2]);
    await price(M.birKassaa, 'pepper', [2.8, 3.2, 3.6], [2.65, 3.048, 3.45]);
    await price(M.birKassaa, 'pomegranate', [3.2, 3.8, 4.4], [3.1, 3.689, 4.3]);
    await price(M.birKassaa, 'dates', [5.5, 6.5, 7.5], [5.5, 6.5, 7.5]);
    await price(M.nabeul, 'tomato', [2.2, 2.6, 3.0], [2.1, 2.5, 2.9]);
    await price(M.nabeul, 'potato', [1.55, 1.85, 2.15], [1.6, 1.9, 2.2]);
    await price(M.nabeul, 'pepper', [2.9, 3.3, 3.7], [2.8, 3.2, 3.6]);
    await price(M.sousse, 'tomato', [2.1, 2.5, 2.9], [2.05, 2.45, 2.85]);
    await price(M.sfax, 'tomato', [1.8, 2.2, 2.6], [1.85, 2.25, 2.65]);

    // Users. Password for every demo account: hassada2026
    const user = async (phone, name, role, gov, deleg, extra = {}) => (await run(
      `INSERT INTO users (phone, name, password_hash, role, governorate, delegation, activities, favorite_crops, farm_area_ha,
         terms_accepted_at, created_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,now(),coalesce($10::timestamptz, now()))
       ON CONFLICT (phone) DO UPDATE SET name = EXCLUDED.name RETURNING id`,
      [phone, name, hash, role, gov, deleg, extra.activities || [], extra.favorites || [], extra.area ?? null, extra.since ?? null])).rows[0].id;
    const admin = await user('+21690000000', 'مشرف حصادة', 'admin', 'tunis', null);
    const fatma = await user('+21620000001', 'فاطمة بن سالم', 'worker', 'nabeul', 'قربة',
      { activities: ['vegetables', 'olives'], favorites: ['tomato', 'potato', 'pepper'], area: 2, since: '2026-10-05' });
    const amel = await user('+21620000002', 'آمال الطرابلسي', 'worker', 'nabeul', 'قربة', { favorites: ['tomato'] });
    const salma = await user('+21620000003', 'سلمى الحامدي', 'worker', 'nabeul', 'بني خيار', { favorites: ['tomato'] });
    const buyer = await user('+21650000001', 'شركة تجريبية', 'buyer', 'ben arous', null, { favorites: ['tomato', 'potato'] });
    await run(`INSERT INTO buyer_profiles (user_id, company, crops, regions, verified)
      VALUES ($1,'Demo Buyer SARL','{tomato,potato,pepper,olive}','{nabeul,ben arous}',true) ON CONFLICT DO NOTHING`, [buyer]);
    for (const [u, m, pos] of [[fatma, M.birKassaa, 0], [fatma, M.nabeul, 1], [amel, M.nabeul, 0], [salma, M.nabeul, 0]]) {
      await run('INSERT INTO user_markets (user_id, market_id, position) VALUES ($1,$2,$3) ON CONFLICT DO NOTHING', [u, m, pos]);
    }

    const coop = (await run(`INSERT INTO cooperatives (name, governorate, join_code, created_by)
      VALUES ('تعاضدية فلاحات قربة (تجريبية)','nabeul','DEMO42',$1)
      ON CONFLICT (join_code) DO UPDATE SET name = EXCLUDED.name RETURNING id`, [fatma])).rows[0].id;
    for (const [u, role] of [[fatma, 'admin'], [amel, 'member'], [salma, 'member']]) {
      await run('INSERT INTO coop_members (coop_id, user_id, role) VALUES ($1,$2,$3) ON CONFLICT DO NOTHING', [coop, u, role]);
    }

    await run(`INSERT INTO carts (owner_id, coop_id, ble_id, name, capacity_kg, last_reading, last_reading_at)
      VALUES ($1,$2,'HASSADA-DEMO-01','HASSADA 1',40,'{"net_kg":36.5,"gross_kg":38.5,"tare_kg":2,"stable":true}',now())
      ON CONFLICT (ble_id) DO NOTHING`, [fatma, coop]);

    if ((await run('SELECT count(*)::int AS n FROM batches')).rows[0].n === 0) {
      const batch = (owner, crop, kg, daysAgo, source = 'cart', quality = 'good') => run(`INSERT INTO batches
        (id, owner_id, crop, quality, field, gross_kg, tare_kg, source, corners_kg, recorded_at)
        VALUES ($1,$2,$3,$4,'الأرض الشمالية',$5,$6,$7,$8, now() - ($9 || ' days')::interval)`,
      [crypto.randomUUID(), owner, crop, quality, source === 'cart' ? kg + 2 : kg, source === 'cart' ? 2 : 0, source,
        source === 'cart' ? Array(4).fill((kg + 2) / 4) : null, daysAgo]);
      for (const [o, c, kg, d] of [[fatma, 'tomato', 38, 2], [fatma, 'tomato', 35.5, 1], [fatma, 'tomato', 36.5, 0],
        [amel, 'tomato', 31, 1], [salma, 'tomato', 29.2, 2], [amel, 'pepper', 18.4, 0]]) await batch(o, c, kg, d);
      await batch(fatma, 'potato', 150, 2, 'manual', 'excellent'); // "إضافة محصول جديد": البطاطا، 150 كغ، ممتازة
    }

    if ((await run('SELECT count(*)::int AS n FROM tips')).rows[0].n === 0) {
      await run(`INSERT INTO tips (crop, months, title_ar, intro_ar, steps_ar, card_title_ar, card_body_ar, read_minutes, published_at) VALUES
        ('olive','{10,11,12,1}','من الشجرة للمعصرة، حافظي على زيتونك','جودة الزيت تبدأ من طريقة الجني. هاذم خطوات تنجّم تعاوْنك:',
         '{"اجني الزيتون من الشجرة وتجنّبي خلطه بالثمار الساقطة.","حطّيه في صناديق مهوّاة، موش في أكياس مغلقة.","وصّليه للمعصرة في أقرب وقت، ويفضّل خلال 24 ساعة."}',
         'زيتونك يستحقّ العناية','من الجني للتخزين، حافظي على الجودة.',3, now() - interval '1 day'),
        (NULL,'{6,7,8,9}','الخدمة في الصيف','الحرارة تتعب البدن وتفسد الغلّة.','{"اجني الصباح بكري.","ريّحي في القايلة واشربي الماء.","حطّي الغلّة في الظل بعد الجني."}',
         'اخدمي بكري','في الصيف، الجني الصباح أحسن ليك وللغلّة.',2, now()),
        ('tomato','{5,6,7,8,9,10,11}','الطماطم من الغابة للسوق','الطماطم تتفسد بسرعة كان تتخبّط ولا تسخن.','{"اجني الحبّات اللي بدات تحمار.","حطّيها في صناديق مثقوبة في الظل.","ما تعبّيش الصندوق برشا."}',
         'طماطمك تحب الظل','صناديق مثقوبة وظل، باش توصل للسوق سالمة.',2, now() - interval '3 days')`);
    }

    if ((await run('SELECT count(*)::int AS n FROM notifications WHERE user_id = $1', [fatma])).rows[0].n === 0) {
      const at = (dayOffset, hhmm) => `((date_trunc('day', now() AT TIME ZONE 'Africa/Tunis') - interval '${dayOffset} day' + interval '${hhmm}') AT TIME ZONE 'Africa/Tunis')`;
      const tip = (await run(`SELECT id FROM tips WHERE crop = 'olive' LIMIT 1`)).rows[0]?.id;
      const rows = [
        ['price', 'الطماطم طلعت بـ 8٪', 'متوسط بئر القصعة وصل 2,40 د.ت / كغ. قارني مع نابل: 2,60 د.ت / كغ.', { screen: 'compare', crop: 'tomato' }, at(0, '8 hours 30 minutes'), false],
        ['weather', 'حضّري روحك لأمطار غدوة', 'في نابل، أمطار محتملة بحوالي 12 مم. غطّي الصناديق وأجّلي الرشّ وقت الرياح.', { screen: 'weather' }, at(0, '8 hours'), false],
        ['market', 'تحديث بطاقة سوق بئر القصعة', 'تفاصيل الموقع والتوقيت التوضيحي موجودة في بطاقة السوق. تأكّدي قبل التنقّل.', { screen: 'market', market_id: M.birKassaa }, at(0, '7 hours 45 minutes'), false],
        ['tip', 'موسم جني الزيتون بدا', 'حضّري صناديق مهوّاة ورتّبي النقل للمعصرة للحفاظ على الجودة.', { screen: 'tip', tip_id: tip }, at(1, '16 hours'), true],
        ['favorite', 'البطاطا في قائمة متابعتك', 'أضفنا البطاطا لمنتوجاتك المفضّلة. تلقاي أسعارها في الرئيسية وفي قائمة الأسعار.', { screen: 'prices', crop: 'potato' }, at(1, '10 hours'), true],
      ];
      for (const [type, title, body, link, when, read] of rows) {
        await run(`INSERT INTO notifications (user_id, type, title_ar, body_ar, link, created_at, read_at)
          VALUES ($1,$2,$3,$4,$5::jsonb, ${when}, CASE WHEN $6::boolean THEN now() END)`, [fatma, type, title, body, JSON.stringify(link), read]);
      }
    }
    return { admin, fatma, amel, salma, buyer, coop, markets: M };
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  await initDb();
  await migrate();
  await seed();
  console.log(`Demo data ready. Sign in with 20000001 (Fatma, worker) or 50000001 (buyer), password ${DEMO_PASSWORD}`);
  await closeDb();
}
