import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import type { HealthResponse, MeResponse } from '@thuis/shared';
import { App } from './App';

const health: HealthResponse = {
  status: 'ok',
  version: '0.1.0',
  uptimeSeconds: 60,
  time: '2026-12-06T12:00:00.000Z',
  accessCheck: true,
};

function stubApi(me: MeResponse | number) {
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string) => {
      if (url === '/api/me') return typeof me === 'number' ? new Response('', { status: me }) : Response.json(me);
      return Response.json(health);
    }),
  );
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
    expect(items).toEqual(['Overzicht', 'Energie', 'Klimaat', 'Zonnesturing', 'Verlichting · fase 2', 'Logboek', 'Beheer']);
    const tabs = within(screen.getByRole('navigation', { name: 'Tabs' })).getAllByRole('link');
    expect(tabs.map((a) => a.textContent)).toEqual(['Overzicht', 'Energie', 'Klimaat', 'Beheer']);
    expect(screen.getByRole('heading', { level: 1, name: 'Overzicht' })).toBeTruthy();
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

  it('toont een gast alleen de kijkweergave, zonder menu of systeemstatus', async () => {
    stubApi({ email: 'gast@example.com', rol: 'gast', accessCheck: true });
    window.history.replaceState(null, '', '/beheer');
    render(<App />);
    expect(await screen.findByRole('heading', { level: 1, name: 'Welkom' })).toBeTruthy();
    expect(screen.getByText('Alleen kijken')).toBeTruthy();
    expect(screen.queryByRole('navigation')).toBeNull();
    expect(screen.queryByText('Systeemstatus')).toBeNull();
  });

  it('meldt het als je geen toegang hebt', async () => {
    stubApi(403);
    render(<App />);
    expect(await screen.findByText('Je hebt geen toegang tot deze app.')).toBeTruthy();
  });
});
