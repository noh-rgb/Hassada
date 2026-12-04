// Farm weather (الطقس الفلاحي) from Open-Meteo: free, no API key. Cached 30 minutes per governorate.
import { config } from '../config.js';
import { governorate as gov } from './geo.js';

let fetcher = (url, opts) => fetch(url, opts);
export const setWeatherFetcher = fn => { fetcher = fn; cache.clear(); }; // for tests

const cache = new Map();
const DAYS = ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];
const MONTHS = ['جانفي', 'فيفري', 'مارس', 'أفريل', 'ماي', 'جوان', 'جويلية', 'أوت', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'];

// WMO weather codes → icon key for the app + Arabic label
export function describe(code) {
  if (code === 0) return { icon: 'sun', ar: 'مشمس' };
  if (code <= 2) return { icon: 'partly_cloudy', ar: 'مشمس جزئيًا' };
  if (code === 3) return { icon: 'cloud', ar: 'غائم' };
  if (code <= 48) return { icon: 'fog', ar: 'ضباب' };
  if (code <= 57) return { icon: 'drizzle', ar: 'رذاذ' };
  if (code <= 67) return { icon: 'rain', ar: 'ممطر' };
  if (code <= 77) return { icon: 'snow', ar: 'ثلج' };
  if (code <= 82) return { icon: 'rain', ar: 'زخات مطر' };
  return { icon: 'storm', ar: 'عواصف رعدية' };
}

const tunisNow = () => new Date(new Date().toLocaleString('en-US', { timeZone: 'Africa/Tunis' }));
export const dateLabelAr = (d = tunisNow()) => `${DAYS[d.getDay()]} ${d.getDate()} ${MONTHS[d.getMonth()]}`;

// Field advice from the forecast: what to do today and what to watch for tomorrow.
export function advise(today, tomorrow, current) {
  const alerts = [];
  if (tomorrow && tomorrow.rain_chance_pct >= 50) {
    alerts.push({ type: 'rain', title_ar: 'أمطار محتملة غدوة',
      body_ar: `احتمال ${tomorrow.rain_chance_pct}٪، حوالي ${Math.round(tomorrow.rain_mm)} مم. غطّي الصناديق وخلّي الجني قبل المطر. أجّلي الرشّ وقت الرياح.` });
  }
  if (today.max_c >= 35) alerts.push({ type: 'heat', title_ar: 'حرارة عالية اليوم', body_ar: 'اخدمي بكري، ريّحي في القايلة واشربي الماء.' });
  if ((current?.wind_kmh ?? 0) >= 40) alerts.push({ type: 'wind', title_ar: 'رياح قوية', body_ar: 'أجّلي الرشّ وثبّتي الصناديق والأغطية.' });
  const rainSoon = tomorrow && tomorrow.rain_chance_pct >= 50;
  const task = rainSoon
    ? { title_ar: 'خدمة اليوم: الجني صباحًا', body_ar: 'انقلي المحصول للظل بعد الجني. راقبي رطوبة التربة قبل السقي، وما تسقيش آليًا قبل الأمطار.' }
    : today.max_c >= 30
      ? { title_ar: 'خدمة اليوم: الجني بكري', body_ar: 'اجني الصباح بكري وحطّي الغلّة في الظل قبل القايلة.' }
      : { title_ar: 'خدمة اليوم: نهار مناسب للخدمة', body_ar: 'طقس معتدل: وقت باهي للجني والتعشيب.' };
  const short = rainSoon || today.max_c >= 30 ? 'وقت مناسب لجني المحصول صباحا' : 'نهار مناسب للخدمة في الأرض';
  return { alerts, task, short_advice_ar: short };
}

export async function weatherFor(governorateKey, delegation = null) {
  if (!config.weatherEnabled) return null;
  const g = gov(governorateKey) || gov('tunis');
  const key = g.key;
  const hit = cache.get(key);
  let raw = hit && Date.now() - hit.at < 30 * 60 * 1000 ? hit.raw : null;
  if (!raw) {
    try {
      const url = `https://api.open-meteo.com/v1/forecast?latitude=${g.lat}&longitude=${g.lng}` +
        '&current=temperature_2m,relative_humidity_2m,wind_speed_10m,weather_code' +
        '&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_sum,precipitation_probability_max' +
        '&timezone=Africa%2FTunis&forecast_days=5';
      const res = await fetcher(url, { signal: AbortSignal.timeout(3000) });
      if (!res.ok) return null;
      raw = await res.json();
      cache.set(key, { at: Date.now(), raw });
    } catch {
      return null; // weather must never break a screen
    }
  }
  const d = raw.daily || {};
  const days = (d.time || []).map((date, i) => ({
    date,
    label_ar: i === 0 ? 'اليوم' : i === 1 ? 'غدوة' : DAYS[new Date(`${date}T12:00:00`).getDay()],
    ...(({ icon, ar }) => ({ icon, condition_ar: ar }))(describe(d.weather_code?.[i])),
    max_c: Math.round(d.temperature_2m_max?.[i]),
    min_c: Math.round(d.temperature_2m_min?.[i]),
    rain_mm: d.precipitation_sum?.[i] ?? 0,
    rain_chance_pct: d.precipitation_probability_max?.[i] ?? 0,
  }));
  if (!days.length) return null;
  const c = raw.current || {};
  const now = describe(c.weather_code ?? d.weather_code?.[0]);
  const current = {
    temperature_c: Math.round(c.temperature_2m ?? days[0].max_c),
    icon: now.icon, condition_ar: now.ar,
    humidity_pct: c.relative_humidity_2m ?? null,
    wind_kmh: Math.round(c.wind_speed_10m ?? 0),
    rain_chance_pct: days[0].rain_chance_pct,
  };
  return {
    location: { governorate: g.key, governorate_ar: g.name_ar, delegation },
    date_label_ar: `${dateLabelAr()} · ${tunisNow().getHours() < 12 ? 'صباحًا' : 'مساءً'}`,
    current,
    today: { max_c: days[0].max_c, min_c: days[0].min_c },
    days,
    rainfall: days.map(x => ({ label_ar: x.label_ar, mm: x.rain_mm })),
    ...advise(days[0], days[1], current),
    source: 'open-meteo.com',
    note_ar: 'توقعات للولاية كاملة؛ يمكن يختلف الطقس من أرض لأرض.',
  };
}
