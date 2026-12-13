// Optional `lighting` block of a plan (see src/plans/README.md). Plan units for x/y, metres for z.

export interface LampConfig {
  x: number;
  y: number;
  z: number;
  color?: string;
  power: number;
  distance: number;
  shadow?: boolean;
}

export interface WindowLightConfig {
  x: number;
  y: number;
  z: number;
  /** Where the spot points at: [x, y, z]. */
  to: [number, number, number];
  power: number;
  distance: number;
  shadow?: boolean;
}

export interface LightingConfig {
  hemi?: { day: number; night: number };
  sun?: { intensity?: number; shadowExtent?: number; position?: [number, number, number]; target?: [number, number, number] };
  lamps?: LampConfig[];
  windows?: WindowLightConfig[];
  bounce?: { color: string; intensity: number; nightIntensity: number; distance: number; x: number; y: number; z: number };
}
