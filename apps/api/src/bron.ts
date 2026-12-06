import { voorbeeldEnergie, voorbeeldOverzicht, type Energie, type Overzicht } from '@thuis/shared';

/**
 * Levert de gegevens voor de schermen. Nu de voorbeelddata uit het ontwerp;
 * straks Home Assistant (zie docs/architectuur.md).
 */
export interface GegevensBron {
  overzicht(nu: Date): Promise<Overzicht>;
  energie(nu: Date): Promise<Energie>;
}

export const voorbeeldBron: GegevensBron = {
  overzicht: async (nu) => voorbeeldOverzicht(nu),
  energie: async (nu) => voorbeeldEnergie(nu),
};
