import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, within } from '@testing-library/react';
import { voorbeeldKlimaat, type Klimaat as KlimaatData } from '@thuis/shared';
import { Klimaat } from './Klimaat';

const NU = new Date('2026-04-15T11:42:00Z');

function toon(data: KlimaatData) {
  render(<Klimaat status={{ kind: 'ok', data }} ga={vi.fn()} />);
}

afterEach(cleanup);

describe('Klimaat', () => {
  it('toont per airco de stand, de regels en de uitleg waarom', () => {
    toon(voorbeeldKlimaat(NU));
    const woonkamer = screen.getByRole('region', { name: 'Airco woonkamer' });
    expect(within(woonkamer).getByText('Verwarmt op zon · 0,95 kW')).toBeTruthy();
    expect(within(woonkamer).getByText('20,0°')).toBeTruthy();
    expect(within(woonkamer).getByText('nu 19,4° · 48% vocht')).toBeTruthy();
    expect(within(woonkamer).getByText('min. 20°')).toBeTruthy();
    expect(within(woonkamer).getByText('> 800 W · 10 min')).toBeTruthy();
    expect(within(woonkamer).getByText('1 van 2')).toBeTruthy();
    expect(
      within(woonkamer).getByText(
        'Waarom aan: sinds 12:55 gemiddeld 1.240 W teruglevering. Stopt als het huis 10 min meer dan 300 W van het net haalt.',
      ),
    ).toBeTruthy();
    expect(within(woonkamer).getByRole('button', { name: 'Warm' }).getAttribute('aria-pressed')).toBe('true');
  });

  it('bedient niets: alle knoppen en de schakelaar zijn uitgeschakeld', () => {
    toon(voorbeeldKlimaat(NU));
    for (const knop of screen.getAllByRole('button')) expect((knop as HTMLButtonElement).disabled).toBe(true);
    for (const vink of screen.getAllByRole('checkbox')) expect((vink as HTMLInputElement).disabled).toBe(true);
  });

  it('legt uit dat er nog geen airco is en toont de regels', () => {
    toon({ ...voorbeeldKlimaat(NU), aircos: [], schaduwmodus: true, bron: 'live' });
    expect(screen.getByText(/nog geen airco’s gekoppeld/)).toBeTruthy();
    expect(screen.getByText('Zonnesturing in schaduwmodus: rekent en logt, bedient niets')).toBeTruthy();
    const regels = screen.getByRole('region', { name: 'Regels zonnesturing' });
    expect(within(regels).getByText('> 700 W · 10 min')).toBeTruthy();
    expect(within(regels).getByText('2 van 2')).toBeTruthy();
  });
});
