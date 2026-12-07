import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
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
