import { useEffect, useState, type MouseEvent } from 'react';
import {
  ROL_LABEL,
  schermenVoor,
  type Beheer as BeheerData,
  type Energie as EnergieData,
  type Gas as GasData,
  type Klimaat as KlimaatData,
  type LogRegel,
  type MeResponse,
  type Overzicht as OverzichtData,
  type Scherm,
  type Verlichting as VerlichtingData,
} from '@thuis/shared';
import {
  fetchBeheer,
  fetchEnergie,
  fetchGas,
  fetchGast,
  fetchKlimaat,
  fetchLogboek,
  fetchMe,
  fetchOverzicht,
  fetchVerlichting,
} from './api';
import { SessieVerlopenFout, bewaakSessie } from './sessie';
import { TabIcoon, ZonLogo } from './onderdelen/Iconen';
import { ZijbalkOmgeving } from './onderdelen/Omgeving';
import { Beheer } from './schermen/Beheer';
import { Energie } from './schermen/Energie';
import { Gast } from './schermen/Gast';
import { Klimaat } from './schermen/Klimaat';
import { Logboek } from './schermen/Logboek';
import { Overzicht } from './schermen/Overzicht';
import { Verlichting } from './schermen/Verlichting';
import { useNu, usePeriodiek, type Laadstatus } from './usePeriodiek';

/**
 * App-schil volgens docs/design/schermen/:
 * - website (Main.dc.html): zijbalk met hoofdmenu, klok, weer en kamers; inhoud rechts;
 * - telefoon (App-Overzicht.dc.html): tabbalk onderaan met Overzicht, Energie, Klimaat, Verlichting, Beheer
 *   (Verlichting is een afwijking van het ontwerp: anders is lampen bedienen op de telefoon onbereikbaar);
 * - gast (App-Gast.dc.html): geen menu, alleen kijken.
 */

/** Hoe vaak het overzicht (stroom nu) ververst. */
export const OVERZICHT_VERVERS_MS = 5_000;
/** Hoe vaak Energie ververst (alleen als het scherm open is). */
export const ENERGIE_VERVERS_MS = 5_000;
/** Hoe vaak Klimaat ververst (alleen als het scherm open is). */
export const KLIMAAT_VERVERS_MS = 15_000;
/** Hoe vaak het logboek ververst (alleen als het scherm open is). */
export const LOGBOEK_VERVERS_MS = 30_000;
/** Hoe vaak Beheer ververst (alleen als het scherm open is). */
export const BEHEER_VERVERS_MS = 30_000;
/** Hoe vaak Verlichting ververst (alleen als het scherm open is). */
export const VERLICHTING_VERVERS_MS = 5_000;
/** Hoe vaak het gasverbruik ververst (alleen als Energie open is). */
export const GAS_VERVERS_MS = 60_000;
/** Hoe vaak de gastweergave ververst. */
export const GAST_VERVERS_MS = 10_000;

type Sessie =
  | { kind: 'laden' }
  | { kind: 'ok'; me: MeResponse }
  | { kind: 'fout'; message: string; sessieVerlopen: boolean };

function huidigPad(): string {
  return window.location.pathname;
}

function useSessie(): Sessie {
  const [sessie, setSessie] = useState<Sessie>({ kind: 'laden' });
  useEffect(() => {
    const controller = new AbortController();
    fetchMe(controller.signal).then(
      (me) => setSessie({ kind: 'ok', me }),
      (err: unknown) => {
        if (controller.signal.aborted) return;
        setSessie({
          kind: 'fout',
          message: err instanceof Error ? err.message : String(err),
          sessieVerlopen: err instanceof SessieVerlopenFout,
        });
      },
    );
    // Na terugkomen (tabblad weer zichtbaar, telefoon weer online) eerst een lichte controle:
    // is de Access-sessie intussen verlopen, dan één herlaad zodat Access opnieuw inlogt.
    const stop = bewaakSessie();
    return () => {
      controller.abort();
      stop();
    };
  }, []);
  return sessie;
}

function usePad(): [string, (pad: string) => void] {
  const [pad, setPad] = useState(huidigPad);
  useEffect(() => {
    const opPop = () => setPad(huidigPad());
    window.addEventListener('popstate', opPop);
    return () => window.removeEventListener('popstate', opPop);
  }, []);
  const ga = (nieuw: string) => {
    if (nieuw === pad) return;
    window.history.pushState(null, '', nieuw);
    window.scrollTo?.(0, 0);
    setPad(nieuw);
  };
  return [pad, ga];
}

function MenuLink({
  scherm,
  actief,
  ga,
  metIcoon = false,
}: {
  scherm: Scherm;
  actief: boolean;
  ga: (pad: string) => void;
  metIcoon?: boolean;
}) {
  const klik = (e: MouseEvent<HTMLAnchorElement>) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
    e.preventDefault();
    ga(scherm.pad);
  };
  return (
    <a href={scherm.pad} aria-current={actief ? 'page' : undefined} onClick={klik} className={scherm.fase ? 'zacht' : undefined}>
      {metIcoon && <TabIcoon id={scherm.id} />}
      {scherm.titel}
      {scherm.fase && ` · ${scherm.fase}`}
    </a>
  );
}

