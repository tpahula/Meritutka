import React, { useState } from 'react';
import {
  AlertOctagon,
  AlertTriangle,
  Check,
  Info,
  MapPin,
  SlidersHorizontal,
} from 'lucide-react';
import {
  AnomalySeverity,
  AnomalyThresholds,
  VesselAnomaly,
} from '../types/maritime.ts';
import { DEFAULT_THRESHOLDS, VESSEL_CATEGORIES } from '../utils/ais.ts';

interface AnomalyFeedProps {
  anomalies: VesselAnomaly[];
  acknowledgedIds: Set<string>;
  onAcknowledge: (id: string) => void;
  onAcknowledgeAll: () => void;
  onSelectAnomaly: (anomaly: VesselAnomaly) => void;
  thresholds: AnomalyThresholds;
  onChangeThresholds: (next: AnomalyThresholds) => void;
  compact?: boolean;
}

export const AnomalyFeed: React.FC<AnomalyFeedProps> = ({
  anomalies,
  acknowledgedIds,
  onAcknowledge,
  onAcknowledgeAll,
  onSelectAnomaly,
  thresholds,
  onChangeThresholds,
  compact = false,
}) => {
  const [severityFilter, setSeverityFilter] = useState<'all' | AnomalySeverity>('all');
  const [showAcknowledged, setShowAcknowledged] = useState(false);
  const [showSettings, setShowSettings] = useState(false);

  const visibleAnomalies = anomalies.filter((a) => {
    if (!showAcknowledged && acknowledgedIds.has(a.id)) return false;
    if (severityFilter !== 'all' && a.severity !== severityFilter) return false;
    return true;
  });

  const criticalCount = anomalies.filter(
    (a) => a.severity === 'critical' && !acknowledgedIds.has(a.id),
  ).length;
  const warningCount = anomalies.filter(
    (a) => a.severity === 'warning' && !acknowledgedIds.has(a.id),
  ).length;
  const unackedCount = anomalies.filter((a) => !acknowledgedIds.has(a.id)).length;

  const renderSeverityIcon = (sev: AnomalySeverity) => {
    if (sev === 'critical') {
      return <AlertOctagon className="w-4 h-4 text-red-600 dark:text-red-400 shrink-0" />;
    }
    if (sev === 'warning') {
      return <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />;
    }
    return <Info className="w-4 h-4 text-sky-600 dark:text-sky-400 shrink-0" />;
  };

  const getSeverityLabel = (sev: AnomalySeverity) => {
    if (sev === 'critical') return 'Kriittinen';
    if (sev === 'warning') return 'Varoitus';
    return 'Huomio';
  };

  return (
    <div className="flex flex-col h-full">
      {/* Header & Controls */}
      <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h2 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
              Poikkeamahälytykset
            </h2>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 font-mono">
              {criticalCount} kriittistä · {warningCount} varoitusta
            </p>
          </div>
          <div className="flex items-center gap-1.5">
            {unackedCount > 0 && (
              <button
                type="button"
                onClick={onAcknowledgeAll}
                className="px-2.5 py-1 text-[11px] font-medium rounded-md border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                Kuittaa kaikki
              </button>
            )}
            <button
              type="button"
              onClick={() => setShowSettings((prev) => !prev)}
              className={`p-1.5 rounded-md border transition-colors cursor-pointer ${
                showSettings
                  ? 'border-sky-500/60 bg-sky-50 dark:bg-sky-950/60 text-sky-600 dark:text-sky-300'
                  : 'border-slate-200 dark:border-slate-700 text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
              title="Poikkeamien kynnysarvot"
              aria-label="Poikkeamien kynnysarvot"
            >
              <SlidersHorizontal className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {/* Severity Filter Segmented Buttons */}
        <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-slate-900/90 border border-slate-200/70 dark:border-slate-800">
          {(
            [
              { id: 'all', label: 'Kaikki' },
              { id: 'critical', label: 'Kriittinen' },
              { id: 'warning', label: 'Varoitus' },
              { id: 'notice', label: 'Huomio' },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setSeverityFilter(tab.id)}
              className={`flex-1 px-2 py-1 text-[11px] font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                severityFilter === tab.id
                  ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {/* Threshold Settings Drawer */}
        {showSettings && (
          <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/70 p-3 space-y-2.5 text-xs">
            <div className="flex items-center justify-between">
              <span className="font-semibold text-slate-800 dark:text-slate-200">
                Hälytysten kynnysarvot
              </span>
              <button
                type="button"
                onClick={() => onChangeThresholds(DEFAULT_THRESHOLDS)}
                className="text-[11px] text-sky-600 dark:text-sky-400 hover:underline cursor-pointer"
              >
                Palauta oletukset
              </button>
            </div>
            <label className="flex items-center justify-between gap-2 text-slate-600 dark:text-slate-300">
              <span>Rahti/säiliö maks. nopeus (kn)</span>
              <input
                type="number"
                min={10}
                max={45}
                value={thresholds.maxCargoSpeedKn}
                onChange={(e) =>
                  onChangeThresholds({
                    ...thresholds,
                    maxCargoSpeedKn: Number(e.target.value) || 21,
                  })
                }
                className="w-16 px-2 py-1 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono text-right text-slate-900 dark:text-slate-100"
              />
            </label>
            <label className="flex items-center justify-between gap-2 text-slate-600 dark:text-slate-300">
              <span>Suunta- ja keulaero (°)</span>
              <input
                type="number"
                min={15}
                max={90}
                value={thresholds.maxDriftDeg}
                onChange={(e) =>
                  onChangeThresholds({
                    ...thresholds,
                    maxDriftDeg: Number(e.target.value) || 35,
                  })
                }
                className="w-16 px-2 py-1 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono text-right text-slate-900 dark:text-slate-100"
              />
            </label>
            <label className="flex items-center justify-between gap-2 text-slate-600 dark:text-slate-300">
              <span>Viiveaika liikkeessä (min)</span>
              <input
                type="number"
                min={5}
                max={60}
                value={thresholds.staleMinutes}
                onChange={(e) =>
                  onChangeThresholds({
                    ...thresholds,
                    staleMinutes: Number(e.target.value) || 20,
                  })
                }
                className="w-16 px-2 py-1 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono text-right text-slate-900 dark:text-slate-100"
              />
            </label>
            <label className="flex items-center gap-2 pt-1 text-slate-600 dark:text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={showAcknowledged}
                onChange={(e) => setShowAcknowledged(e.target.checked)}
                className="rounded border-slate-300 dark:border-slate-700"
              />
              <span>Näytä kuitatut hälytykset</span>
            </label>
          </div>
        )}
      </div>

      {/* Alert List */}
      <div className="flex-1 overflow-y-auto maritime-scroll divide-y divide-slate-200 dark:divide-slate-800/80">
        {visibleAnomalies.length === 0 ? (
          <div className="px-5 py-10 text-center">
            <p className="text-sm font-medium text-slate-700 dark:text-slate-300">
              Ei aktiivisia poikkeamia
            </p>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              Kaikki valitut alukset kulkevat määritettyjen raja-arvojen sisällä.
            </p>
          </div>
        ) : (
          visibleAnomalies.slice(0, compact ? 60 : 200).map((a) => {
            const isAcked = acknowledgedIds.has(a.id);
            return (
              <div
                key={a.id}
                className={`px-4 py-3 transition-colors hover:bg-slate-50 dark:hover:bg-slate-800/40 ${
                  isAcked ? 'opacity-55' : ''
                }`}
              >
                <div className="flex items-start gap-2.5">
                  <div className="mt-0.5">{renderSeverityIcon(a.severity)}</div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => onSelectAnomaly(a)}
                        className="font-display text-xs font-semibold text-slate-900 dark:text-slate-100 hover:text-sky-600 dark:hover:text-sky-400 truncate text-left cursor-pointer"
                      >
                        {a.vesselName}
                      </button>
                      <span className="font-mono text-[11px] font-medium text-slate-700 dark:text-slate-300 shrink-0">
                        {a.metricValue}
                      </span>
                    </div>

                    <div className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400 flex items-center gap-1.5 flex-wrap">
                      <span
                        className={
                          a.severity === 'critical'
                            ? 'text-red-600 dark:text-red-400 font-medium'
                            : a.severity === 'warning'
                              ? 'text-amber-600 dark:text-amber-400 font-medium'
                              : 'text-sky-600 dark:text-sky-400 font-medium'
                        }
                      >
                        {getSeverityLabel(a.severity)}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>{a.title}</span>
                      <span aria-hidden="true">·</span>
                      <span>{VESSEL_CATEGORIES[a.category].shortLabel}</span>
                    </div>

                    {!compact && (
                      <p className="mt-1 text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                        {a.description}
                      </p>
                    )}

                    <div className="mt-2 flex items-center gap-3">
                      <button
                        type="button"
                        onClick={() => onSelectAnomaly(a)}
                        className="inline-flex items-center gap-1 text-[11px] font-medium text-sky-600 dark:text-sky-400 hover:underline cursor-pointer"
                      >
                        <MapPin className="w-3 h-3" />
                        <span>Näytä kartalla</span>
                      </button>
                      {!isAcked && (
                        <button
                          type="button"
                          onClick={() => onAcknowledge(a.id)}
                          className="inline-flex items-center gap-1 text-[11px] text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200 cursor-pointer"
                        >
                          <Check className="w-3 h-3" />
                          <span>Kuittaa</span>
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
};
