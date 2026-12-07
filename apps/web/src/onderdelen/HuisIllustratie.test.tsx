import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, render } from '@testing-library/react';
import { HUIS_ONBEKEND, type HuisStand, type StroomNu } from '@thuis/shared';
import { HuisIllustratie, huisClasses } from './HuisIllustratie';

afterEach(cleanup);

const STROOM: StroomNu = { zonW: 2840, huisW: 600, aircoW: null, terugleveringW: 1270, afnameW: 0 };

describe('huisillustratie: ramen en airco-balken', () => {
  it('laat de ramen per verdieping oplichten en kleurt de airco-balken', () => {
    const huis: HuisStand = {
      licht: { beneden: true, boven: false, zolder: true },
      airco: { woonkamer: 'verwarmen', slaapkamer: 'koelen' },
    };
    expect(huisClasses(huis)).toEqual(['licht-beneden', 'licht-zolder', 'airco-woonkamer-verwarmen', 'airco-slaapkamer-koelen']);
    const { container } = render(<HuisIllustratie stroom={STROOM} aircos={[]} huis={huis} />);
    const svg = container.querySelector('svg')!;
    expect(svg.classList.contains('licht-beneden')).toBe(true);
    expect(svg.classList.contains('licht-boven')).toBe(false);
    // Elke verdieping heeft lichtvlakken; beide airco-balken staan in de tekening.
    for (const v of ['beneden', 'boven', 'zolder']) expect(container.querySelectorAll(`.raam-${v}`).length).toBeGreaterThan(0);
    expect(container.querySelectorAll('.airco-woonkamer, .airco-slaapkamer')).toHaveLength(2);
  });

  it('zonder stand of bij onbekend: alles donker, geen balken', () => {
    expect(huisClasses(undefined)).toEqual([]);
    expect(huisClasses(HUIS_ONBEKEND)).toEqual([]);
    const { container } = render(<HuisIllustratie stroom={STROOM} aircos={[]} />);
    expect(container.querySelector('svg')!.getAttribute('class')).toBe('huis');
  });
});
