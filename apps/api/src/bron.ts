import {
  voorbeeldEnergie,
  voorbeeldKlimaat,
  voorbeeldVerlichting,
  voorbeeldGas,
  voorbeeldOverzicht,
  type Energie,
  type EnergiePeriode,
  type Klimaat,
  type LogRegel,
  type Verlichting,
  type Gas,
  type Overzicht,
} from '@thuis/shared';

/**
 * Levert de gegevens voor de schermen. Nu de voorbeelddata uit het ontwerp;
 * straks Home Assistant (zie docs/architectuur.md).
 */
export interface GegevensBron {
  overzicht(nu: Date): Promise<Overzicht>;
  energie(nu: Date, periode?: EnergiePeriode): Promise<Energie>;
  klimaat(nu: Date): Promise<Klimaat>;
  /** Logboek, nieuwste eerst. */
  logboek(nu: Date): Promise<LogRegel[]>;
  /** Ruimtes en apparaten (alleen beheerders: verraadt aanwezigheid). */
  verlichting(nu: Date): Promise<Verlichting>;
  /** Gasverbruik (alleen beheerders: verraadt aanwezigheid, bijv. douchen). */
  gas(nu: Date, periode?: EnergiePeriode): Promise<Gas>;
}

export const voorbeeldBron: GegevensBron = {
  overzicht: async (nu) => voorbeeldOverzicht(nu),
  energie: async (nu, periode) => voorbeeldEnergie(nu, periode),
  klimaat: async (nu) => voorbeeldKlimaat(nu),
  logboek: async (nu) => voorbeeldOverzicht(nu).logboek,
  verlichting: async (nu) => voorbeeldVerlichting(nu),
  gas: async (nu, periode) => voorbeeldGas(nu, periode),
};
