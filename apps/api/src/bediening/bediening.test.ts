import { describe, expect, it } from 'vitest';
import Fastify from 'fastify';
import { leesHuisConfig } from '../huis.js';
import type { HaLezer, HaRegisters, HaState } from '../ha/client.js';
import { openOpslag } from '../opslag.js';
import { Auditlog } from './audit.js';
import { Bediening } from './bediening.js';
import type { Schakelaar } from './schakelclient.js';
import { cvServiceVoor, groepServicesVoor, serviceVoor, TOEGESTANE_SERVICES, type GroepAanroep, type ServiceAanroep } from './whitelist.js';
import { auditRoutes, bedieningRoutes } from '../routes/bediening.js';

const CONFIG = leesHuisConfig(
  JSON.stringify({
    verdiepingen: { beneden: ['woonkamer'], boven: [], zolder: [] },
    bediening: { apparaten: { 'switch.tv': { bedienbaar: true }, 'light.kast': { bedienbaar: false } } },
  }),
);

const REG: HaRegisters = {
  gebieden: [{ area_id: 'woonkamer', name: 'Woonkamer' }],
  apparaten: [],
  entiteiten: ['light.bank', 'light.kast', 'switch.tv', 'switch.pomp', 'scene.avond', 'light.weg'].map((entity_id) => ({
    entity_id,
    area_id: 'woonkamer',
  })),
};

/** Nep-HA: houdt states bij; schakel() past ze aan (tenzij de lamp "dood" is). */
function nepHa(dood: string[] = []) {
  const states = new Map<string, HaState>(
    [
      { entity_id: 'light.bank', state: 'on', attributes: { brightness: 255, supported_color_modes: ['color_temp'], min_color_temp_kelvin: 2200, max_color_temp_kelvin: 6500, color_temp_kelvin: 3000 } },
      { entity_id: 'light.kast', state: 'on', attributes: {} },
      { entity_id: 'switch.tv', state: 'on', attributes: { device_class: 'outlet' } },
      { entity_id: 'switch.pomp', state: 'on', attributes: {} },
      { entity_id: 'scene.avond', state: 'unknown', attributes: {} },
      { entity_id: 'light.weg', state: 'unavailable', attributes: {} },
    ].map((s) => [s.entity_id, s as HaState]),
  );
  const aanroepen: ServiceAanroep[] = [];
  const groepen: GroepAanroep[] = [];
  const lezer = { states: async () => [...states.values()], registers: async () => REG } as unknown as HaLezer;
  const schakelaar: Schakelaar = {
    async schakel(a) {
      aanroepen.push(a);
      if (dood.includes(a.entityId)) return;
      const s = states.get(a.entityId)!;
      if (a.service.endsWith('turn_off')) s.state = 'off';
      if (a.service.endsWith('turn_on') && !a.entityId.startsWith('scene.')) {
        s.state = 'on';
        if (a.data.brightness_pct) s.attributes.brightness = Math.round((a.data.brightness_pct / 100) * 255);
        if (a.data.color_temp_kelvin) s.attributes.color_temp_kelvin = a.data.color_temp_kelvin;
      }
    },
    async schakelGroep(g) {
      groepen.push(g);
      for (const id of g.entityIds) {
        if (dood.includes(id)) continue;
        states.get(id)!.state = g.service.endsWith('turn_off') ? 'off' : 'on';
      }
    },
  };
  return { lezer, schakelaar, aanroepen, groepen, states };
}

function maak(opties: { dood?: string[]; uit?: boolean; maxPerMinuut?: number } = {}) {
  const ha = nepHa(opties.dood);
  const audit = new Auditlog(openOpslag(':memory:'));
  const bediening = new Bediening({
    lezer: ha.lezer,
    schakelaar: ha.schakelaar,
    audit,
    huis: CONFIG,
    uit: opties.uit ?? false,
    maxPerMinuut: opties.maxPerMinuut,
    slaap: async () => {},
    stapMs: 1,
    wachtMs: 3,
  });
  return { ...ha, audit, bediening };
}

