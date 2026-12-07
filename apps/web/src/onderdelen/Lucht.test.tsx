import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, render, screen, within } from '@testing-library/react';
import { LUCHT_STANDAARD, co2Niveau, co2Positie, vochtNiveau, voorbeeldKlimaat, type Binnenklimaat } from '@thuis/shared';
import { Binnenlucht } from './Lucht';

afterEach(cleanup);

describe('drempels en marker', () => {
  it('823 ppm staat op ±26% van de balk en is Uitstekend', () => {
    expect(co2Positie(823)).toBeCloseTo(26.4, 1);
    expect(co2Niveau(823)).toBe('uitstekend');
  });

  it('kent de CO2-grenzen 1000 en 1400 en begrenst de marker', () => {
    expect(co2Niveau(1000)).toBe('uitstekend');
    expect(co2Niveau(1001)).toBe('let-op');
    expect(co2Niveau(1400)).toBe('let-op');
    expect(co2Niveau(1401)).toBe('ventileren');
    expect(co2Positie(300)).toBe(0);
    expect(co2Positie(2500)).toBe(100);
  });

  it('kent de comfortband 40–60% voor vocht', () => {
    expect(vochtNiveau(39)).toBe('droog');
    expect(vochtNiveau(40)).toBe('goed');
    expect(vochtNiveau(60)).toBe('goed');
    expect(vochtNiveau(61)).toBe('vochtig');
  });

  it('volgt drempels uit de configuratie', () => {
    const g = { ...LUCHT_STANDAARD, co2: { ...LUCHT_STANDAARD.co2, uitstekendTot: 800 } };
    expect(co2Niveau(823, g)).toBe('let-op');
  });
});

describe('Binnenlucht', () => {
  const lucht = voorbeeldKlimaat(new Date()).lucht;

  it('toont per kamer temperatuur, CO2 met label en marker, en vocht met label', () => {
    render(<Binnenlucht lucht={lucht} />);
    const woonkamer = screen.getByRole('region', { name: 'Woonkamer' });
    expect(within(woonkamer).getByText('19,4°')).toBeTruthy();
    expect(within(woonkamer).getByText('Uitstekend')).toBeTruthy();
    const meter = within(woonkamer).getByRole('meter', { name: 'CO2' });
    expect(meter.getAttribute('aria-valuetext')).toBe('823 ppm, Uitstekend');
    expect(within(woonkamer).getByTestId('co2-marker').style.left).toBe('26.4%');
    expect(within(woonkamer).getByText('Goed')).toBeTruthy();
    expect(within(woonkamer).getAllByRole('img', { name: /afgelopen 24 uur/ })).toHaveLength(2);
  });

  it('zegt bij Ventileren in een zin wat te doen', () => {
    render(<Binnenlucht lucht={lucht} />);
    expect(screen.getByRole('status').textContent).toMatch(/CO2 in de slaapkamer is 1\.520 ppm – open een raam\./);
    const slaapkamer = screen.getByRole('region', { name: 'Slaapkamer' });
    expect(within(slaapkamer).getByText('Ventileren')).toBeTruthy();
    expect(within(slaapkamer).getByText('Te vochtig')).toBeTruthy();
  });

  it('toont "geen meting" in plaats van 0', () => {
    const leeg: Binnenklimaat = {
      ...lucht,
      buiten: { ...lucht.buiten, buitenC: null },
      kamers: [{ kamer: 'woonkamer', naam: 'Woonkamer', temperatuurC: null, co2Ppm: null, vochtigheidProcent: null, historie: [] }],
    };
    render(<Binnenlucht lucht={leeg} />);
    expect(screen.getAllByText(/geen meting/).length).toBeGreaterThanOrEqual(4);
    expect(screen.queryByText('0 ppm')).toBeNull();
    expect(screen.queryByRole('meter')).toBeNull();
  });
});
