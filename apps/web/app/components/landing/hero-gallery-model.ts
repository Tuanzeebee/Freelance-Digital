export interface GalleryPose {
  x: number;
  y: number;
  z: number;
  rx: number;
  ry: number;
  rz: number;
  scale: number;
}

// X/Y are fractions of the stage, measured from the approved v4 composition.
// The renderer projects them at each object's depth, so resizing cannot crop it.
const desktop: GalleryPose[] = [
  { x: -0.30, y: 0.275, z: -0.25, rx: 0.04, ry: 0.24, rz: -0.21, scale: 1 },
  { x: 0.29, y: 0.32, z: -0.20, rx: 0.04, ry: -0.22, rz: 0.22, scale: 1 },
  { x: -0.345, y: -0.06, z: 0.65, rx: -0.04, ry: 0.20, rz: -0.13, scale: 1 },
  { x: 0.355, y: -0.02, z: 0.75, rx: -0.04, ry: -0.19, rz: 0.14, scale: 1 },
  { x: -0.14, y: 0.40, z: -0.75, rx: 0.03, ry: 0.14, rz: -0.10, scale: 1 },
];

const mobile: GalleryPose[] = [
  { x: -0.235, y: 0.265, z: -0.3, rx: 0.03, ry: 0.20, rz: -0.18, scale: 1 },
  { x: 0.25, y: 0.265, z: -0.3, rx: 0.03, ry: -0.18, rz: 0.19, scale: 1 },
  { x: -0.225, y: -0.12, z: 0.5, rx: -0.04, ry: 0.12, rz: -0.07, scale: 1 },
  { x: 0.235, y: -0.095, z: 0.6, rx: -0.04, ry: -0.13, rz: 0.08, scale: 1 },
  { x: 0, y: 0.36, z: -0.8, rx: 0.03, ry: 0, rz: -0.06, scale: 1 },
];

const surfaces = [
  { width: 0.16, mobile: 0.26, aspect: 0.87 },
  { width: 0.15, mobile: 0.26, aspect: 0.90 },
  { width: 0.22, mobile: 0.43, aspect: 1.055 },
  { width: 0.205, mobile: 0.42, aspect: 1.10 },
  { width: 0.13, mobile: 0.23, aspect: 0.69 },
] as const;

export function gallerySurface(index: number, width: number, compact: boolean) {
  const surface = surfaces[index];
  const pixels = Math.min(width, compact ? 430 : 1680) * (compact ? surface.mobile : surface.width);
  return { width: pixels, height: pixels * surface.aspect, aspect: surface.aspect };
}

export function galleryPose(index: number, progress: number, compact: boolean): GalleryPose {
  const start = (compact ? mobile : desktop)[index];
  const p = Math.max(0, Math.min(1, progress));
  // A compact fan remains below the mobile copy; desktop unfolds into a row.
  const end: GalleryPose = compact
    ? { ...start, y: start.y - 0.025, ry: start.ry * 0.6, z: start.z + 0.15 }
    : { x: (index - 2) * 0.165, y: -0.27, z: -0.3, rx: 0, ry: 0, rz: 0, scale: 0.115 / surfaces[index].width };
  if (p === 0) return { ...start };
  if (p === 1) return end;
  const mix = (a: number, b: number, amount = p) => a + (b - a) * amount;
  const ease = (value: number) => { const n = Math.max(0, Math.min(1, value)); return n * n * (3 - 2 * n); };
  // Lower objects beside the copy first; only then move across the reading area.
  const across = compact ? p : ease((p - 0.5) / 0.5);
  const down = compact ? p : ease(p / 0.6);
  const x = !compact && index === 4
    ? p < 0.2 ? mix(start.x, -0.39, ease(p / 0.2)) : mix(-0.39, end.x, across)
    : mix(start.x, end.x, across);
  const y = !compact && index === 4 ? mix(start.y, end.y, ease((p - 0.15) / 0.5)) : mix(start.y, end.y, down);
  return { x, y, z: mix(start.z, end.z), rx: mix(start.rx, end.rx), ry: mix(start.ry, end.ry), rz: mix(start.rz, end.rz), scale: mix(start.scale, end.scale, compact ? p : ease(p / 0.6)) };
}

export function dragIntent(dx: number, dy: number, pointerType: string): 'pending' | 'scroll' | 'rotate' {
  if (pointerType !== 'touch') return 'rotate';
  if (Math.max(Math.abs(dx), Math.abs(dy)) < 10) return 'pending';
  return Math.abs(dy) > Math.abs(dx) * 1.15 ? 'scroll' : 'rotate';
}

export function clampRotation(value: number): number {
  return Math.max(-0.3, Math.min(0.3, value));
}