describe('whitelist', () => {
  it('kent alleen de vijf toegestane services (geen scènes)', () => {
    expect([...TOEGESTANE_SERVICES]).toEqual([
      'light.turn_on',
      'light.turn_off',
      'switch.turn_on',
      'switch.turn_off',
      'climate.set_temperature',
    ]);
  });

  it('vertaalt acties naar services en weigert de rest', () => {
    expect(serviceVoor('light.bank', 'aan')).toEqual({ service: 'light.turn_on', entityId: 'light.bank', data: {} });
    expect(serviceVoor('light.bank', 'uit')).toEqual({ service: 'light.turn_off', entityId: 'light.bank', data: {} });
    expect(serviceVoor('switch.tv', 'aan')).toMatchObject({ service: 'switch.turn_on' });
    expect(serviceVoor('switch.tv', 'uit')).toMatchObject({ service: 'switch.turn_off' });
    expect(serviceVoor('scene.avond', 'aan')).toHaveProperty('fout');
    expect(serviceVoor('lock.voordeur', 'uit')).toHaveProperty('fout');
    expect(serviceVoor('climate.atag', 'aan')).toHaveProperty('fout');
    // Oude acties (helderheid, kleurtemperatuur, scène activeren) bestaan niet meer.
    for (const oud of ['helderheid', 'kleurtemperatuur', 'activeer']) {
      expect(serviceVoor('light.bank', oud as never)).toHaveProperty('fout');
    }
  });
});

describe('Bediening', () => {
  it('schakelt een lamp, leest de echte stand terug en schrijft het auditlog', async () => {
    const { bediening, audit } = maak();
    const u = await bediening.voer('arjan@example.com', { apparaat: 'light.bank', actie: 'uit' });
    expect(u.gelukt).toBe(true);
    expect(u.apparaten[0]).toMatchObject({ id: 'light.bank', stand: 'uit' });
    expect(audit.lijst()[0]).toMatchObject({ wie: 'arjan@example.com', apparaat: 'light.bank', actie: 'uit', oud: 'aan 100%', nieuw: 'uit', gelukt: true });
  });

  it('meldt "reageert niet" als HA de stand niet verandert', async () => {
    const { bediening, audit } = maak({ dood: ['light.bank'] });
    const u = await bediening.voer('a', { apparaat: 'light.bank', actie: 'uit' });
    expect(u.gelukt).toBe(false);
    expect(u.melding).toMatch(/^Lamp .* reageert niet/);
    expect(u.apparaten[0]!.stand).toBe('aan');
    expect(audit.lijst()[0]).toMatchObject({ gelukt: false, oud: 'aan 100%', nieuw: 'aan 100%' });
  });

  it('bedient alleen wat op bedienbaar staat (ook niet via de API om te zeilen)', async () => {
    const { bediening, aanroepen } = maak();
    await expect(bediening.voer('a', { apparaat: 'switch.pomp', actie: 'uit' })).rejects.toMatchObject({ status: 403 });
    await expect(bediening.voer('a', { apparaat: 'light.kast', actie: 'uit' })).rejects.toMatchObject({ status: 403 });
    await expect(bediening.voer('a', { apparaat: 'lock.voordeur', actie: 'uit' })).rejects.toMatchObject({ status: 404 });
    await expect(bediening.voer('a', { apparaat: 'light.weg', actie: 'aan' })).rejects.toMatchObject({ status: 409 });
    expect(aanroepen).toEqual([]);
    expect((await bediening.voer('a', { apparaat: 'switch.tv', actie: 'uit' })).gelukt).toBe(true);
  });

  it('"alles uit" vraagt bevestiging en schakelt alleen bedienbare apparaten', async () => {
    const { bediening, aanroepen, states } = maak();
    await expect(bediening.ruimteUit('a', { gebied: 'woonkamer', bevestigd: false })).rejects.toMatchObject({ status: 400 });
    const u = await bediening.ruimteUit('a', { gebied: 'woonkamer', bevestigd: true });
    expect(u.gelukt).toBe(true);
    expect(aanroepen.map((a) => a.entityId).sort()).toEqual(['light.bank', 'switch.tv']);
    expect(states.get('switch.pomp')!.state).toBe('on');
    expect(states.get('light.kast')!.state).toBe('on');
  });

  it('noodstop BEDIENEN_UIT blokkeert alles', async () => {
    const { bediening, aanroepen } = maak({ uit: true });
    await expect(bediening.voer('a', { apparaat: 'light.bank', actie: 'uit' })).rejects.toMatchObject({ status: 503 });
    await expect(bediening.ruimteUit('a', { gebied: 'woonkamer', bevestigd: true })).rejects.toMatchObject({ status: 503 });
    expect(aanroepen).toEqual([]);
  });

  it('heeft een rate limit per gebruiker', async () => {
    const { bediening } = maak({ maxPerMinuut: 2 });
    await bediening.voer('a', { apparaat: 'light.bank', actie: 'uit' });
    await bediening.voer('a', { apparaat: 'light.bank', actie: 'aan' });
    await expect(bediening.voer('a', { apparaat: 'light.bank', actie: 'uit' })).rejects.toMatchObject({ status: 429 });
    expect((await bediening.voer('b', { apparaat: 'light.bank', actie: 'uit' })).gelukt).toBe(true);
  });
});

