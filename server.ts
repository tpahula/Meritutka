import express from 'express';
import http from 'http';
import path from 'path';
import { fileURLToPath } from 'url';
import {
  AisFeedResponse,
  MarineWeather,
  SeaLevelPoint,
  TideSummary,
  VesselData,
  VesselPhotoInfo,
} from './src/types/maritime.ts';
import {
  angleDiffDeg,
  classifyShipType,
  formatCompassDirection,
} from './src/utils/ais.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const DIGITRAFFIC_HEADERS = {
  'Digitraffic-User': 'Meritutka-AIS/1.0',
  'Accept-Encoding': 'gzip, deflate',
  Accept: 'application/json',
};

interface RawLocationFeature {
  mmsi: number;
  geometry?: {
    coordinates?: [number, number];
  };
  properties?: {
    sog?: number;
    cog?: number;
    navStat?: number;
    rot?: number;
    heading?: number;
    timestampExternal?: number;
  };
}

interface RawVesselMeta {
  mmsi: number;
  name?: string;
  callSign?: string;
  imo?: number;
  destination?: string;
  draught?: number;
  shipType?: number;
  referencePointA?: number;
  referencePointB?: number;
  referencePointC?: number;
  referencePointD?: number;
}

// In-memory caches
let vesselMetaMap = new Map<number, RawVesselMeta>();
let vesselMetaFetchedAt = 0;
const VESSEL_META_TTL_MS = 5 * 60 * 1000;

let aisCache: AisFeedResponse | null = null;
let aisFetchedAt = 0;
const AIS_CACHE_TTL_MS = 15 * 1000;

const prevCourseMap = new Map<number, number>();
const trailHistoryMap = new Map<number, [number, number][]>();

const weatherCache = new Map<string, { data: MarineWeather; fetchedAt: number }>();
const WEATHER_TTL_MS = 10 * 60 * 1000;

function translateWmoCode(code: number | null): string {
  if (code === null || code === undefined) return 'Ei säätietoa';
  if (code === 0) return 'Selkeää';
  if (code === 1) return 'Melko selkeää';
  if (code === 2) return 'Puolipilvistä';
  if (code === 3) return 'Pilvistä';
  if (code === 45 || code === 48) return 'Sumua';
  if (code >= 51 && code <= 55) return 'Tihkusadetta';
  if (code === 56 || code === 57) return 'Jäätävää tihkua';
  if (code >= 61 && code <= 65) return 'Vesisadetta';
  if (code === 66 || code === 67) return 'Jäätävää sadetta';
  if (code >= 71 && code <= 77) return 'Lumisadetta';
  if (code >= 80 && code <= 82) return 'Sadekuuroja';
  if (code === 85 || code === 86) return 'Lumikuuroja';
  if (code >= 95 && code <= 99) return 'Ukkosta';
  return 'Vaihtelevaa säätä';
}

async function refreshVesselMetadataIfNeeded(): Promise<void> {
  const now = Date.now();
  if (vesselMetaMap.size > 0 && now - vesselMetaFetchedAt < VESSEL_META_TTL_MS) {
    return;
  }
  try {
    const res = await fetch('https://meri.digitraffic.fi/api/ais/v1/vessels', {
      headers: DIGITRAFFIC_HEADERS,
      signal: AbortSignal.timeout(12000),
    });
    if (!res.ok) {
      throw new Error(`Digitraffic vessels status ${res.status}`);
    }
    const list = (await res.json()) as RawVesselMeta[];
    const nextMap = new Map<number, RawVesselMeta>();
    for (const v of list) {
      if (v && typeof v.mmsi === 'number') {
        nextMap.set(v.mmsi, v);
      }
    }
    vesselMetaMap = nextMap;
    vesselMetaFetchedAt = now;
  } catch (err) {
    console.warn('Metadata fetch warning:', err instanceof Error ? err.message : err);
  }
}

