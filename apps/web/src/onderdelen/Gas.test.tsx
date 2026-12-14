import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { voorbeeldGas, type Gas } from '@thuis/shared';
import { GasKaart } from './Gas';

afterEach(cleanup);
const NU = new Date('2026-12-07T19:00:00Z');

describe('GasKaart', () => {
  it('toont gas vandaag in m³ en euro, wisselt van periode en labelt de douche als schatting', () => {
    const data = voorbeeldGas(NU);
    render(<GasKaart status={{ kind: 'ok', data }} />);
    expect(screen.getByText(`${data.vandaag.m3!.toLocaleString('nl-NL', { minimumFractionDigits: 2 })} m³`)).toBeTruthy();
    expect(screen.getByText('Lange douche? (schatting)')).toBeTruthy();
    expect(screen.getByText(/^Schatting:/)).toBeTruthy();
    expect(screen.getByText(/Waarschijnlijk tapwater van/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Maand' }));
    expect(screen.getByRole('button', { name: 'Maand' }).getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByRole('img', { name: /Gas per maand: hoogste jan/ })).toBeTruthy();
  });

  it('volgt de gekozen dag: gisteren in m³ en euro, 24 uren, labels "gisteren"', () => {
    const data = voorbeeldGas(NU, 'gisteren');
    render(<GasKaart status={{ kind: 'ok', data }} periode="gisteren" />);
    expect(screen.getByText('Gas gisteren')).toBeTruthy();
    expect(screen.getByText('Kosten gisteren')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Gisteren' }).getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByRole('img', { name: /^Gas per uur gisteren/ })).toBeTruthy();
    expect(screen.getByText(/Hoogste uren gisteren/)).toBeTruthy();
    expect(data.perUur).toHaveLength(24);
  });

  it('volgt deze week: totaal, staafjes per dag, geen douche-schatting maar uitleg', () => {
    const data = voorbeeldGas(NU, 'week');
    render(<GasKaart status={{ kind: 'ok', data }} periode="week" />);
    expect(screen.getByText('Gas deze week')).toBeTruthy();
    expect(screen.getByText('Kosten deze week')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Deze week' }).getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByRole('img', { name: /^Gas per dag deze week/ })).toBeTruthy();
    expect(screen.queryByText(/Hoogste uren/)).toBeNull();
    expect(screen.getByText(/kies Vandaag of Gisteren/)).toBeTruthy();
  });

  it('toont geen gas van vandaag als gisteren gekozen is (nog aan het laden)', () => {
    render(<GasKaart status={{ kind: 'ok', data: voorbeeldGas(NU) }} periode="gisteren" />);
    expect(screen.getByText('Gas ophalen…')).toBeTruthy();
    expect(screen.queryByText('Gas vandaag')).toBeNull();
  });

  it('zegt bij een meter per uur dat er geen douche-schatting is, en toont de pieken', () => {
    const data: Gas = {
      ...voorbeeldGas(NU),
      douches: null,
      meter: { frequentie: 'per-uur', mediaanMinuten: 60, standen24u: 20 },
      doucheUitleg: 'De gasmeter geeft ongeveer elk 60 minuten een nieuwe stand. Dat is te grof om een douche te herkennen; daarom alleen de gaspieken per uur.',
    };
    render(<GasKaart status={{ kind: 'ok', data }} />);
    expect(screen.getByText(/te grof om een douche te herkennen/)).toBeTruthy();
    expect(screen.queryByText(/Waarschijnlijk tapwater/)).toBeNull();
    expect(screen.getByText(/Hoogste uren vandaag/)).toBeTruthy();
  });
});
