import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, render, screen, within } from '@testing-library/react';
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

  it('heeft alleen Dag als periode zolang er geen historie is', () => {
    toon(voorbeeldEnergie(NU));
    const groep = screen.getAllByRole('group', { name: 'Periode' })[0]!;
    const knoppen = within(groep).getAllByRole('button') as HTMLButtonElement[];
    expect(knoppen.map((k) => [k.textContent, k.disabled])).toEqual([
      ['Dag', false],
      ['Week', true],
      ['Maand', true],
      ['Jaar', true],
    ]);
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
