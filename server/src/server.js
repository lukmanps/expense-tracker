import 'dotenv/config';
import { buildApp } from './app.js';
import { renewExpiringWatches } from './services/gmail/gmail-sync.service.js';

const fastify = await buildApp();

const PORT = parseInt(process.env.PORT) || 3001;
const HOST = process.env.HOST || '0.0.0.0';

try {
  await fastify.listen({ port: PORT, host: HOST });
  console.log(`🚀 Server running at http://${HOST}:${PORT}`);

  // Gmail push watches expire after 7 days; renew on boot and every 6 hours while awake
  const renewWatches = () => renewExpiringWatches(fastify.log).catch((err) => fastify.log.error(err, 'Gmail watch renewal failed'));
  renewWatches();
  setInterval(renewWatches, 6 * 60 * 60 * 1000).unref();
} catch (err) {
  fastify.log.error(err);
  process.exit(1);
}
