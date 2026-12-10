import React, { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import {
  Compass,
  Crosshair,
  Layers,
  Minus,
  Plus,
} from 'lucide-react';
import { AnomalySeverity, VesselAnomaly, VesselData } from '../types/maritime.ts';
import { VESSEL_CATEGORIES } from '../utils/ais.ts';

interface MaritimeMapProps {
  vessels: VesselData[];
  selectedMmsi: number | null;
  anomalyByMmsi: Map<number, VesselAnomaly[]>;
  onSelectVessel: (vessel: VesselData) => void;
  focusRequest: { lat: number; lon: number; zoom?: number; seq: number } | null;
  isDark: boolean;
}

interface ProjectedVessel {
  vessel: VesselData;
  x: number;
  y: number;
}

function getHighestSeverity(list: VesselAnomaly[] | undefined): AnomalySeverity | null {
  if (!list || list.length === 0) return null;
  if (list.some((a) => a.severity === 'critical')) return 'critical';
  if (list.some((a) => a.severity === 'warning')) return 'warning';
  return 'notice';
}

export const MaritimeMap: React.FC<MaritimeMapProps> = ({
  vessels,
  selectedMmsi,
  anomalyByMmsi,
  onSelectVessel,
  focusRequest,
  isDark,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const baseLayerRef = useRef<L.TileLayer | null>(null);
  const seamarkLayerRef = useRef<L.TileLayer | null>(null);
  const projectedRef = useRef<ProjectedVessel[]>([]);

  const [showSeamarks, setShowSeamarks] = useState(true);
  const [mapStyle, setMapStyle] = useState<'osm' | 'ocean'>('osm');
  const [hoveredInfo, setHoveredInfo] = useState<{
    vessel: VesselData;
    x: number;
    y: number;
    severity: AnomalySeverity | null;
  } | null>(null);

  // Keep latest props accessible inside Leaflet/Canvas callbacks
  const latestPropsRef = useRef({
    vessels,
    selectedMmsi,
    anomalyByMmsi,
    onSelectVessel,
    isDark,
  });
  latestPropsRef.current = {
    vessels,
    selectedMmsi,
    anomalyByMmsi,
    onSelectVessel,
    isDark,
  };

  const drawCanvas = () => {
    const map = mapRef.current;
    const canvas = canvasRef.current;
    if (!map || !canvas) return;

    const size = map.getSize();
    const dpr = window.devicePixelRatio || 1;
    if (canvas.width !== size.x * dpr || canvas.height !== size.y * dpr) {
      canvas.width = size.x * dpr;
      canvas.height = size.y * dpr;
      canvas.style.width = `${size.x}px`;
      canvas.style.height = `${size.y}px`;
    }

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, size.x, size.y);

    const {
      vessels: currentVessels,
      selectedMmsi: currentSelected,
      anomalyByMmsi: currentAnomalies,
      isDark: dark,
    } = latestPropsRef.current;

    const zoom = map.getZoom();
    const bounds = map.getBounds().pad(0.15);
    const projected: ProjectedVessel[] = [];

    const drawArrowOrDot = (
      v: VesselData,
      x: number,
      y: number,
      isSelected: boolean,
      severity: AnomalySeverity | null,
    ) => {
      const catMeta = VESSEL_CATEGORIES[v.category];
      const fillColor = dark ? catMeta.darkColor : catMeta.color;
      const isMoving = v.sog >= 0.4;
      const scale = zoom >= 11 ? 1.2 : zoom >= 8 ? 1.0 : 0.82;

      // Draw wake trail when zoomed in or selected
      if ((isSelected || zoom >= 10) && v.trail && v.trail.length > 1) {
        ctx.save();
        ctx.beginPath();
        v.trail.forEach((pt, idx) => {
          const p = map.latLngToContainerPoint([pt[0], pt[1]]);
          if (idx === 0) ctx.moveTo(p.x, p.y);
          else ctx.lineTo(p.x, p.y);
        });
        ctx.strokeStyle = dark
          ? 'rgba(148, 163, 184, 0.35)'
          : 'rgba(51, 65, 85, 0.35)';
        ctx.lineWidth = isSelected ? 1.75 : 1;
        ctx.setLineDash([3, 3]);
        ctx.stroke();
        ctx.restore();
      }

      // Draw anomaly outer ring
      if (severity) {
        ctx.save();
        ctx.beginPath();
        const ringRadius = (isSelected ? 14 : 10) * scale;
        ctx.arc(x, y, ringRadius, 0, Math.PI * 2);
        ctx.strokeStyle =
          severity === 'critical'
            ? '#ef4444'
            : severity === 'warning'
              ? '#f59e0b'
              : '#38bdf8';
        ctx.lineWidth = severity === 'critical' ? 2 : 1.5;
        ctx.stroke();
        ctx.restore();
      }

      // Draw selected reticle
      if (isSelected) {
        ctx.save();
        ctx.beginPath();
        ctx.arc(x, y, 16, 0, Math.PI * 2);
        ctx.strokeStyle = dark ? '#f8fafc' : '#0f172a';
        ctx.lineWidth = 1.5;
        ctx.stroke();
        ctx.restore();
      }

      // Draw speed vector line if moving and zoomed in or selected
      if (isMoving && (zoom >= 9 || isSelected)) {
        const angleRad = ((v.cog - 90) * Math.PI) / 180;
        const vecLen = Math.min(36, 8 + v.sog * 1.1) * scale;
        ctx.save();
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(x + Math.cos(angleRad) * vecLen, y + Math.sin(angleRad) * vecLen);
        ctx.strokeStyle = fillColor;
        ctx.globalAlpha = 0.75;
        ctx.lineWidth = 1.25;
        ctx.stroke();
        ctx.restore();
      }

      // Draw ship silhouette / diamond
      ctx.save();
      ctx.translate(x, y);
      if (isMoving) {
        const course = v.heading !== null ? v.heading : v.cog;
        ctx.rotate((course * Math.PI) / 180);
        const s = (isSelected ? 7.5 : 5.6) * scale;
        ctx.beginPath();
        ctx.moveTo(0, -s * 1.35); // bow
        ctx.lineTo(s * 0.8, s * 0.9); // starboard stern
        ctx.lineTo(0, s * 0.45); // notch
        ctx.lineTo(-s * 0.8, s * 0.9); // port stern
        ctx.closePath();
      } else {
        const r = (isSelected ? 5.5 : 3.8) * scale;
        ctx.beginPath();
        ctx.arc(0, 0, r, 0, Math.PI * 2);
      }

      ctx.fillStyle = fillColor;
      ctx.fill();
      ctx.lineWidth = isSelected ? 1.5 : 1;
      ctx.strokeStyle = dark ? '#0b1120' : '#ffffff';
      ctx.stroke();
      ctx.restore();

      // Draw vessel name label at high zoom or when selected
      if (isSelected || zoom >= 12) {
        ctx.save();
        ctx.font = isSelected
          ? '600 11px "Plus Jakarta Sans", sans-serif'
          : '500 10px "DM Sans", sans-serif';
        const label = v.name;
        const textWidth = ctx.measureText(label).width;
        const lx = x + 11;
        const ly = y + 4;
        ctx.fillStyle = dark
          ? 'rgba(15, 23, 42, 0.82)'
          : 'rgba(255, 255, 255, 0.88)';
        ctx.fillRect(lx - 4, ly - 10, textWidth + 8, 14);
        ctx.fillStyle = dark ? '#f1f5f9' : '#0f172a';
        ctx.fillText(label, lx, ly);
        ctx.restore();
      }
    };

    // First pass: regular vessels, store selected/anomalous to draw on top
    const deferred: { v: VesselData; x: number; y: number; sev: AnomalySeverity | null }[] = [];

    for (const v of currentVessels) {
      if (!bounds.contains([v.lat, v.lon])) continue;
      const pt = map.latLngToContainerPoint([v.lat, v.lon]);
      projected.push({ vessel: v, x: pt.x, y: pt.y });

      const sev = getHighestSeverity(currentAnomalies.get(v.mmsi));
      if (v.mmsi === currentSelected || sev !== null) {
        deferred.push({ v, x: pt.x, y: pt.y, sev });
      } else {
        drawArrowOrDot(v, pt.x, pt.y, false, null);
      }
    }

    // Second pass: anomalous first, then selected on very top
    deferred.sort((a, b) => {
      if (a.v.mmsi === currentSelected) return 1;
      if (b.v.mmsi === currentSelected) return -1;
      return 0;
    });

    for (const item of deferred) {
      drawArrowOrDot(
        item.v,
        item.x,
        item.y,
        item.v.mmsi === currentSelected,
        item.sev,
      );
    }

    projectedRef.current = projected;
  };

  // Initialize Leaflet map once
  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const map = L.map(containerRef.current, {
      center: [60.05, 23.4],
      zoom: 7,
      minZoom: 4,
      maxZoom: 17,
      zoomControl: false,
      preferCanvas: true,
    });

    const baseLayer = L.tileLayer('/api/tiles/osm/{z}/{x}/{y}.png', {
      attribution:
        '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> · AIS: Fintraffic',
      maxZoom: 19,
      className: 'meritutka-base-tiles',
    }).addTo(map);

    const seamarkLayer = L.tileLayer('/api/tiles/seamark/{z}/{x}/{y}.png', {
      attribution: 'Merimerkit: OpenSeaMap',
      maxZoom: 18,
      opacity: 0.9,
    }).addTo(map);

    mapRef.current = map;
    baseLayerRef.current = baseLayer;
    seamarkLayerRef.current = seamarkLayer;

    const redraw = () => {
      requestAnimationFrame(drawCanvas);
    };

    map.on('move', redraw);
    map.on('zoom', redraw);
    map.on('resize', redraw);
    map.on('viewreset', redraw);

    // Ensure Leaflet recalculates dimensions whenever sidebar/inspector opens or window resizes
    const resizeObserver = new ResizeObserver(() => {
      map.invalidateSize({ animate: false });
      redraw();
    });
    resizeObserver.observe(containerRef.current);

    const findNearestVessel = (clientX: number, clientY: number): ProjectedVessel | null => {
      const canvas = canvasRef.current;
      if (!canvas) return null;
      const rect = canvas.getBoundingClientRect();
      const px = clientX - rect.left;
      const py = clientY - rect.top;

      let best: ProjectedVessel | null = null;
      let bestDistSq = 15 * 15; // 15px click/hover radius

      for (const item of projectedRef.current) {
        const dx = item.x - px;
        const dy = item.y - py;
        const d2 = dx * dx + dy * dy;
        if (d2 <= bestDistSq) {
          bestDistSq = d2;
          best = item;
        }
      }
      return best;
    };

    map.on('mousemove', (e: L.LeafletMouseEvent) => {
      const hit = findNearestVessel(e.originalEvent.clientX, e.originalEvent.clientY);
      if (hit) {
        map.getContainer().style.cursor = 'pointer';
        const sev = getHighestSeverity(
          latestPropsRef.current.anomalyByMmsi.get(hit.vessel.mmsi),
        );
        setHoveredInfo({
          vessel: hit.vessel,
          x: hit.x,
          y: hit.y,
          severity: sev,
        });
      } else {
        map.getContainer().style.cursor = '';
        setHoveredInfo(null);
      }
    });

    map.on('mouseout', () => {
      setHoveredInfo(null);
    });

    map.on('click', (e: L.LeafletMouseEvent) => {
      const hit = findNearestVessel(e.originalEvent.clientX, e.originalEvent.clientY);
      if (hit) {
        latestPropsRef.current.onSelectVessel(hit.vessel);
      }
    });

    drawCanvas();

    return () => {
      resizeObserver.disconnect();
      map.remove();
      mapRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Update base map style (OSM vs ESRI Ocean bathymetry)
  useEffect(() => {
    if (!baseLayerRef.current) return;
    baseLayerRef.current.setUrl(
      mapStyle === 'ocean'
        ? '/api/tiles/ocean/{z}/{x}/{y}.png'
        : '/api/tiles/osm/{z}/{x}/{y}.png',
    );
  }, [mapStyle]);

  // Redraw vessel colors when theme changes
  useEffect(() => {
    drawCanvas();
  }, [isDark]);

  // Toggle seamarks layer
  useEffect(() => {
    const map = mapRef.current;
    const seamark = seamarkLayerRef.current;
    if (!map || !seamark) return;

    if (showSeamarks) {
      if (!map.hasLayer(seamark)) seamark.addTo(map);
    } else {
      if (map.hasLayer(seamark)) map.removeLayer(seamark);
    }
  }, [showSeamarks]);

  // Redraw canvas when vessels, selection, or anomalies update
  useEffect(() => {
    drawCanvas();
  }, [vessels, selectedMmsi, anomalyByMmsi]);

  // Handle programmatic pan/zoom requests (e.g. clicking an alert or table row)
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !focusRequest) return;
    map.flyTo([focusRequest.lat, focusRequest.lon], focusRequest.zoom ?? 11, {
      duration: 0.65,
    });
  }, [focusRequest]);

  return (
    <div className="absolute inset-0 overflow-hidden">
      <div ref={containerRef} className="w-full h-full z-0" />

      {/* High-FPS Canvas Ship Layer */}
      <canvas
        ref={canvasRef}
        className="pointer-events-none absolute inset-0 z-[400]"
      />

      {/* Hover Tooltip */}
      {hoveredInfo && (
        <div
          className="pointer-events-none absolute z-[450] -translate-x-1/2 -translate-y-full pb-3"
          style={{ left: hoveredInfo.x, top: hoveredInfo.y }}
        >
          <div className="rounded-lg border border-slate-200 dark:border-slate-700/80 bg-white/95 dark:bg-slate-900/95 px-3 py-2 shadow-lg backdrop-blur-sm text-xs min-w-[190px]">
            <div className="font-display font-semibold text-slate-900 dark:text-slate-100 truncate max-w-[220px]">
              {hoveredInfo.vessel.name}
            </div>
            <div className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
              <span>{VESSEL_CATEGORIES[hoveredInfo.vessel.category].shortLabel}</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono">{hoveredInfo.vessel.sog.toFixed(1)} kn</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono">{Math.round(hoveredInfo.vessel.cog)}°</span>
              {hoveredInfo.vessel.draught !== null && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono">{hoveredInfo.vessel.draught.toFixed(1)} m</span>
                </>
              )}
            </div>
            {hoveredInfo.severity && (
              <div
                className={`mt-1 text-[11px] font-medium ${
                  hoveredInfo.severity === 'critical'
                    ? 'text-red-600 dark:text-red-400'
                    : hoveredInfo.severity === 'warning'
                      ? 'text-amber-600 dark:text-amber-400'
                      : 'text-sky-600 dark:text-sky-400'
                }`}
              >
                {hoveredInfo.severity === 'critical'
                  ? 'Kriittinen poikkeama havaittu'
                  : hoveredInfo.severity === 'warning'
                    ? 'Poikkeamahälytys aktiivinen'
                    : 'Erityinen navigointitila'}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Map Toolbar Controls */}
      <div className="absolute top-4 right-4 z-[450] flex flex-col gap-2">
        <div className="flex flex-col rounded-lg border border-slate-200 dark:border-slate-800 bg-white/90 dark:bg-slate-900/90 backdrop-blur-sm overflow-hidden shadow-sm">
          <button
            type="button"
            onClick={() => mapRef.current?.zoomIn()}
            className="p-2.5 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors border-b border-slate-200 dark:border-slate-800 cursor-pointer"
            title="Lähennä karttaa"
            aria-label="Lähennä karttaa"
          >
            <Plus className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => mapRef.current?.zoomOut()}
            className="p-2.5 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors border-b border-slate-200 dark:border-slate-800 cursor-pointer"
            title="Loitonna karttaa"
            aria-label="Loitonna karttaa"
          >
            <Minus className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() =>
              mapRef.current?.flyTo([60.05, 23.4], 7, { duration: 0.6 })
            }
            className="p-2.5 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
            title="Keskitä Itämerelle"
            aria-label="Keskitä Itämerelle"
          >
            <Crosshair className="w-4 h-4" />
          </button>
        </div>

        <button
          type="button"
          onClick={() => setShowSeamarks((prev) => !prev)}
          className={`flex items-center gap-2 px-3 py-2 rounded-lg border text-xs font-medium backdrop-blur-sm transition-colors shadow-sm whitespace-nowrap shrink-0 cursor-pointer ${
            showSeamarks
              ? 'border-sky-500/50 bg-sky-50/95 text-sky-800 dark:bg-sky-950/90 dark:text-sky-200'
              : 'border-slate-200 dark:border-slate-800 bg-white/90 dark:bg-slate-900/90 text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
          }`}
          title="Näytä tai piilota OpenSeaMap-merimerkit"
        >
          <Layers className="w-3.5 h-3.5" />
          <span>Merimerkit</span>
        </button>

        <button
          type="button"
          onClick={() => setMapStyle((prev) => (prev === 'osm' ? 'ocean' : 'osm'))}
          className="flex items-center gap-2 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-white/90 dark:bg-slate-900/90 text-slate-700 dark:text-slate-200 hover:text-slate-900 dark:hover:text-white text-xs font-medium backdrop-blur-sm transition-colors shadow-sm whitespace-nowrap shrink-0 cursor-pointer"
          title="Vaihda karttapohja (Peruskartta / Syvyyskartta)"
        >
          <Compass className="w-3.5 h-3.5 text-sky-500" />
          <span>{mapStyle === 'osm' ? 'Peruskartta' : 'Syvyyskartta'}</span>
        </button>
      </div>

      {/* Compact Map Legend (Bottom Left) */}
      <div className="absolute bottom-4 left-4 z-[450] hidden sm:flex items-center gap-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-white/90 dark:bg-slate-900/90 backdrop-blur-sm px-3 py-2 text-[11px] text-slate-600 dark:text-slate-300 shadow-sm">
        <span className="flex items-center gap-1.5 font-medium text-slate-800 dark:text-slate-100">
          <Compass className="w-3.5 h-3.5 text-sky-500" />
          <span>Alustyypit:</span>
        </span>
        {(['cargo', 'tanker', 'passenger', 'fishing', 'special', 'pleasure'] as const).map(
          (cat) => {
            const meta = VESSEL_CATEGORIES[cat];
            return (
              <span key={cat} className="flex items-center gap-1.5 whitespace-nowrap">
                <span
                  className="inline-block w-2.5 h-2.5 rounded-xs"
                  style={{ backgroundColor: isDark ? meta.darkColor : meta.color }}
                />
                <span>{meta.shortLabel}</span>
              </span>
            );
          },
        )}
      </div>
    </div>
  );
};
