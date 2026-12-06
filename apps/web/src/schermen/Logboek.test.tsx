import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, render, screen, within } from '@testing-library/react';
import { Logboek } from './Logboek';

afterEach(cleanup);

describe('Logboek', () => {
  it('groepeert per dag met tijd en reden', () => {
    render(
      <Logboek
        status={{
          kind: 'ok',
          data: [
            { tijd: '2026-04-15T10:55:00Z', tekst: 'Zou airco woonkamer starten · overschot 1.240 W > 800 W' },
            { tijd: '2026-04-14T19:00:00Z', tekst: 'Zonnesturing gestart in schaduwmodus' },
          ],
        }}
      />,
    );
    const dag = screen.getByRole('region', { name: 'Woensdag 15 april' });
    expect(within(dag).getByText('12:55')).toBeTruthy();
    expect(within(dag).getByText('Zou airco woonkamer starten · overschot 1.240 W > 800 W')).toBeTruthy();
    expect(screen.getByRole('region', { name: 'Dinsdag 14 april' })).toBeTruthy();
  });

  it('zegt het als er nog niets gebeurd is', () => {
    render(<Logboek status={{ kind: 'ok', data: [] }} />);
    expect(screen.getByText('Nog niets gebeurd.')).toBeTruthy();
  });
});
