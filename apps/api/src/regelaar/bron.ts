import type { GegevensBron } from '../bron.js';
import type { SchaduwRegelaar } from './regelaar.js';

/**
 * Vult de gegevens van de schermen aan met de regelaar (schaduwmodus): het logboek,
 * wat hij overweegt en wat hij zou doen per kamer. Kleuren blijven neutraal, want er
 * draait in werkelijkheid niets.
 */
export function metRegelaar(bron: GegevensBron, regelaar: SchaduwRegelaar): GegevensBron {
  return {
    async overzicht(nu) {
      const o = await bron.overzicht(nu);
      const { aan } = regelaar.samenvatting();
      const log = regelaar.logboek();
      return {
        ...o,
        logboek: log.slice(0, 6),
        klimaat: o.klimaat.map((k) => {
          if (k.id === 'cv') return k;
          const laatste = log.find((r) => r.tekst.includes(`airco ${k.id}`));
          return {
            ...k,
            status: aan[k.id] ? 'Zou nu draaien (schaduw)' : k.status,
            uitleg: laatste ? `${laatste.tekst}` : k.uitleg,
          };
        }),
        zonnesturing: { status: 'schaduw', tekst: 'Zonnesturing in schaduwmodus' },
      };
    },
    async energie(nu, periode) {
      const e = await bron.energie(nu, periode);
      const { overweging } = regelaar.samenvatting();
      return { ...e, zonnesturing: overweging ? `schaduwmodus · ${overweging}` : 'schaduwmodus' };
    },
    klimaat: (nu) => bron.klimaat(nu),
    verlichting: (nu) => bron.verlichting(nu),
    gas: (nu, periode) => bron.gas(nu, periode),
    async logboek() {
      return regelaar.logboek();
    },
  };
}
