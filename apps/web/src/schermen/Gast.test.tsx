import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { Gast } from './Gast';

afterEach(cleanup);

describe('Gast', () => {
  it('toont alleen zon, temperaturen en standen, zonder knoppen', () => {
    render(
      <Gast
        status={{
          kind: 'ok',
          data: {
            zonW: 2840,
            opgewektVandaagKwh: 14.2,
            geldigTot: null,
            ruimtes: [{ naam: 'Woonkamer', temperatuurC: 19.4, stand: 'Airco verwarmt · doel 20°', modus: 'verwarmen' }],
          },
        }}
      />,
    );
    expect(screen.getByRole('heading', { name: 'Welkom' })).toBeTruthy();
    expect(screen.getByText(/Alleen kijken/)).toBeTruthy();
    expect(screen.getByText('Airco verwarmt · doel 20°').className).toContain('tekst-verwarmen');
    expect(screen.queryAllByRole('button')).toHaveLength(0);
    expect(screen.queryByText(/Logboek|Systeem|aanwezig/i)).toBeNull();
  });
});

describe('Gast en verlichting', () => {
  it('toont geen huisillustratie en dus geen brandende ramen', () => {
    const { container } = render(
      <Gast status={{ kind: 'ok', data: { zonW: 0, opgewektVandaagKwh: 0, geldigTot: null, ruimtes: [] } }} />,
    );
    expect(container.querySelector('.huis, .raam-licht')).toBeNull();
  });
});
