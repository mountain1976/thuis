# Ontwerp thuis-app

Dit is de ontwerpbasis voor de app op `thuis.agentic-sdw.com`. Het ontwerp in deze map is leidend voor uiterlijk, schermindeling en gedrag. De interface is Nederlandstalig.

## Wat staat waar

| Bestand | Inhoud |
| --- | --- |
| `schermen/Main.dc.html` | Website · Overzicht (zijbalk met klok, weer en kamertemperaturen; stroom nu; vandaag; klimaat; zon per uur; panelen; logboek) |
| `schermen/Energie.dc.html` | Website · Energie (huisillustratie met energiestromen, stroomprijs, per uur, per maand, per paneel) |
| `schermen/App-Overzicht.dc.html` | Telefoon · Overzicht |
| `schermen/App-Energie.dc.html` | Telefoon · Energie (compacte huisillustratie) |
| `schermen/App-Woonkamer.dc.html` | Telefoon · Airco woonkamer met zonnesturing en overrulen |
| `schermen/App-Beheer.dc.html` | Telefoon · Beheer (gebruikers, beveiliging, back-up, koppelingen) |
| `schermen/App-Gast.dc.html` | Telefoon · Gastweergave (alleen kijken) |
| `schermen/canvas.json` | Plaatsing van de schermen op het ontwerpcanvas (niet nodig voor de bouw) |

De `.dc.html`-bestanden komen uit een ontwerptool. Gebruik ze als **referentie**: neem HTML-structuur, CSS (kleuren, maten, typografie) en de SVG van de huisillustratie over in React-componenten. Attributen als `sc-for` en `data-props` zijn van de ontwerptool en horen niet in de app. Alle getallen in de schermen zijn voorbeeldwaarden voor een zonnige middag in april.

Het volledige design doc (twee tabbladen: ontwerp en programma-opzet) staat in Claude. Exporteer die als Markdown naar `docs/design/design-doc.md` en `docs/design/programma-opzet.md`. De kern staat hieronder.

## Ontwerpregels