async function fetchLiveAisFeed(force = false): Promise<AisFeedResponse> {
  const now = Date.now();
  if (!force && aisCache && now - aisFetchedAt < AIS_CACHE_TTL_MS) {
    return { ...aisCache, source: 'cached' };
  }

  await refreshVesselMetadataIfNeeded();

  const res = await fetch('https://meri.digitraffic.fi/api/ais/v1/locations', {
    headers: DIGITRAFFIC_HEADERS,
    signal: AbortSignal.timeout(15000),
  });
  if (!res.ok) {
    if (aisCache) {
      return { ...aisCache, source: 'cached' };
    }
    throw new Error(`Digitraffic locations error: ${res.status}`);
  }

  const payload = (await res.json()) as {
    dataUpdatedTime?: string;
    features?: RawLocationFeature[];
  };

  const features = payload.features ?? [];
  const cutoffMs = now - 90 * 60 * 1000; // Keep active vessels from last 90 min
  const vessels: VesselData[] = [];

  for (const f of features) {
    const coords = f.geometry?.coordinates;
    const props = f.properties;
    if (!coords || coords.length < 2 || !props) continue;

    const lon = coords[0];
    const lat = coords[1];
    if (
      typeof lat !== 'number' ||
      typeof lon !== 'number' ||
      Number.isNaN(lat) ||
      Number.isNaN(lon) ||
      lat < -85 ||
      lat > 85 ||
      lon < -180 ||
      lon > 180 ||
      (lat === 0 && lon === 0)
    ) {
      continue;
    }

    const ts = typeof props.timestampExternal === 'number' ? props.timestampExternal : now;
    if (ts < cutoffMs) continue;

    const mmsi = f.mmsi;
    const meta = vesselMetaMap.get(mmsi);
    const sog = typeof props.sog === 'number' ? props.sog : 0;
    const cog = typeof props.cog === 'number' ? props.cog : 0;
    const heading =
      typeof props.heading === 'number' && props.heading >= 0 && props.heading < 360
        ? props.heading
        : null;
    const rot =
      typeof props.rot === 'number' && props.rot !== -128 ? props.rot : null;
    const navStat = typeof props.navStat === 'number' ? props.navStat : 15;

    // Track course delta between updates
    const prevCog = prevCourseMap.get(mmsi);
    let courseDeltaDeg = 0;
    if (prevCog !== undefined && sog >= 2.5) {
      courseDeltaDeg = angleDiffDeg(prevCog, cog);
    }
    prevCourseMap.set(mmsi, cog);

    // Track short position trail for moving ships
    let trail = trailHistoryMap.get(mmsi);
    if (!trail) {
      trail = [[lat, lon]];
    } else {
      const lastPt = trail[trail.length - 1];
      const movedEnough =
        Math.abs(lastPt[0] - lat) > 0.0005 || Math.abs(lastPt[1] - lon) > 0.0005;
      if (movedEnough) {
        trail = [...trail.slice(-5), [lat, lon]];
      }
    }
    trailHistoryMap.set(mmsi, trail);

    const shipType = meta?.shipType ?? 0;
    const refA = meta?.referencePointA ?? 0;
    const refB = meta?.referencePointB ?? 0;
    const refC = meta?.referencePointC ?? 0;
    const refD = meta?.referencePointD ?? 0;
    const length = refA + refB > 0 ? refA + refB : null;
    const width = refC + refD > 0 ? refC + refD : null;
    const draught =
      typeof meta?.draught === 'number' && meta.draught > 0
        ? Number((meta.draught / 10).toFixed(1))
        : null;

    const cleanName = meta?.name?.trim() || `Alus ${mmsi}`;
    const cleanDest = meta?.destination?.trim() || '';

    vessels.push({
      mmsi,
      name: cleanName,
      callSign: meta?.callSign?.trim() || '',
      imo: typeof meta?.imo === 'number' && meta.imo > 0 ? meta.imo : null,
      destination: cleanDest,
      shipType,
      category: classifyShipType(shipType),
      draught,
      length,
      width,
      lat,
      lon,
      sog: Number(sog.toFixed(1)),
      cog: Number(cog.toFixed(1)),
      heading,
      rot,
      navStat,
      timestampExternal: ts,
      courseDeltaDeg: Number(courseDeltaDeg.toFixed(1)),
      trail,
    });
  }

  const response: AisFeedResponse = {
    updatedAt: payload.dataUpdatedTime ?? new Date(now).toISOString(),
    source: 'digitraffic',
    totalCount: vessels.length,
    vessels,
  };

  aisCache = response;
  aisFetchedAt = now;
  return response;
}

