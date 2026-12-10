import {
  AnomalyThresholds,
  VesselAnomaly,
  VesselCategory,
  VesselData,
} from '../types/maritime.ts';

export const DEFAULT_THRESHOLDS: AnomalyThresholds = {
  maxCargoSpeedKn: 21,
  maxAnySpeedKn: 30,
  maxDriftDeg: 35,
  staleMinutes: 20,
};

export interface CategoryMeta {
  id: VesselCategory;
  label: string;
  shortLabel: string;
  color: string;
  darkColor: string;
}

export const VESSEL_CATEGORIES: Record<VesselCategory, CategoryMeta> = {
  cargo: {
    id: 'cargo',
    label: 'Rahtialukset',
    shortLabel: 'Rahti',
    color: '#0284c7',
    darkColor: '#38bdf8',
  },
  tanker: {
    id: 'tanker',
    label: 'Säiliöalukset',
    shortLabel: 'Säiliö',
    color: '#dc2626',
    darkColor: '#f87171',
  },
  passenger: {
    id: 'passenger',
    label: 'Matkustaja-alukset',
    shortLabel: 'Matkustaja',
    color: '#2563eb',
    darkColor: '#60a5fa',
  },
  fishing: {
    id: 'fishing',
    label: 'Kalastusalukset',
    shortLabel: 'Kalastus',
    color: '#d97706',
    darkColor: '#fbbf24',
  },
  special: {
    id: 'special',
    label: 'Hinaajat & Erikois',
    shortLabel: 'Erikois',
    color: '#0d9488',
    darkColor: '#2dd4bf',
  },
  pleasure: {
    id: 'pleasure',
    label: 'Huviveneet & Purje',
    shortLabel: 'Huviveneet',
    color: '#16a34a',
    darkColor: '#4ade80',
  },
  other: {
    id: 'other',
    label: 'Muut alukset',
    shortLabel: 'Muut',
    color: '#64748b',
    darkColor: '#94a3b8',
  },
};

export function classifyShipType(shipType: number | undefined | null): VesselCategory {
  if (!shipType || shipType <= 0) return 'other';
  if (shipType === 30) return 'fishing';
  if ((shipType >= 31 && shipType <= 35) || (shipType >= 50 && shipType <= 59)) {
    return 'special';
  }
  if (shipType === 36 || shipType === 37) return 'pleasure';
  if (shipType >= 60 && shipType <= 69) return 'passenger';
  if (shipType >= 70 && shipType <= 79) return 'cargo';
  if (shipType >= 80 && shipType <= 89) return 'tanker';
  return 'other';
}

export function getShipTypeLabel(shipType: number): string {
  if (shipType === 30) return 'Kalastusalus';
  if (shipType === 31 || shipType === 32) return 'Hinaaja';
  if (shipType === 33) return 'Ruoppaaja';
  if (shipType === 34) return 'Sukellustukialus';
  if (shipType === 35) return 'Sota-alus';
  if (shipType === 36) return 'Purjealus';
  if (shipType === 37) return 'Huvivene';
  if (shipType >= 40 && shipType <= 49) return 'Nopea alus (HSC)';
  if (shipType === 50) return 'Luotsialus';
  if (shipType === 51) return 'Meripelastusalus (SAR)';
  if (shipType === 52) return 'Satamahinaaja';
  if (shipType === 55) return 'Viranomaisalus';
  if (shipType >= 60 && shipType <= 69) return 'Matkustaja-alus';
  if (shipType >= 70 && shipType <= 79) return 'Rahtialus';
  if (shipType >= 80 && shipType <= 89) return 'Säiliöalus';
  return 'Muu / Määrittelemätön';
}

