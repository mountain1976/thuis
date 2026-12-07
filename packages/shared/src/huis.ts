/**
 * Stand van het huis voor de huisillustratie (alleen weergave, uit Home Assistant):
 * welke verdiepingen licht hebben en wat de airco's doen.
 *
 * Verlichting verraadt of er iemand thuis is: dit hoort NOOIT in de gastweergave.
 */

export type Verdieping = 'beneden' | 'boven' | 'zolder';

export const VERDIEPINGEN: readonly Verdieping[] = ['beneden', 'boven', 'zolder'];

/** Airco-balk: verwarmen = oranje, koelen = blauw, null = geen balk (uit of geen airco). */
export type AircoBalk = 'verwarmen' | 'koelen' | null;

export interface HuisStand {
  /** Of er minstens één lamp aan is per verdieping; null = onbekend (geen lampen gekoppeld). */
  licht: Record<Verdieping, boolean | null>;
  airco: { woonkamer: AircoBalk; slaapkamer: AircoBalk };
}

export const HUIS_ONBEKEND: HuisStand = {
  licht: { beneden: null, boven: null, zolder: null },
  airco: { woonkamer: null, slaapkamer: null },
};

/**
 * Airco-balk uit een climate-entiteit: hvac_action (heating/cooling), met hvac_mode
 * (heat/cool) als terugval als hvac_action ontbreekt.
 */
export function aircoBalk(state: string | undefined, attributen: Record<string, unknown> = {}): AircoBalk {
  if (!state || state === 'off' || state === 'unavailable' || state === 'unknown') return null;
  const actie = attributen.hvac_action;
  if (typeof actie === 'string' && actie !== '') {
    if (actie === 'heating') return 'verwarmen';
    if (actie === 'cooling') return 'koelen';
    return null;
  }
  if (state === 'heat') return 'verwarmen';
  if (state === 'cool') return 'koelen';
  return null;
}
