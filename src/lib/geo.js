// Tunisian governorates (key, Arabic name, approximate centre for weather).
export const GOVERNORATES = [
  ['tunis', 'تونس', 36.81, 10.18], ['ariana', 'أريانة', 36.86, 10.19], ['ben arous', 'بن عروس', 36.75, 10.22],
  ['manouba', 'منوبة', 36.81, 10.1], ['nabeul', 'نابل', 36.45, 10.73], ['zaghouan', 'زغوان', 36.4, 10.14],
  ['bizerte', 'بنزرت', 37.27, 9.87], ['beja', 'باجة', 36.73, 9.18], ['jendouba', 'جندوبة', 36.5, 8.78],
  ['kef', 'الكاف', 36.17, 8.7], ['siliana', 'سليانة', 36.08, 9.37], ['sousse', 'سوسة', 35.83, 10.64],
  ['monastir', 'المنستير', 35.78, 10.83], ['mahdia', 'المهدية', 35.5, 11.06], ['sfax', 'صفاقس', 34.74, 10.76],
  ['kairouan', 'القيروان', 35.68, 10.1], ['kasserine', 'القصرين', 35.17, 8.83], ['sidi bouzid', 'سيدي بوزيد', 35.04, 9.48],
  ['gabes', 'قابس', 33.88, 10.1], ['medenine', 'مدنين', 33.35, 10.5], ['tataouine', 'تطاوين', 32.93, 10.45],
  ['gafsa', 'قفصة', 34.43, 8.78], ['tozeur', 'توزر', 33.92, 8.13], ['kebili', 'قبلي', 33.7, 8.97],
].map(([key, name_ar, lat, lng]) => ({ key, name_ar, lat, lng }));

export const governorate = key => GOVERNORATES.find(g => g.key === String(key || '').toLowerCase()) || null;

// Delegations (المعتمديات) for the pilot governorates. Add the others from the official list
// of the Institut National de la Statistique before opening sign-up nationwide.
export const DELEGATIONS = {
  nabeul: ['نابل', 'دار شعبان الفهري', 'بني خيار', 'قربة', 'منزل تميم', 'الميدة', 'قليبية', 'حمام الأغزاز',
    'الهوارية', 'تاكلسة', 'سليمان', 'منزل بوزلفة', 'بني خلاد', 'قرمبالية', 'بوعرقوب', 'الحمامات'],
  'ben arous': ['بن عروس', 'المدينة الجديدة', 'المروج', 'حمام الأنف', 'حمام الشط', 'بومهل البساتين',
    'الزهراء', 'رادس', 'مقرين', 'المحمدية', 'فوشانة', 'مرناق'],
};

export const ACTIVITIES = [
  { key: 'vegetables', name_ar: 'خضروات' }, { key: 'olives', name_ar: 'زيتون' },
  { key: 'fruits', name_ar: 'غلال' }, { key: 'grains', name_ar: 'حبوب' },
];

export const QUALITIES = [
  { key: 'excellent', name_ar: 'ممتازة' }, { key: 'good', name_ar: 'جيدة' }, { key: 'medium', name_ar: 'متوسطة' },
];
