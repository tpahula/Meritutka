# Meritutka — Reaaliaikainen AIS-laivaseuranta

**Meritutka** on verkkosovellus Itämeren ja Suomen rannikon laivaliikenteen reaaliaikaiseen seurantaan. Sovellus yhdistää virallisen AIS-alustiedon, merikartat ja merimerkit, aluskohtaiset säätiedot, merenpohjan syvyys- ja kölinvaravesilaskennan (UKC), merenkorkeus- ja vuorovesiennusteet sekä automaattisen poikkeamahälytysten tunnistuksen yhteen käyttöliittymään — täysin ilman ulkoisia API-avaimia.

![Meritutka karttanäkymä ja alusten seuranta](src/assets/images/meritutka_map_overview_1796895490803.jpg)
*Esimerkkinäkymä: Karttanäkymä alusten kulkusuuntavektoreilla, poikkeamahälytyksillä ja aluskohtaisella tietopaneelilla.*

---

## Sisällysluettelo

1. [Ohjelman toiminta ja pääominaisuudet](#ohjelman-toiminta-ja-pääominaisuudet)
2. [Esimerkkinäkymät](#esimerkkikymät)
3. [Poikkeamahälytykset ja kynnysarvot](#poikkeamahälytykset-ja-kynnysarvot)
4. [Arkkitehtuuri ja palvelinrajapinnat](#arkkitehtuuri-ja-palvelinrajapinnat)
5. [Tietolähteet](#tietolähteet)
6. [Asennus ja paikallinen käyttö](#asennus-ja-paikallinen-käyttö)

---

## Ohjelman toiminta ja pääominaisuudet

### 1. Reaaliaikainen AIS-seuranta merikartalla
- Express-palvelin hakee 15 sekunnin välimuistilla alusten reaaliaikaiset sijaintisanomat Fintrafficin Digitraffic AIS -rajapinnasta ja yhdistää ne alusten metatietoihin (nimi, IMO, radiokutsu, määränpää, AIS-tyyppikoodi, mitat ja syväys).
- Kartta on toteutettu **Leaflet**-kirjastolla ja korkean suorituskyvyn **HTML5 Canvas** -piirtokerroksella, joka piirtää satoja tai tuhansia aluksia sujuvasti oikeaan keulakulmaan/kulkusuuntaan (`heading` / `COG`), nopeusvektorit, liikevanat sekä poikkeamarenkaat.
- Karttapohjat (**OpenStreetMap**-peruskartta, **ESRI World Ocean** -syvyyskartta sekä **OpenSeaMap**-merimerkit) välitetään oman palvelimen `/api/tiles/...`-reitin kautta automaattisella varayhteydellä ja LRU-välimuistilla. Tämä varmistaa, että kartta toimii luotettavasti ilman selainlaajennusten tai kolmannen osapuolen rajoituksia.
- Tukee **tummaa yökarttaa** ja **vaaleaa päiväkarttaa**.

### 2. Alusten suodatus ja haku
- **Alustyyppisuodatus**: Alukset ryhmitellään AIS-tyyppikoodien (`0–99`) perusteella selkeisiin suomenkielisiin luokkiin:
  - **Rahtialukset** (`70–79`)
  - **Säiliöalukset** (`80–89`)
  - **Matkustaja-alukset** (`60–69`)
  - **Kalastusalukset** (`30`)
  - **Hinaajat & Erikoisalukset** (`31–35`, `50–59`, esim. luotsi-, pelastus- ja jäänmurtaja-alukset)
  - **Huviveneet & Purjealukset** (`36–37`)
  - **Muut alukset**
- **Pikavalinnat ja haku**: Voit suodattaa näkyviin pelkästään liikkeessä olevat alukset (`SOG >= 0.5 kn`), pelkät poikkeama-alukset tai etsiä aluksia nimen, MMSI-tunnuksen, IMO-numeron ja määränpään perusteella.
- **Alusluettelo**: Lajiteltava taulukkonäkymä näyttää kaikkien suodatettujen alusten nopeuden, suunnan, syväyksen, määränpään, navigointitilan ja aktiiviset poikkeamat.

### 3. Sijaintikohdan merisää, syvyystiedot, merenkorkeus ja vuorovesi
Kun valitset minkä tahansa aluksen kartalta, listalta tai hälytyksestä, oikeanpuoleinen tietopaneeli hakee aluksen täsmällisiin koordinaatteihin reaaliaikaiset olosuhteet:
- **Merisää**: Lämpötila (°C), tuulen nopeus (m/s ja solmua), puuskat ja suunta, merkitsevä aallonkorkeus ja periodi, ilmanpaine (hPa), näkyvyys sekä automaattiset säävaroitukset (myrskytuuli, korkea aallokko, heikko näkyvyys).
- **Syvyys ja kölinvaravesi (UKC)**:
  - Hakee merenpohjan syvyyden **EMODnet Bathymetry** -palvelusta (käyttää Suomen vesialueilla Väyläviraston **FINCHART**-aineistoa).
  - Yhdistää merenpohjan syvyyden nykyiseen merenkorkeuteen (`MSL`) ja vähentää siitä aluksen AIS-syväyksen (`draught`), jolloin saadaan arvioitu **kölinvaravesi (Under Keel Clearance, UKC)** ja mahdollinen matalan veden varoitus.
- **Merenkorkeus ja vuorovesi**:
  - Näyttää nykyisen merenkorkeuden suhteessa keskiveteen (`cm` / `MSL`), 3 tunnin muutostrendin (nouseva / laskeva / tasainen), merivirran nopeuden ja suunnan sekä seuraavan ylä- ja alaveden ajankohdat.
  - Piirtää 24 tunnin vedenkorkeus- ja vuorovesiennustekäyrän ja huomioi Itämeren alueella heikon tähtitieteellisen vuoroveden (vaihtelu johtuu pääosin tuulesta ja ilmanpaineesta).

---

## Esimerkkinäkymät

### Merisää, syvyys ja 24 h merenkorkeuskäyrä
![Aluksen merisää, syvyys ja merenkorkeuskäyrä](src/assets/images/meritutka_weather_depth_1796895493469.jpg)
*Aluspaneeli näyttää sijainnin säätiedot, merenpohjan syvyyden, kölinvaraveden (UKC) sekä 24 tunnin vedenkorkeusennusteen.*

### Alusluettelo ja poikkeamahälytykset
![Alusluettelo ja poikkeamahälytyssyöte](src/assets/images/meritutka_anomaly_alerts_1796895491876.jpg)
*Lajiteltava alusluettelo sekä poikkeamahälytysten syöte kynnysarvojen hallinnalla ja kuittauksella.*

---

## Poikkeamahälytykset ja kynnysarvot

Sovellus analysoi jokaisen päivityskierroksen yhteydessä alusten telemetriaa ja nostaa esiin seuraavat poikkeamat vakavuusasteella **Kriittinen**, **Varoitus** tai **Huomio**:

| Poikkeama | Tunnistusehto | Vakavuus |
| --- | --- | --- |
| **Ankkuri tai kiinnitys laahaa** | `navStat` on *Ankkurissa* (1) tai *Kiinnitetty* (5), mutta nopeus `SOG > 2.2 kn` | Kriittinen |
| **Kriittinen navigointitila** | `navStat` on *Ohjaamaton* (2), *Karilla* (6) tai *AIS-SART* (14); *Ohjailukyvytön* (3) / *Syväyksen rajoittama* (4) | Kriittinen / Huomio |
| **Poikkeavan korkea nopeus** | Rahti- tai säiliöalus ylittää rajan (oletus `21 kn`) tai muu alus (`30 kn`) | Varoitus / Kriittinen |
| **Suunta- ja keulaero (sorto)** | Alus liikkeessä (`SOG >= 4 kn`), keulakulman (`HDG`) ja kulkusuunnan (`COG`) ero ylittää rajan (oletus `35°`) | Varoitus / Kriittinen |
| **Äkillinen käännösliike** | Voimakas kääntymisnopeus (`|ROT| >= 30°/min`) tai suuntamuutos `>= 55°` päivitysten välillä | Varoitus |
| **Viivästynyt AIS-signaali** | Alus oli liikkeessä (`SOG >= 3 kn`), mutta viimeisestä sijaintisanomasta on kulunut yli kynnysajan (oletus `20 min`) | Varoitus |

Kynnysarvoja (nopeusraja, suuntaeroasteet ja signaalin viiveaika) voi säätää suoraan käyttöliittymän poikkeamapaneelista, ja yksittäiset hälytykset voi kuitata.

---

## Arkkitehtuuri ja palvelinrajapinnat

Sovellus koostuu **React + Vite + TypeScript + Tailwind CSS** -käyttöliittymästä ja **Express**-taustapalvelimesta (`server.ts`), joka toimii samassa portissa `3000`:

```text
├── server.ts                        # Express-palvelin + Vite-middleware + välimuistit
├── src/
│   ├── App.tsx                      # Päänäkymät (Kartta, Alusluettelo, Poikkeamat) ja suodatus
│   ├── types/maritime.ts            # Tietomallit (AIS, sää, syvyys, merenkorkeus, poikkeamat)
│   ├── utils/ais.ts                 # Alusluokittelu, navigointitilat ja poikkeamatunnistus
│   └── components/
│       ├── MaritimeMap.tsx          # Leaflet + 60 FPS Canvas -aluskerros ja karttatyökalut
│       ├── VesselDetailPanel.tsx    # Aluksen telemetria, merisää, UKC-syvyys ja 24h-käyrä
│       ├── AnomalyFeed.tsx          # Poikkeamahälytyslista ja kynnysarvoasetukset
│       └── VesselTable.tsx          # Lajiteltava alusluettelo
```

### Palvelimen API-reitit
- `GET /api/ais` (`?force=1` ohittaa 15 s välimuistin) — Yhdistetyt AIS-sijainnit, nopeudet, kulkusuunnat, lyhyet liikevanat ja alusmetatiedot.
- `GET /api/weather?lat=<lat>&lon=<lon>` — Aluksen sijaintikohdan sää-, aallokko-, merenkorkeus-, vuorovesi- ja merenpohjan syvyystiedot.
- `GET /api/tiles/:layer/:z/:x/:y.png` — Karttatiilien välityspalvelin (`osm`, `ocean`, `seamark`).
- `GET /api/health` — Palvelimen tilatarkistus.

---

## Tietolähteet

- **AIS-sijainnit ja alustiedot**: [Fintraffic Digitraffic Marine API](https://meri.digitraffic.fi/)
- **Merisää, aallokko, merenkorkeus ja vuorovesi**: [Open-Meteo Weather & Marine API](https://open-meteo.com/)
- **Merenpohjan syvyystiedot (Bathymetry / FINCHART)**: [EMODnet Bathymetry REST API](https://rest.emodnet-bathymetry.eu/)
- **Karttapohjat ja merimerkit**: OpenStreetMap, ESRI World Ocean & OpenSeaMap

---

## Asennus ja paikallinen käyttö

Edellyttää **Node.js 20+** -ympäristön. Ulkoisia API-avaimia ei tarvita.

```bash
# 1. Asenna riippuvuudet
npm install

# 2. Käynnistä kehityspalvelin (Express + Vite portissa 3000)
npm run dev

# 3. TypeScript-tarkistus ja tuotantokäännös
npm run lint
npm run build

# 4. Käynnistä tuotantoversio
NODE_ENV=production npm start
```