export function getNavStatusLabel(navStat: number): string {
  switch (navStat) {
    case 0:
      return 'Kulkee konevoimalla';
    case 1:
      return 'Ankkurissa';
    case 2:
      return 'Ohjaamaton';
    case 3:
      return 'Ohjailukyvytön';
    case 4:
      return 'Syväyksen rajoittama';
    case 5:
      return 'Kiinnitetty laituriin';
    case 6:
      return 'Karilla';
    case 7:
      return 'Kalastamassa';
    case 8:
      return 'Kulkee purjeilla';
    case 11:
      return 'Hinaa perässä';
    case 12:
      return 'Työntää / hinaa';
    case 14:
      return 'AIS-SART / hätälähetin';
    case 15:
      return 'Määrittelemätön';
    default:
      return `Tila ${navStat}`;
  }
}

export function angleDiffDeg(a: number, b: number): number {
  const diff = Math.abs((a % 360) - (b % 360));
  return diff > 180 ? 360 - diff : diff;
}

export function formatCompassDirection(deg: number | null): string {
  if (deg === null || Number.isNaN(deg)) return '—';
  const dirs = ['P', 'Ko', 'I', 'Ka', 'E', 'Lo', 'L', 'Lu'];
  const idx = Math.round(((deg % 360) / 45)) % 8;
  return dirs[idx];
}

export function formatCoord(val: number, isLat: boolean): string {
  const hemi = isLat ? (val >= 0 ? 'N' : 'S') : val >= 0 ? 'E' : 'W';
  const abs = Math.abs(val);
  const deg = Math.floor(abs);
  const min = ((abs - deg) * 60).toFixed(3);
  return `${deg}° ${min}' ${hemi}`;
}

