// Haalt de vaste tekening van het huis (zonder stromen en labels) uit
// docs/design/schermen/Energie.dc.html en schrijft die naar src/onderdelen/huisTekening.ts.
// De stromen en labels tekent HuisIllustratie.tsx zelf, op basis van de live waarden.
//
// Ramen en airco-balken worden hier "schakelbaar" gemaakt (alleen weergave):
// - elk raam krijgt een warm lichtvlak erover (class raam-licht raam-<verdieping>), dat via
//   een class op de <svg> zichtbaar wordt als er op die verdieping een lamp brandt;
// - de airco-balken (boven het raam beneden en boven het slaapkamerraam) krijgen
//   class airco-balk airco-<kamer> en zijn standaard verborgen.
//
//   npm run huis -w @thuis/web
import { readFileSync, writeFileSync } from 'node:fs';

const bron = readFileSync(new URL('../../../docs/design/schermen/Energie.dc.html', import.meta.url), 'utf8');
const start = bron.indexOf('<svg viewBox="-340');
const openEinde = bron.indexOf('>', start) + 1;
// De eerste stroom (zon, gloed) begint de dynamische laag.
const einde = bron.indexOf('<path d="M-5.7 -23.8', openEinde);
if (start < 0 || einde < 0) throw new Error('Huisillustratie niet gevonden in Energie.dc.html');

let tekening = bron
  .slice(openEinde, einde)
  .replace(/\s+\n/g, '\n')
  .trim()
  // Unieke id's per illustratie: __ID__ wordt bij het tekenen vervangen.
  .replace(/id="([\w-]+)"/g, 'id="__ID__$1"')
  .replace(/url\(#([\w-]+)\)/g, 'url(#__ID__$1)');

/** Ramen per verdieping (punten uit het ontwerp). */
const RAMEN = {
  beneden: [
    '76.2,140.8 13.3,177.1 13.3,138.6 76.2,102.3', // groot raam voorgevel (woonkamer)
    '146.7,100.1 116.2,117.7 116.2,79.2 146.7,61.6', // raam rechts
    '-125.7,125.4 -120.0,128.7 -120.0,108.9 -125.7,105.6', // glas in de deur onder de carport
  ],
  boven: [
    '62.9,89.1 24.8,111.1 24.8,84.7 62.9,62.7', // slaapkamerraam boven het grote raam
    '149.9,38.2 130.1,49.6 130.1,25.6 149.9,14.2', // raam rechts boven
    '-135.3,64.9 -121.9,72.6 -121.9,37.4 -135.3,29.7', // zijgevel, onderste ruit
  ],
  zolder: [
    '166.7,-21.0 113.4,9.8 140.0,-54.4', // driehoek in de kopgevel
    '-135.3,12.1 -121.9,19.8 -121.9,-17.6 -135.3,-25.3', // zijgevel, ruit in de puntgevel
  ],
};

function vervang(oud, nieuw) {
  const i = tekening.indexOf(oud);
  if (i < 0 || tekening.indexOf(oud, i + 1) >= 0) throw new Error(`Niet precies één keer gevonden: ${oud.slice(0, 80)}`);
  tekening = tekening.replace(oud, nieuw);
}

function polygoon(punten) {
  const re = new RegExp(`<polygon points="${punten.replaceAll('.', String.raw`\.`)}"[^>]*></polygon>`);
  const m = tekening.match(re);
  if (!m) throw new Error(`Raam niet gevonden: ${punten}`);
  return m[0];
}

// Het grote raam is in het ontwerp altijd verlicht: eerst "uit" (glas), gloedrand en
// lichtschijnsel op de grond alleen als het licht aan is.
vervang(
  '<polygon points="76.2,140.8 13.3,177.1 13.3,138.6 76.2,102.3" fill="url(#__ID__warm)"',
  '<polygon points="76.2,140.8 13.3,177.1 13.3,138.6 76.2,102.3" fill="url(#__ID__glass)"',
);
vervang(
  '<polygon points="76.2,140.8 13.3,177.1 13.3,138.6 76.2,102.3" fill="none" stroke-linejoin="round" stroke="#FFC46B"',
  '<polygon class="raam-licht raam-beneden" points="76.2,140.8 13.3,177.1 13.3,138.6 76.2,102.3" fill="none" stroke-linejoin="round" stroke="#FFC46B"',
);
vervang(
  '<polygon points="72.4,156.2 19.1,187.0 51.4,225.5 133.4,178.2" fill="#FFC46B"',
  '<polygon class="raam-licht raam-beneden raam-schijnsel" points="72.4,156.2 19.1,187.0 51.4,225.5 133.4,178.2" fill="#FFC46B"',
);

// Zolderdriehoek: uit = donker glas, zoals de andere ramen.
vervang(
  '<polygon points="166.7,-21.0 113.4,9.8 140.0,-54.4" fill="url(#__ID__wallF)"',
  '<polygon points="166.7,-21.0 113.4,9.8 140.0,-54.4" fill="url(#__ID__glass)"',
);

for (const [verdieping, ramen] of Object.entries(RAMEN)) {
  for (const punten of ramen) {
    const el = polygoon(punten);
    vervang(
      el,
      `${el}\n<polygon class="raam-licht raam-${verdieping}" points="${punten}" fill="url(#__ID__warm)" stroke-linejoin="round"></polygon>`,
    );
  }
}

// Airco-balken: kleur en zichtbaarheid via CSS (verwarmen oranje, koelen blauw, anders geen balk).
vervang(
  '<polygon points="64.8,103.0 24.8,126.1 24.8,122.1 64.8,99.0" fill="#F08A5D"',
  '<polygon class="airco-balk airco-woonkamer" points="64.8,103.0 24.8,126.1 24.8,122.1 64.8,99.0"',
);
vervang(
  '<polygon points="57.2,61.2 30.5,76.6 30.5,73.5 57.2,58.1" fill="#6F8279"',
  '<polygon class="airco-balk airco-slaapkamer" points="57.2,61.2 30.5,76.6 30.5,73.5 57.2,58.1" filter="url(#__ID__glow)"',
);

writeFileSync(
  new URL('../src/onderdelen/huisTekening.ts', import.meta.url),
  `// Gegenereerd door scripts/maak-huis.mjs uit docs/design/schermen/Energie.dc.html. Niet met de hand wijzigen.\n` +
    `export const HUIS_TEKENING = ${JSON.stringify(tekening)};\n`,
);
console.log(`Huistekening: ${tekening.length} tekens`);
