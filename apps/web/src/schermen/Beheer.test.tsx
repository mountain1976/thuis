import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, within } from '@testing-library/react';
import type { Beheer as BeheerData } from '@thuis/shared';
import { Beheer, UITLOG_URL } from './Beheer';

const DATA: BeheerData = {
  gebruikers: [{ email: 'a@example.com', rol: 'beheerder', toelichting: 'Beheerder · via Google (Cloudflare Access)' }],
  beveiliging: [
    { naam: 'Cloudflare Access', waarde: 'Aan', toon: 'ok' },
    { naam: 'Laatste back-up', waarde: 'Nog niet ingericht', toon: 'let-op' },
  ],
  koppelingen: [{ naam: 'P1-meter', waarde: 'Lokaal', toon: 'ok' }],
};

beforeEach(() => {
  // De systeemstatus haalt /api/health op.
  vi.stubGlobal(
    'fetch',
    vi.fn(async () =>
      Response.json({ status: 'ok', version: 'abc1234', uptimeSeconds: 5, time: new Date().toISOString(), accessCheck: true }),
    ),
  );
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('Beheer', () => {
  it('toont gebruikers, beveiliging, koppelingen en systeemstatus', async () => {
    render(<Beheer status={{ kind: 'ok', data: DATA }} ga={vi.fn()} />);
    const gebruikers = screen.getByRole('region', { name: 'Gebruikers' });
    expect(within(gebruikers).getByText('a@example.com')).toBeTruthy();
    expect((within(gebruikers).getByRole('button', { name: '+ Gast uitnodigen' }) as HTMLButtonElement).disabled).toBe(true);
    const beveiliging = screen.getByRole('region', { name: 'Beveiliging' });
    expect(within(beveiliging).getByText('Nog niet ingericht').className).toBe('pil pil-let-op');
    expect(within(screen.getByRole('region', { name: 'Koppelingen' })).getByText('Lokaal')).toBeTruthy();
    expect(await screen.findByText('abc1234')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Uitloggen' }).getAttribute('href')).toBe(UITLOG_URL);
  });
});