const depthCache = new Map<
  string,
  { seabedDepthM: number | null; depthSource: string | null; fetchedAt: number }
>();
const DEPTH_TTL_MS = 60 * 60 * 1000;

async function fetchBathymetry(
  lat: number,
  lon: number,
): Promise<{ seabedDepthM: number | null; depthSource: string | null }> {
  const depthKey = `${lat.toFixed(3)},${lon.toFixed(3)}`;
  const cached = depthCache.get(depthKey);
  const now = Date.now();
  if (cached && now - cached.fetchedAt < DEPTH_TTL_MS) {
    return { seabedDepthM: cached.seabedDepthM, depthSource: cached.depthSource };
  }

  let seabedDepthM: number | null = null;
  let depthSource: string | null = null;

  try {
    const url = `https://rest.emodnet-bathymetry.eu/depth_sample?geom=POINT(${lon.toFixed(5)}%20${lat.toFixed(5)})`;
    const res = await fetch(url, { signal: AbortSignal.timeout(6000) });
    if (res.ok) {
      const json = (await res.json()) as {
        avg?: number | null;
        smoothed?: number | null;
        reference?: { identifier?: string };
      };
      const raw =
        typeof json.avg === 'number'
          ? json.avg
          : typeof json.smoothed === 'number'
            ? json.smoothed
            : null;
      if (raw !== null && raw < 0) {
        seabedDepthM = Number(Math.abs(raw).toFixed(1));
        const refId = json.reference?.identifier?.trim();
        depthSource = refId ? `EMODnet (${refId})` : 'EMODnet Bathymetry';
      }
    }
  } catch {
    // Bathymetry optional if upstream unavailable
  }

  depthCache.set(depthKey, { seabedDepthM, depthSource, fetchedAt: now });
  return { seabedDepthM, depthSource };
}

