import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { Reflector } from 'three/addons/objects/Reflector.js';
import { HERO_ASSETS } from './hero-gallery-assets';
import { galleryPose, gallerySurface } from './hero-gallery-model';
import { createCardTexture } from './gallery-card-texture';

export interface GalleryFrame { progress: number; yaw: number; pitch: number }

/** A demand-rendered studio, composed at the reference's screen-space proportions. */
export function createGalleryRenderer(canvas: HTMLCanvasElement, compact: boolean, invalidate: () => void) {
  const renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true, powerPreference: 'low-power' });
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(34, 1, 0.1, 60);
  camera.position.z = 12.5;
  const world = new THREE.Group(); scene.add(world);
  const geometries = new Set<THREE.BufferGeometry>();
  const materials = new Set<THREE.Material>();
  const textures = new Set<THREE.Texture>();
  const cleanup: Array<() => void> = [];
  const geo = <T extends THREE.BufferGeometry>(value: T): T => { geometries.add(value); return value; };
  const mat = <T extends THREE.Material>(value: T): T => { materials.add(value); return value; };
  let disposed = false;
  let width = 1, height = 1;

  const dispose = (releaseContext = false) => {
    if (!disposed) {
      disposed = true;
      cleanup.forEach(fn => fn());
      geometries.forEach(value => value.dispose()); materials.forEach(value => value.dispose()); textures.forEach(value => value.dispose());
      scene.environment = null; scene.clear(); renderer.dispose();
    }
    if (releaseContext) renderer.forceContextLoss();
  };

  try {
    renderer.setClearColor(0x030d20, 0);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.05;
    renderer.transmissionResolutionScale = compact ? 0.35 : 0.5;

    // Local studio softboxes: no HDR request, external model, or extra canvas context.
    const room = new RoomEnvironment();
    const pmrem = new THREE.PMREMGenerator(renderer);
    try {
      const environment = pmrem.fromScene(room, 0.04, 0.1, 100, { size: 128 });
      scene.environment = environment.texture;
      cleanup.push(() => environment.dispose());
    } finally { room.dispose(); pmrem.dispose(); }
    scene.environmentIntensity = 0.7;
    scene.add(new THREE.HemisphereLight(0xcce9ff, 0x061530, 1.8));
    const key = new THREE.DirectionalLight(0x80caff, 2.2); key.position.set(-4, 6, 7); scene.add(key);
    const rim = new THREE.DirectionalLight(0x0875ff, 4); rim.position.set(5, -2, 3); scene.add(rim);

    const frameMaterial = mat(new THREE.MeshPhysicalMaterial({ color: 0x0766e6, metalness: 0.35, roughness: 0.12, clearcoat: 1, clearcoatRoughness: 0.1, envMapIntensity: 0.6, emissive: 0x0044b8, emissiveIntensity: 0.3 }));
    const backMaterial = mat(new THREE.MeshPhysicalMaterial({ color: 0x06162e, metalness: 0.6, roughness: 0.25, clearcoat: 1 }));
    const insetMaterial = mat(new THREE.MeshPhysicalMaterial({ color: 0x081f46, metalness: 0.25, roughness: 0.18, clearcoat: 1, envMapIntensity: 1.2 }));
    const glassCoat = mat(new THREE.MeshPhysicalMaterial({ color: 0x86d6ff, metalness: 0.05, roughness: 0.11, clearcoat: 1, transparent: true, opacity: 0.025, depthWrite: false, envMapIntensity: 0.8 }));
    const plane = geo(new THREE.PlaneGeometry(1, 1));
    let volumeMaterial: THREE.MeshPhysicalMaterial | undefined;

    const cards = HERO_ASSETS.map((asset, index) => {
      const aspect = gallerySurface(index, 1440, false).aspect;
      const group = new THREE.Group(); world.add(group);
      const back = new THREE.Mesh(geo(new RoundedBoxGeometry(1.025, aspect + 0.025, 0.09, 3, 0.036)), backMaterial);
      back.position.z = -0.033; group.add(back);
      group.add(new THREE.Mesh(geo(new RoundedBoxGeometry(1, aspect, 0.075, 4, 0.035)), frameMaterial));
      const inset = new THREE.Mesh(geo(new RoundedBoxGeometry(0.982, aspect - 0.018, 0.034, 3, 0.03)), insetMaterial);
      inset.position.z = 0.04; group.add(inset);
      const artwork = createCardTexture(asset, aspect, canvas, invalidate);
      cleanup.push(() => artwork.dispose());
      artwork.texture.anisotropy = Math.min(4, renderer.capabilities.getMaxAnisotropy());
      const face = new THREE.Mesh(plane, mat(new THREE.MeshBasicMaterial({ map: artwork.texture, alphaTest: 0.5, toneMapped: false })));
      face.scale.set(0.97, aspect - 0.03, 1); face.position.z = 0.06; group.add(face);
      const coat = new THREE.Mesh(geo(new RoundedBoxGeometry(0.97, aspect - 0.03, 0.008, 2, 0.025)), glassCoat);
      coat.position.z = 0.066; group.add(coat);

      if (asset.kind === 'geometry') {
        // This is a volume with refracted rear faces, not a painted cube icon.
        const specimen = new THREE.Group(); specimen.position.set(0, 0.095, 0.43);
        specimen.rotation.set(0.62, 0.65, -0.09); group.add(specimen);
        const cubeGeometry = geo(new RoundedBoxGeometry(0.4, 0.4, 0.4, 3, 0.012));
        const cubeMaterial = mat(new THREE.MeshPhysicalMaterial({ color: 0xa8e7ff, roughness: 0.035, metalness: 0, transmission: 0.88, thickness: 0.65, ior: 1.46, clearcoat: 0.65, envMapIntensity: 0.75, emissive: 0x00316a, emissiveIntensity: 0.25, attenuationColor: new THREE.Color(0x329ef4), attenuationDistance: 1.8, depthWrite: false, side: THREE.DoubleSide }));
        volumeMaterial = cubeMaterial;
        specimen.add(new THREE.Mesh(cubeGeometry, cubeMaterial));
        const edges = new THREE.LineSegments(geo(new THREE.EdgesGeometry(geo(new THREE.BoxGeometry(0.395, 0.395, 0.395)))), mat(new THREE.LineBasicMaterial({ color: 0x9aeeff, transparent: true, opacity: 0.88, toneMapped: false, depthWrite: false, depthTest: false })));
        specimen.add(edges);
      }
      return group;
    });

    const rearMaterial = mat(new THREE.MeshPhysicalMaterial({ color: 0x003070, metalness: 0.15, roughness: 0.22, clearcoat: 1, transparent: true, opacity: 0.28, envMapIntensity: 0.35, depthWrite: false }));
    const rearGeometry = geo(new RoundedBoxGeometry(1, 0.68, 0.055, 2, 0.04));
    const rearSpecs = [
      [-0.47, 0.12, 0.047, 2.3], [0.47, 0.12, 0.047, 2.3],
      [-0.41, -0.28, 0.10, 0.75], [0.43, -0.28, 0.10, 0.75],
      [-0.23, 0.405, 0.085, 0.85], [0.035, 0.42, 0.07, 0.75], [0.17, 0.40, 0.08, 0.75],
    ];
    const rear = rearSpecs.map(([x, y, size, aspect], i) => {
      const mesh = new THREE.Mesh(rearGeometry, rearMaterial); world.add(mesh);
      mesh.rotation.set(0.06, x > 0 ? -0.27 : 0.27, x > 0 ? 0.16 : -0.16);
      return { mesh, x, y, size, aspect, z: -1.7 - (i % 2) * 0.4 };
    });

    const stage = new THREE.Group(); scene.add(stage);
    const floorGeometry = geo(new THREE.PlaneGeometry(32, 20));
    let mirror: Reflector | undefined;
    if (!compact) {
      mirror = new Reflector(floorGeometry, { color: 0x07152d, textureWidth: 512, textureHeight: 256, multisample: 0, clipBias: 0.003, shader: {
        name: 'ProvaSoftFloor',
        uniforms: { color: { value: new THREE.Color(0x07152d) }, tDiffuse: { value: null }, textureMatrix: { value: null } },
        vertexShader: `uniform mat4 textureMatrix; varying vec4 vReflect; varying vec2 vFloor; void main(){vFloor=position.xy;vReflect=textureMatrix*vec4(position,1.);gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
        fragmentShader: `uniform sampler2D tDiffuse; uniform vec3 color; varying vec4 vReflect; varying vec2 vFloor;
          void main(){vec2 p=vReflect.xy/vReflect.w; vec3 c=texture2D(tDiffuse,p).rgb*.4;
          c+=texture2D(tDiffuse,p+vec2(.004,.006)).rgb*.15;c+=texture2D(tDiffuse,p-vec2(.004,.006)).rgb*.15;
          c+=texture2D(tDiffuse,p+vec2(.01,0.)).rgb*.15;c+=texture2D(tDiffuse,p-vec2(.01,0.)).rgb*.15;
          float a=(1.-smoothstep(0.,6.,abs(vFloor.y)))*(1.-smoothstep(5.,13.,abs(vFloor.x)));
          gl_FragColor=vec4(mix(color,c,.42),a*.72);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
          }`,
      } });
      mirror.rotation.x = -Math.PI / 2;
      const floorMaterial = mirror.material as THREE.ShaderMaterial;
      floorMaterial.transparent = true; floorMaterial.depthWrite = false;
      stage.add(mirror); cleanup.push(() => mirror?.dispose());
    }

    const makePool = (shadow: boolean) => {
      const image = document.createElement('canvas'); image.width = 256; image.height = 256;
      const ctx = image.getContext('2d'); if (!ctx) throw new Error('Gallery floor texture unavailable');
      const gradient = ctx.createRadialGradient(128, 128, 0, 128, 128, 128);
      gradient.addColorStop(0, shadow ? '#000000c9' : '#22c4ffb8');
      gradient.addColorStop(0.3, shadow ? '#00000080' : '#006aff70');
      gradient.addColorStop(1, '#00000000');
      ctx.fillStyle = gradient; ctx.fillRect(0, 0, 256, 256);
      const texture = new THREE.CanvasTexture(image); texture.colorSpace = THREE.SRGBColorSpace; textures.add(texture); return texture;
    };
    const poolMaterial = mat(new THREE.MeshBasicMaterial({ map: makePool(false), transparent: true, opacity: 0.8, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }));
    const shadowMaterial = mat(new THREE.MeshBasicMaterial({ map: makePool(true), transparent: true, depthWrite: false, toneMapped: false }));
    const pools = [2, 3].map(index => {
      const light = new THREE.Mesh(plane, poolMaterial); light.rotation.x = -Math.PI / 2; stage.add(light);
      const shadow = new THREE.Mesh(plane, shadowMaterial); shadow.rotation.x = -Math.PI / 2; stage.add(shadow);
      return { index, light, shadow };
    });
    const ringPoints = Array.from({ length: 129 }, (_, i) => { const t = i / 128 * Math.PI * 2; return new THREE.Vector3(Math.cos(t) * 6, 0, Math.sin(t) * 1.6); });
    const ring = new THREE.LineLoop(geo(new THREE.BufferGeometry().setFromPoints(ringPoints)), mat(new THREE.LineBasicMaterial({ color: 0x188eff, transparent: true, opacity: 0.25, toneMapped: false })));
    stage.add(ring);

    const atDepth = (z: number) => 2 * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * (camera.position.z - z) / height;

    return {
      async prepare() {
        const previousTarget = renderer.getRenderTarget();
        const previousSide = volumeMaterial?.side;
        try {
          // A glass volume enters the floor camera only partway through scroll.
          // Compile screen/offscreen and rear-face variants before interaction.
          for (const side of [THREE.DoubleSide, THREE.BackSide]) {
            if (disposed) return;
            if (volumeMaterial) { volumeMaterial.side = side; volumeMaterial.needsUpdate = true; }
            renderer.setRenderTarget(null);
            await renderer.compileAsync(scene, camera);
            if (disposed) return;
            if (mirror) {
              renderer.setRenderTarget(mirror.getRenderTarget());
              await renderer.compileAsync(scene, mirror.getReflectionCamera(camera));
            }
          }
        } finally {
          if (volumeMaterial && previousSide !== undefined) { volumeMaterial.side = previousSide; volumeMaterial.needsUpdate = true; }
          if (!disposed) renderer.setRenderTarget(previousTarget);
        }
      },
      resize(nextWidth: number, nextHeight: number) {
        width = nextWidth; height = nextHeight;
        // Setting canvas.width/height clears its last GPU frame even at the same size.
        const dpr = renderer.getPixelRatio();
        if (canvas.width !== Math.floor(width * dpr) || canvas.height !== Math.floor(height * dpr)) renderer.setSize(width, height, false);
        camera.aspect = width / Math.max(1, height); camera.updateProjectionMatrix();
      },
      render(frame: GalleryFrame) {
        if (disposed) return;
        const layoutWidth = Math.min(width, compact ? 430 : 1680);
        world.rotation.set(frame.pitch, frame.yaw, 0);
        cards.forEach((group, i) => {
          const pose = galleryPose(i, frame.progress, compact), unit = atDepth(pose.z);
          group.position.set(pose.x * layoutWidth * unit, pose.y * height * unit, pose.z);
          group.rotation.set(pose.rx, pose.ry, pose.rz);
          group.scale.setScalar(gallerySurface(i, width, compact).width * unit * pose.scale);
        });
        rear.forEach(({ mesh, x, y, z, size, aspect }) => {
          const unit = atDepth(z);
          mesh.position.set(x * layoutWidth * unit, y * height * unit, z);
          const scale = layoutWidth * size * unit;
          mesh.scale.set(scale, scale * aspect, scale);
          mesh.visible = frame.progress < 0.72;
        });
        const floorY = -0.36 * height * atDepth(0);
        if (mirror) { mirror.position.y = floorY; mirror.visible = frame.progress < 0.95; }
        ring.position.y = floorY + 0.009;
        ring.scale.set(compact ? 0.53 : 1, 1, compact ? 0.7 : 1);
        pools.forEach(({ index, light, shadow }) => {
          const card = cards[index];
          light.position.set(card.position.x, floorY + 0.012, 0.65);
          light.scale.set(compact ? 3.2 : 6, 3.2, 1);
          shadow.position.set(card.position.x, floorY + 0.02, 0.55);
          shadow.scale.set(card.scale.x * 1.08, 0.75, 1);
        });
        renderer.render(scene, camera);
      },
      dispose,
    };
  } catch (error) { dispose(false); throw error; }
}
