import express from 'express';
import helmet from 'helmet';
import cors from 'cors';
import { config } from './config.js';
import { errorHandler, notFound } from './lib/http.js';
import { requireAuth, optionalAuth } from './lib/auth.js';
import auth from './routes/auth.js';
import me from './routes/me.js';
import carts from './routes/carts.js';
import batches from './routes/batches.js';
import sync from './routes/sync.js';
import listings from './routes/listings.js';
import offers from './routes/offers.js';
import transactions from './routes/transactions.js';
import receipts, { publicReceipts } from './routes/receipts.js';
import deliveries from './routes/deliveries.js';
import coops from './routes/coops.js';
import prices from './routes/prices.js';
import { buyers, buyer } from './routes/buyers.js';
import voice from './routes/voice.js';
import home from './routes/home.js';
import meta from './routes/meta.js';
import markets from './routes/markets.js';
import inventory from './routes/inventory.js';
import alerts from './routes/alerts.js';
import tips from './routes/tips.js';
import weather from './routes/weather.js';
import crops from './routes/crops.js';
import contributions from './routes/contributions.js';

export function createApp() {
  const app = express();
  app.set('trust proxy', 1);
  app.use(helmet());
  app.use(cors({ origin: config.corsOrigins.includes('*') ? true : config.corsOrigins }));
  app.use(express.json({ limit: '1mb' }));

  app.get('/api/health', (_req, res) => res.json({ ok: true, service: 'hassada-backend', time: new Date().toISOString() }));

  // Open endpoints
  app.use('/api/auth', auth);
  app.use('/api/receipts', publicReceipts); // QR verification needs no account
  app.use('/api/meta', meta);               // lists for the sign-up screen
  app.use('/api/markets', optionalAuth, markets); // map is public; following needs an account

  // Everything else needs a signed-in user
  app.use('/api/receipts', receipts);
  app.use('/api/me', requireAuth, me);
  app.use('/api/home', requireAuth, home);
  app.use('/api/carts', requireAuth, carts);
  app.use('/api/batches', requireAuth, batches);
  app.use('/api/inventory', requireAuth, inventory);
  app.use('/api/alerts', requireAuth, alerts);
  app.use('/api/tips', requireAuth, tips);
  app.use('/api/weather', requireAuth, weather);
  app.use('/api/sync', requireAuth, sync);
  app.use('/api/listings', requireAuth, listings);
  app.use('/api/offers', requireAuth, offers);
  app.use('/api/transactions', requireAuth, transactions);
  app.use('/api/deliveries', requireAuth, deliveries);
  app.use('/api/coops', requireAuth, coops);
  app.use('/api/prices', requireAuth, prices);
  app.use('/api/crops', requireAuth, crops);
  app.use('/api/contributions', requireAuth, contributions);
  app.use('/api/buyers', requireAuth, buyers);
  app.use('/api/buyer', requireAuth, buyer);
  app.use('/api/voice', requireAuth, voice);

  app.use((_req, _res) => { throw notFound('Endpoint'); });
  app.use(errorHandler);
  return app;
}
