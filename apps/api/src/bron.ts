import {
  voorbeeldEnergie,
  voorbeeldKlimaat,
  voorbeeldOverzicht,
  type Energie,
  type Klimaat,
  type LogRegel,
  type Overzicht,
} from '@thuis/shared';

/**
 * Levert de gegevens voor de schermen. Nu de voorbeelddata uit het ontwerp;
 * straks Home Assistant (zie docs/architectuur.md).
 */
export interface GegevensBron {
  overzicht(nu: Date): Promise<Overzicht>;
  energie(nu: Date): Promise<Energie>;
  klimaat(nu: Date): Promise<Klimaat>;
  /** Logboek, nieuwste eerst. */
  logboek(nu: Date): Promise<LogRegel[]>;
}

export const voorbeeldBron: GegevensBron = {
  overzicht: async (nu) => voorbeeldOverzicht(nu),
  energie: async (nu) => voorbeeldEnergie(nu),
  klimaat: async (nu) => voorbeeldKlimaat(nu),
  logboek: async (nu) => voorbeeldOverzicht(nu).logboek,
};
