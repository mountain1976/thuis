import { useEffect, useState, type MouseEvent } from 'react';
import { ROL_LABEL, schermenVoor, type MeResponse, type Scherm } from '@thuis/shared';
import { fetchMe } from './api';
import { Systeemstatus } from './Systeemstatus';

/**
 * App-schil volgens docs/design/schermen/:
 * - website (Main.dc.html): zijbalk met hoofdmenu, inhoud rechts;
 * - telefoon (App-Overzicht.dc.html): tabbalk onderaan met Overzicht, Energie, Klimaat, Beheer;
 * - gast (App-Gast.dc.html): geen menu, alleen kijken.
 */

type Sessie = { kind: 'laden' } | { kind: 'ok'; me: MeResponse } | { kind: 'fout'; message: string };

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
        setSessie({ kind: 'fout', message: err instanceof Error ? err.message : String(err) });
      },
    );
    return () => controller.abort();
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
    setPad(nieuw);
  };
  return [pad, ga];
}

function Zon() {
  return (
    <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
      <circle cx="12" cy="12" r="4" />
      <path d="M12 2v2M12 20v2M2 12h2M20 12h2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" />
    </svg>
  );
}

function MenuLink({ scherm, actief, ga }: { scherm: Scherm; actief: boolean; ga: (pad: string) => void }) {
  const klik = (e: MouseEvent<HTMLAnchorElement>) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
    e.preventDefault();
    ga(scherm.pad);
  };
  return (
    <a href={scherm.pad} aria-current={actief ? 'page' : undefined} onClick={klik} className={scherm.fase ? 'zacht' : undefined}>
      {scherm.titel}
      {scherm.fase && ` · ${scherm.fase}`}
    </a>
  );
}

function SchermInhoud({ scherm }: { scherm: Scherm }) {
  return (
    <>
      <header className="paginakop">
        <h1>{scherm.titel}</h1>
      </header>
      {scherm.id === 'beheer' ? (
        <Systeemstatus />
      ) : (
        <section className="kaart">
          <p className="zacht">Dit scherm wordt gebouwd volgens het ontwerp in docs/design/schermen/.</p>
        </section>
      )}
    </>
  );
}

function Gastweergave() {
  return (
    <main className="gast">
      <h1>Welkom</h1>
      <p className="label label-info">Alleen kijken</p>
      <section className="kaart">
        <p className="zacht">Je ziet hier alleen de stand van het huis.</p>
      </section>
    </main>
  );
}

export function App() {
  const sessie = useSessie();
  const [pad, ga] = usePad();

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
          <p className="label label-fout">
            <span className="bol" aria-hidden="true" /> Geen verbinding met de server
          </p>
          <p className="zacht">{sessie.message}</p>
          <button type="button" className="knop" onClick={() => window.location.reload()}>
            Opnieuw proberen
          </button>
        </section>
      </main>
    );
  }

  const { me } = sessie;
  if (me.rol === 'gast') return <Gastweergave />;

  const schermen = schermenVoor(me.rol);
  const actief = schermen.find((s) => s.pad === pad) ?? schermen[0]!;

  return (
    <div className="schil">
      <nav aria-label="Hoofdmenu" className="zijbalk">
        <div className="merk">
          <Zon />
          <span>Thuis</span>
        </div>
        <div className="menu">
          {schermen.map((s) => (
            <MenuLink key={s.id} scherm={s} actief={s.id === actief.id} ga={ga} />
          ))}
        </div>
        <div className="gebruiker">
          <div className="vet">{me.email ?? 'Lokale ontwikkeling'}</div>
          <div className="zacht">{ROL_LABEL[me.rol]} · via Cloudflare Access</div>
        </div>
      </nav>

      <main className="inhoud">
        <SchermInhoud scherm={actief} />
      </main>

      <nav aria-label="Tabs" className="tabbalk">
        {schermen
          .filter((s) => s.inTabbalk)
          .map((s) => (
            <MenuLink key={s.id} scherm={s} actief={s.id === actief.id} ga={ga} />
          ))}
      </nav>
    </div>
  );
}
