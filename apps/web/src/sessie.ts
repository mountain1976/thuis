/**
 * Verlopen Cloudflare Access-sessie herkennen en netjes opnieuw laten inloggen.
 *
 * Verloopt de Access-sessie, dan stuurt Cloudflare elke API-aanroep door naar
 * <team>.cloudflareaccess.com. Een gewone fetch volgt die doorverwijzing, loopt op CORS
 * vast en geeft alleen "Failed to fetch". Daarom halen we alles met `redirect: 'manual'`:
 * dan zien we de doorverwijzing (type `opaqueredirect`) en laden we de pagina één keer
 * opnieuw, zodat Access de login (Instant Auth via Google) afhandelt. Hooguit één keer per
 * minuut, zodat er nooit een herlaad-lus ontstaat.
 */

export const SESSIE_VERLOPEN_MELDING = 'Je sessie is verlopen, we loggen je opnieuw in';
export const NIET_BEREIKBAAR_MELDING = 'Server niet bereikbaar';
export const HERLAAD_SLEUTEL = 'thuis:herlaad-voor-login';
export const HERLAAD_MIN_MS = 60_000;

/** De Access-sessie is verlopen: opnieuw inloggen nodig. */
export class SessieVerlopenFout extends Error {
  constructor() {
    super(SESSIE_VERLOPEN_MELDING);
    this.name = 'SessieVerlopenFout';
  }
}

/** Geen antwoord: netwerk, tunnel of server weg. Tijdelijk; de laatste gegevens blijven staan. */
export class NietBereikbaarFout extends Error {
  constructor() {
    super(NIET_BEREIKBAAR_MELDING);
    this.name = 'NietBereikbaarFout';
  }
}

const ACCESS_URL = /\.cloudflareaccess\.com\/|\/cdn-cgi\/access\//;

/**
 * Is dit antwoord van Cloudflare Access in plaats van van onze API? Een doorverwijzing
 * (met `redirect: 'manual'` als `opaqueredirect`, status 0), een antwoord dat toch bij de
 * Access-login uitkwam, of 401 (onze API zonder geldige Access-token).
 */
export function isSessieVerlopen(res: Pick<Response, 'type' | 'status' | 'url' | 'redirected'>): boolean {
  if (res.type === 'opaqueredirect') return true;
  if (res.status >= 300 && res.status < 400) return true;
  if (res.status === 401) return true;
  return ACCESS_URL.test(res.url);
}

interface Opslag {
  getItem(k: string): string | null;
  setItem(k: string, v: string): void;
}

function sessieOpslag(): Opslag | null {
  try {
    return window.sessionStorage;
  } catch {
    return null;
  }
}

/**
 * Laadt de pagina opnieuw zodat Access kan inloggen, maar hooguit één keer per minuut
 * (bewaard in sessionStorage, dat een herlaad overleeft). Geeft true als er herladen wordt.
 */
export function herlaadVoorLogin(
  nu: number = Date.now(),
  opslag: Opslag | null = sessieOpslag(),
  herlaad: () => void = () => window.location.reload(),
): boolean {
  const vorige = Number(opslag?.getItem(HERLAAD_SLEUTEL) ?? 0);
  if (Number.isFinite(vorige) && nu - vorige >= 0 && nu - vorige < HERLAAD_MIN_MS) return false;
  try {
    opslag?.setItem(HERLAAD_SLEUTEL, String(nu));
  } catch {
    // Geen opslag (privémodus): zonder geheugen herladen we liever niet, om een lus te voorkomen.
    return false;
  }
  if (!opslag) return false;
  herlaad();
  return true;
}

/**
 * fetch voor onze API: geen doorverwijzingen volgen, geen cache. Gooit SessieVerlopenFout
 * (en herlaadt hooguit één keer per minuut) of NietBereikbaarFout; anders het antwoord.
 */
export async function apiFetch(url: string, init: RequestInit = {}): Promise<Response> {
  let res: Response;
  try {
    res = await fetch(url, { ...init, redirect: 'manual', cache: 'no-store', credentials: 'same-origin' });
  } catch (err) {
    if (init.signal?.aborted) throw err;
    throw new NietBereikbaarFout();
  }
  if (isSessieVerlopen(res)) {
    herlaadVoorLogin();
    throw new SessieVerlopenFout();
  }
  return res;
}

/**
 * Lichte controle na terugkomen (tabblad weer zichtbaar, telefoon weer online): /api/health.
 * Is de sessie verlopen, dan dezelfde herlaad. Geeft de uitkomst terug (handig voor tests).
 */
export async function controleerSessie(): Promise<'ok' | 'verlopen' | 'niet-bereikbaar'> {
  try {
    await apiFetch('/api/health', { headers: { Accept: 'application/json' } });
    return 'ok';
  } catch (err) {
    return err instanceof SessieVerlopenFout ? 'verlopen' : 'niet-bereikbaar';
  }
}

/** Luistert naar zichtbaar worden en online komen; geeft een opruimfunctie terug. */
export function bewaakSessie(controleer: () => unknown = controleerSessie): () => void {
  const opZichtbaar = () => {
    if (!document.hidden) void controleer();
  };
  const opOnline = () => void controleer();
  document.addEventListener('visibilitychange', opZichtbaar);
  window.addEventListener('online', opOnline);
  return () => {
    document.removeEventListener('visibilitychange', opZichtbaar);
    window.removeEventListener('online', opOnline);
  };
}
