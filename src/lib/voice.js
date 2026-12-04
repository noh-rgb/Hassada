// Turns a spoken command (already transcribed to text on the phone) into an app action.
// Understands Tunisian Arabic in Arabic script, the same words in Latin script ("Arabizi"), and some French.
// Keyword matching keeps it fast, free and offline-friendly; a trained model can replace parseIntent later.

export function normalize(text) {
  return String(text || '')
    .toLowerCase()
    .replace(/[ً-ٰٟـ]/g, '') // harakat, shadda, tatweel
    .replace(/[إأآٱ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/ة/g, 'ه')
    .replace(/[؟?!.,،]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

const CROPS = {
  tomato: ['طماطم', 'طماطيم', 'tmatem', 'tomate', 'tomato'],
  potato: ['بطاطا', 'batata', 'pomme de terre', 'potato'],
  pepper: ['فلفل', 'felfel', 'poivron', 'pepper'],
  olive: ['زيتون', 'zitoun', 'olive'],
  dates: ['دقله', 'تمر', 'deglet', 'dattes', 'dates'],
  pomegranate: ['رمان', 'romman', 'grenade', 'pomegranate'],
  citrus: ['قوارص', 'برتقال', 'qwares', 'orange', 'citrus'],
};

const SCREENS = {
  home: ['الرئيسيه', 'الداخل', 'accueil', 'home'],
  inventory: ['مخزوني', 'المخزون', 'ma5zouni', 'stock', 'inventory'],
  prices: ['الاسعار', 'الاسوام', 'prix', 'prices'],
  markets: ['الاسواق', 'السوق', 'marche', 'markets'],
  compare: ['قارن', 'مقارنه', 'comparer', 'compare'],
  account: ['حسابي', 'الحساب', 'compte', 'account'],
  cart: ['العربه', 'الكروسه', 'chariot', 'cart'],
  weather: ['الطقس', 'الميتيو', 'meteo', 'weather'],
  tips: ['النصائح', 'نصيحه', 'conseils', 'tips'],
  alerts: ['التنبيهات', 'notifications', 'alerts'],
  map: ['الخريطه', 'carte', 'map'],
  add_harvest: ['محصول جديد', 'زيد محصول', 'ajouter recolte'],
};

// Checked in this order: "سجّل الوزن" is a save, not a weight question.
const INTENTS = [
  ['tare', ['صفر', 'تار', 'نقص الصندوق', 'sfar', 'tare', 'zero', 'remise a zero']],
  ['share_receipt', ['ابعث', 'شارك', 'الوصل', 'وصل', 'ab3ath', 'cherek', 'wasl', 'partager', 'envoyer', 'recu']],
  ['save_batch', ['سجل', 'احفظ', 'خزن', 'sajjel', 'sajel', '5azzen', 'enregistrer', 'sauvegarder', 'save']],
  ['read_weight', ['قداش الوزن', 'قداش يوزن', 'شحال الوزن', 'الوزن', 'الميزان', '9addech', 'qaddech', 'wazn', 'poids', 'combien ca pese']],
  ['prices', ['بقداش', 'سوم', 'اسوام', 'الاسعار', 'سعر', 'soum', 'aswem', 'b9addech', 'prix', 'price']],
  ['navigate', ['روح', 'افتح', 'حل', 'وريني', 'rou7', 'ouvre', 'aller', 'open']],
  ['help', ['عاوني', 'شنوه تنجم', 'معاونه', 'help', 'aide', '3awenni']],
];

const has = (t, words) => words.find(w => t.includes(w));
const findKey = (t, table) => Object.entries(table).find(([, words]) => has(t, words))?.[0] || null;

export function parseIntent(raw) {
  const text = normalize(raw);
  const crop = findKey(text, CROPS);
  const screen = findKey(text, SCREENS);
  let intent = null;
  let matched = null;
  for (const [name, words] of INTENTS) {
    const m = has(text, words);
    if (m) { intent = name; matched = m; break; }
  }
  // "Open prices" is navigation, "price of tomatoes" is a price question
  const navWords = INTENTS.find(([n]) => n === 'navigate')[1];
  if (intent === 'prices' && screen && !crop && has(text, navWords)) intent = 'navigate';
  if (!intent && screen) intent = 'navigate';
  if (intent === 'navigate' && !screen) intent = 'help';
  if (!intent) intent = 'unknown';

  const actions = {
    read_weight: { type: 'cart.read_weight' },
    tare: { type: 'cart.tare' },
    save_batch: { type: 'batch.save', crop },
    share_receipt: { type: 'receipt.share' },
    prices: { type: 'prices.show', crop },
    navigate: { type: 'navigate', screen },
    help: { type: 'help' },
    unknown: { type: 'none' },
  };
  const replies = {
    read_weight: 'نقرالك الوزن من العربة',
    tare: 'صفّرنا الميزان، حط الغلّة توّا',
    save_batch: crop ? 'سجّلنا الدفعة متاع ' + cropAr(crop) : 'سجّلنا الدفعة',
    share_receipt: 'اختار شكون تحب تبعثلو الوصل',
    prices: crop ? null : 'هاذي أسوام اليوم',
    navigate: 'هاو حلّيتلك الصفحة',
    help: 'تنجم تقول: قدّاش الوزن، صفّر، سجّل، ابعث الوصل، ولا بقدّاش الطماطم',
    unknown: 'ما فهمتكش، عاود من فضلك',
  };
  return {
    intent,
    confidence: intent === 'unknown' ? 0 : matched || screen ? 0.8 : 0.5,
    slots: { crop, screen },
    action: actions[intent],
    reply_ar: replies[intent],
    normalized: text,
  };
}

const AR = { tomato: 'الطماطم', potato: 'البطاطا', pepper: 'الفلفل', olive: 'الزيتون', dates: 'دقلة نور', citrus: 'القوارص', pomegranate: 'الرمان' };
export const cropAr = c => AR[c] || c;
