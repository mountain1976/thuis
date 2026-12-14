import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { voorbeeldEnergie, type Energie as EnergieData } from '@thuis/shared';
import { Energie } from './Energie';
import { beschrijfStromen } from '../onderdelen/HuisIllustratie';

const NU = new Date('2026-04-15T11:42:00Z');

function toon(data: EnergieData) {
  return render(<Energie nu={NU} status={{ kind: 'ok', data }} />);
}

afterEach(cleanup);

describe('Energie (website)', () => {
  it('beschrijft de stromen in het huis zoals in het ontwerp', () => {
    toon(voorbeeldEnergie(NU));
    expect(
      screen.getAllByRole('img', {
        name: 'Je huis met stroomstromen: zon 2,84 kilowatt, airco woonkamer 0,95, rest van het huis 0,62, 1,27 kilowatt via de grondkabel naar het net',
      }),
    ).toHaveLength(2); // website en telefoon
  });

  it('toont labels met waarden in de illustratie', () => {
    const { container } = toon(voorbeeldEnergie(NU));
    const teksten = [...container.querySelectorAll('.alleen-website svg.huis text')].map((t) => t.textContent);
    expect(teksten).toEqual([
      'Zonnepanelen',
      '2,84 kW',
      'Airco slaapkamer',
      'wacht',
      'Airco woonkamer',
      '0,95 kW',
      'Rest van het huis',
      '0,62 kW',
      'Naar het net · kabel',
      '1,27 kW',
      'P1-meter',
    ]);
  });

  it('rekent de besparing uit met de Eneco-tarieven', () => {
    toon(voorbeeldEnergie(NU));
    expect(
      screen.getByText('Vandaag bespaard: 6,6 kWh × € 0,23722 + 1,6 kWh × € 0,29138 = € 2,03'),
    ).toBeTruthy();
    expect(screen.getByText('€ 0,151 → 0,075')).toBeTruthy();
    expect(screen.getByText('€ 0,03')).toBeTruthy();
  });

  it('toont maand- en paneelgegevens', () => {
    toon(voorbeeldEnergie(NU));
    expect(screen.getByText('2025 · 4,7 MWh')).toBeTruthy();
    expect(
      screen.getByRole('img', {
        name: 'Opbrengst per maand 2025, piek in juni rond 640 kWh, laagst in januari rond 105 kWh',
      }),
    ).toBeTruthy();
    expect(screen.getByText('1,28')).toBeTruthy();
  });

  it('heeft Vandaag, Gisteren, Week, Maand en Jaar, allemaal te kiezen', () => {
    toon(voorbeeldEnergie(NU));
    const groep = screen.getByRole('group', { name: 'Periode' });
    const knoppen = within(groep).getAllByRole('button') as HTMLButtonElement[];
    expect(knoppen.map((k) => [k.getAttribute('aria-label'), k.disabled])).toEqual([
      ['Vandaag', false],
      ['Gisteren', false],
      ['Week', false],
      ['Maand', false],
      ['Jaar', false],
    ]);
    // Korte labels voor smalle schermen; de volle naam staat in aria-label.
    expect(knoppen.map((k) => k.querySelector('.seg-kort')?.textContent)).toEqual(['Vandaag', 'Gist.', 'Wk', 'Mnd', 'Jaar']);
    expect(screen.getByRole('button', { name: 'Vandaag' }).getAttribute('aria-pressed')).toBe('true');
  });

  it('kiest gisteren via de knop', () => {
    const kies = vi.fn();
    render(<Energie nu={NU} status={{ kind: 'ok', data: voorbeeldEnergie(NU) }} kiesPeriode={kies} />);
    fireEvent.click(screen.getByRole('button', { name: 'Gisteren' }));
    expect(kies).toHaveBeenCalledWith('gisteren');
  });

  it('toont gisteren met dezelfde blokken, zonder panelen, en het huis over de hele dag in kWh', () => {
    render(<Energie nu={NU} status={{ kind: 'ok', data: voorbeeldEnergie(NU, 'gisteren') }} periode="gisteren" />);
    expect(screen.getByRole('button', { name: 'Gisteren' }).getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByRole('heading', { name: 'Gisteren' })).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'Opwek en verbruik per uur · gisteren' })).toBeTruthy();
    expect(screen.getByText('Waar ging je stroom gisteren heen')).toBeTruthy();
    // Huisillustratie: dagtotalen van gisteren (11,4 kWh opgewekt), niet de stroom van nu.
    expect(screen.getAllByRole('img', { name: /^Je huis gisteren: zon 11,4 kilowattuur opgewekt/ }).length).toBeGreaterThan(0);
    expect(screen.getAllByText('Stroom gisteren').length).toBe(1);
    expect(screen.queryByText('Panelen vandaag')).toBeNull();
    // Een afgelopen dag heeft geen verwachting: niet in de legenda.
    expect(screen.queryByText(/Verwachting/)).toBeNull();
    expect(screen.getByText(/Dinsdag 14 april/)).toBeTruthy();
  });

  it('toont geen gegevens van een andere periode terwijl de nieuwe laadt', () => {
    render(<Energie nu={NU} status={{ kind: 'ok', data: voorbeeldEnergie(NU) }} periode="gisteren" />);
    expect(screen.getByText('Energie ophalen…')).toBeTruthy();
    expect(screen.queryByRole('heading', { name: 'Vandaag' })).toBeNull();
  });

  it('toont een nette lege staat als er voor gisteren geen gegevens zijn', () => {
    const leeg = { ...voorbeeldEnergie(NU, 'gisteren'), heeftGegevens: false };
    render(<Energie nu={NU} status={{ kind: 'ok', data: leeg }} periode="gisteren" />);
    expect(screen.getAllByText('Geen gegevens voor gisteren').length).toBeGreaterThan(0);
    expect(screen.queryByText('Opgewekt')).toBeNull();
    expect(screen.queryByText(/bespaard/)).toBeNull();
  });
});

