import { CV_INSTELLEN, type BedienActie } from '@thuis/shared';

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
  // Alleen voor de Atag-thermostaat, via cvServiceVoor (12–23 °C, stap 0,5).
  'climate.set_temperature',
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

const ENTITY_ID = /^(light|switch)\.[a-z0-9_]+$/;

/**
 * Vertaalt (apparaat, actie) naar een toegestane service, of geeft een Nederlandse reden
 * waarom dat niet kan. Alleen aan/uit; geen helderheid, kleurtemperatuur of scènes.
 */
export function serviceVoor(entityId: string, actie: BedienActie): ServiceAanroep | { fout: string } {
  if (!ENTITY_ID.test(entityId)) return { fout: 'Dit apparaat kan de app niet bedienen.' };
  const domein = entityId.split('.')[0]!;
  const service = actie === 'aan' ? `${domein}.turn_on` : actie === 'uit' ? `${domein}.turn_off` : null;
  if (service === null) return { fout: 'Onbekende actie: alleen aan of uit.' };
  return isToegestaan(service) ? { service, entityId, data: {} } : { fout: 'Deze actie is niet toegestaan.' };
}

/** Eén HA-aanroep voor meerdere apparaten van hetzelfde domein (bijv. alle lampen van een verdieping). */
export interface GroepAanroep {
  service: ToegestaneService;
  entityIds: string[];
}

/**
 * Aan/uit voor een lijst apparaten: per domein (light, switch) één aanroep met de hele lijst,
 * want HA kan light.turn_off niet op een switch doen. Geen geldige apparaten: lege lijst.
 */
export function groepServicesVoor(entityIds: string[], actie: BedienActie): GroepAanroep[] | { fout: string } {
  const perDomein = new Map<string, string[]>();
  for (const id of entityIds) {
    const a = serviceVoor(id, actie);
    if ('fout' in a) return { fout: `${id}: ${a.fout}` };
    const lijst = perDomein.get(a.service) ?? [];
    lijst.push(id);
    perDomein.set(a.service, lijst);
  }
  return [...perDomein].map(([service, ids]) => ({ service: service as ToegestaneService, entityIds: ids }));
}

/** Harde grenzen voor de cv-thermostaat (Atag ONE). */
export const CV_GRENZEN = CV_INSTELLEN;

/**
 * Setpoint van de cv: alleen climate.set_temperature, alleen voor de Atag-entiteit die de
 * API zelf heeft gevonden, binnen 12–23 °C in stappen van 0,5.
 */
export function cvServiceVoor(entityId: string, atagEntiteit: string | undefined, doelC: unknown): ServiceAanroep | { fout: string } {
  if (!atagEntiteit || entityId !== atagEntiteit || !/^climate\.[a-z0-9_]+$/.test(entityId)) {
    return { fout: 'Alleen de Atag-thermostaat kan ingesteld worden.' };
  }
  if (typeof doelC !== 'number' || !Number.isFinite(doelC)) return { fout: 'Stuur een temperatuur.' };
  if (doelC < CV_GRENZEN.minC || doelC > CV_GRENZEN.maxC) {
    return { fout: `De temperatuur moet tussen ${CV_GRENZEN.minC} en ${CV_GRENZEN.maxC} °C liggen.` };
  }
  if (Math.abs(doelC / CV_GRENZEN.stapC - Math.round(doelC / CV_GRENZEN.stapC)) > 1e-9) {
    return { fout: 'De temperatuur gaat in stappen van 0,5 °C.' };
  }
  return { service: 'climate.set_temperature', entityId, data: { temperature: doelC } };
}
