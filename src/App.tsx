import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Moon,
  RefreshCw,
  Search,
  Sun,
  X,
} from 'lucide-react';
import {
  AisFeedResponse,
  AnomalyThresholds,
  MarineWeather,
  VesselAnomaly,
  VesselCategory,
  VesselData,
  VesselPhotoInfo,
} from './types/maritime.ts';
import {
  DEFAULT_THRESHOLDS,
  VESSEL_CATEGORIES,
  detectVesselAnomalies,
} from './utils/ais.ts';
import { MaritimeMap } from './components/MaritimeMap.tsx';
import { VesselDetailPanel } from './components/VesselDetailPanel.tsx';
import { AnomalyFeed } from './components/AnomalyFeed.tsx';
import { VesselTable } from './components/VesselTable.tsx';

type ActiveView = 'map' | 'vessels' | 'anomalies';

export default function App() {
  const [isDark, setIsDark] = useState(true);
  const [activeView, setActiveView] = useState<ActiveView>('map');

  // AIS feed state
  const [vessels, setVessels] = useState<VesselData[]>([]);
  const [feedUpdatedAt, setFeedUpdatedAt] = useState<string | null>(null);
  const [aisLoading, setAisLoading] = useState(true);
  const [aisRefreshing, setAisRefreshing] = useState(false);
  const [aisError, setAisError] = useState<string | null>(null);

  // Filters
  const [selectedCategory, setSelectedCategory] = useState<'all' | VesselCategory>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [onlyMoving, setOnlyMoving] = useState(false);
  const [onlyAnomalies, setOnlyAnomalies] = useState(false);

  // Anomalies
  const [thresholds, setThresholds] = useState<AnomalyThresholds>(DEFAULT_THRESHOLDS);
  const [acknowledgedIds, setAcknowledgedIds] = useState<Set<string>>(() => new Set());

  // Selected vessel & local weather
  const [selectedMmsi, setSelectedMmsi] = useState<number | null>(null);
  const [focusRequest, setFocusRequest] = useState<{
    lat: number;
    lon: number;
    zoom?: number;
    seq: number;
  } | null>(null);
  const [weatherCache, setWeatherCache] = useState<Record<number, MarineWeather>>({});
  const [weatherLoading, setWeatherLoading] = useState(false);
  const [weatherError, setWeatherError] = useState<string | null>(null);
  const [photoCache, setPhotoCache] = useState<Record<number, VesselPhotoInfo>>({});
  const [photoLoading, setPhotoLoading] = useState(false);

  // Sync theme class on <html>
  useEffect(() => {
    const root = document.documentElement;
    if (isDark) {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
  }, [isDark]);

  // Fetch AIS feed
  const fetchAis = useCallback(async (force = false) => {
    if (force) setAisRefreshing(true);
    try {
      const res = await fetch(`/api/ais${force ? '?force=1' : ''}`);
      if (!res.ok) {
        throw new Error('AIS-syötteen lataus epäonnistui');
      }
      const data = (await res.json()) as AisFeedResponse;
      setVessels(data.vessels);
      setFeedUpdatedAt(data.updatedAt);
      setAisError(null);

      // Select a default moving named vessel near Helsinki/Baltic on very first load
      setSelectedMmsi((prev) => {
        if (prev !== null) return prev;
        const candidate =
          data.vessels.find(
            (v) =>
              v.sog >= 8 &&
              v.name &&
              !v.name.startsWith('Alus ') &&
              v.lat >= 59.5 &&
              v.lat <= 60.5 &&
              v.lon >= 20 &&
              v.lon <= 26,
          ) ??
          data.vessels.find((v) => v.sog >= 5 && !v.name.startsWith('Alus ')) ??
          data.vessels[0];
        return candidate ? candidate.mmsi : null;
      });
    } catch (err) {
      setAisError(
        err instanceof Error ? err.message : 'Yhteys AIS-palvelimeen katkesi.',
      );
    } finally {
      setAisLoading(false);
      setAisRefreshing(false);
    }
  }, []);

  useEffect(() => {
    fetchAis(false);
    const interval = setInterval(() => fetchAis(false), 20000);
    return () => clearInterval(interval);
  }, [fetchAis]);

  // Compute anomalies across all vessels
  const allAnomalies = useMemo(
    () => detectVesselAnomalies(vessels, thresholds),
    [vessels, thresholds],
  );

  const anomalyByMmsi = useMemo(() => {
    const map = new Map<number, VesselAnomaly[]>();
    for (const a of allAnomalies) {
      const list = map.get(a.mmsi);
      if (list) list.push(a);
      else map.set(a.mmsi, [a]);
    }
    return map;
  }, [allAnomalies]);

  // Category counts (before type filter, respecting search/moving)
  const categoryCounts = useMemo(() => {
    const counts: Record<'all' | VesselCategory, number> = {
      all: vessels.length,
      cargo: 0,
      tanker: 0,
      passenger: 0,
      fishing: 0,
      special: 0,
      pleasure: 0,
      other: 0,
    };
    for (const v of vessels) {
      counts[v.category] += 1;
    }
    return counts;
  }, [vessels]);

  // Filtered vessels for map and table
  const filteredVessels = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return vessels.filter((v) => {
      if (selectedCategory !== 'all' && v.category !== selectedCategory) {
        return false;
      }
      if (onlyMoving && v.sog < 0.5) {
        return false;
      }
      if (onlyAnomalies && !anomalyByMmsi.has(v.mmsi)) {
        return false;
      }
      if (q) {
        const matchName = v.name.toLowerCase().includes(q);
        const matchMmsi = String(v.mmsi).includes(q);
        const matchDest = v.destination.toLowerCase().includes(q);
        const matchImo = v.imo ? String(v.imo).includes(q) : false;
        if (!matchName && !matchMmsi && !matchDest && !matchImo) {
          return false;
        }
      }
      return true;
    });
  }, [vessels, selectedCategory, onlyMoving, onlyAnomalies, searchQuery, anomalyByMmsi]);

  const selectedVessel = useMemo(
    () => vessels.find((v) => v.mmsi === selectedMmsi) ?? null,
    [vessels, selectedMmsi],
  );

  // Fetch local marine weather when selected vessel changes
  const loadWeatherForVessel = useCallback(async (vessel: VesselData) => {
    setWeatherLoading(true);
    setWeatherError(null);
    try {
      const res = await fetch(
        `/api/weather?lat=${vessel.lat.toFixed(4)}&lon=${vessel.lon.toFixed(4)}`,
      );
      if (!res.ok) {
        throw new Error('Säätietoja ei voitu noutaa');
      }
      const weather = (await res.json()) as MarineWeather;
      setWeatherCache((prev) => ({ ...prev, [vessel.mmsi]: weather }));
    } catch (err) {
      setWeatherError(
        err instanceof Error ? err.message : 'Säähaku epäonnistui',
      );
    } finally {
      setWeatherLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!selectedVessel) return;
    if (!weatherCache[selectedVessel.mmsi]) {
      loadWeatherForVessel(selectedVessel);
    } else {
      setWeatherError(null);
    }
  }, [selectedVessel, weatherCache, loadWeatherForVessel]);

  useEffect(() => {
    if (!selectedVessel) return;
    if (photoCache[selectedVessel.mmsi]) {
      setPhotoLoading(false);
      return;
    }

    let cancelled = false;
    setPhotoLoading(true);
    const params = new URLSearchParams({
      mmsi: String(selectedVessel.mmsi),
      name: selectedVessel.name,
    });
    if (selectedVessel.imo) {
      params.set('imo', String(selectedVessel.imo));
    }

    fetch(`/api/vessel-photo?${params.toString()}`)
      .then((res) => (res.ok ? (res.json() as Promise<VesselPhotoInfo>) : null))
      .then((data) => {
        if (!cancelled && data) {
          setPhotoCache((prev) => ({ ...prev, [selectedVessel.mmsi]: data }));
        }
      })
      .catch(() => {
        // Fallback to category image automatically
      })
      .finally(() => {
        if (!cancelled) setPhotoLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [selectedVessel, photoCache]);

  const handleSelectVessel = useCallback((vessel: VesselData, zoom?: number) => {
    setSelectedMmsi(vessel.mmsi);
    setFocusRequest({
      lat: vessel.lat,
      lon: vessel.lon,
      zoom,
      seq: Date.now(),
    });
  }, []);

  const handleSelectAnomaly = useCallback(
    (anomaly: VesselAnomaly) => {
      setSelectedMmsi(anomaly.mmsi);
      setActiveView('map');
      setFocusRequest({
        lat: anomaly.lat,
        lon: anomaly.lon,
        zoom: 11,
        seq: Date.now(),
      });
    },
    [],
  );

  const handleAcknowledge = useCallback((id: string) => {
    setAcknowledgedIds((prev) => {
      const next = new Set(prev);
      next.add(id);
      return next;
    });
  }, []);

  const handleAcknowledgeAll = useCallback(() => {
    setAcknowledgedIds(new Set(allAnomalies.map((a) => a.id)));
  }, [allAnomalies]);

  const unackedAnomalyCount = useMemo(
    () => allAnomalies.filter((a) => !acknowledgedIds.has(a.id)).length,
    [allAnomalies, acknowledgedIds],
  );

  const formattedUpdated = feedUpdatedAt
    ? new Date(feedUpdatedAt).toLocaleTimeString('fi-FI', {
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
      })
    : '—';

  return (
    <div className="flex flex-col h-screen w-screen overflow-hidden bg-slate-50 text-slate-900 dark:bg-[#0B1120] dark:text-slate-100">
      {/* Top Navigation Bar — 3-Zone Contract */}
      <header className="h-14 shrink-0 flex items-center justify-between gap-8 px-5 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A]">
        {/* Zone 1: Single-line brand wordmark */}
        <a
          href="/"
          onClick={(e) => {
            e.preventDefault();
            setActiveView('map');
          }}
          className="font-display text-lg font-bold tracking-tight text-slate-900 dark:text-slate-50 whitespace-nowrap shrink-0"
        >
          Meritutka
        </a>

        {/* Zone 2: Clean single-line navigation links */}
        <nav
          aria-label="Päänäkymät"
          className="flex items-center gap-6 text-sm font-medium"
        >
          <button
            type="button"
            onClick={() => setActiveView('map')}
            className={`py-1 transition-colors whitespace-nowrap shrink-0 cursor-pointer border-b-2 ${
              activeView === 'map'
                ? 'border-sky-500 text-slate-900 dark:text-white'
                : 'border-transparent text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
            }`}
          >
            Karttanäkymä
          </button>
          <button
            type="button"
            onClick={() => setActiveView('vessels')}
            className={`py-1 transition-colors whitespace-nowrap shrink-0 cursor-pointer border-b-2 ${
              activeView === 'vessels'
                ? 'border-sky-500 text-slate-900 dark:text-white'
                : 'border-transparent text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
            }`}
          >
            Alusluettelo
          </button>
          <button
            type="button"
            onClick={() => setActiveView('anomalies')}
            className={`py-1 transition-colors whitespace-nowrap shrink-0 cursor-pointer border-b-2 flex items-center gap-1.5 ${
              activeView === 'anomalies'
                ? 'border-sky-500 text-slate-900 dark:text-white'
                : 'border-transparent text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
            }`}
          >
            <span>Poikkeamat</span>
            {unackedAnomalyCount > 0 && (
              <span className="font-mono text-xs text-amber-600 dark:text-amber-400">
                ({unackedAnomalyCount})
              </span>
            )}
          </button>
        </nav>

        {/* Zone 3: 1 primary action */}
        <div className="shrink-0">
          <button
            type="button"
            onClick={() => fetchAis(true)}
            disabled={aisRefreshing}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-lg bg-sky-600 hover:bg-sky-500 text-white transition-colors whitespace-nowrap shrink-0 disabled:opacity-60 cursor-pointer"
          >
            <RefreshCw
              className={`w-3.5 h-3.5 ${aisRefreshing ? 'animate-spin' : ''}`}
            />
            <span>Päivitä AIS</span>
          </button>
        </div>
      </header>

      {/* Workspace Filter & Telemetry Toolbar */}
      <div className="shrink-0 px-5 py-2.5 border-b border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-[#0B1120] flex flex-wrap items-center justify-between gap-3">
        {/* Search + Ship Type Filters */}
        <div className="flex flex-wrap items-center gap-2.5 flex-1 min-w-0">
          <div className="relative w-60 max-w-full shrink-0">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Hae alus, MMSI tai määränpää"
              className="w-full pl-8 pr-7 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:border-sky-500"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
                aria-label="Tyhjennä haku"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          {/* Interactive Ship Type Segmented Filter */}
          <div
            role="group"
            aria-label="Suodata aluksia tyypin mukaan"
            className="flex items-center gap-1 p-1 rounded-lg bg-slate-200/70 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 overflow-x-auto max-w-full"
          >
            <button
              type="button"
              onClick={() => setSelectedCategory('all')}
              className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                selectedCategory === 'all'
                  ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              Kaikki <span className="font-mono opacity-75">{categoryCounts.all}</span>
            </button>
            {(
              ['cargo', 'tanker', 'passenger', 'fishing', 'special', 'pleasure', 'other'] as const
            ).map((cat) => {
              const meta = VESSEL_CATEGORIES[cat];
              const isActive = selectedCategory === cat;
              return (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setSelectedCategory(cat)}
                  className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    isActive
                      ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 shadow-xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                  }`}
                >
                  {meta.shortLabel}{' '}
                  <span className="font-mono opacity-75">{categoryCounts[cat]}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Secondary Workspace Controls (Quick toggles, Stats, Theme) */}
        <div className="flex items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={() => setOnlyMoving((prev) => !prev)}
            className={`px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              onlyMoving
                ? 'border-sky-500/60 bg-sky-50 dark:bg-sky-950/60 text-sky-700 dark:text-sky-300'
                : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            Vain liikkeessä
          </button>

          <button
            type="button"
            onClick={() => setOnlyAnomalies((prev) => !prev)}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              onlyAnomalies
                ? 'border-amber-500/60 bg-amber-50 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300'
                : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            <AlertTriangle className="w-3.5 h-3.5" />
            <span>Vain poikkeamat</span>
          </button>

          <div className="hidden xl:flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400 pl-2 border-l border-slate-200 dark:border-slate-800">
            <span className="font-mono">{filteredVessels.length}</span>
            <span>alusta</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono">{formattedUpdated}</span>
          </div>

          <button
            type="button"
            onClick={() => setIsDark((prev) => !prev)}
            className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white transition-colors cursor-pointer"
            title={isDark ? 'Vaihda vaaleaan karttaan' : 'Vaihda tummaan karttaan'}
            aria-label={isDark ? 'Vaihda vaaleaan karttaan' : 'Vaihda tummaan karttaan'}
          >
            {isDark ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
          </button>
        </div>
      </div>

      {/* Error Banner if AIS fails */}
      {aisError && (
        <div className="shrink-0 px-5 py-2 bg-red-50 dark:bg-red-950/50 border-b border-red-200 dark:border-red-900 text-xs text-red-700 dark:text-red-300 flex items-center justify-between gap-4">
          <span>{aisError}</span>
          <button
            type="button"
            onClick={() => fetchAis(true)}
            className="font-semibold underline cursor-pointer"
          >
            Yritä uudelleen
          </button>
        </div>
      )}

      {/* Main Content Workspace */}
      <main className="flex-1 flex min-h-0 overflow-hidden">
        {activeView === 'map' && (
          <>
            {/* Left Sidebar: Live Anomaly Feed */}
            <div className="hidden lg:flex w-76 shrink-0 flex-col border-r border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A]">
              <AnomalyFeed
                anomalies={allAnomalies}
                acknowledgedIds={acknowledgedIds}
                onAcknowledge={handleAcknowledge}
                onAcknowledgeAll={handleAcknowledgeAll}
                onSelectAnomaly={handleSelectAnomaly}
                thresholds={thresholds}
                onChangeThresholds={setThresholds}
                compact
              />
            </div>

            {/* Center Viewport: Live Maritime Map */}
            <div className="relative flex-1 min-w-0 h-full">
              <MaritimeMap
                vessels={filteredVessels}
                selectedMmsi={selectedMmsi}
                anomalyByMmsi={anomalyByMmsi}
                onSelectVessel={(v) => handleSelectVessel(v)}
                focusRequest={focusRequest}
                isDark={isDark}
              />
              {aisLoading && vessels.length === 0 && (
                <div className="pointer-events-none absolute top-4 left-4 z-[460] flex items-center gap-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-white/90 dark:bg-slate-900/90 backdrop-blur-sm px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 shadow-sm">
                  <RefreshCw className="w-3.5 h-3.5 text-sky-500 animate-spin" />
                  <span>Ladataan AIS-sijainteja...</span>
                </div>
              )}
            </div>

            {/* Right Panel: Selected Vessel & Local Marine Weather */}
            {selectedVessel && (
              <div className="w-full sm:w-90 shrink-0 h-full absolute sm:static inset-0 z-[500]">
                <VesselDetailPanel
                  vessel={selectedVessel}
                  anomalies={anomalyByMmsi.get(selectedVessel.mmsi) ?? []}
                  weather={weatherCache[selectedVessel.mmsi] ?? null}
                  weatherLoading={weatherLoading}
                  weatherError={weatherError}
                  vesselPhoto={photoCache[selectedVessel.mmsi] ?? null}
                  photoLoading={photoLoading}
                  onRetryWeather={() => loadWeatherForVessel(selectedVessel)}
                  onCenterMap={(v) => handleSelectVessel(v, 12)}
                  onClose={() => setSelectedMmsi(null)}
                />
              </div>
            )}
          </>
        )}

        {activeView === 'vessels' && (
          <div className="flex-1 flex min-w-0 min-h-0">
            <VesselTable
              vessels={filteredVessels}
              anomalyByMmsi={anomalyByMmsi}
              selectedMmsi={selectedMmsi}
              onSelectVessel={(v) => {
                handleSelectVessel(v, 11);
                setActiveView('map');
              }}
            />
          </div>
        )}

        {activeView === 'anomalies' && (
          <div className="flex-1 flex min-w-0 min-h-0 bg-white dark:bg-[#0F172A]">
            <div className="w-full max-w-4xl mx-auto border-x border-slate-200 dark:border-slate-800 h-full">
              <AnomalyFeed
                anomalies={allAnomalies}
                acknowledgedIds={acknowledgedIds}
                onAcknowledge={handleAcknowledge}
                onAcknowledgeAll={handleAcknowledgeAll}
                onSelectAnomaly={handleSelectAnomaly}
                thresholds={thresholds}
                onChangeThresholds={setThresholds}
              />
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