describe('snelknop per verdieping', () => {
  it('groepeert per domein tot één aanroep en weigert wat niet op de whitelist staat', () => {
    expect(groepServicesVoor(['light.a', 'light.b', 'switch.c'], 'uit')).toEqual([
      { service: 'light.turn_off', entityIds: ['light.a', 'light.b'] },
      { service: 'switch.turn_off', entityIds: ['switch.c'] },
    ]);
    expect(groepServicesVoor(['light.a', 'lock.voordeur'], 'aan')).toHaveProperty('fout');
    expect(groepServicesVoor(['scene.avond'], 'aan')).toHaveProperty('fout');
  });

  it('"alles uit": alleen bedienbare apparaten, niet-beschikbare overgeslagen, gebundeld, met auditlog', async () => {
    const { bediening, groepen, aanroepen, states, audit } = maak();
    const u = await bediening.verdieping('arjan@example.com', { verdieping: 'beneden', actie: 'uit' });
    expect(u).toMatchObject({ gelukt: true, melding: null });
    expect(groepen).toEqual([
      { service: 'light.turn_off', entityIds: ['light.bank'] },
      { service: 'switch.turn_off', entityIds: ['switch.tv'] },
    ]);
    expect(aanroepen).toEqual([]);
    // Niet opt-in: blijven aan. Niet beschikbaar: niet aangeraakt.
    expect(states.get('light.kast')!.state).toBe('on');
    expect(states.get('switch.pomp')!.state).toBe('on');
    expect(states.get('light.weg')!.state).toBe('unavailable');
    expect(u.apparaten.map((a) => [a.id, a.stand])).toEqual(
      expect.arrayContaining([
        ['light.bank', 'uit'],
        ['switch.tv', 'uit'],
      ]),
    );
    expect(audit.lijst().map((r) => [r.wie, r.apparaat, r.actie, r.gelukt])).toEqual(
      expect.arrayContaining([
        ['arjan@example.com', 'light.bank', 'verdieping Beneden: alles uit', true],
        ['arjan@example.com', 'switch.tv', 'verdieping Beneden: alles uit', true],
      ]),
    );
  });

  it('"alles aan" schakelt alleen wat uit staat; staat alles al goed dan geen aanroep', async () => {
    const { bediening, groepen, states } = maak();
    states.get('light.bank')!.state = 'off';
    await bediening.verdieping('a', { verdieping: 'beneden', actie: 'aan' });
    expect(groepen).toEqual([{ service: 'light.turn_on', entityIds: ['light.bank'] }]);
    const u = await bediening.verdieping('a', { verdieping: 'beneden', actie: 'aan' });
    expect(u.gelukt).toBe(true);
    expect(groepen).toHaveLength(1);
  });

  it('meldt welke lamp niet reageert en geeft de echte stand terug', async () => {
    const { bediening, audit } = maak({ dood: ['light.bank'] });
    const u = await bediening.verdieping('a', { verdieping: 'beneden', actie: 'uit' });
    expect(u.gelukt).toBe(false);
    expect(u.melding).toMatch(/^Reageert niet: .*bank/i);
    expect(u.apparaten.find((a) => a.id === 'light.bank')!.stand).toBe('aan');
    expect(audit.lijst().find((r) => r.apparaat === 'light.bank')).toMatchObject({ gelukt: false });
  });

  it('verdieping zonder bedienbare apparaten: 404; noodstop en rate limit gelden', async () => {
    await expect(maak().bediening.verdieping('a', { verdieping: 'boven', actie: 'uit' })).rejects.toMatchObject({ status: 404 });
    const stop = maak({ uit: true });
    await expect(stop.bediening.verdieping('a', { verdieping: 'beneden', actie: 'uit' })).rejects.toMatchObject({ status: 503 });
    expect(stop.groepen).toEqual([]);
    const druk = maak({ maxPerMinuut: 1 });
    await druk.bediening.verdieping('a', { verdieping: 'beneden', actie: 'uit' });
    await expect(druk.bediening.verdieping('a', { verdieping: 'beneden', actie: 'aan' })).rejects.toMatchObject({ status: 429 });
  });
});

