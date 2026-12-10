import 'dotenv/config';

const env = process.env;

function required(name, fallbackForDev) {
  const v = env[name];
  if (v) return v;
  if (env.NODE_ENV === 'production') throw new Error(`Missing environment variable ${name}`);
  return fallbackForDev;
}

export const config = {
  env: env.NODE_ENV || 'development',
  port: Number(env.PORT || 3000),
  // PostgreSQL connection string. Leave empty to use the embedded database (PGlite) for development.
  databaseUrl: env.DATABASE_URL || '',
  pgliteDir: env.PGLITE_DIR || './.data/pglite',
  jwtSecret: required('JWT_SECRET', 'dev-only-jwt-secret-change-me'),
  jwtExpiresIn: env.JWT_EXPIRES_IN || '30d',
  receiptSecret: required('RECEIPT_SECRET', 'dev-only-receipt-secret-change-me'),
  // Address printed inside receipt QR codes, e.g. https://api.hassada.tn
  publicBaseUrl: (env.PUBLIC_BASE_URL || 'http://localhost:3000').replace(/\/$/, ''),
  corsOrigins: (env.CORS_ORIGINS || '*').split(',').map(s => s.trim()),
  weatherEnabled: env.WEATHER_ENABLED !== 'false',
  // Cart weighing rules
  maxCornerSpreadKg: Number(env.MAX_CORNER_SPREAD_KG || 25),
  // Participatory prices: declarations needed before a daily estimate (median, quartiles) is published.
  priceMinContributions: Math.max(1, Number(env.PRICE_MIN_CONTRIBUTIONS || 3)),
};
