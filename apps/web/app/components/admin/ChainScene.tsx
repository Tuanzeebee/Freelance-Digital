'use client';
import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';

interface ChainSceneProps {
  /** Work items waiting; that many blocks at the head of the chain are amber. */
  pending: number;
  dark: boolean;
  /** Accessible description of what the scene shows. */
  label: string;
}

const BLOCKS = 44;
const MAX_LIT = 36;
const PALETTE = {
  dark: { block: 0x1c2945, edge: 0x3b82f6, amber: 0xf59e0b, link: 0x334155 },
  light: { block: 0xdfe6f1, edge: 0x0052ff, amber: 0xf59e0b, link: 0xb6c2d4 },
};

/** Lit blocks: the last `n` of the chain, i.e. its head. */
const litFrom = (n: number) => BLOCKS - Math.min(Math.max(0, Math.round(n)), MAX_LIT);

function webglAvailable() {
  try {
    const c = document.createElement('canvas');
    return !!(window.WebGLRenderingContext && (c.getContext('webgl2') || c.getContext('webgl')));
  } catch {
    return false;
  }
}

/** Flat stand-in when WebGL is missing: the same chain, the same amber head. */
export function ChainFallback({ pending, label }: { pending: number; label: string }) {
  const n = 16;
  const lit = n - Math.min(pending, n);
  return (
    <svg role="img" aria-label={label} viewBox="0 0 400 120" className="w-full h-full" preserveAspectRatio="xMidYMid meet">
      <line x1="20" x2="380" y1="60" y2="60" className="stroke-adm-line-strong" strokeWidth={1.5} />
      {Array.from({ length: n }, (_, i) => {
        const x = 20 + i * 23;
        const y = 60 + Math.sin(i * 0.8) * 18;
        return (
          <rect key={i} x={x - 7} y={y - 7} width={14} height={14} rx={3}
            className={i >= lit ? 'fill-amber-500' : 'fill-adm-raised stroke-adm-line-strong'} strokeWidth={1} />
        );
      })}
    </svg>
  );
}

/**
 * A slowly turning helix of blocks; the amber ones at its head are the work waiting for staff.
 * Renders only while visible, stops on hidden tabs, draws one still frame under reduced motion,
 * and falls back to the flat SVG without WebGL. Everything is disposed on unmount.
 */
