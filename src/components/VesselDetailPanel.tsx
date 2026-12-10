import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Anchor,
  ArrowDownRight,
  ArrowUpRight,
  Camera,
  Cloud,
  CloudRain,
  Compass,
  ExternalLink,
  Eye,
  Gauge,
  MapPin,
  Minus,
  Navigation,
  RefreshCw,
  ShieldAlert,
  Ship,
  Thermometer,
  Waves,
  Wind,
  X,
} from 'lucide-react';
import {
  MarineWeather,
  VesselAnomaly,
  VesselCategory,
  VesselData,
  VesselPhotoInfo,
} from '../types/maritime.ts';
import {
  VESSEL_CATEGORIES,
  formatCompassDirection,
  formatCoord,
  getNavStatusLabel,
  getShipTypeLabel,
} from '../utils/ais.ts';

const CATEGORY_IMAGES: Record<VesselCategory, string> = {
  cargo: '/src/assets/images/vessel_cargo_1796896146333.jpg',
  tanker: '/src/assets/images/vessel_tanker_1796896146758.jpg',
  passenger: '/src/assets/images/vessel_passenger_1796896146975.jpg',
  fishing: '/src/assets/images/vessel_fishing_1796896148793.jpg',
  special: '/src/assets/images/vessel_special_1796896149028.jpg',
  pleasure: '/src/assets/images/vessel_pleasure_1796896147532.jpg',
  other: '/src/assets/images/vessel_cargo_1796896146333.jpg',
};

interface VesselDetailPanelProps {
  vessel: VesselData;
  anomalies: VesselAnomaly[];
  weather: MarineWeather | null;
  weatherLoading: boolean;
  weatherError: string | null;
  vesselPhoto: VesselPhotoInfo | null;
  photoLoading: boolean;
  onRetryWeather: () => void;
  onCenterMap: (vessel: VesselData) => void;
  onClose: () => void;
}

