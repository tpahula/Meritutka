import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowDownUp,
  MapPin,
} from 'lucide-react';
import { VesselAnomaly, VesselData } from '../types/maritime.ts';
import {
  VESSEL_CATEGORIES,
  formatCompassDirection,
  getNavStatusLabel,
} from '../utils/ais.ts';

interface VesselTableProps {
  vessels: VesselData[];
  anomalyByMmsi: Map<number, VesselAnomaly[]>;
  selectedMmsi: number | null;
  onSelectVessel: (vessel: VesselData) => void;
}

type SortKey = 'name' | 'sog' | 'draught' | 'category' | 'anomalies';

export const VesselTable: React.FC<VesselTableProps> = ({
  vessels,
  anomalyByMmsi,
  selectedMmsi,
  onSelectVessel,
}) => {
  const [sortKey, setSortKey] = useState<SortKey>('sog');
  const [sortAsc, setSortAsc] = useState(false);

  const sortedVessels = useMemo(() => {
    const copy = [...vessels];
    copy.sort((a, b) => {
      let cmp = 0;
      if (sortKey === 'name') {
        cmp = a.name.localeCompare(b.name, 'fi');
      } else if (sortKey === 'sog') {
        cmp = a.sog - b.sog;
      } else if (sortKey === 'draught') {
        cmp = (a.draught ?? -1) - (b.draught ?? -1);
      } else if (sortKey === 'category') {
        cmp = VESSEL_CATEGORIES[a.category].label.localeCompare(
          VESSEL_CATEGORIES[b.category].label,
          'fi',
        );
      } else if (sortKey === 'anomalies') {
        const aCount = anomalyByMmsi.get(a.mmsi)?.length ?? 0;
        const bCount = anomalyByMmsi.get(b.mmsi)?.length ?? 0;
        cmp = aCount - bCount;
      }
      return sortAsc ? cmp : -cmp;
    });
    return copy.slice(0, 250);
  }, [vessels, sortKey, sortAsc, anomalyByMmsi]);

  const toggleSort = (key: SortKey) => {
    if (sortKey === key) {
      setSortAsc((prev) => !prev);
    } else {
      setSortKey(key);
      setSortAsc(key === 'name' || key === 'category');
    }
  };

  if (vessels.length === 0) {
    return (
      <div className="flex-1 flex items-center justify-center p-10 text-center">
        <div>
          <p className="text-sm font-medium text-slate-700 dark:text-slate-300">
            Hakuehdoilla ei löytynyt aluksia
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Muuta alustyyppisuodatinta tai tyhjennä hakukenttä nähdäksesi alukset.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="flex-1 overflow-auto maritime-scroll bg-white dark:bg-[#0B1120]">
      <table className="w-full text-left border-collapse text-xs">
        <thead className="sticky top-0 z-10 bg-slate-50 dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400">
          <tr>
            <th className="py-2.5 px-4 font-medium">
              <button
                type="button"
                onClick={() => toggleSort('name')}
                className="inline-flex items-center gap-1 hover:text-slate-900 dark:hover:text-slate-100 cursor-pointer"
              >
                <span>Alus / MMSI</span>
                <ArrowDownUp className="w-3 h-3" />
              </button>
            </th>
            <th className="py-2.5 px-4 font-medium">
              <button
                type="button"
                onClick={() => toggleSort('category')}
                className="inline-flex items-center gap-1 hover:text-slate-900 dark:hover:text-slate-100 cursor-pointer"
              >
                <span>Tyyppi</span>
                <ArrowDownUp className="w-3 h-3" />
              </button>
            </th>
            <th className="py-2.5 px-4 font-medium text-right">
              <button
                type="button"
                onClick={() => toggleSort('sog')}
                className="inline-flex items-center gap-1 hover:text-slate-900 dark:hover:text-slate-100 cursor-pointer"
              >
                <span>Nopeus (SOG)</span>
                <ArrowDownUp className="w-3 h-3" />
              </button>
            </th>
            <th className="py-2.5 px-4 font-medium text-right">Suunta (COG)</th>
            <th className="py-2.5 px-4 font-medium text-right">
              <button
                type="button"
                onClick={() => toggleSort('draught')}
                className="inline-flex items-center gap-1 hover:text-slate-900 dark:hover:text-slate-100 cursor-pointer"
              >
                <span>Syväys</span>
                <ArrowDownUp className="w-3 h-3" />
              </button>
            </th>
            <th className="py-2.5 px-4 font-medium">Määränpää</th>
            <th className="py-2.5 px-4 font-medium">Navigointitila</th>
            <th className="py-2.5 px-4 font-medium text-right">
              <button
                type="button"
                onClick={() => toggleSort('anomalies')}
                className="inline-flex items-center gap-1 hover:text-slate-900 dark:hover:text-slate-100 cursor-pointer"
              >
                <span>Poikkeamat</span>
                <ArrowDownUp className="w-3 h-3" />
              </button>
            </th>
            <th className="py-2.5 px-4 font-medium text-right">Toiminto</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-200/80 dark:divide-slate-800/80">
          {sortedVessels.map((v) => {
            const anomalies = anomalyByMmsi.get(v.mmsi) ?? [];
            const isSelected = v.mmsi === selectedMmsi;
            const catMeta = VESSEL_CATEGORIES[v.category];
            return (
              <tr
                key={v.mmsi}
                onClick={() => onSelectVessel(v)}
                className={`h-10 transition-colors cursor-pointer ${
                  isSelected
                    ? 'bg-sky-50/70 dark:bg-sky-950/30'
                    : 'hover:bg-slate-50 dark:hover:bg-slate-900/50'
                }`}
              >
                <td className="py-2 px-4">
                  <div className="font-display font-semibold text-slate-900 dark:text-slate-100">
                    {v.name}
                  </div>
                  <div className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
                    {v.mmsi}
                  </div>
                </td>
                <td className="py-2 px-4 text-slate-700 dark:text-slate-300">
                  {catMeta.label}
                </td>
                <td className="py-2 px-4 text-right font-mono font-medium text-slate-900 dark:text-slate-100">
                  {v.sog.toFixed(1)} kn
                </td>
                <td className="py-2 px-4 text-right font-mono text-slate-700 dark:text-slate-300">
                  {Math.round(v.cog)}° {formatCompassDirection(v.cog)}
                </td>
                <td className="py-2 px-4 text-right font-mono text-slate-700 dark:text-slate-300">
                  {v.draught !== null ? `${v.draught.toFixed(1)} m` : '—'}
                </td>
                <td className="py-2 px-4 font-mono text-slate-600 dark:text-slate-300">
                  {v.destination || '—'}
                </td>
                <td className="py-2 px-4 text-slate-600 dark:text-slate-300">
                  {getNavStatusLabel(v.navStat)}
                </td>
                <td className="py-2 px-4 text-right">
                  {anomalies.length > 0 ? (
                    <span className="inline-flex items-center gap-1 font-medium text-amber-600 dark:text-amber-400">
                      <AlertTriangle className="w-3.5 h-3.5" />
                      <span className="font-mono">{anomalies.length}</span>
                    </span>
                  ) : (
                    <span className="text-slate-400 dark:text-slate-500">Normaali</span>
                  )}
                </td>
                <td className="py-2 px-4 text-right">
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onSelectVessel(v);
                    }}
                    className="inline-flex items-center gap-1 text-sky-600 dark:text-sky-400 font-medium hover:underline whitespace-nowrap cursor-pointer"
                  >
                    <MapPin className="w-3 h-3" />
                    <span>Tarkastele</span>
                  </button>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
      {vessels.length > 250 && (
        <div className="px-4 py-2.5 text-[11px] text-slate-500 dark:text-slate-400 border-t border-slate-200 dark:border-slate-800">
          Näytetään 250 ensimmäistä alusta ({vessels.length} suodatettua yhteensä). Tarkenna hakua nähdäksesi muita aluksia.
        </div>
      )}
    </div>
  );
};
