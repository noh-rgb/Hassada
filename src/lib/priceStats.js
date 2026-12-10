// Statistics for participatory prices: median, quartiles and IQR outliers.
// Pure functions (no database) so they can be tested on their own.

const round3 = n => (n === null || n === undefined ? null : Math.round(n * 1000) / 1000);

// Calendar day in Tunisia for a moment in time, as 'YYYY-MM-DD'.
// The day is always decided by the server, never by the phone.
export function tunisDate(at = new Date()) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Tunis', year: 'numeric', month: '2-digit', day: '2-digit' }).format(at);
}

// Quantile of a sorted list with linear interpolation between ranks
// (the "inclusive" method, the same as Excel QUARTILE.INC and R type 7).
export function quantile(sorted, p) {
  if (!sorted.length) return null;
  const pos = (sorted.length - 1) * p;
  const lo = Math.floor(pos);
  const hi = Math.ceil(pos);
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (pos - lo);
}

// Tukey fences: values below Q1 - 1.5·IQR or above Q3 + 1.5·IQR are flagged as outliers.
export function iqrFences(sorted) {
  const q1 = quantile(sorted, 0.25);
  const q3 = quantile(sorted, 0.75);
  const iqr = q3 - q1;
  return { low: q1 - 1.5 * iqr, high: q3 + 1.5 * iqr };
}

// Summary of one product's prices for one day and one unit.
//   0 values                → status 'none'
//   fewer than minCount     → status 'insufficient' (no estimate published)
//   minCount or more        → status 'ok' with median, Q1, Q3, min, max and outlier count
// Outliers are flagged, never removed: the median already resists them.
export function summarize(values, { minCount = 3 } = {}) {
  const sorted = values.map(Number).filter(v => Number.isFinite(v) && v > 0).sort((a, b) => a - b);
  const count = sorted.length;
  if (count === 0) return { status: 'none', count: 0 };
  if (count < minCount) return { status: 'insufficient', count };
  const { low, high } = iqrFences(sorted);
  return {
    status: 'ok',
    count,
    median: round3(quantile(sorted, 0.5)),
    q1: round3(quantile(sorted, 0.25)),
    q3: round3(quantile(sorted, 0.75)),
    min: round3(sorted[0]),
    max: round3(sorted[count - 1]),
    outliers: sorted.filter(v => v < low || v > high).length,
    fences: { low: round3(low), high: round3(high) },
  };
}

// True when a price is outside the fences of the given list (only when an estimate exists).
export function isOutlier(price, values, { minCount = 3 } = {}) {
  const sorted = values.map(Number).sort((a, b) => a - b);
  if (sorted.length < minCount) return false;
  const { low, high } = iqrFences(sorted);
  return price < low || price > high;
}
