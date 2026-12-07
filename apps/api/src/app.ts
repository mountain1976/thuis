import Fastify, { type FastifyInstance } from 'fastify';
import { API_PREFIX } from '@thuis/shared';
import { voorbeeldBron, type GegevensBron } from './bron.js';
import type { AppConfig } from './config.js';
import { createAccessVerifier, registerAccessGuard, type AccessVerifier } from './auth/cfAccess.js';
import { registerRolGuard } from './auth/rollen.js';
import { healthRoutes } from './routes/health.js';
import { meRoutes } from './routes/me.js';
import { beheerRoutes } from './routes/beheer.js';
import { gastRoutes } from './routes/gast.js';
import { koppelingRoutes } from './routes/koppeling.js';
import { schermRoutes } from './routes/schermen.js';
import { HaBron } from './ha/bron.js';
import { Auditlog } from './bediening/audit.js';
import { Bediening } from './bediening/bediening.js';
import { HaSchakelClient } from './bediening/schakelclient.js';
import { ZonOpslag } from './ha/verwachting.js';
import { openOpslag } from './opslag.js';
import { auditRoutes, bedieningRoutes } from './routes/bediening.js';
import { metRegelaar } from './regelaar/bron.js';
import { SchaduwRegelaar } from './regelaar/regelaar.js';
import { registerWeb } from './web.js';

export interface BuildAppOptions {
  config: AppConfig;
  logger?: boolean;
  /** Alleen voor tests: eigen verifier in plaats van de Cloudflare-sleutels. */
  accessVerifier?: AccessVerifier;
  /** Bron voor de schermen; standaard de voorbeelddata uit het ontwerp. */
  bron?: GegevensBron;
}

export async function buildApp({
  config,
  logger = true,
  accessVerifier,
  bron,
}: BuildAppOptions): Promise<FastifyInstance> {
  const app = Fastify({
    logger: logger ? { level: config.logLevel } : false,
    // De app draait achter een Cloudflare Tunnel.
    trustProxy: true,
  });

  const accessCheck = config.access.enabled;
  const verify = accessCheck
    ? (accessVerifier ??
      createAccessVerifier({ teamDomain: config.access.teamDomain, audience: config.access.audience }))
    : null;
  if (!accessCheck) {
    app.log.warn('Cloudflare Access-controle staat UIT (CF_ACCESS_ENABLED=false).');
  }

  // Home Assistant (alleen lezen) als HA_URL en HA_TOKEN zijn ingevuld; anders voorbeelddata.
  let ha: HaBron | null = null;
  let bediening: Bediening | null = null;
  let audit: Auditlog | null = null;
  let schermBron: GegevensBron = bron ?? voorbeeldBron;
  if (!bron && config.ha) {
    // Eén verbinding. HaBron ziet alleen de lees-kant (HaLezer); schakelen kan alleen via
    // Bediening, met de whitelist van services en de opt-in uit huis.json.
    const client = new HaSchakelClient(config.ha.url, config.ha.token, app.log);
    // Eigen opslag (SQLite): verwachting naast de werkelijke opbrengst en het auditlog.
    const db = openOpslag(config.dataDir);
    app.addHook('onClose', async () => db.close());
    ha = new HaBron({
      lezer: client,
      overschrijvingen: config.ha.overschrijvingen,
      huis: config.huis,
      bedienen: config.bedienenUit ? 'uit' : 'aan',
      zonOpslag: new ZonOpslag(db),
      log: app.log,
    });
    app.addHook('onClose', async () => client.close());
    app.log.info({ haUrl: config.ha.url }, 'Gegevens live uit Home Assistant');

    audit = new Auditlog(db);
    const haBronVoorCv = ha;
    bediening = new Bediening({
      lezer: client,
      schakelaar: client,
      audit,
      huis: config.huis,
      uit: config.bedienenUit,
      cvEntiteit: async () => (await haBronVoorCv.atag(new Date()))?.climate,
    });
    if (config.bedienenUit) app.log.warn('Bedienen staat UIT (BEDIENEN_UIT=true): alle schrijfacties worden geweigerd.');

    // Zonnesturing in SCHADUWMODUS: rekent en logt elke minuut, bedient niets (gebruikt Bediening niet).
    const haBron = ha;
    const regelaar = new SchaduwRegelaar({ meet: (nu) => haBron.meting(nu), log: app.log });
    app.addHook('onReady', async () => regelaar.start());
    app.addHook('onClose', async () => regelaar.stop());
    schermBron = metRegelaar(ha, regelaar);
  } else if (!bron) {
    app.log.info('Geen HA_URL/HA_TOKEN: de schermen tonen voorbeelddata');
  }

  app.decorateRequest('accessUser', null);
  app.decorateRequest('rol', null);

  await app.register(
    async (api) => {
      // Health blijft zonder token bereikbaar, zodat de Docker-healthcheck werkt.
      // Van buitenaf staat de hele hostname toch al achter Cloudflare Access.
      await api.register(healthRoutes, { version: config.version, accessCheck });

      await api.register(async (protectedApi) => {
        if (verify) registerAccessGuard(protectedApi, verify);
        // Daarna de rol uit de eigen gebruikerslijst (beheerder of gast).
        registerRolGuard(protectedApi, { accessCheck, beheerders: config.beheerders });
        await protectedApi.register(meRoutes, { accessCheck });
        await protectedApi.register(schermRoutes, { bron: schermBron });
        await protectedApi.register(gastRoutes, { bron: schermBron });
        await protectedApi.register(koppelingRoutes, { ha, haUrl: config.ha?.url ?? null });
        await protectedApi.register(beheerRoutes, { accessCheck, beheerders: config.beheerders, ha });
        await protectedApi.register(bedieningRoutes, { bediening });
        const auditlog = audit;
        await protectedApi.register(auditRoutes, { lijst: () => auditlog?.lijst() ?? [] });
      });
    },
    { prefix: API_PREFIX },
  );

  if (config.webDistDir) {
    await registerWeb(app, config.webDistDir);
  }

  return app;
}