function SchermInhoud({
  scherm,
  nu,
  overzicht,
  energie,
  gas,
  klimaat,
  logboek,
  beheer,
  verlichting,
  ga,
}: {
  scherm: Scherm;
  nu: Date;
  overzicht: Laadstatus<OverzichtData>;
  energie: Laadstatus<EnergieData>;
  gas: Laadstatus<GasData>;
  klimaat: Laadstatus<KlimaatData>;
  logboek: Laadstatus<LogRegel[]>;
  beheer: Laadstatus<BeheerData>;
  verlichting: Laadstatus<VerlichtingData>;
  ga: (pad: string) => void;
}) {
  if (scherm.id === 'overzicht') return <Overzicht nu={nu} status={overzicht} ga={ga} />;
  if (scherm.id === 'energie') return <Energie nu={nu} status={energie} gas={gas} />;
  if (scherm.id === 'klimaat') return <Klimaat status={klimaat} ga={ga} />;
  if (scherm.id === 'logboek') return <Logboek status={logboek} />;
  if (scherm.id === 'beheer') return <Beheer status={beheer} ga={ga} />;
  if (scherm.id === 'verlichting') return <Verlichting status={verlichting} />;
  return (
    <>
      <header className="paginakop">
        <h1>{scherm.titel}</h1>
      </header>
      <section className="kaart">
        <p className="zacht">Voor dit scherm is nog geen ontwerp. De zonnesturing staat nu onder Klimaat en Logboek.</p>
      </section>
    </>
  );
}

export function App() {
  const sessie = useSessie();
  const [pad, ga] = usePad();
  const nu = useNu();
  const beheerder = sessie.kind === 'ok' && sessie.me.rol === 'beheerder';
  // Weer en kamers staan in de zijbalk van elk scherm, dus het overzicht ververst altijd.
  const overzicht = usePeriodiek(fetchOverzicht, OVERZICHT_VERVERS_MS, beheerder);
  const energie = usePeriodiek(fetchEnergie, ENERGIE_VERVERS_MS, beheerder && pad === '/energie');
  const gas = usePeriodiek(fetchGas, GAS_VERVERS_MS, beheerder && pad === '/energie');
  const klimaat = usePeriodiek(fetchKlimaat, KLIMAAT_VERVERS_MS, beheerder && pad === '/klimaat');
  const logboek = usePeriodiek(fetchLogboek, LOGBOEK_VERVERS_MS, beheerder && pad === '/logboek');
  const beheer = usePeriodiek(fetchBeheer, BEHEER_VERVERS_MS, beheerder && pad === '/beheer');
  const verlichting = usePeriodiek(fetchVerlichting, VERLICHTING_VERVERS_MS, beheerder && pad === '/verlichting');
  const gast = usePeriodiek(fetchGast, GAST_VERVERS_MS, sessie.kind === 'ok' && sessie.me.rol === 'gast');

  if (sessie.kind === 'laden') {
    return (
      <main className="midden">
        <p className="zacht">Laden…</p>
      </main>
    );
  }

  if (sessie.kind === 'fout') {
    return (
      <main className="midden">
        <section className="kaart" role="alert">
          <h1>Thuis</h1>
          {sessie.sessieVerlopen ? (
            <>
              <p className="label label-info">
                <span className="bol" aria-hidden="true" /> {sessie.message}
              </p>
              <p className="zacht">Gebeurt er niets? Log dan zelf opnieuw in.</p>
              <button type="button" className="knop" onClick={() => window.location.reload()}>
                Opnieuw inloggen
              </button>
            </>
          ) : (
            <>
              <p className="label label-fout">
                <span className="bol" aria-hidden="true" /> Geen verbinding met de server
              </p>
              <p className="zacht">{sessie.message}</p>
              <button type="button" className="knop" onClick={() => window.location.reload()}>
                Opnieuw proberen
              </button>
            </>
          )}
        </section>
      </main>
    );
  }

  const { me } = sessie;
  if (me.rol === 'gast') return <Gast status={gast} />;

  const schermen = schermenVoor(me.rol);
  const actief = schermen.find((s) => s.pad === pad) ?? schermen[0]!;
  const data = 'data' in overzicht ? overzicht.data : undefined;

  return (
    <div className="schil">
      <nav aria-label="Hoofdmenu" className="zijbalk">
        <div className="merk">
          <ZonLogo />
          <span>Thuis</span>
        </div>
        <div className="menu">
          {schermen.map((s) => (
            <MenuLink key={s.id} scherm={s} actief={s.id === actief.id} ga={ga} />
          ))}
        </div>
        <ZijbalkOmgeving nu={nu} weer={data?.weer} kamers={data?.kamers} />
        <div className="gebruiker">
          <div className="vet">{me.email ?? 'Lokale ontwikkeling'}</div>
          <div className="zacht">{ROL_LABEL[me.rol]} · via Cloudflare Access</div>
        </div>
      </nav>

      <main className="inhoud">
        <SchermInhoud
          scherm={actief}
          nu={nu}
          overzicht={overzicht}
          energie={energie}
          gas={gas}
          klimaat={klimaat}
          logboek={logboek}
          verlichting={verlichting}
          beheer={beheer}
          ga={ga}
        />
      </main>

      <nav aria-label="Tabs" className="tabbalk">
        {schermen
          .filter((s) => s.inTabbalk)
          .map((s) => (
            <MenuLink key={s.id} scherm={s} actief={s.id === actief.id} ga={ga} metIcoon />
          ))}
      </nav>
    </div>
  );
}
