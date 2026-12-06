import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import type { HealthResponse } from '@thuis/shared';
import { Systeemstatus } from './Systeemstatus';

const health: HealthResponse = {
  status: 'ok',
  version: '0.1.0',
  uptimeSeconds: 3_725,
  time: '2026-12-06T12:00:00.000Z',
  accessCheck: true,
};

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('Systeemstatus', () => {
  it('toont dat de status wordt opgehaald', () => {
    vi.stubGlobal('fetch', vi.fn(() => new Promise(() => {})));
    render(<Systeemstatus />);
    expect(screen.getByRole('heading', { level: 2, name: 'Systeemstatus' })).toBeTruthy();
    expect(screen.getByText('Status ophalen…')).toBeTruthy();
  });

  it('toont de status als de server gezond is', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => Response.json(health)));
    render(<Systeemstatus />);
    expect(await screen.findByText('Alles in orde')).toBeTruthy();
    expect(screen.getByText('1 u 2 min')).toBeTruthy();
    expect(screen.getByText('Aan')).toBeTruthy();
    expect(fetch).toHaveBeenCalledWith('/api/health', expect.anything());
  });

  it('toont een foutmelding als de server niet bereikbaar is', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('', { status: 502 })));
    render(<Systeemstatus />);
    expect(await screen.findByText('Geen verbinding met de server')).toBeTruthy();
    expect(screen.getByText(/status 502/)).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Opnieuw proberen' })).toBeTruthy();
  });

  it('probeert opnieuw na een klik op de knop', async () => {
    const mock = vi
      .fn()
      .mockResolvedValueOnce(new Response('', { status: 502 }))
      .mockResolvedValueOnce(Response.json(health));
    vi.stubGlobal('fetch', mock);
    render(<Systeemstatus />);
    fireEvent.click(await screen.findByRole('button', { name: 'Opnieuw proberen' }));
    expect(await screen.findByText('Alles in orde')).toBeTruthy();
    expect(mock).toHaveBeenCalledTimes(2);
  });
});
