export type VesselCategory =
  | 'cargo'
  | 'tanker'
  | 'passenger'
  | 'fishing'
  | 'special'
  | 'pleasure'
  | 'other';

export type AnomalySeverity = 'critical' | 'warning' | 'notice';

export type AnomalyCode =
  | 'excessive_speed'
  | 'heading_cog_drift'
  | 'sharp_turn'
  | 'critical_nav_status'
  | 'anchor_dragging'
  | 'stale_signal';

export interface VesselAnomaly {
  id: string;
  mmsi: number;
  vesselName: string;
  category: VesselCategory;
  code: AnomalyCode;
  severity: AnomalySeverity;
  title: string;
  description: string;
  metricValue: string;
  timestamp: number;
  lat: number;
  lon: number;
}

export interface VesselData {
  mmsi: number;
  name: string;
  callSign: string;
  imo: number | null;
  destination: string;
  shipType: number;
  category: VesselCategory;
  draught: number | null; // meters
  length: number | null; // meters
  width: number | null; // meters
  lat: number;
  lon: number;
  sog: number; // knots
  cog: number; // degrees 0-360
  heading: number | null; // 0-359 or null if 511
  rot: number | null; // deg/min or null if -128
  navStat: number;
  timestampExternal: number; // epoch ms
  courseDeltaDeg: number; // change since last poll
  trail?: [number, number][]; // recent positions [lat, lon]
}

export interface AisFeedResponse {
  updatedAt: string;
  source: 'digitraffic' | 'cached';
  totalCount: number;
  vessels: VesselData[];
}

export interface SeaLevelPoint {
  time: string;
  cm: number;
}

export interface TideSummary {
  min24hCm: number;
  max24hCm: number;
  range24hCm: number;
  nextHighTime: string | null;
  nextHighCm: number | null;
  nextLowTime: string | null;
  nextLowCm: number | null;
  series24h: SeaLevelPoint[];
}

export interface MarineWeather {
  lat: number;
  lon: number;
  fetchedAt: string;
  temperatureC: number | null;
  windSpeedMs: number | null;
  windSpeedKn: number | null;
  windGustsMs: number | null;
  windDirectionDeg: number | null;
  windDirectionLabel: string;
  pressureHpa: number | null;
  visibilityM: number | null;
  weatherCode: number | null;
  weatherDescription: string;
  waveHeightM: number | null;
  wavePeriodS: number | null;
  waveDirectionDeg: number | null;
  seabedDepthM: number | null;
  depthSource: string | null;
  seaLevelM: number | null;
  seaLevelTrend: 'rising' | 'falling' | 'steady' | null;
  seaLevelChange3hCm: number | null;
  oceanCurrentSpeedMs: number | null;
  oceanCurrentDirDeg: number | null;
  tideSummary: TideSummary | null;
  hazards: {
    severity: AnomalySeverity;
    title: string;
    detail: string;
  }[];
}

export interface AnomalyThresholds {
  maxCargoSpeedKn: number;
  maxAnySpeedKn: number;
  maxDriftDeg: number;
  staleMinutes: number;
}

export interface VesselPhotoInfo {
  mmsi: number;
  found: boolean;
  imageUrl: string | null;
  source: 'wikimedia' | 'category';
  title: string | null;
  author: string | null;
  license: string | null;
  pageUrl: string | null;
}
