import type { Apparaat, Verlichting } from '../verlichting.js';

const lamp = (id: string, naam: string, aan: boolean, helderheid: number | null = null, k: number | null = null): Apparaat => ({
  id,
  naam,
  soort: 'lamp',
  stand: aan ? 'aan' : 'uit',
  helderheidProcent: aan ? helderheid : null,
  kleurtemperatuurK: aan ? k : null,
  vermogenW: null,
});

/** Voorbeelddata voor het scherm Verlichting. */
export function voorbeeldVerlichting(nu: Date): Verlichting {
  return {
    bron: 'voorbeeld',
    tijd: nu.toISOString(),
    ruimtes: [
      {
        gebied: 'woonkamer',
        naam: 'Woonkamer',
        verdieping: 'beneden',
        apparaten: [
          lamp('light.bank', 'Lamp bank', true, 60, 2700),
          lamp('light.eettafel', 'Eettafel', false),
          {
            id: 'switch.stekker_tv',
            naam: 'Stekker tv',
            soort: 'stekker',
            stand: 'aan',
            helderheidProcent: null,
            kleurtemperatuurK: null,
            vermogenW: 84,
          },
          { id: 'scene.woonkamer_avond', naam: 'Avond', soort: 'scene', stand: null, helderheidProcent: null, kleurtemperatuurK: null, vermogenW: null },
        ],
      },
      { gebied: 'keuken', naam: 'Keuken', verdieping: 'beneden', apparaten: [lamp('light.keuken', 'Keuken', false)] },
      {
        gebied: 'slaapkamer',
        naam: 'Slaapkamer',
        verdieping: 'boven',
        apparaten: [
          lamp('light.plafond_slaapkamer', 'Plafond', false),
          { ...lamp('light.nachtlamp', 'Nachtlamp', false), stand: 'niet beschikbaar' },
        ],
      },
      { gebied: 'zolder', naam: 'Zolder', verdieping: 'zolder', apparaten: [lamp('light.zolder', 'Zolder', false)] },
    ],
  };
}
