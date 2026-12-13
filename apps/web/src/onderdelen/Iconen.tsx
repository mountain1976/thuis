import type { ReactNode } from 'react';
import type { SchermId, WeerIcoon } from '@thuis/shared';

/** Iconen uit docs/design/schermen/ (lijnen, 24×24). */

export function ZonLogo() {
  return (
    <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
      <circle cx="12" cy="12" r="4" />
      <path d="M12 2v2M12 20v2M2 12h2M20 12h2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" />
    </svg>
  );
}

const TAB_PADEN: Partial<Record<SchermId, ReactNode>> = {
  overzicht: <path d="M3 11l9-7 9 7v9H3z" />,
  energie: <path d="M13 2L4 14h7l-1 8 9-12h-7z" />,
  klimaat: <path d="M14 14.8V4a2 2 0 0 0-4 0v10.8a4 4 0 1 0 4 0z" />,
  // Gloeilamp.
  verlichting: <path d="M9 18h6M10 22h4M12 2a7 7 0 0 0-4 12.7V17h8v-2.3A7 7 0 0 0 12 2z" />,
  beheer: (
    <>
      <circle cx="12" cy="12" r="3" />
      <path d="M12 2v3M12 19v3M2 12h3M19 12h3M5 5l2 2M17 17l2 2M5 19l2-2M17 7l2-2" />
    </>
  ),
};

export function TabIcoon({ id }: { id: SchermId }) {
  const inhoud = TAB_PADEN[id];
  if (!inhoud) return null;
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
      {inhoud}
    </svg>
  );
}

export function Vlam({ kleur }: { kleur: string }) {
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke={kleur} strokeWidth="2" aria-hidden="true">
      <path d="M12 3c2 3 5 5 5 9a5 5 0 0 1-10 0c0-2 1-3 2-4 0 2 1 3 2 3 0-3-1-5 1-8z" />
    </svg>
  );
}

export function Bed({ kleur }: { kleur: string }) {
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke={kleur} strokeWidth="2" aria-hidden="true">
      <path d="M3 18v-6a3 3 0 0 1 3-3h12a3 3 0 0 1 3 3v6M3 14h18M5 9V6h14v3" />
    </svg>
  );
}

export function Thermometer({ kleur }: { kleur: string }) {
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke={kleur} strokeWidth="2" aria-hidden="true">
      <path d="M14 14.8V4a2 2 0 0 0-4 0v10.8a4 4 0 1 0 4 0z" />
    </svg>
  );
}

export function Sneeuwvlok({ kleur }: { kleur: string }) {
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke={kleur} strokeWidth="2" aria-hidden="true">
      <path d="M12 2v20M4 6l16 12M20 6L4 18" />
    </svg>
  );
}

export function Terug() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
      <path d="M15 18l-6-6 6-6" />
    </svg>
  );
}

const ZON = 'var(--zon)';
const WOLK = 'var(--zacht)';

/** Weericoon; het ontwerp toont "half bewolkt", de rest volgt dezelfde stijl. */
export function Weericoon({ icoon, maat = 36 }: { icoon: WeerIcoon; maat?: number }) {
  const wolk = <path d="M8 20h9a3.5 3.5 0 0 0 0-7 5 5 0 0 0-9.6 1.4A2.8 2.8 0 0 0 8 20z" stroke={WOLK} fill="var(--kaart)" />;
  let inhoud: ReactNode;
  switch (icoon) {
    case 'zon':
      inhoud = (
        <>
          <circle cx="12" cy="12" r="4" stroke={ZON} />
          <path d="M12 3v2M12 19v2M3 12h2M19 12h2M5.6 5.6l1.4 1.4M17 17l1.4 1.4M5.6 18.4L7 17M17 7l1.4-1.4" stroke={ZON} />
        </>
      );
      break;
    case 'nacht':
      inhoud = <path d="M20 14.5A8 8 0 0 1 9.5 4 8 8 0 1 0 20 14.5z" stroke={WOLK} />;
      break;
    case 'bewolkt':
    case 'mist':
      inhoud = wolk;
      break;
    case 'regen':
    case 'sneeuw':
    case 'onweer':
      inhoud = (
        <>
          <path d="M8 16h9a3.5 3.5 0 0 0 0-7 5 5 0 0 0-9.6 1.4A2.8 2.8 0 0 0 8 16z" stroke={WOLK} fill="var(--kaart)" />
          <path d={icoon === 'onweer' ? 'M12 17l-2 3h3l-2 3' : 'M9 19l-1 2M13 19l-1 2M17 19l-1 2'} stroke={WOLK} />
        </>
      );
      break;
    default:
      inhoud = (
        <>
          <circle cx="9" cy="9" r="3.2" stroke={ZON} />
          <path d="M9 2.5v1.3M3.8 9H2.5M4.4 4.4l.9.9M13.6 4.4l-.9.9" stroke={ZON} />
          {wolk}
        </>
      );
  }
  return (
    <svg width={maat} height={maat} viewBox="0 0 24 24" fill="none" strokeWidth="1.6" aria-hidden="true">
      {inhoud}
    </svg>
  );
}
