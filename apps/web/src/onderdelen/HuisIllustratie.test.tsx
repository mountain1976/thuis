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

  it('de driehoek in de kopgevel is gevel en licht nooit op; het zolderraam is de bovenste ruit van het hoge zijraam', () => {
    const { container } = render(
      <HuisIllustratie stroom={STROOM} aircos={[]} huis={{ ...HUIS_ONBEKEND, licht: { beneden: true, boven: true, zolder: true } }} />,
    );
    const driehoek = [...container.querySelectorAll('polygon')].filter(
      (p) => p.getAttribute('points') === '166.7,-21.0 113.4,9.8 140.0,-54.4',
    );
    expect(driehoek).toHaveLength(1);
    expect(driehoek[0]!.getAttribute('fill')).toContain('wallF');
    expect(driehoek[0]!.getAttribute('class')).toBeNull();
    const zolder = [...container.querySelectorAll('.raam-zolder')].map((p) => p.getAttribute('points'));
    expect(zolder).toEqual(['-135.3,12.1 -121.9,19.8 -121.9,-17.6 -135.3,-25.3']);
    const boven = [...container.querySelectorAll('.raam-boven')].map((p) => p.getAttribute('points'));
    expect(boven).toContain('-135.3,64.9 -121.9,72.6 -121.9,37.4 -135.3,29.7');
  });

  it('zonder stand of bij onbekend: alles donker, geen balken', () => {
    expect(huisClasses(undefined)).toEqual([]);
    expect(huisClasses(HUIS_ONBEKEND)).toEqual([]);
    const { container } = render(<HuisIllustratie stroom={STROOM} aircos={[]} />);
    expect(container.querySelector('svg')!.getAttribute('class')).toBe('huis');
  });
});