export const VesselDetailPanel: React.FC<VesselDetailPanelProps> = ({
  vessel,
  anomalies,
  weather,
  weatherLoading,
  weatherError,
  vesselPhoto,
  photoLoading,
  onRetryWeather,
  onCenterMap,
  onClose,
}) => {
  const [realImgFailed, setRealImgFailed] = useState(false);
  const [fallbackImgFailed, setFallbackImgFailed] = useState(false);

  useEffect(() => {
    setRealImgFailed(false);
    setFallbackImgFailed(false);
  }, [vessel.mmsi, vesselPhoto?.imageUrl]);

  const categoryMeta = VESSEL_CATEGORIES[vessel.category];
  const ageMin = Math.max(
    0,
    Math.round((Date.now() - vessel.timestampExternal) / 60000),
  );
  const hasRealPhoto = Boolean(
    vesselPhoto?.found && vesselPhoto.imageUrl && !realImgFailed,
  );
  const activeImageSrc = hasRealPhoto
    ? vesselPhoto!.imageUrl!
    : CATEGORY_IMAGES[vessel.category];

  return (
    <aside
      aria-label="Aluksen tiedot ja paikallinen sää"
      className="flex flex-col h-full bg-white dark:bg-[#0F172A] border-l border-slate-200 dark:border-slate-800 overflow-hidden"
    >
      {/* Header */}
      <div className="flex items-start justify-between gap-3 px-5 py-4 border-b border-slate-200 dark:border-slate-800">
        <div className="min-w-0">
          <div className="text-xs text-slate-500 dark:text-slate-400 flex items-center gap-1.5 flex-wrap">
            <span>{categoryMeta.label}</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono">MMSI {vessel.mmsi}</span>
            {vessel.imo && (
              <>
                <span aria-hidden="true">·</span>
                <span className="font-mono">IMO {vessel.imo}</span>
              </>
            )}
          </div>
          <h2 className="mt-1 font-display text-lg font-semibold text-slate-900 dark:text-slate-50 truncate">
            {vessel.name}
          </h2>
          <div className="mt-0.5 text-xs text-slate-500 dark:text-slate-400 flex items-center gap-2">
            <span>{getShipTypeLabel(vessel.shipType)}</span>
            {vessel.callSign && (
              <>
                <span aria-hidden="true">·</span>
                <span className="font-mono">{vessel.callSign}</span>
              </>
            )}
          </div>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={() => onCenterMap(vessel)}
            className="p-2 rounded-lg text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
            title="Keskitä kartta alukseen"
            aria-label="Keskitä kartta alukseen"
          >
            <MapPin className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-lg text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
            title="Sulje aluspaneeli"
            aria-label="Sulje aluspaneeli"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Scrollable Body */}
      <div className="flex-1 overflow-y-auto maritime-scroll divide-y divide-slate-200 dark:divide-slate-800">
        {/* Vessel Photo Section */}
        <section className="relative aspect-[16/9] w-full bg-slate-900 overflow-hidden shrink-0">
          {!fallbackImgFailed ? (
            <img
              src={activeImageSrc}
              alt={`${vessel.name} (${categoryMeta.label})`}
              referrerPolicy="no-referrer"
              onError={() => {
                if (hasRealPhoto) {
                  setRealImgFailed(true);
                } else {
                  setFallbackImgFailed(true);
                }
              }}
              className="w-full h-full object-cover"
            />
          ) : (
            <div className="w-full h-full flex flex-col items-center justify-center bg-gradient-to-br from-slate-800 to-slate-950 text-slate-400">
              <Ship className="w-8 h-8 mb-1.5 opacity-70" />
              <span className="text-xs font-medium">{vessel.name}</span>
            </div>
          )}

          {/* Scrim for high-contrast caption */}
          <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/85 via-black/45 to-transparent px-4 pt-8 pb-2.5 flex items-end justify-between gap-2 text-[11px] text-slate-200">
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 font-medium text-white">
                <Camera className="w-3 h-3 shrink-0 text-sky-400" />
                <span className="truncate">
                  {photoLoading && !hasRealPhoto
                    ? 'Haetaan aluskuvaa...'
                    : hasRealPhoto
                      ? 'Valokuva · Wikimedia Commons'
                      : `Tyyppikuva · ${categoryMeta.label}`}
                </span>
              </div>
              {hasRealPhoto && vesselPhoto?.author && (
                <div className="text-[10px] text-slate-300 truncate mt-0.5">
                  {vesselPhoto.author}
                  {vesselPhoto.license ? ` · ${vesselPhoto.license}` : ''}
                </div>
              )}
            </div>

            {hasRealPhoto && vesselPhoto?.pageUrl && (
              <a
                href={vesselPhoto.pageUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 text-[10px] text-sky-300 hover:text-sky-200 hover:underline shrink-0"
                title="Avaa kuvan tiedot Wikimedia Commonsissa"
              >
                <span>Lähde</span>
                <ExternalLink className="w-2.5 h-2.5" />
              </a>
            )}
          </div>
        </section>

        {/* Active Anomalies Section */}
        {anomalies.length > 0 && (
          <section className="px-5 py-4 bg-red-50/50 dark:bg-red-950/20">
            <h3 className="text-xs font-semibold text-red-700 dark:text-red-400 flex items-center gap-1.5">
              <ShieldAlert className="w-4 h-4 shrink-0" />
              <span>Havaitut poikkeamat ({anomalies.length})</span>
            </h3>
            <ul className="mt-2.5 space-y-2.5">
              {anomalies.map((a) => (
                <li
                  key={a.id}
                  className="rounded-lg border border-red-200/80 dark:border-red-900/60 bg-white dark:bg-slate-900/70 px-3 py-2.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                      {a.title}
                    </span>
                    <span
                      className={`text-[11px] font-mono font-medium shrink-0 ${
                        a.severity === 'critical'
                          ? 'text-red-600 dark:text-red-400'
                          : a.severity === 'warning'
                            ? 'text-amber-600 dark:text-amber-400'
                            : 'text-sky-600 dark:text-sky-400'
                      }`}
                    >
                      {a.severity === 'critical'
                        ? 'Kriittinen'
                        : a.severity === 'warning'
                          ? 'Varoitus'
                          : 'Huomio'}
                      {' · '}
                      {a.metricValue}
                    </span>
                  </div>
                  <p className="mt-1 text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                    {a.description}
                  </p>
                </li>
              ))}
            </ul>
          </section>
        )}

        {/* Navigation Telemetry Section */}
        <section className="px-5 py-4">
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-semibold text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
              <Navigation className="w-3.5 h-3.5 text-sky-500" />
              <span>Navigointitiedot</span>
            </h3>
            <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
              {ageMin === 0 ? 'Juuri päivitetty' : `${ageMin} min sitten`}
            </span>
          </div>

          <div className="mt-3 grid grid-cols-3 gap-3">
            <div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400">
                Nopeus (SOG)
              </div>
              <div className="mt-0.5 font-mono text-base font-semibold text-slate-900 dark:text-slate-50">
                {vessel.sog.toFixed(1)} <span className="text-xs font-normal text-slate-500">kn</span>
              </div>
            </div>
            <div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400">
                Suunta (COG)
              </div>
              <div className="mt-0.5 font-mono text-base font-semibold text-slate-900 dark:text-slate-50">
                {Math.round(vessel.cog)}°{' '}
                <span className="text-xs font-normal text-slate-500">
                  {formatCompassDirection(vessel.cog)}
                </span>
              </div>
            </div>
            <div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400">
                Keula (HDG)
              </div>
              <div className="mt-0.5 font-mono text-base font-semibold text-slate-900 dark:text-slate-50">
                {vessel.heading !== null ? `${vessel.heading}°` : '—'}
              </div>
            </div>
          </div>

          <dl className="mt-4 space-y-2 text-xs">
            <div className="flex items-center justify-between gap-4">
              <dt className="text-slate-500 dark:text-slate-400">Navigointitila</dt>
              <dd className="font-medium text-slate-900 dark:text-slate-100 text-right">
                {getNavStatusLabel(vessel.navStat)}
              </dd>
            </div>
            <div className="flex items-center justify-between gap-4">
              <dt className="text-slate-500 dark:text-slate-400">Määränpää</dt>
              <dd className="font-mono font-medium text-slate-900 dark:text-slate-100 text-right">
                {vessel.destination || 'Ei ilmoitettu'}
              </dd>
            </div>
            <div className="flex items-center justify-between gap-4">
              <dt className="text-slate-500 dark:text-slate-400">Koordinaatit</dt>
              <dd className="font-mono text-slate-800 dark:text-slate-200 text-right">
                {formatCoord(vessel.lat, true)} · {formatCoord(vessel.lon, false)}
              </dd>
            </div>
            <div className="flex items-center justify-between gap-4">
              <dt className="text-slate-500 dark:text-slate-400">Mitat ja syväys</dt>
              <dd className="font-mono text-slate-800 dark:text-slate-200 text-right">
                {vessel.length ? `${vessel.length} × ${vessel.width ?? '?'} m` : '—'}
                {vessel.draught ? ` · syväys ${vessel.draught} m` : ''}
              </dd>
            </div>
          </dl>
        </section>

        {/* Local Weather & Marine Conditions at Vessel Position */}
        <section className="px-5 py-4">
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-semibold text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
              <Cloud className="w-3.5 h-3.5 text-sky-500" />
              <span>Sijaintikohdan merisää</span>
            </h3>
            {weather && (
              <span className="text-[11px] text-slate-500 dark:text-slate-400">
                {weather.weatherDescription}
              </span>
            )}
          </div>

          {weatherLoading && !weather && (
            <div className="mt-3 space-y-2.5 animate-pulse">
              <div className="h-10 rounded-lg bg-slate-100 dark:bg-slate-800/70" />
              <div className="grid grid-cols-2 gap-2.5">
                <div className="h-14 rounded-lg bg-slate-100 dark:bg-slate-800/70" />
                <div className="h-14 rounded-lg bg-slate-100 dark:bg-slate-800/70" />
              </div>
            </div>
          )}

          {weatherError && !weather && (
            <div className="mt-3 rounded-lg border border-slate-200 dark:border-slate-800 p-3 text-xs text-slate-600 dark:text-slate-300 flex items-center justify-between gap-2">
              <span>{weatherError}</span>
              <button
                type="button"
                onClick={onRetryWeather}
                className="inline-flex items-center gap-1 text-sky-600 dark:text-sky-400 font-medium hover:underline shrink-0 cursor-pointer"
              >
                <RefreshCw className="w-3 h-3" />
                <span>Yritä uudelleen</span>
              </button>
            </div>
          )}

          {weather && (
            <div className="mt-3 space-y-3">
              {/* Weather Hazards if present */}
              {weather.hazards.length > 0 && (
                <div className="space-y-1.5">
                  {weather.hazards.map((h, idx) => (
                    <div
                      key={idx}
                      className={`rounded-lg border px-3 py-2 text-xs flex items-start gap-2 ${
                        h.severity === 'critical'
                          ? 'border-red-200 dark:border-red-900/60 bg-red-50/70 dark:bg-red-950/30 text-red-800 dark:text-red-300'
                          : 'border-amber-200 dark:border-amber-900/60 bg-amber-50/70 dark:bg-amber-950/30 text-amber-800 dark:text-amber-300'
                      }`}
                    >
                      <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                      <div>
                        <div className="font-semibold">{h.title}</div>
                        <div className="opacity-90 mt-0.5">{h.detail}</div>
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {/* Weather Metrics Grid (clean flat 1px bordered cells, no nested cards) */}
              <div className="grid grid-cols-2 gap-px bg-slate-200 dark:bg-slate-800 rounded-lg overflow-hidden border border-slate-200 dark:border-slate-800">
                <div className="bg-white dark:bg-slate-900/80 p-3">
                  <div className="flex items-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400">
                    <Thermometer className="w-3.5 h-3.5 text-slate-400" />
                    <span>Lämpötila</span>
                  </div>
                  <div className="mt-1 font-mono text-sm font-semibold text-slate-900 dark:text-slate-100">
                    {weather.temperatureC !== null ? `${weather.temperatureC.toFixed(1)} °C` : '—'}
                  </div>
                </div>

                <div className="bg-white dark:bg-slate-900/80 p-3">
                  <div className="flex items-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400">
                    <Wind className="w-3.5 h-3.5 text-slate-400" />
                    <span>Tuuli ({weather.windDirectionLabel})</span>
                  </div>
                  <div className="mt-1 font-mono text-sm font-semibold text-slate-900 dark:text-slate-100">
                    {weather.windSpeedMs !== null
                      ? `${weather.windSpeedMs.toFixed(1)} m/s`
                      : '—'}
                    {weather.windSpeedKn !== null && (
                      <span className="ml-1 text-[11px] font-normal text-slate-500">
                        ({weather.windSpeedKn} kn)
                      </span>
                    )}
                  </div>
                </div>

                <div className="bg-white dark:bg-slate-900/80 p-3">
                  <div className="flex items-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400">
                    <Compass className="w-3.5 h-3.5 text-slate-400" />
                    <span>Puuskat & Suunta</span>
                  </div>
                  <div className="mt-1 font-mono text-sm font-semibold text-slate-900 dark:text-slate-100">
                    {weather.windGustsMs !== null ? `${weather.windGustsMs.toFixed(1)} m/s` : '—'}
                    {weather.windDirectionDeg !== null && (
                      <span className="ml-1.5 text-[11px] font-normal text-slate-500">
                        {Math.round(weather.windDirectionDeg)}°
                      </span>
                    )}
                  </div>
                </div>

                <div className="bg-white dark:bg-slate-900/80 p-3">
                  <div className="flex items-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400">
                    <Waves className="w-3.5 h-3.5 text-slate-400" />
                    <span>Aallokko</span>
                  </div>
                  <div className="mt-1 font-mono text-sm font-semibold text-slate-900 dark:text-slate-100">
                    {weather.waveHeightM !== null ? `${weather.waveHeightM.toFixed(1)} m` : 'Suojainen'}
                    {weather.wavePeriodS !== null && (
                      <span className="ml-1.5 text-[11px] font-normal text-slate-500">
                        {weather.wavePeriodS.toFixed(1)} s
                      </span>
                    )}
                  </div>
                </div>

                <div className="bg-white dark:bg-slate-900/80 p-3">
                  <div className="flex items-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400">
                    <Gauge className="w-3.5 h-3.5 text-slate-400" />
                    <span>Ilmanpaine</span>
                  </div>
                  <div className="mt-1 font-mono text-sm font-semibold text-slate-900 dark:text-slate-100">
                    {weather.pressureHpa !== null ? `${Math.round(weather.pressureHpa)} hPa` : '—'}
                  </div>
                </div>

                <div className="bg-white dark:bg-slate-900/80 p-3">
                  <div className="flex items-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400">
                    <Eye className="w-3.5 h-3.5 text-slate-400" />
                    <span>Näkyvyys</span>
                  </div>
                  <div className="mt-1 font-mono text-sm font-semibold text-slate-900 dark:text-slate-100">
                    {weather.visibilityM !== null
                      ? weather.visibilityM >= 1000
                        ? `${(weather.visibilityM / 1000).toFixed(1)} km`
                        : `${Math.round(weather.visibilityM)} m`
                      : '—'}
                  </div>
                </div>
              </div>

              <div className="flex items-center justify-between text-[11px] text-slate-400 dark:text-slate-500">
                <span className="flex items-center gap-1">
                  <CloudRain className="w-3 h-3" />
                  <span>Open-Meteo Marine & Sää</span>
                </span>
                <span className="font-mono">
                  {new Date(weather.fetchedAt).toLocaleTimeString('fi-FI', {
                    hour: '2-digit',
                    minute: '2-digit',
                  })}
                </span>
              </div>
            </div>
          )}
        </section>

        {/* Bathymetry, Ship Draught & Under Keel Clearance (Syvyystiedot) */}
        <section className="px-5 py-4">
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-semibold text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
              <Anchor className="w-3.5 h-3.5 text-sky-500" />
              <span>Syvyys ja kölinvaravesi</span>
            </h3>
            {weather?.depthSource && (
              <span className="text-[11px] text-slate-500 dark:text-slate-400 truncate max-w-[140px]">
                {weather.depthSource}
              </span>
            )}
          </div>

          {(() => {
            const seabed = weather?.seabedDepthM ?? null;
            const seaLvl = weather?.seaLevelM ?? 0;
            const effectiveDepth =
              seabed !== null ? Number(Math.max(0, seabed + seaLvl).toFixed(1)) : null;
            const draught = vessel.draught;
            const ukc =
              effectiveDepth !== null && draught !== null
                ? Number((effectiveDepth - draught).toFixed(1))
                : null;
            const isMooredOrAnchored = vessel.navStat === 1 || vessel.navStat === 5;
            const isLowUkc = ukc !== null && ukc < 2.0 && !isMooredOrAnchored && vessel.sog >= 1.5;

            return (
              <div className="mt-3 space-y-2.5">
                {isLowUkc && (
                  <div className="rounded-lg border border-amber-200 dark:border-amber-900/60 bg-amber-50/70 dark:bg-amber-950/30 px-3 py-2 text-xs text-amber-800 dark:text-amber-300 flex items-start gap-2">
                    <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                    <div>
                      <div className="font-semibold">Matala kölinvaravesi (UKC)</div>
                      <div className="opacity-90 mt-0.5">
                        Arvioitu varavesi kölin alla on vain {ukc.toFixed(1)} m (syväys {draught} m).
                      </div>
                    </div>
                  </div>
                )}

                <div className="grid grid-cols-2 gap-px bg-slate-200 dark:bg-slate-800 rounded-lg overflow-hidden border border-slate-200 dark:border-slate-800">
                  <div className="bg-white dark:bg-slate-900/80 p-3">
                    <div className="text-[11px] text-slate-500 dark:text-slate-400">
                      Aluksen syväys (AIS)
                    </div>
                    <div className="mt-1 font-mono text-sm font-semibold text-slate-900 dark:text-slate-100">
                      {draught !== null ? `${draught.toFixed(1)} m` : 'Ei ilmoitettu'}
                    </div>
                  </div>

                  <div className="bg-white dark:bg-slate-900/80 p-3">
                    <div className="text-[11px] text-slate-500 dark:text-slate-400">
                      Merenpohjan syvyys
                    </div>
                    <div className="mt-1 font-mono text-sm font-semibold text-slate-900 dark:text-slate-100">
                      {seabed !== null ? `${seabed.toFixed(1)} m` : 'Satama / matalikko'}
                    </div>
                  </div>

                  <div className="bg-white dark:bg-slate-900/80 p-3">
                    <div className="text-[11px] text-slate-500 dark:text-slate-400">
                      Todellinen vesisyvyys
                    </div>
                    <div className="mt-1 font-mono text-sm font-semibold text-slate-900 dark:text-slate-100">
                      {effectiveDepth !== null ? `${effectiveDepth.toFixed(1)} m` : '—'}
                    </div>
                  </div>

                  <div className="bg-white dark:bg-slate-900/80 p-3">
                    <div className="text-[11px] text-slate-500 dark:text-slate-400">
                      Kölinvaravesi (UKC)
                    </div>
                    <div
                      className={`mt-1 font-mono text-sm font-semibold ${
                        ukc === null
                          ? 'text-slate-900 dark:text-slate-100'
                          : ukc < 1.5
                            ? 'text-amber-600 dark:text-amber-400'
                            : 'text-emerald-600 dark:text-emerald-400'
                      }`}
                    >
                      {ukc !== null ? `${ukc.toFixed(1)} m` : '—'}
                    </div>
                  </div>
                </div>
              </div>
            );
          })()}
        </section>

        {/* Sea Level & Tide Forecast (Merenkorkeus & Vuorovesi) */}
        <section className="px-5 py-4">
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-semibold text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
              <Waves className="w-3.5 h-3.5 text-sky-500" />
              <span>Merenkorkeus ja vuorovesi</span>
            </h3>
            {weather?.seaLevelTrend && (
              <span className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-600 dark:text-slate-300">
                {weather.seaLevelTrend === 'rising' ? (
                  <>
                    <ArrowUpRight className="w-3.5 h-3.5 text-sky-500" />
                    <span>Nouseva</span>
                  </>
                ) : weather.seaLevelTrend === 'falling' ? (
                  <>
                    <ArrowDownRight className="w-3.5 h-3.5 text-amber-500" />
                    <span>Laskeva</span>
                  </>
                ) : (
                  <>
                    <Minus className="w-3.5 h-3.5 text-slate-400" />
                    <span>Tasainen</span>
                  </>
                )}
              </span>
            )}
          </div>

          {weather && (weather.seaLevelM !== null || weather.tideSummary) ? (
            <div className="mt-3 space-y-3">
              <div className="grid grid-cols-2 gap-px bg-slate-200 dark:bg-slate-800 rounded-lg overflow-hidden border border-slate-200 dark:border-slate-800">
                <div className="bg-white dark:bg-slate-900/80 p-3">
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">
                    Merenkorkeus (MSL)
                  </div>
                  <div className="mt-1 font-mono text-sm font-semibold text-slate-900 dark:text-slate-100">
                    {weather.seaLevelM !== null
                      ? `${weather.seaLevelM >= 0 ? '+' : ''}${Math.round(weather.seaLevelM * 100)} cm`
                      : '—'}
                    {weather.seaLevelChange3hCm !== null && (
                      <span className="ml-1.5 text-[11px] font-normal text-slate-500">
                        ({weather.seaLevelChange3hCm >= 0 ? '+' : ''}
                        {weather.seaLevelChange3hCm} cm / 3h)
                      </span>
                    )}
                  </div>
                </div>

                <div className="bg-white dark:bg-slate-900/80 p-3">
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">
                    Merivirta
                  </div>
                  <div className="mt-1 font-mono text-sm font-semibold text-slate-900 dark:text-slate-100">
                    {weather.oceanCurrentSpeedMs !== null
                      ? `${weather.oceanCurrentSpeedMs.toFixed(2)} m/s`
                      : '—'}
                    {weather.oceanCurrentDirDeg !== null && (
                      <span className="ml-1.5 text-[11px] font-normal text-slate-500">
                        {formatCompassDirection(weather.oceanCurrentDirDeg)}
                      </span>
                    )}
                  </div>
                </div>

                {weather.tideSummary && (
                  <>
                    <div className="bg-white dark:bg-slate-900/80 p-3">
                      <div className="text-[11px] text-slate-500 dark:text-slate-400">
                        Seuraava ylävesi
                      </div>
                      <div className="mt-1 font-mono text-sm font-semibold text-slate-900 dark:text-slate-100">
                        {weather.tideSummary.nextHighCm !== null
                          ? `${weather.tideSummary.nextHighCm >= 0 ? '+' : ''}${weather.tideSummary.nextHighCm} cm`
                          : '—'}
                        {weather.tideSummary.nextHighTime && (
                          <span className="ml-1.5 text-[11px] font-normal text-slate-500">
                            klo {weather.tideSummary.nextHighTime.slice(11, 16)}
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="bg-white dark:bg-slate-900/80 p-3">
                      <div className="text-[11px] text-slate-500 dark:text-slate-400">
                        Seuraava alavesi
                      </div>
                      <div className="mt-1 font-mono text-sm font-semibold text-slate-900 dark:text-slate-100">
                        {weather.tideSummary.nextLowCm !== null
                          ? `${weather.tideSummary.nextLowCm >= 0 ? '+' : ''}${weather.tideSummary.nextLowCm} cm`
                          : '—'}
                        {weather.tideSummary.nextLowTime && (
                          <span className="ml-1.5 text-[11px] font-normal text-slate-500">
                            klo {weather.tideSummary.nextLowTime.slice(11, 16)}
                          </span>
                        )}
                      </div>
                    </div>
                  </>
                )}
              </div>

              {/* 24h Sea Level & Tide Curve */}
              {weather.tideSummary && weather.tideSummary.series24h.length > 2 && (() => {
                const pts = weather.tideSummary.series24h;
                const minV = Math.min(0, weather.tideSummary.min24hCm) - 4;
                const maxV = Math.max(0, weather.tideSummary.max24hCm) + 4;
                const span = Math.max(10, maxV - minV);
                const w = 280;
                const h = 64;
                const zeroY = h - ((0 - minV) / span) * h;

                const coords = pts.map((p, idx) => {
                  const x = (idx / (pts.length - 1)) * w;
                  const y = h - ((p.cm - minV) / span) * h;
                  return { x, y };
                });

                const linePath = coords
                  .map((c, idx) => `${idx === 0 ? 'M' : 'L'} ${c.x.toFixed(1)} ${c.y.toFixed(1)}`)
                  .join(' ');
                const areaPath = `${linePath} L ${w} ${h} L 0 ${h} Z`;

                return (
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400">
                      <span>24 h vedenkorkeusennuste</span>
                      <span className="font-mono">
                        Vaihtelu {weather.tideSummary.range24hCm} cm
                      </span>
                    </div>
                    <svg
                      viewBox={`0 0 ${w} ${h}`}
                      className="w-full h-16 rounded-md bg-slate-50 dark:bg-slate-900/70 border border-slate-200 dark:border-slate-800"
                      role="img"
                      aria-label="24 tunnin merenkorkeus- ja vuorovesikäyrä"
                    >
                      <line
                        x1="0"
                        y1={zeroY}
                        x2={w}
                        y2={zeroY}
                        stroke="currentColor"
                        className="text-slate-300 dark:text-slate-700"
                        strokeDasharray="3 3"
                        strokeWidth="1"
                      />
                      <path d={areaPath} className="fill-sky-500/15" />
                      <path
                        d={linePath}
                        fill="none"
                        stroke="#0ea5e9"
                        strokeWidth="1.75"
                        strokeLinejoin="round"
                      />
                      <circle cx={coords[0].x} cy={coords[0].y} r="3" fill="#0ea5e9" />
                    </svg>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
                      {vessel.lat >= 53.5 &&
                      vessel.lat <= 66.2 &&
                      vessel.lon >= 10 &&
                      vessel.lon <= 30.5 &&
                      weather.tideSummary.range24hCm < 35
                        ? 'Itämerellä tähtitieteellinen vuorovesi on heikko (~2–5 cm); merenkorkeuden vaihtelu johtuu pääosin tuulesta ja ilmanpaineesta.'
                        : `Vuorovesi- ja vedenkorkeusvaihtelu seuraavan 24 h aikana ${weather.tideSummary.min24hCm}…${weather.tideSummary.max24hCm} cm (MSL).`}
                    </p>
                  </div>
                );
              })()}
            </div>
          ) : (
            <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">
              {weatherLoading
                ? 'Ladataan merenkorkeus- ja vuorovesitietoja...'
                : 'Merenkorkeustietoa ei saatavilla tälle sijainnille.'}
            </p>
          )}
        </section>

        {/* Quick Technical Footer */}
        <section className="px-5 py-3 text-[11px] text-slate-500 dark:text-slate-400 flex items-center justify-between">
          <span className="flex items-center gap-1.5">
            <Ship className="w-3.5 h-3.5" />
            <span>AIS-koodi {vessel.shipType || '—'}</span>
          </span>
          <span className="font-mono">
            ROT {vessel.rot !== null ? `${vessel.rot}°/min` : '—'}
          </span>
        </section>
      </div>
    </aside>
  );
};
