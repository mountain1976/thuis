import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { voorbeeldOverzicht } from '@thuis/shared';
import { Overzicht } from './Overzicht';

afterEach(cleanup);

describe('Overzicht: verwacht vandaag', () => {
  it('toont de verwachting als die er is', () => {
    const data = voorbeeldOverzicht(new Date());
    render(<Overzicht nu={new Date()} status={{ kind: 'ok', data: { ...data, vandaag: { ...data.vandaag, verwachtKwh: 18.4 } } }} ga={() => {}} />);
    expect(screen.getByText('18,4 kWh')).toBeTruthy();
  });

  it('zegt "nog niet beschikbaar" in plaats van 0 zonder verwachting', () => {
    const data = voorbeeldOverzicht(new Date());
    render(
      <Overzicht
        nu={new Date()}
        status={{ kind: 'ok', data: { ...data, vandaag: { ...data.vandaag, verwachtKwh: null }, zonPerUur: data.zonPerUur.map((u) => ({ ...u, verwachtKwh: null })) } }}
        ga={() => {}}
      />,
    );
    expect(screen.getByText('Verwachting nog niet beschikbaar')).toBeTruthy();
    expect(screen.queryByText('0 kWh')).toBeNull();
  });
});
