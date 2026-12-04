// Colours and fonts taken from the HASSADA Figma screens.
export const C = {
  bg: '#F7F4EC',        // page background
  card: '#FFFEFA',      // cards
  green: '#385B35',     // primary
  greenDark: '#263D2B', // titles
  greenSoft: '#E9EEDC', // soft panels, active tab
  greenMid: '#A3B37E',  // chart bars
  orange: '#FF9500',    // assistant button
  border: '#E6E3D8',
  muted: '#6F6F66',
  up: '#263D2B',
  down: '#C0392B',
  alertBg: '#F6E6DC',
  alertText: '#B4533A',
  white: '#FFFFFF',
};

export const F = {
  regular: 'IBMPlexSansArabic_400Regular',
  medium: 'IBMPlexSansArabic_500Medium',
  semibold: 'IBMPlexSansArabic_600SemiBold',
  bold: 'IBMPlexSansArabic_700Bold',
};

// 2.4 -> "2,40" as in the design
export const fmt = (n, digits = 2) => (n == null ? '—' : Number(n).toFixed(digits).replace('.', ','));
export const fmtKg = n => `${Number(n).toLocaleString('en-US', { maximumFractionDigits: 1 })} كغ`;
export const QUALITY_AR = { excellent: 'ممتازة', good: 'جيدة', medium: 'متوسطة' };

const DAYS = ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];
const MONTHS = ['جانفي', 'فيفري', 'مارس', 'أفريل', 'ماي', 'جوان', 'جويلية', 'أوت', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'];
// '2026-12-03' -> "الخميس 3 ديسمبر 2026"
export function dateAr(iso, { day = true, year = true } = {}) {
  if (!iso) return '';
  const d = new Date(`${String(iso).slice(0, 10)}T12:00:00`);
  return [day ? DAYS[d.getDay()] : null, d.getDate(), MONTHS[d.getMonth()], year ? d.getFullYear() : null].filter(Boolean).join(' ');
}
export const monthYearAr = iso => { const d = new Date(iso); return `${MONTHS[d.getMonth()]} ${d.getFullYear()}`; };
