import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { voorbeeldKlimaat, type CvKetel as CvData } from '@thuis/shared';
import { CvKetel } from './CvKetel';

afterEach(cleanup);
const cv = voorbeeldKlimaat(new Date()).cv!;

describe('CvKetel', () => {
  it('toont verwarmen met sinds, setpoint, tapwater, waterdruk en geen knoppen', () => {
    render(<CvKetel cv={{ ...cv, sinds: '2026-12-07T18:35:00Z' }} />);
    expect(screen.getByRole('status').textContent).toMatch(/Verwarmt · sinds 19:35/);
    expect(screen.getByText('20,0°')).toBeTruthy();
    expect(screen.getByText('2 u 14 min')).toBeTruthy();
    expect(screen.getByText(/52°.*ingesteld 55°/)).toBeTruthy();
    expect(screen.getByText('Goed')).toBeTruthy();
    expect(screen.queryAllByRole('button')).toHaveLength(0);
  });

  it('meldt lage waterdruk met tekst en wanneer hij laatst verwarmde', () => {
    const uit: CvData = { ...cv, verwarmt: false, sinds: null, laatstVerwarmd: '2026-12-07T07:10:00Z', waterdrukBar: 0.8 };
    render(<CvKetel cv={uit} />);
    expect(screen.getByRole('status').textContent).toMatch(/Verwarmt niet · laatst verwarmd om 08:10/);
    expect(screen.getByText('Te laag – bijvullen')).toBeTruthy();
  });

  it('zegt "niet beschikbaar" zonder getallen te verzinnen', () => {
    render(<CvKetel cv={{ ...cv, beschikbaar: false, kamerC: null, doelC: null, verwarmt: null, verwarmdVandaagMin: null }} />);
    expect(screen.getByRole('status').textContent).toBe('Niet beschikbaar');
    expect(screen.getByText('geen meting')).toBeTruthy();
  });
});

describe('CvKetel instellen', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('kiest in stappen van 0,5, vraagt bevestiging en biedt "terug naar vorige waarde"', async () => {
    const fetch = vi.fn(async (_url: string, init: RequestInit) => {
      const { doelC } = JSON.parse(init.body as string) as { doelC: number };
      return new Response(JSON.stringify({ gelukt: true, doelC, vorigeDoelC: doelC === 20 ? 20.5 : 20, melding: null }));
    });
    vi.stubGlobal('fetch', fetch);
    render(<CvKetel cv={{ ...cv, bedienen: 'aan' }} />);
    fireEvent.click(screen.getByRole('button', { name: 'Halve graad hoger' }));
    expect(fetch).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Zet op 20,5°' }));
    await waitFor(() => expect(screen.getByText(/Ingesteld op 20,5° \(was 20,0°\)/)).toBeTruthy());
    expect(JSON.parse((fetch.mock.calls[0]![1] as RequestInit).body as string)).toEqual({ doelC: 20.5, bevestigd: true });
    fireEvent.click(screen.getByRole('button', { name: 'Terug naar 20,0°' }));
    await waitFor(() => expect(fetch).toHaveBeenCalledTimes(2));
    expect(JSON.parse((fetch.mock.calls[1]![1] as RequestInit).body as string)).toEqual({ doelC: 20, bevestigd: true });
  });

  it('blijft binnen 12–23° en toont "reageert niet"', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ gelukt: false, doelC: 23, vorigeDoelC: 23, melding: 'Atag ONE reageert niet' }), { status: 502 })));
    render(<CvKetel cv={{ ...cv, bedienen: 'aan', doelC: 23 }} />);
    expect((screen.getByRole('button', { name: 'Halve graad hoger' }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: 'Halve graad lager' }));
    fireEvent.click(screen.getByRole('button', { name: 'Zet op 22,5°' }));
    await waitFor(() => expect(screen.getByRole('alert').textContent).toMatch(/Atag ONE reageert niet/));
  });

  it('toont geen knoppen bij de noodstop', () => {
    render(<CvKetel cv={{ ...cv, bedienen: 'uit' }} />);
    expect(screen.queryAllByRole('button')).toHaveLength(0);
    expect(screen.getByText(/Instellen staat uit/)).toBeTruthy();
  });
});
