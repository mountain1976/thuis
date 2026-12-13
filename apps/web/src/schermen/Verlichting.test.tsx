import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { voorbeeldVerlichting, type BedienUitkomst } from '@thuis/shared';
import { Verlichting } from './Verlichting';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const metBedienen = () => ({ ...voorbeeldVerlichting(new Date()), bedienen: 'aan' as const });
const body = (f: ReturnType<typeof vi.fn>, i = 0) =>
  JSON.parse((f.mock.calls[i] as unknown as [string, RequestInit])[1].body as string) as unknown;

/** fetch die pas antwoordt als de test dat zegt (om de optimistische stand te zien). */
function uitgesteldeFetch() {
  let los: (r: Response) => void = () => {};
  const fetch = vi.fn(() => new Promise<Response>((r) => (los = r)));
  return { fetch, antwoord: (u: BedienUitkomst, status = 200) => los(new Response(JSON.stringify(u), { status })) };
}

describe('Verlichting', () => {
  it('toont per verdieping de ruimtes met apparaten en hun stand, zonder schakelaars als bedienen niet kan', () => {
    render(<Verlichting status={{ kind: 'ok', data: voorbeeldVerlichting(new Date()) }} />);
    const beneden = screen.getByRole('region', { name: 'Beneden' });
    const woonkamer = within(beneden).getByRole('region', { name: 'Woonkamer' });
    expect(within(woonkamer).getByText('2 van 3 aan')).toBeTruthy();
    expect(within(woonkamer).getByText('Lamp · 60%')).toBeTruthy();
    expect(within(woonkamer).getByText('Slimme stekker · 84 W')).toBeTruthy();
    expect(screen.queryAllByRole('switch')).toHaveLength(0);
    expect(screen.queryAllByRole('button')).toHaveLength(0);
  });

  it('toont geen scènes, geen kleurtemperatuur en geen schuiven', () => {
    render(<Verlichting status={{ kind: 'ok', data: metBedienen() }} />);
    expect(screen.queryByText(/Scène/)).toBeNull();
    expect(screen.queryByText(/Onbekend/)).toBeNull();
    expect(screen.queryByText(/ K\b/)).toBeNull();
    expect(screen.queryAllByRole('slider')).toHaveLength(0);
  });

  it('toont een lamp die niet beschikbaar is uitgegrijsd zonder schakelaar', () => {
    render(<Verlichting status={{ kind: 'ok', data: metBedienen() }} />);
    const slaapkamer = screen.getByRole('region', { name: 'Slaapkamer' });
    expect(within(slaapkamer).getByText('Lamp · niet beschikbaar')).toBeTruthy();
    expect(within(slaapkamer).getByText('Leeslamp').closest('.apparaat-weg')).not.toBeNull();
    expect(within(slaapkamer).queryByRole('switch', { name: 'Leeslamp' })).toBeNull();
    expect(within(slaapkamer).getByRole('switch', { name: 'Plafond' })).toBeTruthy();
  });

  it('meldt de noodstop en toont dan geen schakelaars', () => {
    render(<Verlichting status={{ kind: 'ok', data: { ...voorbeeldVerlichting(new Date()), bedienen: 'uit' } }} />);
    expect(screen.getByText(/Bedienen staat uit/)).toBeTruthy();
    expect(screen.queryAllByRole('switch')).toHaveLength(0);
    expect(screen.queryAllByRole('button')).toHaveLength(0);
  });

  it('zet de schakelaar meteen om en bevestigt daarna met de echte stand uit HA', async () => {
    const data = metBedienen();
    const keuken = data.ruimtes.find((r) => r.naam === 'Keuken')!.apparaten[0]!;
    const { fetch, antwoord } = uitgesteldeFetch();
    vi.stubGlobal('fetch', fetch);
    render(<Verlichting status={{ kind: 'ok', data }} />);
    const schakelaar = screen.getByRole('switch', { name: 'Keuken' });
    expect(schakelaar.getAttribute('aria-checked')).toBe('false');
    fireEvent.click(schakelaar);
    // Optimistisch: direct "aan", nog bezig.
    expect(schakelaar.getAttribute('aria-checked')).toBe('true');
    expect(schakelaar.getAttribute('aria-busy')).toBe('true');
    expect(body(fetch)).toEqual({ apparaat: 'light.keuken', actie: 'aan' });
    await act(async () => antwoord({ gelukt: true, apparaten: [{ ...keuken, stand: 'aan' }], melding: null }));
    expect(schakelaar.getAttribute('aria-checked')).toBe('true');
    expect(schakelaar.getAttribute('aria-busy')).toBeNull();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('zet de schakelaar terug en meldt "reageert niet" als HA niet schakelt', async () => {
    const data = metBedienen();
    const lamp = data.ruimtes.find((r) => r.naam === 'Woonkamer')!.apparaten.find((a) => a.naam === 'Lamp bank')!;
    const { fetch, antwoord } = uitgesteldeFetch();
    vi.stubGlobal('fetch', fetch);
    render(<Verlichting status={{ kind: 'ok', data }} />);
    const woonkamer = screen.getByRole('region', { name: 'Woonkamer' });
    // De stekker staat niet op bedienbaar: alleen een label.
    expect(within(woonkamer).queryByRole('switch', { name: 'Stekker tv' })).toBeNull();
    const schakelaar = within(woonkamer).getByRole('switch', { name: 'Lamp bank' });
    fireEvent.click(schakelaar);
    expect(schakelaar.getAttribute('aria-checked')).toBe('false');
    await act(async () => antwoord({ gelukt: false, apparaten: [lamp], melding: 'Lamp Lamp bank reageert niet' }, 502));
    expect(schakelaar.getAttribute('aria-checked')).toBe('true');
    expect(within(woonkamer).getByRole('alert').textContent).toMatch(/Lamp bank reageert niet/);
  });

  it('zet de schakelaar terug met een duidelijke melding als de server niet bereikbaar is', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => Promise.reject(new TypeError('Failed to fetch'))));
    render(<Verlichting status={{ kind: 'ok', data: metBedienen() }} />);
    const schakelaar = screen.getByRole('switch', { name: 'Keuken' });
    fireEvent.click(schakelaar);
    await waitFor(() => expect(screen.getByRole('alert').textContent).toMatch(/Niet gelukt: Server niet bereikbaar/));
    expect(schakelaar.getAttribute('aria-checked')).toBe('false');
  });

  it('vraagt bevestiging voor "Alles uit" en zet de lampen meteen uit', async () => {
    const data = metBedienen();
    const { fetch, antwoord } = uitgesteldeFetch();
    vi.stubGlobal('fetch', fetch);
    render(<Verlichting status={{ kind: 'ok', data }} />);
    const woonkamer = screen.getByRole('region', { name: 'Woonkamer' });
    fireEvent.click(within(woonkamer).getByRole('button', { name: 'Alles uit' }));
    expect(fetch).not.toHaveBeenCalled();
    fireEvent.click(within(woonkamer).getByRole('button', { name: 'Ja, alles uit' }));
    expect(body(fetch)).toEqual({ gebied: 'woonkamer', bevestigd: true });
    expect(within(woonkamer).getByRole('switch', { name: 'Lamp bank' }).getAttribute('aria-checked')).toBe('false');
    const lamp = data.ruimtes[0]!.apparaten.find((a) => a.naam === 'Lamp bank')!;
    await act(async () => antwoord({ gelukt: true, apparaten: [{ ...lamp, stand: 'uit', helderheidProcent: null }], melding: null }));
    expect(within(woonkamer).getByRole('switch', { name: 'Lamp bank' }).getAttribute('aria-checked')).toBe('false');
  });
});

