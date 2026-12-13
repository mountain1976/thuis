import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { voorbeeldEnergie, voorbeeldGas, voorbeeldOverzicht, type HealthResponse, type MeResponse } from '@thuis/shared';
import { App } from './App';

const health: HealthResponse = {
  status: 'ok',
  version: '0.1.0',
  uptimeSeconds: 60,
  time: '2026-12-06T12:00:00.000Z',
  accessCheck: true,
};

function stubApi(me: MeResponse | number) {
  const fetchMock = vi.fn(async (url: string) => {
    if (url === '/api/me') return typeof me === 'number' ? new Response('', { status: me }) : Response.json(me);
    if (url === '/api/overzicht') return Response.json(voorbeeldOverzicht(new Date()));
    if (url === '/api/energie') return Response.json(voorbeeldEnergie(new Date()));
    if (url === '/api/energie?periode=gisteren') return Response.json(voorbeeldEnergie(new Date(), 'gisteren'));
    if (url === '/api/beheer') return Response.json({ gebruikers: [], beveiliging: [], koppelingen: [] });
    if (url === '/api/gas') return Response.json(voorbeeldGas(new Date()));
    if (url === '/api/gas?periode=gisteren') return Response.json(voorbeeldGas(new Date(), 'gisteren'));
    if (url === '/api/gast')
      return Response.json({ zonW: 2840, opgewektVandaagKwh: 14.2, ruimtes: [], geldigTot: null });
    return Response.json(health);
  });
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

beforeEach(() => window.history.replaceState(null, '', '/'));

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('App', () => {
  it('toont voor een beheerder het hoofdmenu uit het ontwerp', async () => {
    stubApi({ email: 'beheerder@example.com', rol: 'beheerder', accessCheck: true });
    render(<App />);
    const menu = await screen.findByRole('navigation', { name: 'Hoofdmenu' });
    const items = within(menu).getAllByRole('link').map((a) => a.textContent);
    expect(items).toEqual(['Overzicht', 'Energie', 'Klimaat', 'Zonnesturing', 'Verlichting', 'Logboek', 'Beheer']);
    const tabs = within(screen.getByRole('navigation', { name: 'Tabs' })).getAllByRole('link');
    expect(tabs.map((a) => a.textContent)).toEqual(['Overzicht', 'Energie', 'Klimaat', 'Verlichting', 'Beheer']);
    expect(screen.getByRole('heading', { level: 1, name: /^Goede(nacht|morgen|middag|navond)$/ })).toBeTruthy();
  });

  it('toont weer en kamers in de zijbalk', async () => {
    stubApi({ email: 'beheerder@example.com', rol: 'beheerder', accessCheck: true });
    render(<App />);
    const omgeving = await screen.findByRole('region', { name: 'Klok, weer en binnentemperatuur' });
    expect(await within(omgeving).findByText('Half bewolkt · 14° / 6° · 0 mm')).toBeTruthy();
    expect(within(omgeving).getByText('48% · CO₂ 640 ppm · verwarmt')).toBeTruthy();
    expect(within(omgeving).getByRole('img', { name: 'Woonkamer laatste 24 uur, van 18,0 tot 19,4 graden' })).toBeTruthy();
  });

  it('wisselt van scherm via het menu', async () => {
    stubApi({ email: 'beheerder@example.com', rol: 'beheerder', accessCheck: true });
    render(<App />);
    const menu = await screen.findByRole('navigation', { name: 'Hoofdmenu' });
    fireEvent.click(within(menu).getByRole('link', { name: 'Beheer' }));
    expect(screen.getByRole('heading', { level: 1, name: 'Beheer' })).toBeTruthy();
    expect(window.location.pathname).toBe('/beheer');
    expect(await screen.findByText('Alles in orde')).toBeTruthy();
  });

  it('opent Energie met de huisillustratie', async () => {
    const fetchMock = stubApi({ email: 'beheerder@example.com', rol: 'beheerder', accessCheck: true });
    render(<App />);
    const menu = await screen.findByRole('navigation', { name: 'Hoofdmenu' });
    expect(fetchMock.mock.calls.map(([url]) => url)).not.toContain('/api/energie');
    fireEvent.click(within(menu).getByRole('link', { name: 'Energie' }));
    expect(screen.getByRole('heading', { level: 1, name: 'Energie' })).toBeTruthy();
    expect(await screen.findByRole('heading', { name: 'Waar gaat je stroom nu heen' })).toBeTruthy();
  });

  it('zet de periode van Energie in de URL; herladen en de terug-knop werken', async () => {
    const fetchMock = stubApi({ email: 'beheerder@example.com', rol: 'beheerder', accessCheck: true });
    window.history.replaceState(null, '', '/energie?periode=gisteren');
    const { unmount } = render(<App />);
    // Herladen met ?periode=gisteren: meteen gisteren.
    expect(await screen.findByRole('heading', { name: 'Gisteren' })).toBeTruthy();
    expect(fetchMock.mock.calls.map(([url]) => url)).toContain('/api/energie?periode=gisteren');
    const periode = () => within(screen.getByRole('group', { name: 'Periode' }));
    fireEvent.click(periode().getByRole('button', { name: 'Vandaag' }));
    expect(window.location.search).toBe('');
    expect(await screen.findByRole('heading', { name: 'Vandaag' })).toBeTruthy();
    fireEvent.click(periode().getByRole('button', { name: 'Gisteren' }));
    expect(window.location.pathname + window.location.search).toBe('/energie?periode=gisteren');
    expect(await screen.findByRole('heading', { name: 'Gisteren' })).toBeTruthy();
    // Terug-knop: weer vandaag.
    window.history.back();
    await new Promise((r) => window.addEventListener('popstate', r, { once: true }));
    expect(await screen.findByRole('heading', { name: 'Vandaag' })).toBeTruthy();
    unmount();
  });

  it('toont een gast alleen de kijkweergave, zonder menu of systeemstatus', async () => {
    const fetchMock = stubApi({ email: 'gast@example.com', rol: 'gast', accessCheck: true });
    window.history.replaceState(null, '', '/beheer');
    render(<App />);
    expect(await screen.findByRole('heading', { level: 1, name: 'Welkom' })).toBeTruthy();
    expect(screen.getByText('Alleen kijken')).toBeTruthy();
    expect(screen.queryByRole('navigation')).toBeNull();
    expect(screen.queryByText('Systeemstatus')).toBeNull();
    expect(await screen.findByText('2,84 kW')).toBeTruthy();
    const urls = fetchMock.mock.calls.map(([url]) => url);
    expect(urls).toContain('/api/gast');
    expect(urls).not.toContain('/api/overzicht');
  });

  it('toont de melding van de server als Home Assistant niet bereikbaar is', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string) => {
        if (url === '/api/me') return Response.json({ email: 'b@example.com', rol: 'beheerder', accessCheck: true });
        if (url === '/api/overzicht')
          return Response.json({ error: 'Service Unavailable', message: 'Home Assistant is niet bereikbaar: time-out' }, { status: 503 });
        return Response.json(health);
      }),
    );
    render(<App />);
    expect(await screen.findByText(/Overzicht ophalen mislukt: Home Assistant is niet bereikbaar: time-out/)).toBeTruthy();
  });

  it('meldt het als je geen toegang hebt', async () => {
    stubApi(403);
    render(<App />);
    expect(await screen.findByText('Je hebt geen toegang tot deze app.')).toBeTruthy();
  });
});
