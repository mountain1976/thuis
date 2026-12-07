import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, render, screen, within } from '@testing-library/react';
import { voorbeeldVerlichting } from '@thuis/shared';
import { Verlichting } from './Verlichting';

afterEach(cleanup);

describe('Verlichting', () => {
  it('toont per verdieping de ruimtes met apparaten en hun stand, zonder knoppen', () => {
    render(<Verlichting status={{ kind: 'ok', data: voorbeeldVerlichting(new Date()) }} />);
    const beneden = screen.getByRole('region', { name: 'Beneden' });
    const woonkamer = within(beneden).getByRole('region', { name: 'Woonkamer' });
    expect(within(woonkamer).getByText('2 van 3 aan')).toBeTruthy();
    expect(within(woonkamer).getByText('Lamp · 60% · 2.700 K')).toBeTruthy();
    expect(within(woonkamer).getByText('Slimme stekker · 84 W')).toBeTruthy();
    expect(within(woonkamer).getByText('Avond')).toBeTruthy();
    const slaapkamer = within(screen.getByRole('region', { name: 'Boven' })).getByRole('region', { name: 'Slaapkamer' });
    expect(within(slaapkamer).getByText('Niet beschikbaar')).toBeTruthy();
    expect(screen.queryAllByRole('button')).toHaveLength(0);
  });
});
