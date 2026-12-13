import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { Foutmelding } from './Foutmelding';

afterEach(cleanup);

describe('Foutmelding', () => {
  it('meldt een verlopen sessie als opnieuw inloggen', () => {
    render(<Foutmelding status={{ kind: 'fout', message: 'Je sessie is verlopen, we loggen je opnieuw in', sessieVerlopen: true }} wat="Energie" />);
    expect(screen.getByRole('alert').textContent).toContain('Je sessie is verlopen, we loggen je opnieuw in');
  });

  it('toont bij een storing de tijd van de laatst bekende gegevens', () => {
    render(
      <Foutmelding
        status={{ kind: 'fout', message: 'Server niet bereikbaar', data: 1, bijgewerkt: '2026-12-13T20:04:00Z' }}
        wat="Energie"
      />,
    );
    expect(screen.getByRole('alert').textContent).toContain('Server niet bereikbaar · je ziet de gegevens van 21:04');
  });

  it('zegt zonder gegevens wat er mislukte, en niets als alles goed is', () => {
    const { rerender } = render(<Foutmelding status={{ kind: 'fout', message: 'Server niet bereikbaar' }} wat="Klimaat" />);
    expect(screen.getByRole('alert').textContent).toContain('Klimaat ophalen mislukt: Server niet bereikbaar');
    rerender(<Foutmelding status={{ kind: 'ok', data: 1, bijgewerkt: '2026-12-13T20:04:00Z' }} wat="Klimaat" />);
    expect(screen.queryByRole('alert')).toBeNull();
  });
});
