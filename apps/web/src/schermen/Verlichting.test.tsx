import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { voorbeeldVerlichting, type BedienUitkomst } from '@thuis/shared';
import { Verlichting } from './Verlichting';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('Verlichting', () => {
  it('toont per verdieping de ruimtes met apparaten en hun stand, zonder knoppen als bedienen niet kan', () => {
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

  it('meldt de noodstop en toont dan geen knoppen', () => {
    render(<Verlichting status={{ kind: 'ok', data: { ...voorbeeldVerlichting(new Date()), bedienen: 'uit' } }} />);
    expect(screen.getByText(/Bedienen staat uit/)).toBeTruthy();
    expect(screen.queryAllByRole('button')).toHaveLength(0);
  });

  it('schakelt alleen bedienbare apparaten en toont de echte stand en "reageert niet"', async () => {
    const data = { ...voorbeeldVerlichting(new Date()), bedienen: 'aan' as const };
    const woonkamerData = data.ruimtes.find((r) => r.naam === 'Woonkamer')!;
    const lamp = woonkamerData.apparaten.find((a) => a.soort === 'lamp' && a.stand === 'aan')!;
    const antwoord: BedienUitkomst = { gelukt: false, apparaten: [lamp], melding: `Lamp ${lamp.naam} reageert niet` };
    const fetch = vi.fn(async () => new Response(JSON.stringify(antwoord), { status: 502 }));
    vi.stubGlobal('fetch', fetch);
    render(<Verlichting status={{ kind: 'ok', data }} />);
    const woonkamer = screen.getByRole('region', { name: 'Woonkamer' });
    // De stekker staat niet op bedienbaar: geen knop.
    expect(within(woonkamer).queryByRole('button', { name: /stekker/i })).toBeNull();
    fireEvent.click(within(woonkamer).getByRole('button', { name: `${lamp.naam} uitzetten` }));
    await waitFor(() => expect(within(woonkamer).getByRole('alert').textContent).toMatch(/reageert niet/));
    expect(JSON.parse((fetch.mock.calls[0] as unknown as [string, RequestInit])[1].body as string)).toEqual({ apparaat: lamp.id, actie: 'uit' });
    expect(within(woonkamer).getByRole('button', { name: `${lamp.naam} uitzetten` }).getAttribute('aria-pressed')).toBe('true');
  });

  it('vraagt bevestiging voor "alles uit"', async () => {
    const data = { ...voorbeeldVerlichting(new Date()), bedienen: 'aan' as const };
    const fetch = vi.fn(async () => new Response(JSON.stringify({ gelukt: true, apparaten: [], melding: null }), { status: 200 }));
    vi.stubGlobal('fetch', fetch);
    render(<Verlichting status={{ kind: 'ok', data }} />);
    const woonkamer = screen.getByRole('region', { name: 'Woonkamer' });
    fireEvent.click(within(woonkamer).getByRole('button', { name: 'Alles uit…' }));
    expect(fetch).not.toHaveBeenCalled();
    fireEvent.click(within(woonkamer).getByRole('button', { name: 'Ja, alles uit' }));
    await waitFor(() => expect(fetch).toHaveBeenCalledTimes(1));
    expect(JSON.parse((fetch.mock.calls[0] as unknown as [string, RequestInit])[1].body as string)).toEqual({ gebied: 'woonkamer', bevestigd: true });
  });
});