async function fetchMarineWeather(lat: number, lon: number): Promise<MarineWeather> {
  const key = `${lat.toFixed(2)},${lon.toFixed(2)}`;
  const cached = weatherCache.get(key);
  const now = Date.now();
  const depthPromise = fetchBathymetry(lat, lon);

  if (cached && now - cached.fetchedAt < WEATHER_TTL_MS) {
    const depth = await depthPromise;
    return {
      ...cached.data,
      seabedDepthM: depth.seabedDepthM,
      depthSource: depth.depthSource,
    };
  }

  const forecastUrl =
    `https://api.open-meteo.com/v1/forecast?latitude=${lat.toFixed(4)}&longitude=${lon.toFixed(4)}` +
    `&current=temperature_2m,wind_speed_10m,wind_direction_10m,wind_gusts_10m,weather_code,surface_pressure,visibility` +
    `&wind_speed_unit=ms`;

  const marineUrl =
    `https://marine-api.open-meteo.com/v1/marine?latitude=${lat.toFixed(4)}&longitude=${lon.toFixed(4)}` +
    `&current=wave_height,wave_direction,wave_period,sea_level_height_msl,ocean_current_velocity,ocean_current_direction` +
    `&hourly=sea_level_height_msl&forecast_days=2&timezone=auto`;

  const [forecastRes, marineRes, depthInfo] = await Promise.all([
    fetch(forecastUrl, { signal: AbortSignal.timeout(8000) }).catch(() => null),
    fetch(marineUrl, { signal: AbortSignal.timeout(8000) }).catch(() => null),
    depthPromise,
  ]);

  let temperatureC: number | null = null;
  let windSpeedMs: number | null = null;
  let windGustsMs: number | null = null;
  let windDirectionDeg: number | null = null;
  let pressureHpa: number | null = null;
  let visibilityM: number | null = null;
  let weatherCode: number | null = null;

  if (forecastRes && forecastRes.ok) {
    const fJson = (await forecastRes.json()) as {
      current?: Record<string, number | null>;
    };
    const cur = fJson.current ?? {};
    temperatureC = typeof cur.temperature_2m === 'number' ? cur.temperature_2m : null;
    windSpeedMs = typeof cur.wind_speed_10m === 'number' ? cur.wind_speed_10m : null;
    windGustsMs = typeof cur.wind_gusts_10m === 'number' ? cur.wind_gusts_10m : null;
    windDirectionDeg =
      typeof cur.wind_direction_10m === 'number' ? cur.wind_direction_10m : null;
    pressureHpa =
      typeof cur.surface_pressure === 'number' ? cur.surface_pressure : null;
    visibilityM = typeof cur.visibility === 'number' ? cur.visibility : null;
    weatherCode = typeof cur.weather_code === 'number' ? cur.weather_code : null;
  }

  let waveHeightM: number | null = null;
  let wavePeriodS: number | null = null;
  let waveDirectionDeg: number | null = null;
  let seaLevelM: number | null = null;
  let oceanCurrentSpeedMs: number | null = null;
  let oceanCurrentDirDeg: number | null = null;
  let seaLevelTrend: MarineWeather['seaLevelTrend'] = null;
  let seaLevelChange3hCm: number | null = null;
  let tideSummary: TideSummary | null = null;

  if (marineRes && marineRes.ok) {
    const mJson = (await marineRes.json()) as {
      current?: Record<string, number | string | null>;
      hourly?: {
        time?: string[];
        sea_level_height_msl?: (number | null)[];
      };
    };
    const cur = mJson.current ?? {};
    waveHeightM = typeof cur.wave_height === 'number' ? cur.wave_height : null;
    wavePeriodS = typeof cur.wave_period === 'number' ? cur.wave_period : null;
    waveDirectionDeg =
      typeof cur.wave_direction === 'number' ? cur.wave_direction : null;
    seaLevelM =
      typeof cur.sea_level_height_msl === 'number'
        ? Number(cur.sea_level_height_msl.toFixed(2))
        : null;
    oceanCurrentSpeedMs =
      typeof cur.ocean_current_velocity === 'number'
        ? Number((cur.ocean_current_velocity / 3.6).toFixed(2))
        : null;
    oceanCurrentDirDeg =
      typeof cur.ocean_current_direction === 'number'
        ? cur.ocean_current_direction
        : null;

    // Parse 24h hourly sea level & tide extremes
    const times = mJson.hourly?.time ?? [];
    const levels = mJson.hourly?.sea_level_height_msl ?? [];
    if (times.length > 0 && levels.length === times.length) {
      const currentIsoPrefix =
        typeof cur.time === 'string' ? cur.time.slice(0, 13) : new Date(now).toISOString().slice(0, 13);
      let startIdx = times.findIndex((t) => t.slice(0, 13) >= currentIsoPrefix);
      if (startIdx < 0) startIdx = 0;

      const series24h: SeaLevelPoint[] = [];
      for (let i = startIdx; i < Math.min(times.length, startIdx + 25); i += 1) {
        const val = levels[i];
        if (typeof val === 'number') {
          series24h.push({
            time: times[i],
            cm: Math.round(val * 100),
          });
        }
      }

      if (series24h.length >= 4) {
        const delta3h = series24h[3].cm - series24h[0].cm;
        seaLevelChange3hCm = delta3h;
        seaLevelTrend = delta3h >= 2 ? 'rising' : delta3h <= -2 ? 'falling' : 'steady';
      }

      if (series24h.length > 0) {
        let minPt = series24h[0];
        let maxPt = series24h[0];
        let nextHigh: SeaLevelPoint | null = null;
        let nextLow: SeaLevelPoint | null = null;

        for (let i = 0; i < series24h.length; i += 1) {
          const p = series24h[i];
          if (p.cm < minPt.cm) minPt = p;
          if (p.cm > maxPt.cm) maxPt = p;
          if (i > 0 && i < series24h.length - 1) {
            const prev = series24h[i - 1].cm;
            const next = series24h[i + 1].cm;
            if (!nextHigh && p.cm >= prev && p.cm > next) nextHigh = p;
            if (!nextLow && p.cm <= prev && p.cm < next) nextLow = p;
          }
        }
        if (!nextHigh) nextHigh = maxPt;
        if (!nextLow) nextLow = minPt;

        tideSummary = {
          min24hCm: minPt.cm,
          max24hCm: maxPt.cm,
          range24hCm: maxPt.cm - minPt.cm,
          nextHighTime: nextHigh.time,
          nextHighCm: nextHigh.cm,
          nextLowTime: nextLow.time,
          nextLowCm: nextLow.cm,
          series24h,
        };
      }
    }
  }

  const windSpeedKn =
    windSpeedMs !== null ? Number((windSpeedMs * 1.94384).toFixed(1)) : null;

  const hazards: MarineWeather['hazards'] = [];
  if (windSpeedMs !== null && windSpeedMs >= 21) {
    hazards.push({
      severity: 'critical',
      title: 'Myrskytuuli alueella',
      detail: `Keskituuli ${windSpeedMs.toFixed(1)} m/s (${windSpeedKn} kn).`,
    });
  } else if (windSpeedMs !== null && windSpeedMs >= 14) {
    hazards.push({
      severity: 'warning',
      title: 'Kova merituuli',
      detail: `Tuuli ${windSpeedMs.toFixed(1)} m/s, puuskat ${windGustsMs?.toFixed(1) ?? '—'} m/s.`,
    });
  }

  if (waveHeightM !== null && waveHeightM >= 3.5) {
    hazards.push({
      severity: 'critical',
      title: 'Korkea aallokko',
      detail: `Merkitsevä aallonkorkeus ${waveHeightM.toFixed(1)} m.`,
    });
  } else if (waveHeightM !== null && waveHeightM >= 2.2) {
    hazards.push({
      severity: 'warning',
      title: 'Kohtalaisen korkea aallokko',
      detail: `Aallonkorkeus ${waveHeightM.toFixed(1)} m (periodi ${wavePeriodS?.toFixed(1) ?? '—'} s).`,
    });
  }

  if (seaLevelM !== null && seaLevelM <= -0.5) {
    hazards.push({
      severity: 'warning',
      title: 'Matala merivesi',
      detail: `Merenkorkeus ${Math.round(seaLevelM * 100)} cm keskiveden alapuolella.`,
    });
  } else if (seaLevelM !== null && seaLevelM >= 0.85) {
    hazards.push({
      severity: 'warning',
      title: 'Korkea merivesi',
      detail: `Merenkorkeus +${Math.round(seaLevelM * 100)} cm keskiveden yläpuolella.`,
    });
  }

  if (visibilityM !== null && visibilityM < 1000) {
    hazards.push({
      severity: 'warning',
      title: 'Heikko näkyvyys',
      detail: `Näkyvyys vain ${Math.round(visibilityM)} m.`,
    });
  }

  const data: MarineWeather = {
    lat,
    lon,
    fetchedAt: new Date(now).toISOString(),
    temperatureC,
    windSpeedMs,
    windSpeedKn,
    windGustsMs,
    windDirectionDeg,
    windDirectionLabel: formatCompassDirection(windDirectionDeg),
    pressureHpa,
    visibilityM,
    weatherCode,
    weatherDescription: translateWmoCode(weatherCode),
    waveHeightM,
    wavePeriodS,
    waveDirectionDeg,
    seabedDepthM: depthInfo.seabedDepthM,
    depthSource: depthInfo.depthSource,
    seaLevelM,
    seaLevelTrend,
    seaLevelChange3hCm,
    oceanCurrentSpeedMs,
    oceanCurrentDirDeg,
    tideSummary,
    hazards,
  };

  weatherCache.set(key, { data, fetchedAt: now });
  return data;
}

