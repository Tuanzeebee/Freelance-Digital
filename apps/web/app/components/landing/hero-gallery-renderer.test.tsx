import { afterEach, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import { createGalleryRenderer } from './hero-gallery-renderer';

const m = vi.hoisted(() => ({ rendererDispose: vi.fn(), release: vi.fn(), environmentDispose: vi.fn(), pmremDispose: vi.fn(), roomDispose: vi.fn() }));
vi.mock('three', async original => ({
  ...await original<typeof import('three')>(),
  WebGLRenderer: vi.fn(function () { return { setClearColor: vi.fn(), setPixelRatio: vi.fn(), dispose: m.rendererDispose, forceContextLoss: m.release }; }),
  PMREMGenerator: vi.fn(function () { return { fromScene: () => ({ texture: null, dispose: m.environmentDispose }), dispose: m.pmremDispose }; }),
}));
vi.mock('three/addons/environments/RoomEnvironment.js', () => ({ RoomEnvironment: vi.fn(function () { return { dispose: m.roomDispose }; }) }));
vi.mock('./gallery-card-texture', () => ({ createCardTexture: () => { throw new Error('Artwork unavailable'); } }));
afterEach(() => { vi.restoreAllMocks(); vi.clearAllMocks(); });

it('rolls back a partially constructed scene so fallback/retry does not leak GPU allocations', () => {
  const geometryDispose = vi.spyOn(THREE.BufferGeometry.prototype, 'dispose');
  const materialDispose = vi.spyOn(THREE.Material.prototype, 'dispose');
  expect(() => createGalleryRenderer(document.createElement('canvas'), false, () => {})).toThrow('Artwork unavailable');
  expect(geometryDispose).toHaveBeenCalled();
  expect(materialDispose).toHaveBeenCalled();
  expect(m.environmentDispose).toHaveBeenCalledOnce();
  expect(m.pmremDispose).toHaveBeenCalledOnce();
  expect(m.roomDispose).toHaveBeenCalledOnce();
  expect(m.rendererDispose).toHaveBeenCalledOnce();
  expect(m.release).not.toHaveBeenCalled();
});