describe('Energie week, maand en jaar', () => {
  const metPeriode = (periode: 'week' | 'maand' | 'jaar') =>
    render(<Energie nu={NU} periode={periode} status={{ kind: 'ok', data: voorbeeldEnergie(NU, periode) }} />);

  it('deze week: totalen, per dag ma–zo, het huis over de week in kWh', () => {
    const data = voorbeeldEnergie(NU, 'week');
    metPeriode('week');
    expect(screen.getAllByText('Deze week').length).toBeGreaterThan(0);
    expect(screen.getByText(/Opwek en verbruik per dag/)).toBeTruthy();
    expect(screen.getByText('Waar ging je stroom deze week heen')).toBeTruthy();
    expect(screen.getAllByRole('img', { name: new RegExp(`^Je huis deze week: zon ${data.vandaag.opgewektKwh.toLocaleString('nl-NL')}`) }).length).toBeGreaterThan(0);
    expect(screen.getAllByText('ma').length).toBeGreaterThan(0);
    expect(screen.getByText(/^Week van .* tot nu/)).toBeTruthy();
    // Geen verwachting en geen panelen.
    expect(screen.queryByText(/verwachting/i)).toBeNull();
    expect(screen.queryByText('Panelen vandaag')).toBeNull();
  });

  it('deze maand per dag en dit jaar per maand', () => {
    metPeriode('maand');
    expect(screen.getAllByText('Deze maand').length).toBeGreaterThan(0);
    expect(screen.getByText(/Opwek en verbruik per dag · deze maand/)).toBeTruthy();
    cleanup();
    metPeriode('jaar');
    expect(screen.getAllByText('Dit jaar').length).toBeGreaterThan(0);
    expect(screen.getByText(/Opwek en verbruik per maand · dit jaar/)).toBeTruthy();
    expect(screen.getAllByText('jan').length).toBeGreaterThan(0);
  });

  it('toont geen gegevens van een andere periode tijdens het wisselen', () => {
    render(<Energie nu={NU} periode="maand" status={{ kind: 'ok', data: voorbeeldEnergie(NU, 'week') }} />);
    expect(screen.getByText('Energie ophalen…')).toBeTruthy();
  });
});

describe('Energie vandaag', () => {
  it('toont het huis met de stroom van nu (live)', () => {
    toon(voorbeeldEnergie(NU));
    expect(screen.getByText('Waar gaat je stroom nu heen')).toBeTruthy();
    expect(screen.getAllByRole('img', { name: /^Je huis met stroomstromen: zon 2,84 kilowatt/ }).length).toBeGreaterThan(0);
  });
});

describe('beschrijfStromen', () => {
  it('meldt afname van het net zonder airco', () => {
    expect(
      beschrijfStromen({ zonW: 0, huisW: 450, aircoW: null, terugleveringW: 0, afnameW: 450 }, []),
    ).toBe('Je huis met stroomstromen: zon 0,00 kilowatt, rest van het huis 0,45, 0,45 kilowatt via de grondkabel van het net');
  });
});

describe('illustratie', () => {
  it('geeft elke illustratie eigen id’s, zodat website en telefoon elkaar niet storen', () => {
    const { container } = toon(voorbeeldEnergie(NU));
    const ids = [...container.querySelectorAll('[id]')].map((el) => el.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids.filter((id) => id.endsWith('-glow'))).toHaveLength(2);
  });

  it('laat zonder zon geen zonnestroom zien', () => {
    const data = voorbeeldEnergie(NU);
    data.stroom = { zonW: 0, huisW: 450, aircoW: null, terugleveringW: 0, afnameW: 450 };
    data.aircos = [];
    const { container } = toon(data);
    const svg = container.querySelector('.alleen-website svg.huis')!;
    expect(svg.classList.contains('huis-zonloos')).toBe(true);
    expect([...svg.querySelectorAll('path.flow')].map((p) => p.getAttribute('stroke'))).toEqual([
      'var(--huis-licht)',
      'var(--huis-licht)',
    ]);
    expect(svg.querySelector('path.flow-terug')).toBeTruthy();
    expect([...svg.querySelectorAll('text')].map((t) => t.textContent)).toContain('Van het net · kabel');
  });
});
