import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, within } from '@testing-library/react';
import { voorbeeldOverzicht, type Overzicht as OverzichtData } from '@thuis/shared';
import { Overzicht, panelenNormaal } from './Overzicht';

// 15 april 2026, 13:42 in Nederland: de middag uit het ontwerp.
const NU = new Date('2026-04-15T11:42:00Z');

function toon(data: OverzichtData) {
  const ga = vi.fn();
  render(<Overzicht nu={NU} status={{ kind: 'ok', data }} ga={ga} />);
  return ga;
}

afterEach(cleanup);

describe('Overzicht (website)', () => {
  it('toont groet, datum en de herkomst van de gegevens', () => {
    toon(voorbeeldOverzicht(NU));
    expect(screen.getByRole('heading', { level: 1, name: 'Goedemiddag' })).toBeTruthy();
    expect(screen.getByText('Woensdag 15 april · 13:42 · buiten 11 °C · voorbeeldwaarden')).toBeTruthy();
    expect(screen.getByText('Zonnesturing actief')).toBeTruthy();
  });

  it('toont stroom nu met de verdeling uit het ontwerp', () => {
    toon(voorbeeldOverzicht(NU));
    const nu = screen.getByRole('region', { name: 'Stroom nu' });
    expect(within(nu).getByText('2,84 kW')).toBeTruthy();
    expect(within(nu).getByText('1,27 kW')).toBeTruthy();
    expect(
      within(nu).getByRole('img', {
        name: 'Verdeling zonnestroom: 22 procent huis, 33 procent airco, 45 procent net',
      }),
    ).toBeTruthy();
    expect(within(nu).getByText('Net 45% — ruimte voor slaapkamer: 1.270 W')).toBeTruthy();
  });

  it('toont de uitleg bij automatisch gedrag en schakelt bedienen uit', () => {
    toon(voorbeeldOverzicht(NU));
    expect(screen.getByText('Gestart 12:55 · overschot 1.240 W was 10 min boven 800 W')).toBeTruthy();
    const klimaat = screen.getByRole('region', { name: 'Klimaat' });
    for (const knop of within(klimaat).getAllByRole('button')) {
      expect((knop as HTMLButtonElement).disabled).toBe(true);
    }
    expect((screen.getByRole('button', { name: 'Pauzeer 1 uur' }) as HTMLButtonElement).disabled).toBe(true);
  });

  it('laat de airco weg zolang er geen airco is', () => {
    const data = voorbeeldOverzicht(NU);
    data.stroom = { zonW: 1500, huisW: 400, aircoW: null, terugleveringW: 1100, afnameW: 0 };
    toon(data);
    const nu = screen.getByRole('region', { name: 'Stroom nu' });
    expect(within(nu).queryByText('Airco')).toBeNull();
    expect(within(nu).getByRole('img', { name: 'Verdeling zonnestroom: 27 procent huis, 73 procent net' })).toBeTruthy();
  });

  it('toont zonder airco geen knoppen en zegt dat de gegevens live zijn', () => {
    const data = voorbeeldOverzicht(NU);
    data.bron = 'live';
    data.klimaat = data.klimaat.map((k) => ({ ...k, aanwezig: false, status: 'Geen airco' }));
    toon(data);
    expect(within(screen.getByRole('region', { name: 'Klimaat' })).queryAllByRole('button')).toHaveLength(0);
    expect(screen.getByText('live · lokaal')).toBeTruthy();
    expect(screen.getByText('Woensdag 15 april · 13:42 · buiten 11 °C')).toBeTruthy();
  });

  it('toont het logboek met tijden', () => {
    toon(voorbeeldOverzicht(NU));
    const log = screen.getByRole('region', { name: 'Logboek' });
    expect(within(log).getAllByText('12:55')).toHaveLength(2);
    expect(within(log).getByText('Back-up geslaagd · lokaal en extern')).toBeTruthy();
  });
});

describe('panelenNormaal', () => {
  it('ziet de voorbeeldpanelen als normaal', () => {
    expect(panelenNormaal(voorbeeldOverzicht(NU))).toBe(true);
  });

  it('merkt een paneel op dat meer dan 15% achterblijft', () => {
    const panelen = [280, 282, 279, 200].map((vermogenW, i) => ({ naam: `Dak ${i + 1}`, vermogenW }));
    expect(panelenNormaal({ panelen })).toBe(false);
  });
});
