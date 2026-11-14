import { describe, expect, it } from 'vitest';
import { galleryPose, gallerySurface, dragIntent, clampRotation } from './hero-gallery-model';

describe('interactive Asset gallery', () => {
  it('frames near-square artwork with opposing diagonal rolls rather than flat landscape thumbnails', () => {
    const left = gallerySurface(2, 1440, false);
    const right = gallerySurface(3, 1440, false);
    expect(left.height / left.width).toBeGreaterThan(1);
    expect(right.height / right.width).toBeGreaterThan(1);
    expect(galleryPose(2, 0, false).rz).toBeLessThan(-0.1);
    expect(galleryPose(3, 0, false).rz).toBeGreaterThan(0.1);
    expect(gallerySurface(2, 768, true).width).toBeLessThan(200);
  });
  it('unfolds the spatial scene into an ordered row, and reverses to the same starting pose', () => {
    const first = galleryPose(0, 0, false);
    const row = Array.from({ length: 5 }, (_, i) => galleryPose(i, 1, false));
    expect(first.x).not.toBe(row[0].x);
    expect(new Set(row.map((pose) => pose.y)).size).toBe(1);
    expect(row.every((pose, i) => i === 0 || pose.x > row[i - 1].x)).toBe(true);
    expect(galleryPose(0, 0, false)).toEqual(first);
    expect(galleryPose(0, -1, false)).toEqual(first);
    expect(galleryPose(0, 3, false)).toEqual(row[0]);
  });

  it('uses compact geometry so mobile is not a scaled desktop scene', () => {
    const compact = Array.from({ length: 5 }, (_, i) => galleryPose(i, 0, true));
    const desktop = Array.from({ length: 5 }, (_, i) => galleryPose(i, 0, false));
    expect(Math.max(...compact.map((p) => Math.abs(p.x)))).toBeLessThan(Math.max(...desktop.map((p) => Math.abs(p.x))));
  });

  it('allows vertical touch scrolling and only claims clearly horizontal touch gestures', () => {
    expect(dragIntent(4, 5, 'touch')).toBe('pending');
    expect(dragIntent(8, 28, 'touch')).toBe('scroll');
    expect(dragIntent(28, 8, 'touch')).toBe('rotate');
    expect(dragIntent(0, 16, 'mouse')).toBe('rotate');
  });

  it('bounds rotation so content remains within its stage', () => {
    expect(clampRotation(50)).toBeCloseTo(0.3);
    expect(clampRotation(-50)).toBeCloseTo(-0.3);
    expect(clampRotation(0.1)).toBe(0.1);
  });
});
