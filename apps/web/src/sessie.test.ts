import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  HERLAAD_MIN_MS,
  HERLAAD_SLEUTEL,
  NietBereikbaarFout,
  SessieVerlopenFout,
  apiFetch,
  bewaakSessie,
  controleerSessie,
  herlaadVoorLogin,
  isSessieVerlopen,
} from './sessie';

const antwoord = (o: Partial<Pick<Response, 'type' | 'status' | 'url' | 'redirected'>>) => ({
  type: 'basic' as ResponseType,
  status: 200,
  url: 'https://thuis.example.nl/api/overzicht',
  redirected: false,
  ...o,
});

function geheugen(begin: Record<string, string> = {}) {
  const m = new Map(Object.entries(begin));
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), m };
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  sessionStorage.clear();
});

describe('isSessieVerlopen', () => {
  it('herkent een doorverwijzing van Access (opaqueredirect, 3xx, Access-URL, 401)', () => {
    expect(isSessieVerlopen(antwoord({ type: 'opaqueredirect', status: 0, url: '' }))).toBe(true);
    expect(isSessieVerlopen(antwoord({ status: 302 }))).toBe(true);
    expect(isSessieVerlopen(antwoord({ url: 'https://team.cloudflareaccess.com/cdn-cgi/access/login/x', redirected: true }))).toBe(true);
    expect(isSessieVerlopen(antwoord({ url: 'https://thuis.example.nl/cdn-cgi/access/login' }))).toBe(true);
    expect(isSessieVerlopen(antwoord({ status: 401 }))).toBe(true);
  });

  it('ziet een gewoon antwoord, een 403 (geen rol) of een 502 (HA weg) niet als verlopen sessie', () => {
    expect(isSessieVerlopen(antwoord({}))).toBe(false);
    expect(isSessieVerlopen(antwoord({ status: 403 }))).toBe(false);
    expect(isSessieVerlopen(antwoord({ status: 502 }))).toBe(false);
  });
});

describe('herlaadVoorLogin', () => {
  it('herlaadt de eerste keer en onthoudt het moment', () => {
    const opslag = geheugen();
    const herlaad = vi.fn();
    expect(herlaadVoorLogin(1_000_000, opslag, herlaad)).toBe(true);
    expect(herlaad).toHaveBeenCalledOnce();
    expect(opslag.m.get(HERLAAD_SLEUTEL)).toBe('1000000');
  });

  it('herlaadt hooguit één keer per minuut (geen lus)', () => {
    const opslag = geheugen({ [HERLAAD_SLEUTEL]: '1000000' });
    const herlaad = vi.fn();
    expect(herlaadVoorLogin(1_000_000 + HERLAAD_MIN_MS - 1, opslag, herlaad)).toBe(false);
    expect(herlaad).not.toHaveBeenCalled();
    expect(herlaadVoorLogin(1_000_000 + HERLAAD_MIN_MS, opslag, herlaad)).toBe(true);
    expect(herlaad).toHaveBeenCalledOnce();
  });

  it('herlaadt niet zonder opslag (privémodus), om een lus te voorkomen', () => {
    const herlaad = vi.fn();
    expect(herlaadVoorLogin(1_000_000, null, herlaad)).toBe(false);
    expect(herlaad).not.toHaveBeenCalled();
  });

  it('herlaadt weer als de klok terugsprong (opgeslagen moment in de toekomst)', () => {
    const herlaad = vi.fn();
    expect(herlaadVoorLogin(1_000, geheugen({ [HERLAAD_SLEUTEL]: '999999' }), herlaad)).toBe(true);
  });
});

describe('apiFetch', () => {
  it('vraagt zonder doorverwijzingen te volgen en zonder cache', async () => {
    const f = vi.fn(async () => new Response('{}'));
    vi.stubGlobal('fetch', f);
    await apiFetch('/api/me');
    expect(f).toHaveBeenCalledWith('/api/me', expect.objectContaining({ redirect: 'manual', cache: 'no-store' }));
  });

  it('gooit SessieVerlopenFout bij een Access-doorverwijzing en herlaadt één keer', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => ({ type: 'opaqueredirect', status: 0, url: '', redirected: false }) as Response));
    const herlaad = vi.fn();
    vi.stubGlobal('location', { ...window.location, reload: herlaad });
    await expect(apiFetch('/api/overzicht')).rejects.toBeInstanceOf(SessieVerlopenFout);
    await expect(apiFetch('/api/overzicht')).rejects.toThrow('Je sessie is verlopen, we loggen je opnieuw in');
    expect(herlaad).toHaveBeenCalledOnce();
  });

  it('gooit NietBereikbaarFout als het netwerk of de tunnel weg is', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => Promise.reject(new TypeError('Failed to fetch'))));
    await expect(apiFetch('/api/overzicht')).rejects.toBeInstanceOf(NietBereikbaarFout);
    await expect(apiFetch('/api/overzicht')).rejects.toThrow('Server niet bereikbaar');
  });
});

describe('controleerSessie en bewaakSessie', () => {
  it('controleert /api/health en meldt verlopen of niet bereikbaar', async () => {
    const f = vi.fn(async () => new Response('{}'));
    vi.stubGlobal('fetch', f);
    expect(await controleerSessie()).toBe('ok');
    expect((f.mock.calls[0] as unknown[])[0]).toBe('/api/health');
    vi.stubGlobal('fetch', vi.fn(async () => new Response('', { status: 401 })));
    vi.stubGlobal('location', { ...window.location, reload: vi.fn() });
    expect(await controleerSessie()).toBe('verlopen');
    vi.stubGlobal('fetch', vi.fn(async () => Promise.reject(new TypeError('Failed to fetch'))));
    expect(await controleerSessie()).toBe('niet-bereikbaar');
  });

  it('controleert bij weer zichtbaar worden en bij online komen', () => {
    const controleer = vi.fn();
    const stop = bewaakSessie(controleer);
    document.dispatchEvent(new Event('visibilitychange'));
    window.dispatchEvent(new Event('online'));
    expect(controleer).toHaveBeenCalledTimes(2);
    stop();
    window.dispatchEvent(new Event('online'));
    expect(controleer).toHaveBeenCalledTimes(2);
  });
});