describe('routes', () => {
  async function app(rol: 'beheerder' | 'gast') {
    const m = maak();
    const a = Fastify();
    a.decorateRequest('rol', null);
    a.decorateRequest('accessUser', null);
    a.addHook('onRequest', async (r) => {
      r.rol = rol;
    });
    await a.register(bedieningRoutes, { bediening: m.bediening });
    await a.register(auditRoutes, { lijst: () => m.audit.lijst() });
    return { a, ...m };
  }

  it('gast krijgt 403 op bedienen en het auditlog, en er wordt niets geschakeld', async () => {
    const { a, aanroepen } = await app('gast');
    const r1 = await a.inject({ method: 'POST', url: '/bediening', payload: { apparaat: 'light.bank', actie: 'uit' } });
    const r2 = await a.inject({ method: 'POST', url: '/bediening/ruimte-uit', payload: { gebied: 'woonkamer', bevestigd: true } });
    const r3 = await a.inject({ method: 'GET', url: '/auditlog' });
    const r4 = await a.inject({ method: 'POST', url: '/bediening/verdieping', payload: { verdieping: 'beneden', actie: 'uit' } });
    expect([r1.statusCode, r2.statusCode, r3.statusCode, r4.statusCode]).toEqual([403, 403, 403, 403]);
    expect(aanroepen).toEqual([]);
    await a.close();
  });

  it('beheerder stuurt alleen apparaat en actie; een vrije service wordt genegeerd', async () => {
    const { a, aanroepen } = await app('beheerder');
    const r = await a.inject({ method: 'POST', url: '/bediening', payload: { apparaat: 'light.bank', actie: 'uit', service: 'lock.unlock' } });
    expect(r.statusCode).toBe(200);
    expect(aanroepen).toEqual([{ service: 'light.turn_off', entityId: 'light.bank', data: {} }]);
    expect((await a.inject({ method: 'POST', url: '/bediening', payload: { apparaat: 'light.bank', actie: 'ontgrendel' } })).statusCode).toBe(400);
    // Helderheid, kleurtemperatuur en scènes kan de app niet meer: alleen aan/uit.
    for (const actie of ['helderheid', 'kleurtemperatuur', 'activeer']) {
      expect((await a.inject({ method: 'POST', url: '/bediening', payload: { apparaat: 'light.bank', actie, waarde: 40 } })).statusCode).toBe(400);
    }
    expect((await a.inject({ method: 'GET', url: '/auditlog' })).json()).toHaveLength(1);
    await a.close();
  });

  it('snelknop: alleen { verdieping, actie }; apparaten uit de browser worden genegeerd', async () => {
    const { a, groepen } = await app('beheerder');
    const r = await a.inject({
      method: 'POST',
      url: '/bediening/verdieping',
      payload: { verdieping: 'beneden', actie: 'uit', apparaten: ['switch.pomp', 'lock.voordeur'] },
    });
    expect(r.statusCode).toBe(200);
    expect(groepen.flatMap((g) => g.entityIds).sort()).toEqual(['light.bank', 'switch.tv']);
    for (const payload of [{ verdieping: 'kelder', actie: 'uit' }, { verdieping: 'beneden', actie: 'dimmen' }, {}]) {
      expect((await a.inject({ method: 'POST', url: '/bediening/verdieping', payload })).statusCode).toBe(400);
    }
    await a.close();
  });
});

