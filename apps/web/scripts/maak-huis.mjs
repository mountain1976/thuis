// Haalt de vaste tekening van het huis (zonder stromen en labels) uit
// docs/design/schermen/Energie.dc.html en schrijft die naar src/onderdelen/huisTekening.ts.
// De stromen en labels tekent HuisIllustratie.tsx zelf, op basis van de live waarden.
//
//   npm run huis -w @thuis/web
import { readFileSync, writeFileSync } from 'node:fs';

const bron = readFileSync(new URL('../../../docs/design/schermen/Energie.dc.html', import.meta.url), 'utf8');
const start = bron.indexOf('<svg viewBox="-340');
const openEinde = bron.indexOf('>', start) + 1;
// De eerste stroom (zon, gloed) begint de dynamische laag.
const einde = bron.indexOf('<path d="M-5.7 -23.8', openEinde);
if (start < 0 || einde < 0) throw new Error('Huisillustratie niet gevonden in Energie.dc.html');

const tekening = bron
  .slice(openEinde, einde)
  .replace(/\s+\n/g, '\n')
  .trim()
  // Unieke id's per illustratie: __ID__ wordt bij het tekenen vervangen.
  .replace(/id="([\w-]+)"/g, 'id="__ID__$1"')
  .replace(/url\(#([\w-]+)\)/g, 'url(#__ID__$1)');

writeFileSync(
  new URL('../src/onderdelen/huisTekening.ts', import.meta.url),
  `// Gegenereerd door scripts/maak-huis.mjs uit docs/design/schermen/Energie.dc.html. Niet met de hand wijzigen.\n` +
    `export const HUIS_TEKENING = ${JSON.stringify(tekening)};\n`,
);
console.log(`Huistekening: ${tekening.length} tekens`);
