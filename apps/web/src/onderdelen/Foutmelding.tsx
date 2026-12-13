import { formatKlok } from '../format';
import type { Laadstatus } from '../usePeriodiek';

/**
 * Eén regel als ophalen mislukt. Onderscheidt een verlopen sessie (de app logt opnieuw in)
 * van een tijdelijke storing (server of tunnel niet bereikbaar). Bij een storing blijven
 * de laatst bekende gegevens staan, met de tijd van de laatste update.
 */
export function Foutmelding<T>({ status, wat }: { status: Laadstatus<T>; wat: string }) {
  if (status.kind !== 'fout') return null;
  const heeftData = status.data !== undefined;
  return (
    <p className={`label ${status.sessieVerlopen ? 'label-info' : 'label-fout'}`} role="alert">
      <span className="bol" aria-hidden="true" />{' '}
      {status.sessieVerlopen
        ? status.message
        : heeftData
          ? `${status.message} · je ziet de gegevens van ${status.bijgewerkt ? formatKlok(status.bijgewerkt) : 'eerder'}`
          : `${wat} ophalen mislukt: ${status.message}`}
    </p>
  );
}
