import type { FastifyPluginAsync } from 'fastify';
import { RECHTEN, type ApiError } from '@thuis/shared';
import type { AtagEntiteiten } from '../ha/atag.js';
import type { HaBron, HuisKoppeling, VerwachtingKoppeling } from '../ha/bron.js';
import { koppelingPerGebied, type GebiedKoppeling } from '../ha/ruimtes.js';
import type { HaEnergieBronnen } from '../ha/client.js';
import type { Entiteiten } from '../ha/entiteiten.js';

export interface KoppelingStatus {
  /** Waar de schermen hun gegevens vandaan halen. */
  bron: 'voorbeeld' | 'live';
  /** Adres van Home Assistant (zonder token). */
  haUrl: string | null;
  verbonden: boolean;
  fout: string | null;
  /** Welke entiteit waarvoor gebruikt wordt; null zonder verbinding. */
  entiteiten: Entiteiten | null;
  /** Statistieken voor zon/afname/terug en waar ze vandaan komen (Energie-dashboard van HA of herkend). */
  energieBronnen: (HaEnergieBronnen & { herkomst: string }) | null;
  /** Lampen per verdieping en airco's voor de huisillustratie. */
  huis: HuisKoppeling | null;
  /** Per HA-gebied de gevonden apparaten, hun soort en wat niet beschikbaar is. */
  ruimtes: GebiedKoppeling[] | null;
  ruimtesFout: string | null;
  /** Zonneverwachting (Forecast.Solar): per uur of alleen een totaal. */
  zonVerwachting: VerwachtingKoppeling | null;
  /** Gevonden Atag-entiteiten (thermostaat, tapwater, waterdruk, branderuren, vlam, storing). */
  atag: AtagEntiteiten | null;
}

/**
 * GET /api/koppeling: status van de koppeling met Home Assistant en de gevonden
 * entiteiten. Systeemstatus, dus alleen voor beheerders.
 */
export const koppelingRoutes: FastifyPluginAsync<{ ha: HaBron | null; haUrl: string | null }> = async (app, opts) => {
  app.get('/koppeling', async (request, reply): Promise<KoppelingStatus | ApiError> => {
    if (!request.rol || !RECHTEN[request.rol].historieEnSysteem) {
      return reply.code(403).send({ error: 'Forbidden', message: 'Dit is alleen voor beheerders.' });
    }
    reply.header('Cache-Control', 'no-store');
    if (!opts.ha) return { bron: 'voorbeeld', haUrl: null, verbonden: false, fout: null, entiteiten: null, energieBronnen: null, huis: null, ruimtes: null, ruimtesFout: null, zonVerwachting: null, atag: null };
    try {
      const [entiteiten, energieBronnen, huis, zonVerwachting, atag] = await Promise.all([
        opts.ha.entiteiten(),
        opts.ha.energieBronnen(),
        opts.ha.huisKoppeling(),
        opts.ha.verwachtingKoppeling(new Date()),
        opts.ha.atag(new Date()),
      ]);
      let ruimtes: GebiedKoppeling[] | null = null;
      let ruimtesFout: string | null = null;
      try {
        ruimtes = koppelingPerGebied((await opts.ha.verlichting(new Date())).ruimtes);
      } catch (err) {
        ruimtesFout = (err as Error).message;
      }
      return { bron: 'live', haUrl: opts.haUrl, verbonden: true, fout: null, entiteiten, energieBronnen, huis, ruimtes, ruimtesFout, zonVerwachting, atag };
    } catch (err) {
      return { bron: 'live', haUrl: opts.haUrl, verbonden: false, fout: (err as Error).message, entiteiten: null, energieBronnen: null, huis: null, ruimtes: null, ruimtesFout: null, zonVerwachting: null, atag: null };
    }
  });
};