export function detectVesselAnomalies(
  vessels: VesselData[],
  thresholds: AnomalyThresholds = DEFAULT_THRESHOLDS,
  nowMs: number = Date.now(),
): VesselAnomaly[] {
  const anomalies: VesselAnomaly[] = [];

  for (const v of vessels) {
    // 1. Anchor / Moored while moving (Anchor dragging)
    if ((v.navStat === 1 || v.navStat === 5) && v.sog > 2.2) {
      anomalies.push({
        id: `${v.mmsi}-anchor_dragging`,
        mmsi: v.mmsi,
        vesselName: v.name,
        category: v.category,
        code: 'anchor_dragging',
        severity: 'critical',
        title: 'Ankkuri tai kiinnitys laahaa',
        description: `Alus ilmoittaa tilaksi "${getNavStatusLabel(v.navStat)}", mutta nopeus on ${v.sog.toFixed(1)} kn.`,
        metricValue: `${v.sog.toFixed(1)} kn`,
        timestamp: v.timestampExternal,
        lat: v.lat,
        lon: v.lon,
      });
    }

    // 2. Critical navigation status
    if (v.navStat === 2 || v.navStat === 6 || v.navStat === 14) {
      anomalies.push({
        id: `${v.mmsi}-critical_nav`,
        mmsi: v.mmsi,
        vesselName: v.name,
        category: v.category,
        code: 'critical_nav_status',
        severity: 'critical',
        title:
          v.navStat === 6
            ? 'Alus karilla'
            : v.navStat === 14
              ? 'AIS-hätälähetin aktiivinen'
              : 'Alus ohjaamaton',
        description: `AIS-navigointitila: ${getNavStatusLabel(v.navStat)} (nopeus ${v.sog.toFixed(1)} kn).`,
        metricValue: getNavStatusLabel(v.navStat),
        timestamp: v.timestampExternal,
        lat: v.lat,
        lon: v.lon,
      });
    } else if (v.navStat === 3 || v.navStat === 4) {
      anomalies.push({
        id: `${v.mmsi}-restricted_nav`,
        mmsi: v.mmsi,
        vesselName: v.name,
        category: v.category,
        code: 'critical_nav_status',
        severity: 'notice',
        title: getNavStatusLabel(v.navStat),
        description: `Erityishuomiota vaativa navigointitila nopeudella ${v.sog.toFixed(1)} kn.`,
        metricValue: `${v.sog.toFixed(1)} kn`,
        timestamp: v.timestampExternal,
        lat: v.lat,
        lon: v.lon,
      });
    }

    // 3. Excessive speed
    const isHeavy = v.category === 'cargo' || v.category === 'tanker';
    const speedLimit = isHeavy ? thresholds.maxCargoSpeedKn : thresholds.maxAnySpeedKn;
    if (v.sog > speedLimit && v.sog < 80) {
      anomalies.push({
        id: `${v.mmsi}-excessive_speed`,
        mmsi: v.mmsi,
        vesselName: v.name,
        category: v.category,
        code: 'excessive_speed',
        severity: v.sog > speedLimit + 8 ? 'critical' : 'warning',
        title: 'Poikkeavan korkea nopeus',
        description: `${VESSEL_CATEGORIES[v.category].shortLabel}-aluksen nopeus ${v.sog.toFixed(1)} kn ylittää rajan (${speedLimit} kn).`,
        metricValue: `${v.sog.toFixed(1)} kn`,
        timestamp: v.timestampExternal,
        lat: v.lat,
        lon: v.lon,
      });
    }

    // 4. Heading vs COG Drift
    if (
      v.sog >= 4.0 &&
      v.heading !== null &&
      v.heading >= 0 &&
      v.heading < 360 &&
      v.cog >= 0 &&
      v.cog < 360
    ) {
      const drift = angleDiffDeg(v.heading, v.cog);
      if (drift >= thresholds.maxDriftDeg) {
        anomalies.push({
          id: `${v.mmsi}-heading_cog_drift`,
          mmsi: v.mmsi,
          vesselName: v.name,
          category: v.category,
          code: 'heading_cog_drift',
          severity: drift >= 65 ? 'critical' : 'warning',
          title: 'Voimakas sorto tai suuntapoikkeama',
          description: `Keulakulma (${v.heading}°) ja kulkusuunta (${Math.round(v.cog)}°) eroavat ${Math.round(drift)}°.`,
          metricValue: `${Math.round(drift)}° ero`,
          timestamp: v.timestampExternal,
          lat: v.lat,
          lon: v.lon,
        });
      }
    }

    // 5. Sharp Turn / High ROT
    if (v.sog >= 3.0) {
      const highRot = v.rot !== null && Math.abs(v.rot) >= 30 && Math.abs(v.rot) < 126;
      const suddenCourse = v.courseDeltaDeg >= 55;
      if (highRot || suddenCourse) {
        anomalies.push({
          id: `${v.mmsi}-sharp_turn`,
          mmsi: v.mmsi,
          vesselName: v.name,
          category: v.category,
          code: 'sharp_turn',
          severity: 'warning',
          title: 'Äkillinen käännösliike',
          description: suddenCourse
            ? `Kulkusuunta muuttui ${Math.round(v.courseDeltaDeg)}° edellisestä päivityksestä.`
            : `Voimakas kääntymisnopeus (ROT ${v.rot}°/min) liikkeessä.`,
          metricValue: suddenCourse ? `Δ ${Math.round(v.courseDeltaDeg)}°` : `${v.rot}°/min`,
          timestamp: v.timestampExternal,
          lat: v.lat,
          lon: v.lon,
        });
      }
    }

    // 6. Stale signal while underway
    const ageMinutes = (nowMs - v.timestampExternal) / 60000;
    if (ageMinutes >= thresholds.staleMinutes && v.sog >= 3.0) {
      anomalies.push({
        id: `${v.mmsi}-stale_signal`,
        mmsi: v.mmsi,
        vesselName: v.name,
        category: v.category,
        code: 'stale_signal',
        severity: 'warning',
        title: 'Viivästynyt AIS-signaali',
        description: `Alus oli liikkeessä (${v.sog.toFixed(1)} kn), mutta viimeisestä sijaintisanomasta on ${Math.round(ageMinutes)} min.`,
        metricValue: `${Math.round(ageMinutes)} min`,
        timestamp: v.timestampExternal,
        lat: v.lat,
        lon: v.lon,
      });
    }
  }

  const severityRank = { critical: 0, warning: 1, notice: 2 };
  return anomalies.sort((a, b) => {
    const rankDiff = severityRank[a.severity] - severityRank[b.severity];
    if (rankDiff !== 0) return rankDiff;
    return b.timestamp - a.timestamp;
  });
}