- **Kleur heeft betekenis:** amber is zon, oranje is verwarmen, blauw is koelen, groen is teruglevering of in orde.
- **Uitleg bij automatisch gedrag:** elke automatische actie toont waarom, bijvoorbeeld "overschot 1.240 W > 800 W".
- **Overrulen gaat voor:** wie zelf bedient, gaat voor, en de app toont tot wanneer.
- **Telefoon:** knoppen minimaal 44 px; de website werkt ook op telefoonbreedte.
- **Beweging:** de energiestromen in de huisillustratie zijn geanimeerd; respecteer `prefers-reduced-motion`.
- **Huisillustratie:** isometrisch, 8 panelen op het schuine dak (rijen van 5, 1 en 2) en 2 op de platte carport aan de zijkant; netaansluiting als kabel in de grond, geen mast.
- **Huisillustratie: ramen en airco-balken** (alleen weergave, uit Home Assistant; de app schakelt geen lampen of airco's):
  - **Ramen:** een raam licht warm op als er op die verdieping minstens één lamp aan is, anders donker glas.
    - Beneden: de ramen beneden (groot raam voorgevel, raam rechts, glas in de deur), bij een lamp aan in een gebied van de benedenverdieping (woonkamer, keuken enz.).
    - Boven: de ramen boven (slaapkamerraam, raam rechts boven en de onderste ruit van het hoge smalle raam in de linker zijgevel, boven de carport), bij een lamp aan in de slaapkamer of de hal.
    - Zolder: de bovenste ruit van het hoge smalle raam in de linker zijgevel, bij een lamp aan in het gebied zolder.
    - De driehoek rechtsboven in de kopgevel is **gevel, geen raam**: die licht nooit op en houdt altijd de gevelkleur.
    - Lampen horen bij een verdieping via hun **HA-gebied** (van de lamp, anders van het apparaat). Welke gebieden bij welke verdieping horen staat in `apps/api/huis.json` (of het bestand in `HUIS_CONFIG`); een gebied toevoegen kan zonder codewijziging. `/api/koppeling` toont welke lampen per verdieping gevonden zijn en welke nergens bij horen.
  - **Airco-balken:** de balk boven het raam beneden is de airco woonkamer, de balk boven het slaapkamerraam de airco slaapkamer. Oranje = verwarmen, blauw = koelen, uit of geen airco = geen balk. Bepaald uit `hvac_action` (heating/cooling) van de climate-entiteit, met `hvac_mode` (heat/cool) als terugval. De climate-entiteit per kamer staat in `huis.json` (`aircos`); zolang daar `null` staat (de Daikins zijn er nog niet), is er geen balk.
  - **Beweging:** ramen lichten zacht op; bij `prefers-reduced-motion` zonder overgang.
  - **Gasten zien geen brandende ramen en geen lampen:** verlichting verraadt of er iemand thuis is.
- **Verlichting (scherm, alleen beheerders):** er is geen ontwerp voor dit scherm; het volgt de kaartstijl van Klimaat en Beheer. Per verdieping (Beneden, Boven, Zolder, Overige ruimtes) een kaart per HA-gebied met lampen, slimme stekkers, schakelaars, overige apparaten (ventilator, rolluik); geen scènes. Per apparaat de stand (Aan, Uit), de helderheid van lampen (alleen weergave) en het stroomverbruik van stekkers (als er een vermogenssensor op hetzelfde apparaat zit). Aan/uit is neutraal (donker/grijs): amber blijft voor de zon. Instellingen van apparaten (entity_category), verborgen en uitgeschakelde entiteiten tellen niet mee. Een stekker is een `switch` met device_class `outlet` of "stekker/plug" in de naam. Niet beschikbaar (bijv. Leeslamp zonder stroom): uitgegrijsd, zonder schakelaar. Hue-ruimtes en -zones (`is_hue_group`) en HA-lichtgroepen staan er niet bij: dat zijn geen losse lampen.
- **Verlichting op de telefoon:** staat als vijfde tab in de tabbalk (Overzicht, Energie, Klimaat, Verlichting, Beheer). Dat wijkt af van App-Overzicht.dc.html (vier tabs), maar zonder tab is lampen bedienen op de telefoon onbereikbaar: de zijbalk is daar verborgen.

## Huidige installatie (6 december 2026)

| Onderdeel | Adres | Opmerking |
| --- | --- | --- |
| Proxmox VE 9 (GMKtec NucBox G10) | `192.168.1.210:8006` | Host in de meterkast, bedraad |
| Home Assistant OS (VM 100) | `http://192.168.1.211` | Luistert op de standaard webpoort, niet op 8123 |
| Container `thuis-app` (CT 101, Debian 13 + Docker) | `192.168.1.212` | Hier draaien cloudflared en straks de app |
| Router | `192.168.1.1` | DHCP-pool `.2` tot `.200` |
| Publiek adres | `https://thuis.agentic-sdw.com` | Cloudflare Tunnel `thuis` + Access (Google-login, twee beheerders) |

De tunnelroute wijst nu naar `http://192.168.1.212:8080` (tijdelijke nginx-testpagina). De app moet die poort overnemen, of de route wordt aangepast.

Gekoppeld in Home Assistant: DSMR (P1-kabel), Enphase Envoy (10 micro-omvormers, firmware 8.3), Philips Hue, Netatmo (weerstation, buitenmodule, binnenmodules woonkamer en slaapkamer). Nog niet: Atag ONE, Buienradar, Forecast.Solar, Daikin (airco's zijn nog niet gekocht).

## Architectuur

- **Home Assistant** is de apparaatlaag en bewaart de meethistorie. De HA-interface gaat niet door de tunnel.
- **Backend** (`apps/api`, Node + Fastify + TypeScript): WebSocket naar Home Assistant met een long-lived token van een gebruiker zonder beheerrechten. Modules: koppeling, energie, regelaar, meldingen (web-push), gebruikers en auditlog (SQLite).
- **Frontend** (`apps/web`, React PWA): Overzicht, Energie, Klimaat, Verlichting, Zonnesturing, Logboek, Beheer.
- **Beveiliging:** de backend valideert de header `Cf-Access-Jwt-Assertion` (handtekening en audience) en zoekt daarna de rol op in de eigen gebruikerstabel. Geheimen alleen in `.env` op de mini-pc en in GitHub Secrets.
- **Deploy:** pull request → GitHub Actions (lint, test, build) → merge → self-hosted runner op CT 101 haalt images op, doet een health-check en zet bij falen de vorige versie terug.

## Rollen

| Rol | Mag zien | Mag bedienen | Inloggen |
| --- | --- | --- | --- |
| Beheerder (2) | Alles | Alles, inclusief regels en gebruikersbeheer | Google met tweestapsverificatie |
| Gast | Live energie, kamertemperaturen, standen van airco en cv | Niets | Eenmalige code per e-mail, toegang verloopt |

Gasten zien geen aanwezigheid, historie, logboek of systeemstatus, en ook geen verlichting
(geen lampen, geen brandende ramen): dat verraadt of er iemand thuis is.

## Energie en tarieven (Eneco VoordeelMomenten, vast)

| Post | Bedrag |
| --- | --- |
| Standaardtarief (05:00–10:00 en 17:00–22:00) | € 0,29138 per kWh |
| Voordeeltarief (10:00–17:00 en 22:00–05:00) | € 0,23722 per kWh |
| Terugleververgoeding | € 0,15088 per kWh, vanaf 1-1-2027 € 0,07460 |
| Terugleverkosten | € 0,14088 per kWh, vanaf 1-1-2027 € 0,04505 |
| Gas | € 1,40113 per m³ |

De salderingsregeling stopt op 1 januari 2027. De tarieftellers van de slimme meter (tarief 1 en 2) vallen niet samen met de Eneco-tijdvakken: reken kosten en besparing per uur uit met de tijdvakken hierboven. Zet de tarieven in `packages/shared`.

Zonnepanelen: 10 × JA Solar 430 Wp (4,3 kWp), Enphase IQ8MC, circa 4,6–4,7 MWh per jaar.

## Zonnesturing (regelaar)

Zolang er geen airco's zijn, draait de regelaar in **schaduwmodus**: hij rekent mee en logt wat hij zou doen, zonder iets te bedienen. Alle getallen zijn instelbaar in de app.

| Ruimte | Prioriteit | Verwarmen | Koelen |
| --- | --- | --- | --- |
| Woonkamer | 1 | tot minimaal 20 °C | tot 23 °C |
| Slaapkamer | 2, alleen bij restcapaciteit | tot 19 °C | tot 22 °C |

1. **Seizoen:** verwarmen onder 15 °C buiten, koelen boven 20 °C, daartussen niets.
2. **Starten woonkamer:** teruglevering 10 minuten gemiddeld boven 800 W en de kamer is niet op doeltemperatuur.
3. **Starten slaapkamer:** woonkamer draait of is op temperatuur, en de teruglevering blijft 10 minuten boven 700 W.
4. **Stoppen:** 10 minuten gemiddeld meer dan 300 W afname van het net. Slaapkamer eerst, na nog eens 10 minuten de woonkamer. Ook stoppen als het doel is bereikt.
5. **Bescherming:** minimaal 30 minuten aan en 15 minuten uit.
6. **Overrulen:** handmatige bediening gaat voor, 1, 2 of 4 uur of tot morgen.
7. **Cv:** verwarmt de airco de woonkamer op zon, dan gaat het doel van de Atag ONE tijdelijk 1 °C omlaag.
8. **Onecta-fase:** maximaal één opdracht per 10 minuten per unit en status eens per 15 minuten (limiet 200 verzoeken per dag). Vervalt met Faikin (lokaal via MQTT).
9. **Tariefvakken:** bij overschot vóór 17:00 mag de woonkamer 1 °C verder dan het doel. Apparaten die kunnen wachten krijgen het advies om na 22:00 te draaien.
10. **Vangnet in Home Assistant:** hoort HA 15 minuten niets van de backend, dan zet het de op zon gestarte apparaten uit.

## Bedienen (lampen, stekkers: alleen aan/uit)

- **Alleen beheerders.** Gasten krijgen 403 op `POST /api/bediening`, `POST /api/bediening/ruimte` en `GET /api/auditlog` (controle in de API).
- **De browser stuurt alleen (apparaat, actie).** Acties: aan en uit; verder niets (geen helderheid, kleurtemperatuur of scènes). De API kiest de service zelf.
- **Schakelaar per apparaat:** groot aanraakvlak (≥ 44 px), reageert op een tik. De schakelaar springt meteen om (optimistisch) en wacht dan op de echte stand uit HA; mislukt het, dan springt hij terug met een melding ("Lamp … reageert niet" of "Niet gelukt: Server niet bereikbaar").
- **Whitelist in code** (`apps/api/src/bediening/whitelist.ts`): `light.turn_on`, `light.turn_off`, `switch.turn_on`, `switch.turn_off` en `climate.set_temperature` (alleen de Atag). Niets anders. De leesclient (`ha/client.ts`) blijft alleen-lezen; schakelen zit in `bediening/schakelclient.ts`.
- **Opt-in per apparaat** in `apps/api/huis.json` onder `bediening`: standaard lampen ja, stekkers en schakelaars nee. Per entity-id `{"bedienbaar": true/false}`. Wat niet bedienbaar is, weigert de API (403), ook bij "alles uit".
- **Snelknoppen per ruimte:** onderaan elke ruimtekaart "Alles aan" en/of "Alles uit", zonder bevestigingsvraag. Eén tik voert direct uit, met een optimistische stand en daarna de echte stand. Mislukt het, dan gaat de stand terug met een melding in die kaart. (Eerst was er een balk per verdieping; op verzoek vervangen door knoppen per ruimte.)
  - **Knoppen:** staat er iets aan, dan "Alles uit"; staat alles uit, dan "Alles aan"; gemengd toont allebei.
  - **Wat meetelt:** alleen bedienbare apparaten; niet-beschikbare worden overgeslagen. Een ruimte zonder bedienbare apparaten krijgt geen knop.
  - **API:** de browser stuurt alleen `{ gebied, actie }`; de API kiest de apparaten zelf. Per domein (`light`, `switch`) gaat er één HA-aanroep met de lijst entity-id's. In het auditlog staat per apparaat "ruimte Woonkamer: alles uit".
- **Echte stand:** na een actie leest de API de stand opnieuw uit HA (tot ±4 s). Verandert er niets, dan meldt de app "Lamp … reageert niet".
- **Auditlog** in SQLite (`DATA_DIR`, volume `thuis-data`): wie, wanneer, welk apparaat, actie, oude en nieuwe stand, gelukt.
- **Rate limit:** 20 acties per minuut per gebruiker.
- **Noodstop:** `BEDIENEN_UIT=true` in `.env` blokkeert alle schrijfacties (503); het scherm toont dan "Bedienen staat uit".
- **Niet in het logboek van het Overzicht**, en gasten zien niets ervan. De zonnesturing (schaduwmodus) gebruikt deze bediening niet.
- Lamp aan/uit is neutraal (donker/licht), niet amber: amber is voor de zon.
- **Cv instellen (Atag ONE):** alleen beheerders, op de cv-kaart van Klimaat. Je kiest met − en + in stappen van 0,5 °C, binnen 12–23 °C, en bevestigt met "Zet op …". Na een gelukte wijziging verschijnt "Terug naar …" met de vorige waarde. De API gebruikt alleen `climate.set_temperature`, alleen voor de Atag-entiteit die hij zelf vindt, en dwingt dezelfde grenzen af. Het auditlog krijgt de oude en nieuwe waarde. Verandert het setpoint binnen ±10 s niet, dan staat er "Atag ONE reageert niet". De noodstop `BEDIENEN_UIT` geldt ook hier. Het cv-advies van de zonnesturing blijft alleen een logregel.

## Zonneverwachting (Forecast.Solar, alleen lezen)

- **Per uur** via `energy/solar_forecast` van Home Assistant: dat werkt als Forecast.Solar in het energiedashboard bij de zonnepanelen als verwachting is gekoppeld. Meerdere dakvlakken worden opgeteld.
- **Alleen een totaal** (terugval): de sensor "energy production today" / "energieproductie vandaag" van Forecast.Solar (niet die van de Envoy). Dan is er geen verwachting per uur.
- **Geen verwachting = tekst, nooit 0:** Overzicht toont bij "Verwacht vandaag" de tekst "Verwachting nog niet beschikbaar", en de grafieken tonen geen lichte staafjes.
- **Grafiek per uur** (Energie en Overzicht): met verwachting loopt die door tot het laatste uur met verwachte zon. Voorbije uren tonen de echte opwek (amber), komende uren de verwachting (lichter amber).
- **Bewaard naast de werkelijke opbrengst** in SQLite (`zon_uur`: datum, uur, verwacht, werkelijk), hooguit eens per 5 minuten. De verwachting van een uur ligt vast zodra dat uur begonnen is.
- **Zonnesturing (schaduwmodus):** bij een (virtuele) start noemt het log de verwachting voor de komende 2 uur, bijvoorbeeld "verwachting komende 2 uur 3 kWh" of "verwachting nog niet beschikbaar". Op de beslissing zelf heeft de verwachting nog geen invloed.

## Binnenlucht (Klimaat: temperatuur, CO2, luchtvochtigheid)

- **Stijl:** het CO2-scherm van Netatmo, maar in de lichte huisstijl. Er is geen apart ontwerp in `docs/design/schermen/`; het blok staat bovenaan Klimaat, boven de airco's.
- **Buiten** bovenaan: temperatuur en weer (`weather.thuis`).
- **Per kamer een kaart:**
  - temperatuur groot bovenaan;
  - CO2: groot getal in ppm, een balk van 400 tot 2000 (groen → geel → oranje → rood) met een marker, en het label Uitstekend (tot 1000), Let op (1000–1400) of Ventileren (boven 1400);
  - luchtvochtigheid: een balk van 0 tot 100 % met de comfortband 40–60 % gemarkeerd, en het label Te droog, Goed of Te vochtig;
  - twee grafieken van 24 uur (gemiddelde per uur uit de HA-statistieken), met de zones als achtergrondbanden.
- **Drempels** staan in `apps/api/huis.json` → `lucht`. Ze moeten oplopen; anders start de API niet.
- **Ventileren:** dan staat er bovenaan een zin, bijvoorbeeld "CO2 in de slaapkamer is 1.500 ppm – open een raam." Er gaat geen pushmelding uit.
- **Kleur is nooit het enige signaal:** bij elk niveau staan een label en een vorm (● ▲ ■ ▼). De balken zijn ook `role="meter"` met tekst.
- **Uitzondering op de kleurregels, bewust:** de CO2-schaal gebruikt geel, oranje en rood (tokens `--lucht-*`). Dat is alleen in de CO2-balk en de grafiek, met andere tinten dan zon-amber en verwarmen-oranje, en altijd met label.
- **Geen meting = "geen meting",** nooit 0.

## Cv-ketel (Atag ONE, alleen lezen)

- **Op Klimaat** onder de binnenlucht staat een kaart met:
  - kamertemperatuur en ingestelde temperatuur (van de climate-entiteit);
  - of de ketel nu verwarmt (`hvac_action`; oranje = verwarmen, met ▲) en sinds wanneer, of wanneer hij laatst verwarmde;
  - hoe lang hij vandaag verwarmd heeft;
  - warm tapwater (water_heater), waterdruk met label, vlam en branderuren.
- **Tijden** komen uit de HA-geschiedenis van de thermostaat (`history/history_during_period`, alleen lezen) vanaf 00:00 NL.
- **Entiteiten:** alles van het apparaat van de thermostaat, of van platform `atag`; zonder registers alles met "atag" in de naam. `/api/koppeling` → `atag` toont welke gevonden zijn.
- **Waterdruk:** onder 1,0 bar "Te laag – bijvullen", 1,0–2,5 bar "Goed", daarboven "Hoog". De waterdruk van het tapwater telt niet mee.
- **Storingen:** de Atag-integratie van HA heeft geen storingssensor. Zonder die sensor staat er "De Atag-koppeling meldt geen storingen" (we beweren dus niet dat er geen storing is).

## Gasverbruik (alleen lezen, alleen beheerders)

- **Op Energie** staat een kaart Gas met gas vandaag in m³ en euro (`TARIEVEN.gasPerM3` = 1,40113 €/m³) en staafjes per uur (vandaag), per dag (14), per week (12, vanaf maandag) en per maand (12). Alles komt uit de HA-statistieken van `sensor.gas_meter_gasverbruik` (change). De kleur is neutraal grijs, want gas is niet alleen verwarmen.
- **Hoogste uren vandaag:** de drie grootste uurverbruiken.
- **Hoe vaak de meter bijwerkt** meet de app zelf uit de HA-geschiedenis van de laatste 24 uur: de mediaan van de tussenpozen tijdens verbruik (pozen langer dan 90 min tellen niet mee). Tot 15 min telt als "per paar minuten", daarboven als "per uur".
- **Lange douche (schatting):** alleen bij een meter die per paar minuten bijwerkt, en alleen met de cv-geschiedenis van de Atag. De regel: minstens 10 minuten aaneen meer dan 0,6 m³/u gas, terwijl de cv de kamer niet verwarmt (`hvac_action` ≠ heating). Het scherm noemt het altijd "schatting" en "waarschijnlijk tapwater", met uitleg; nooit als feit. Werkt de meter per uur, dan zegt het scherm waarom er geen schatting is en toont het alleen de gaspieken per uur.
- **Gasten** krijgen 403 op `/api/gas`: douchetijden verraden aanwezigheid.

## Verlopen Access-sessie

- Alle API-aanroepen gaan via `apiFetch` (`apps/web/src/sessie.ts`) met `redirect: 'manual'` en zonder cache. Een doorverwijzing (`opaqueredirect` of 3xx), een antwoord van `*.cloudflareaccess.com` of `/cdn-cgi/access/`, of een 401 betekent: de Access-sessie is verlopen. Dan laadt de app de pagina één keer opnieuw, zodat Access inlogt (Instant Auth via Google). Dat gebeurt hooguit één keer per minuut; het moment staat in `sessionStorage`. Zonder opslag herlaadt de app niet, om een lus te voorkomen.
- Komt de app terug (tabblad weer zichtbaar, telefoon weer online), dan eerst een lichte controle op `/api/health`, met dezelfde herlaad bij een verlopen sessie. Daarna ververst het zichtbare scherm direct.
- Meldingen: "Je sessie is verlopen, we loggen je opnieuw in" (blauw-grijze info-label, geen fout) of "Server niet bereikbaar" (netwerk of tunnel). Bij een storing blijven de laatst bekende gegevens staan met "je ziet de gegevens van 21:04".
- De service worker bewaart alleen de app-schil (js, css, iconen, lettertypen). Pagina's gaan netwerk-eerst, zodat een verlopen sessie nooit gemaskeerd wordt door een oude pagina; alleen zonder netwerk komt de laatste pagina uit de cache. Doorverwijzingen worden nooit bewaard. `/api/` en `/cdn-cgi/` komen nooit uit de cache.

## Energie: periodekeuze

- **Knoppen:** Vandaag, Gisteren, Week, Maand, Jaar (in die volgorde), allemaal te kiezen.
- **Gisteren** = de vorige kalenderdag, 00:00–24:00 Nederlandse tijd (ook goed op dagen van 23 of 25 uur). Dezelfde blokken en grafiek per uur, zonder verwachting en zonder panelen (daar is geen historie per paneel van). De opbrengst per maand blijft het hele jaar.
- **Week, Maand, Jaar** = deze week (maandag 00:00), deze maand (de 1e) en dit jaar (1 januari), steeds tot nu, in Nederlandse tijd. Dezelfde blokken met de totalen van die periode; de grafiek gaat per dag (week: ma–zo, maand: alle dagen) of per maand (jaar). Dagen of maanden die nog moeten komen hebben geen staaf. De API rekent met de uurstatistieken van HA, zodat "bespaard" per Eneco-tijdvak klopt. Geen verwachting en geen panelen.
- **Huisillustratie volgt de periode:** bij Vandaag de stroom van nu (live, kW, met ramen en airco-stand); bij Gisteren, Week, Maand en Jaar de hele periode in kWh ("Waar ging je stroom deze week heen" / "Stroom deze week"): opgewekt, verbruik huis, naar en van het net. De lijn naar het net wijst de kant op van de grootste stroom; de ramen zijn donker (de lichtstand van toen is niet bekend).
- **Gas volgt de periode:** `/api/gas?periode=gisteren` geeft m³, euro, per uur, pieken en douche-schatting van die dag (gas- en cv-geschiedenis van 00:00–24:00). Bij week, maand en jaar: totaal in m³ en euro, staafjes per dag of per maand, en geen douche-schatting (die is er per dag; de kaart zegt dat). De eerste knop van de Gas-kaart heet naar de periode ("Deze week", op de telefoon "Deze wk"); de knoppen Dag/Week/Maand blijven het langere verloop.
- **URL:** `?periode=gisteren` (of `week`, `maand`, `jaar`), zodat terug-knop en herladen werken. Vandaag staat niet in de URL. Na het wisselen toont het scherm geen gegevens van de vorige keuze, maar "Energie ophalen…".
- **Lege staat:** heeft Home Assistant voor die dag geen uurwaarden (`heeftGegevens: false`), dan "Geen gegevens voor gisteren" in plaats van nullen.
- **Telefoon:** titel op een eigen regel, de knoppen daaronder over de volle breedte; tikvlakken 44 px; past het niet, dan scrollt alleen de knoppenrij horizontaal. Onder 400 px korte labels (Gist., Wk, Mnd) met de volle naam als `aria-label`. Getest op 360 en 390 px (Edge, apparaatemulatie): geen horizontale overflow.
- Op de telefoon verdelen de vier knoppen van de Gas-kaart de breedte, zodat ze op 360 px binnen de kaart blijven.

## Bouwvolgorde

1. Skelet (monorepo, health-check, CI).
2. Deploy naar CT 101 via de runner; de tunnelroute wijst naar de app.
3. Overzicht en Energie volgens `schermen/`, eerst met voorbeelddata, daarna live uit Home Assistant.
4. Gebruikers en rollen, gastweergave, auditlog.
5. Meldingen en de regelaar in schaduwmodus.
6. Hue-schermen, later airco en stekkers.
