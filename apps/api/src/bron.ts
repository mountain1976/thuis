import {
  voorbeeldEnergie,
  voorbeeldKlimaat,
  voorbeeldVerlichting,
  voorbeeldOverzicht,
  type Energie,
  type Klimaat,
  type LogRegel,
  type Verlichting,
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
  /** Ruimtes en apparaten (alleen beheerders: verraadt aanwezigheid). */
  verlichting(nu: Date): Promise<Verlichting>;
}

export const voorbeeldBron: GegevensBron = {
  overzicht: async (nu) => voorbeeldOverzicht(nu),
  energie: async (nu) => voorbeeldEnergie(nu),
  klimaat: async (nu) => voorbeeldKlimaat(nu),
  logboek: async (nu) => voorbeeldOverzicht(nu).logboek,
  verlichting: async (nu) => voorbeeldVerlichting(nu),
};