export default function ChainScene({ pending, dark, label }: ChainSceneProps) {
  const host = useRef<HTMLDivElement>(null);
  const [gl] = useState(() => typeof window !== 'undefined' && webglAvailable());
  // The animation loop reads these without rebuilding the scene.
  const live = useRef({ lit: litFrom(pending), dark });
  // Under reduced motion there is no loop: a data or theme change draws one new frame.
  const redraw = useRef(() => {});
  useEffect(() => {
    live.current = { lit: litFrom(pending), dark };
    redraw.current();
  }, [pending, dark]);

  useEffect(() => {
    const el = host.current;
    if (!el || !gl) return;
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'low-power' });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.setClearColor(0x000000, 0);
    renderer.domElement.setAttribute('aria-hidden', 'true');
    renderer.domElement.style.display = 'block';
    el.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(32, 1, 0.1, 100);
    camera.position.set(0, 0.6, 15);
    camera.lookAt(0, 0, 0);

    scene.add(new THREE.AmbientLight(0xffffff, 1.1));
    const key = new THREE.DirectionalLight(0xffffff, 1.6);
    key.position.set(4, 6, 8);
    scene.add(key);
    const rim = new THREE.PointLight(0x3b82f6, 18, 30);
    rim.position.set(-6, -3, 4);
    scene.add(rim);

    const chain = new THREE.Group();
    chain.rotation.z = -0.12;
    scene.add(chain);

    // Helix along x: one block per step, linked to the next.
    const LENGTH = 15, RADIUS = 1.8, TURNS = 2.4;
    const points = Array.from({ length: BLOCKS }, (_, i) => {
      const f = i / (BLOCKS - 1);
      const a = f * TURNS * Math.PI * 2;
      return new THREE.Vector3(-LENGTH / 2 + f * LENGTH, Math.sin(a) * RADIUS, Math.cos(a) * RADIUS);
    });

    const geo = new THREE.BoxGeometry(0.52, 0.52, 0.52);
    const mat = new THREE.MeshStandardMaterial({ roughness: 0.45, metalness: 0.15 });
    const blocks = new THREE.InstancedMesh(geo, mat, BLOCKS);
    chain.add(blocks);

    const edgeGeo = new THREE.EdgesGeometry(geo);
    const edgeMat = new THREE.LineBasicMaterial({ transparent: true, opacity: 0.55 });
    const edges = points.map(() => {
      const e = new THREE.LineSegments(edgeGeo, edgeMat);
      chain.add(e);
      return e;
    });

    const linkGeo = new THREE.BufferGeometry().setFromPoints(points);
    const linkMat = new THREE.LineBasicMaterial({ transparent: true, opacity: 0.8 });
    chain.add(new THREE.Line(linkGeo, linkMat));

    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const s = new THREE.Vector3();
    const e = new THREE.Euler();
    const color = new THREE.Color();
    let painted = '';

    const paint = () => {
      const { lit, dark: d } = live.current;
      const tag = `${lit}|${d}`;
      if (tag === painted) return;
      painted = tag;
      const pal = d ? PALETTE.dark : PALETTE.light;
      for (let i = 0; i < BLOCKS; i++) blocks.setColorAt(i, color.setHex(i >= lit ? pal.amber : pal.block));
      if (blocks.instanceColor) blocks.instanceColor.needsUpdate = true;
      edgeMat.color.setHex(pal.edge);
      linkMat.color.setHex(pal.link);
    };

    const place = (time: number) => {
      const { lit } = live.current;
      for (let i = 0; i < BLOCKS; i++) {
        const waiting = i >= lit;
        const pulse = waiting && !still ? 1 + 0.12 * Math.sin(time * 2.4 - i * 0.5) : 1;
        e.set(i * 0.35 + time * 0.2, i * 0.5, 0);
        q.setFromEuler(e);
        s.setScalar(waiting ? 1.18 * pulse : 1);
        m.compose(points[i], q, s);
        blocks.setMatrixAt(i, m);
        edges[i].position.copy(points[i]);
        edges[i].quaternion.copy(q);
        edges[i].scale.copy(s);
      }
      blocks.instanceMatrix.needsUpdate = true;
    };

    // Pointer tilt, eased toward the target each frame.
    const tilt = { x: 0, y: 0, tx: 0, ty: 0 };
    const onPointer = (ev: PointerEvent) => {
      const r = el.getBoundingClientRect();
      tilt.tx = ((ev.clientY - r.top) / r.height - 0.5) * 0.25;
      tilt.ty = ((ev.clientX - r.left) / r.width - 0.5) * 0.35;
    };
    const onLeave = () => { tilt.tx = 0; tilt.ty = 0; };

    const resize = () => {
      const w = el.clientWidth, h = el.clientHeight;
      if (!w || !h) return;
      renderer.setSize(w, h, false);
      renderer.domElement.style.width = `${w}px`;
      renderer.domElement.style.height = `${h}px`;
      camera.aspect = w / h;
      // Fit the chain's length (plus a margin) to the width: visible width = 2·z·tan(fov/2)·aspect.
      camera.position.z = Math.max(13, (LENGTH + 6) / (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * camera.aspect));
      camera.updateProjectionMatrix();
      if (still) frame(0);
    };

    const clock = new THREE.Clock();
    let raf = 0;
    let visible = true;
    const frame = (time: number) => {
      paint();
      place(time);
      tilt.x += (tilt.tx - tilt.x) * 0.06;
      tilt.y += (tilt.ty - tilt.y) * 0.06;
      chain.rotation.x = time * 0.18 + tilt.x;
      chain.rotation.y = tilt.y;
      renderer.render(scene, camera);
    };
    const loop = () => {
      raf = 0;
      if (!visible || document.hidden) return;
      frame(clock.getElapsedTime());
      raf = requestAnimationFrame(loop);
    };
    const start = () => { if (!still && !raf) raf = requestAnimationFrame(loop); };

    const ro = new ResizeObserver(resize);
    ro.observe(el);
    const io = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      if (visible) start();
    });
    io.observe(el);
    const onVisibility = () => { if (!document.hidden) start(); };
    document.addEventListener('visibilitychange', onVisibility);
    if (!still) {
      el.addEventListener('pointermove', onPointer);
      el.addEventListener('pointerleave', onLeave);
    }
    resize();
    if (still) {
      frame(0);
      redraw.current = () => frame(0);
    } else start();

    return () => {
      cancelAnimationFrame(raf);
      redraw.current = () => {};
      ro.disconnect();
      io.disconnect();
      document.removeEventListener('visibilitychange', onVisibility);
      el.removeEventListener('pointermove', onPointer);
      el.removeEventListener('pointerleave', onLeave);
      geo.dispose();
      edgeGeo.dispose();
      linkGeo.dispose();
      mat.dispose();
      edgeMat.dispose();
      linkMat.dispose();
      blocks.dispose();
      renderer.dispose();
      renderer.domElement.remove();
    };
  }, [gl]);

  if (!gl) return <ChainFallback pending={pending} label={label} />;
  return <div ref={host} role="img" aria-label={label} className="w-full h-full" />;
}