async function startServer() {
  const app = express();
  const httpServer = http.createServer(app);
  const PORT = 3000;

  app.get('/api/health', (_req, res) => {
    res.json({ status: 'ok', time: new Date().toISOString() });
  });

  app.get('/api/ais', async (req, res) => {
    try {
      const force = req.query.force === '1';
      const data = await fetchLiveAisFeed(force);
      res.json(data);
    } catch (err) {
      console.error('AIS endpoint error:', err);
      res.status(502).json({
        error: 'AIS-tietojen haku epäonnistui. Yritä hetken kuluttua uudelleen.',
      });
    }
  });

  app.get('/api/weather', async (req, res) => {
    const lat = Number(req.query.lat);
    const lon = Number(req.query.lon);
    if (
      Number.isNaN(lat) ||
      Number.isNaN(lon) ||
      lat < -90 ||
      lat > 90 ||
      lon < -180 ||
      lon > 180
    ) {
      res.status(400).json({ error: 'Virheelliset koordinaatit.' });
      return;
    }

    try {
      const weather = await fetchMarineWeather(lat, lon);
      res.json(weather);
    } catch (err) {
      console.error('Weather endpoint error:', err);
      res.status(502).json({
        error: 'Säätietojen haku epäonnistui.',
      });
    }
  });

  // Same-origin map tile proxy (no API key needed, resilient against third-party blocking)
  const tileCache = new Map<string, { buf: Buffer; contentType: string }>();
  const MAX_TILE_CACHE = 600;

  app.get('/api/tiles/:layer/:z/:x/:y.png', async (req, res) => {
    const { layer, z, x, y } = req.params;
    const zn = Number(z);
    const xn = Number(x);
    const yn = Number(y);
    if (
      !Number.isInteger(zn) ||
      !Number.isInteger(xn) ||
      !Number.isInteger(yn) ||
      zn < 0 ||
      zn > 19 ||
      xn < 0 ||
      yn < 0
    ) {
      res.status(400).end();
      return;
    }

    const cacheKey = `${layer}/${zn}/${xn}/${yn}`;
    const hit = tileCache.get(cacheKey);
    if (hit) {
      res.setHeader('Content-Type', hit.contentType);
      res.setHeader('Cache-Control', 'public, max-age=86400');
      res.send(hit.buf);
      return;
    }

    const candidateUrls: string[] =
      layer === 'seamark'
        ? [`https://tiles.openseamap.org/seamark/${zn}/${xn}/${yn}.png`]
        : layer === 'ocean'
          ? [
              `https://server.arcgisonline.com/ArcGIS/rest/services/Ocean/World_Ocean_Base/MapServer/tile/${zn}/${yn}/${xn}`,
              `https://tile.openstreetmap.org/${zn}/${xn}/${yn}.png`,
            ]
          : layer === 'ocean_ref'
            ? [
                `https://server.arcgisonline.com/ArcGIS/rest/services/Ocean/World_Ocean_Reference/MapServer/tile/${zn}/${yn}/${xn}`,
              ]
            : layer === 'dark'
              ? [
                  `https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Base/MapServer/tile/${zn}/${yn}/${xn}`,
                  `https://tile.openstreetmap.org/${zn}/${xn}/${yn}.png`,
                ]
              : [
                  `https://tile.openstreetmap.org/${zn}/${xn}/${yn}.png`,
                  `https://server.arcgisonline.com/ArcGIS/rest/services/Ocean/World_Ocean_Base/MapServer/tile/${zn}/${yn}/${xn}`,
                ];

    for (const url of candidateUrls) {
      try {
        const upstream = await fetch(url, {
          headers: {
            'User-Agent': 'Meritutka-AIS/1.0 (https://meri.digitraffic.fi)',
            Accept: 'image/png,image/jpeg,image/*;q=0.9',
          },
          signal: AbortSignal.timeout(7000),
        });
        if (!upstream.ok) continue;
        if (upstream.headers.get('x-blocked')) continue;

        const arrayBuf = await upstream.arrayBuffer();
        const buf = Buffer.from(arrayBuf);
        const contentType = upstream.headers.get('content-type') || 'image/png';

        if (tileCache.size >= MAX_TILE_CACHE) {
          const oldestKey = tileCache.keys().next().value;
          if (oldestKey) tileCache.delete(oldestKey);
        }
        tileCache.set(cacheKey, { buf, contentType });

        res.setHeader('Content-Type', contentType);
        res.setHeader('Cache-Control', 'public, max-age=86400');
        res.send(buf);
        return;
      } catch {
        // Try next fallback URL
      }
    }

    res.status(502).end();
  });

  // Vessel photo lookup via Wikimedia Commons (real ship photos by IMO/name)
  const vesselPhotoCache = new Map<number, { data: VesselPhotoInfo; fetchedAt: number }>();
  const PHOTO_TTL_MS = 24 * 60 * 60 * 1000;
  const photoByteCache = new Map<string, { buf: Buffer; contentType: string }>();

  function stripHtmlTags(raw: string | undefined): string | null {
    if (!raw) return null;
    const clean = raw.replace(/<[^>]*>/g, '').replace(/\s+/g, ' ').trim();
    return clean || null;
  }

  async function searchWikimediaShipPhoto(
    mmsi: number,
    name: string,
    imo: number | null,
  ): Promise<VesselPhotoInfo> {
    const cached = vesselPhotoCache.get(mmsi);
    const now = Date.now();
    if (cached && now - cached.fetchedAt < PHOTO_TTL_MS) {
      return cached.data;
    }

    const cleanName = name
      .replace(/^(M\/S|MS|M\/V|MV|M\/T|MT|S\/Y|SY|SV|TUG)\s+/i, '')
      .replace(/[^a-zA-Z0-9ÅÄÖåäö\s-]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();

    const skipGeneric =
      !cleanName || cleanName.startsWith('Alus ') || cleanName.length < 3;

    const queries: string[] = [];
    if (imo && imo > 1000000) {
      queries.push(`"IMO ${imo}"`);
    }
    if (!skipGeneric) {
      queries.push(`"${cleanName}" ship OR vessel OR ferry OR tanker OR tug OR boat`);
    }

    const nameTokens = cleanName
      .toLowerCase()
      .split(' ')
      .filter((t) => t.length >= 3);

    for (const q of queries) {
      try {
        const apiUrl =
          `https://commons.wikimedia.org/w/api.php?action=query&generator=search` +
          `&gsrnamespace=6&gsrsearch=${encodeURIComponent(q)}&gsrlimit=6` +
          `&prop=imageinfo&iiprop=url|mime|extmetadata&iiurlwidth=800&format=json`;

        const res = await fetch(apiUrl, {
          headers: {
            'User-Agent': 'Meritutka-AIS/1.0 (https://meri.digitraffic.fi)',
            Accept: 'application/json',
          },
          signal: AbortSignal.timeout(6000),
        });
        if (!res.ok) continue;

        const json = (await res.json()) as {
          query?: {
            pages?: Record<
              string,
              {
                index?: number;
                title?: string;
                imageinfo?: {
                  thumburl?: string;
                  url?: string;
                  descriptionurl?: string;
                  mime?: string;
                  extmetadata?: {
                    Artist?: { value?: string };
                    LicenseShortName?: { value?: string };
                    ImageDescription?: { value?: string };
                  };
                }[];
              }
            >;
          };
        };

        const pages = Object.values(json.query?.pages ?? {}).sort(
          (a, b) => (a.index ?? 99) - (b.index ?? 99),
        );

        for (const page of pages) {
          const info = page.imageinfo?.[0];
          if (!info) continue;
          const mime = info.mime ?? '';
          if (
            !mime.startsWith('image/jpeg') &&
            !mime.startsWith('image/png') &&
            !mime.startsWith('image/webp')
          ) {
            continue;
          }

          const titleText = (page.title ?? '').toLowerCase();
          const descText = (
            info.extmetadata?.ImageDescription?.value ?? ''
          ).toLowerCase();
          const combined = `${titleText} ${descText}`;

          // Require IMO match OR all name tokens (or >=2 tokens) in title/description
          const imoMatch = imo ? combined.includes(String(imo)) : false;
          const matchedTokens = nameTokens.filter((t) => combined.includes(t));
          const nameMatch =
            nameTokens.length > 0 &&
            matchedTokens.length >= Math.min(nameTokens.length, 2) &&
            (nameTokens.length === 1
              ? combined.includes(nameTokens[0])
              : true);

          if (!imoMatch && !nameMatch) continue;

          // Exclude non-ship technical/map/interior close-ups when possible
          if (
            titleText.includes('flag') ||
            titleText.includes('logo') ||
            titleText.includes('map') ||
            titleText.includes('chart')
          ) {
            continue;
          }

          const targetUrl = info.thumburl || info.url;
          if (!targetUrl) continue;

          const result: VesselPhotoInfo = {
            mmsi,
            found: true,
            imageUrl: `/api/vessel-photo-image?url=${encodeURIComponent(targetUrl)}`,
            source: 'wikimedia',
            title: (page.title ?? '')
              .replace(/^File:/i, '')
              .replace(/\.[a-z0-9]+$/i, '')
              .replace(/_/g, ' '),
            author: stripHtmlTags(info.extmetadata?.Artist?.value),
            license: stripHtmlTags(info.extmetadata?.LicenseShortName?.value),
            pageUrl: info.descriptionurl ?? null,
          };

          vesselPhotoCache.set(mmsi, { data: result, fetchedAt: now });
          return result;
        }
      } catch {
        // Continue to next query or fallback
      }
    }

    const notFound: VesselPhotoInfo = {
      mmsi,
      found: false,
      imageUrl: null,
      source: 'category',
      title: null,
      author: null,
      license: null,
      pageUrl: null,
    };
    vesselPhotoCache.set(mmsi, { data: notFound, fetchedAt: now });
    return notFound;
  }

  app.get('/api/vessel-photo', async (req, res) => {
    const mmsi = Number(req.query.mmsi);
    const name = typeof req.query.name === 'string' ? req.query.name : '';
    const imoRaw = Number(req.query.imo);
    const imo = !Number.isNaN(imoRaw) && imoRaw > 0 ? imoRaw : null;

    if (Number.isNaN(mmsi) || mmsi <= 0) {
      res.status(400).json({ error: 'Virheellinen MMSI' });
      return;
    }

    const photo = await searchWikimediaShipPhoto(mmsi, name, imo);
    res.json(photo);
  });

  app.get('/api/vessel-photo-image', async (req, res) => {
    const rawUrl = typeof req.query.url === 'string' ? req.query.url : '';
    if (
      !rawUrl.startsWith('https://thumb.wikimedia.org/') &&
      !rawUrl.startsWith('https://upload.wikimedia.org/')
    ) {
      res.status(400).end();
      return;
    }

    const hit = photoByteCache.get(rawUrl);
    if (hit) {
      res.setHeader('Content-Type', hit.contentType);
      res.setHeader('Cache-Control', 'public, max-age=86400');
      res.send(hit.buf);
      return;
    }

    try {
      const upstream = await fetch(rawUrl, {
        headers: {
          'User-Agent': 'Meritutka-AIS/1.0 (https://meri.digitraffic.fi)',
          Accept: 'image/*',
        },
        signal: AbortSignal.timeout(8000),
      });
      if (!upstream.ok) {
        res.status(502).end();
        return;
      }
      const arrayBuf = await upstream.arrayBuffer();
      const buf = Buffer.from(arrayBuf);
      const contentType = upstream.headers.get('content-type') || 'image/jpeg';

      if (photoByteCache.size >= 150) {
        const oldest = photoByteCache.keys().next().value;
        if (oldest) photoByteCache.delete(oldest);
      }
      photoByteCache.set(rawUrl, { buf, contentType });

      res.setHeader('Content-Type', contentType);
      res.setHeader('Cache-Control', 'public, max-age=86400');
      res.send(buf);
    } catch {
      res.status(502).end();
    }
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: process.env.DISABLE_HMR !== 'true' ? { server: httpServer } : false,
        ws: { server: httpServer },
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`Meritutka server running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