describe('Snelknoppen per verdieping', () => {
  const balk = () => screen.getByRole('region', { name: 'Snelknoppen per verdieping' });
  const knoppen = (v: string) =>
    within(within(balk()).getByRole('group', { name: v }))
      .getAllByRole('button')
      .map((b) => b.textContent);

  it('toont per verdieping "Alles uit", "Alles aan" of allebei; niet-beschikbare lampen tellen niet mee', () => {
    render(<Verlichting status={{ kind: 'ok', data: metBedienen() }} />);
    // Beneden: Lamp bank aan, Eettafel en Keuken uit (de tv-stekker is niet bedienbaar) → gemengd.
    expect(knoppen('Beneden')).toEqual(['Alles aan', 'Alles uit']);
    // Boven: Plafond uit, Leeslamp niet beschikbaar → alleen "Alles aan".
    expect(knoppen('Boven')).toEqual(['Alles aan']);
    expect(knoppen('Zolder')).toEqual(['Alles aan']);
  });

  it('verbergt een verdieping zonder bedienbare lampen, en de hele balk als bedienen niet kan', () => {
    const data = metBedienen();
    data.ruimtes = data.ruimtes.map((r) => (r.verdieping === 'zolder' ? { ...r, apparaten: r.apparaten.map((a) => ({ ...a, bedienbaar: false })) } : r));
    render(<Verlichting status={{ kind: 'ok', data }} />);
    expect(within(balk()).queryByRole('group', { name: 'Zolder' })).toBeNull();
    cleanup();
    render(<Verlichting status={{ kind: 'ok', data: { ...data, bedienen: 'uit' } }} />);
    expect(screen.queryByRole('region', { name: 'Snelknoppen per verdieping' })).toBeNull();
  });

  it('één tik: geen bevestiging, alleen verdieping en actie naar de server, meteen zichtbaar', async () => {
    const data = metBedienen();
    const { fetch, antwoord } = uitgesteldeFetch();
    vi.stubGlobal('fetch', fetch);
    render(<Verlichting status={{ kind: 'ok', data }} />);
    fireEvent.click(screen.getByRole('button', { name: 'Beneden: alles uit' }));
    expect((fetch.mock.calls[0] as unknown as [string])[0]).toMatch('/bediening/verdieping');
    expect(body(fetch)).toEqual({ verdieping: 'beneden', actie: 'uit' });
    // Optimistisch: de lamp staat meteen uit, knoppen van Beneden even niet te gebruiken.
    expect(screen.getByRole('switch', { name: 'Lamp bank' }).getAttribute('aria-checked')).toBe('false');
    expect(screen.getByRole('button', { name: 'Beneden: alles aan' }).hasAttribute('disabled')).toBe(true);
    const beneden = data.ruimtes.filter((r) => r.verdieping === 'beneden').flatMap((r) => r.apparaten);
    await act(async () =>
      antwoord({ gelukt: true, apparaten: beneden.filter((a) => a.bedienbaar).map((a) => ({ ...a, stand: 'uit' as const })), melding: null }),
    );
    expect(screen.getByRole('switch', { name: 'Lamp bank' }).getAttribute('aria-checked')).toBe('false');
    // Alles uit → alleen nog "Alles aan".
    expect(knoppen('Beneden')).toEqual(['Alles aan']);
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('zet terug met een duidelijke melding als het mislukt', async () => {
    const data = metBedienen();
    const plafond = data.ruimtes.find((r) => r.naam === 'Slaapkamer')!.apparaten.find((a) => a.naam === 'Plafond')!;
    const { fetch, antwoord } = uitgesteldeFetch();
    vi.stubGlobal('fetch', fetch);
    render(<Verlichting status={{ kind: 'ok', data }} />);
    fireEvent.click(screen.getByRole('button', { name: 'Boven: alles aan' }));
    expect(screen.getByRole('switch', { name: 'Plafond' }).getAttribute('aria-checked')).toBe('true');
    await act(async () => antwoord({ gelukt: false, apparaten: [plafond], melding: 'Reageert niet: Plafond' }, 502));
    expect(screen.getByRole('switch', { name: 'Plafond' }).getAttribute('aria-checked')).toBe('false');
    expect(within(balk()).getByRole('alert').textContent).toMatch(/Boven: Reageert niet: Plafond/);
  });

  it('zet terug als de server niet bereikbaar is', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => Promise.reject(new TypeError('Failed to fetch'))));
    render(<Verlichting status={{ kind: 'ok', data: metBedienen() }} />);
    fireEvent.click(screen.getByRole('button', { name: 'Zolder: alles aan' }));
    await waitFor(() => expect(within(balk()).getByRole('alert').textContent).toMatch(/Zolder: Niet gelukt/));
    expect(screen.getByRole('switch', { name: 'Zolder' }).getAttribute('aria-checked')).toBe('false');
  });
});
