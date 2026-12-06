import type { WeerIcoon } from '@thuis/shared';

/** Weertoestanden van Home Assistant naar Nederlandse tekst en icoon. */
const TOESTANDEN: Record<string, { tekst: string; icoon: WeerIcoon }> = {
  'clear-night': { tekst: 'Helder', icoon: 'nacht' },
  sunny: { tekst: 'Zonnig', icoon: 'zon' },
  partlycloudy: { tekst: 'Half bewolkt', icoon: 'half-bewolkt' },
  cloudy: { tekst: 'Bewolkt', icoon: 'bewolkt' },
  fog: { tekst: 'Mist', icoon: 'mist' },
  rainy: { tekst: 'Regen', icoon: 'regen' },
  pouring: { tekst: 'Zware regen', icoon: 'regen' },
  snowy: { tekst: 'Sneeuw', icoon: 'sneeuw' },
  'snowy-rainy': { tekst: 'Natte sneeuw', icoon: 'sneeuw' },
  hail: { tekst: 'Hagel', icoon: 'regen' },
  lightning: { tekst: 'Onweer', icoon: 'onweer' },
  'lightning-rainy': { tekst: 'Onweer met regen', icoon: 'onweer' },
  windy: { tekst: 'Winderig', icoon: 'bewolkt' },
  'windy-variant': { tekst: 'Winderig', icoon: 'half-bewolkt' },
  exceptional: { tekst: 'Uitzonderlijk weer', icoon: 'bewolkt' },
};

export function weerToestand(state: string | undefined): { tekst: string; icoon: WeerIcoon } {
  return (state && TOESTANDEN[state]) || { tekst: 'Onbekend', icoon: 'bewolkt' };
}