describe('cv instellen (Atag ONE)', () => {
  const ATAG = 'climate.woonkamer_atag_thermostat_atag';

  it('alleen climate.set_temperature, alleen de Atag, 12–23 °C in stappen van 0,5', () => {
    expect(cvServiceVoor(ATAG, ATAG, 20.5)).toEqual({ service: 'climate.set_temperature', entityId: ATAG, data: { temperature: 20.5 } });
    expect(cvServiceVoor('climate.airco', ATAG, 20)).toHaveProperty('fout');
    expect(cvServiceVoor(ATAG, undefined, 20)).toHaveProperty('fout');
    expect(cvServiceVoor(ATAG, ATAG, 11.5)).toHaveProperty('fout');
    expect(cvServiceVoor(ATAG, ATAG, 23.5)).toHaveProperty('fout');
    expect(cvServiceVoor(ATAG, ATAG, 20.3)).toHaveProperty('fout');
    expect(cvServiceVoor(ATAG, ATAG, '21')).toHaveProperty('fout');
    expect(cvServiceVoor(ATAG, ATAG, 12)).not.toHaveProperty('fout');
    expect(cvServiceVoor(ATAG, ATAG, 23)).not.toHaveProperty('fout');
    // Via het gewone bedienen kan een climate-entiteit nooit.
    expect(serviceVoor(ATAG, 'aan')).toHaveProperty('fout');
  });

  function maakCv(opties: { dood?: boolean; uit?: boolean; atag?: string } = {}) {
    let setpoint = 20;
    let beschikbaar = true;
    const aanroepen: ServiceAanroep[] = [];
    const lezer = {
      states: async () => [{ entity_id: ATAG, state: beschikbaar ? 'heat' : 'unavailable', attributes: { temperature: setpoint } }],
      registers: async () => REG,
    } as unknown as HaLezer;
    const audit = new Auditlog(openOpslag(':memory:'));
    const bediening = new Bediening({
      lezer,
      schakelaar: {
        async schakel(a) {
          aanroepen.push(a);
          if (!opties.dood) setpoint = a.data.temperature!;
        },
        async schakelGroep() {
          throw new Error('niet gebruikt');
        },
      },
      audit,
      huis: CONFIG,
      uit: opties.uit ?? false,
      cvEntiteit: async () => ('atag' in opties ? opties.atag : ATAG),
      slaap: async () => {},
      stapMs: 1,
      cvWachtMs: 3,
    });
    return { bediening, aanroepen, audit, zetWeg: () => (beschikbaar = false) };
  }

  it('zet het setpoint na bevestiging, leest het terug en logt oud en nieuw', async () => {
    const { bediening, aanroepen, audit } = maakCv();
    await expect(bediening.cvInstellen('a', { doelC: 21, bevestigd: false })).rejects.toMatchObject({ status: 400 });
    expect(aanroepen).toEqual([]);
    const u = await bediening.cvInstellen('arjan@example.com', { doelC: 20.5, bevestigd: true });
    expect(u).toEqual({ gelukt: true, doelC: 20.5, vorigeDoelC: 20, melding: null });
    expect(audit.lijst()[0]).toMatchObject({ wie: 'arjan@example.com', apparaat: ATAG, actie: 'setpoint 20.5', oud: '20,0 °C', nieuw: '20,5 °C', gelukt: true });
    // Terug naar de vorige waarde is gewoon weer instellen.
    expect((await bediening.cvInstellen('arjan@example.com', { doelC: u.vorigeDoelC!, bevestigd: true })).doelC).toBe(20);
  });

  it('weigert buiten de grenzen, zonder Atag, bij de noodstop en als de thermostaat weg is', async () => {
    await expect(maakCv().bediening.cvInstellen('a', { doelC: 25, bevestigd: true })).rejects.toMatchObject({ status: 400 });
    await expect(maakCv({ atag: undefined }).bediening.cvInstellen('a', { doelC: 20, bevestigd: true })).rejects.toMatchObject({ status: 404 });
    await expect(maakCv({ uit: true }).bediening.cvInstellen('a', { doelC: 20, bevestigd: true })).rejects.toMatchObject({ status: 503 });
    const weg = maakCv();
    weg.zetWeg();
    await expect(weg.bediening.cvInstellen('a', { doelC: 20, bevestigd: true })).rejects.toMatchObject({ status: 409 });
  });

  it('meldt "Atag ONE reageert niet" als het setpoint niet verandert', async () => {
    const { bediening, audit } = maakCv({ dood: true });
    const u = await bediening.cvInstellen('a', { doelC: 21, bevestigd: true });
    expect(u).toMatchObject({ gelukt: false, doelC: 20, vorigeDoelC: 20, melding: 'Atag ONE reageert niet' });
    expect(audit.lijst()[0]).toMatchObject({ gelukt: false, oud: '20,0 °C', nieuw: '20,0 °C' });
  });

  it('gast krijgt 403 op cv instellen', async () => {
    const { bediening, aanroepen } = maakCv();
    const a = Fastify();
    a.decorateRequest('rol', null);
    a.decorateRequest('accessUser', null);
    a.addHook('onRequest', async (r) => {
      r.rol = 'gast';
    });
    await a.register(bedieningRoutes, { bediening });
    const r = await a.inject({ method: 'POST', url: '/bediening/cv', payload: { doelC: 21, bevestigd: true } });
    expect(r.statusCode).toBe(403);
    expect(aanroepen).toEqual([]);
    await a.close();
  });
});
