import type { BedienActie } from '@thuis/shared';

/**
 * De ENIGE Home Assistant-services die de app mag aanroepen om iets te schakelen.
 * De browser kiest nooit een service: hij stuurt (apparaat, actie) en de API bepaalt hier
 * de service. Alles wat hier niet staat, wordt geweigerd.
 */
export const TOEGESTANE_SERVICES = [
  'light.turn_on',
  'light.turn_off',
  'switch.turn_on',
  'switch.turn_off',
  'scene.turn_on',
] as const;

export type ToegestaneService = (typeof TOEGESTANE_SERVICES)[number];

export interface ServiceAanroep {
  service: ToegestaneService;
  entityId: string;
  data: Record<string, number>;
}

export function isToegestaan(service: string): service is ToegestaneService {
  return (TOEGESTANE_SERVICES as readonly string[]).includes(service);
}

const ENTITY_ID = /^(light|switch|scene)\.[a-z0-9_]+$/;

/**
 * Vertaalt (apparaat, actie, waarde) naar een toegestane service, of geeft een
 * Nederlandse reden waarom dat niet kan.
 */
export function serviceVoor(
  entityId: string,
  actie: BedienActie,
  waarde: number | undefined,
  kleurBereik: [number, number] | null,
): ServiceAanroep | { fout: string } {
  if (!ENTITY_ID.test(entityId)) return { fout: 'Dit apparaat kan de app niet bedienen.' };
  const domein = entityId.split('.')[0]!;
  const metData = (service: string, data: Record<string, number> = {}): ServiceAanroep | { fout: string } =>
    isToegestaan(service) ? { service, entityId, data } : { fout: 'Deze actie is niet toegestaan.' };

  if (domein === 'scene') return actie === 'activeer' ? metData('scene.turn_on') : { fout: 'Een scène kun je alleen activeren.' };
  if (actie === 'aan') return metData(`${domein}.turn_on`);
  if (actie === 'uit') return metData(`${domein}.turn_off`);
  if (domein !== 'light') return { fout: 'Dit apparaat kan alleen aan of uit.' };
  if (actie === 'helderheid') {
    if (typeof waarde !== 'number' || !Number.isFinite(waarde) || waarde < 1 || waarde > 100) {
      return { fout: 'Helderheid moet tussen 1 en 100% liggen.' };
    }
    return metData('light.turn_on', { brightness_pct: Math.round(waarde) });
  }
  if (actie === 'kleurtemperatuur') {
    if (!kleurBereik) return { fout: 'Deze lamp heeft geen instelbare kleurtemperatuur.' };
    if (typeof waarde !== 'number' || !Number.isFinite(waarde) || waarde < kleurBereik[0] || waarde > kleurBereik[1]) {
      return { fout: `Kleurtemperatuur moet tussen ${kleurBereik[0]} en ${kleurBereik[1]} K liggen.` };
    }
    return metData('light.turn_on', { color_temp_kelvin: Math.round(waarde) });
  }
  return { fout: 'Onbekende actie.' };
}
