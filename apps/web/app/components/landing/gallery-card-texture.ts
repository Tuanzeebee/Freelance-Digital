import { CanvasTexture, SRGBColorSpace } from 'three';
import { HERO_ASSETS } from './hero-gallery-assets';

type Asset = typeof HERO_ASSETS[number];

/** Local artwork with transparent rounded corners, at the actual panel ratio. */
export function createCardTexture(asset: Asset, aspect: number, surface: HTMLCanvasElement, invalidate: () => void) {
  const art = document.createElement('canvas');
  art.width = 1024; art.height = Math.round(1024 * aspect);
  const ctx = art.getContext('2d');
  if (!ctx) throw new Error('Gallery artwork canvas unavailable');
  const texture = new CanvasTexture(art); texture.colorSpace = SRGBColorSpace;
  const fonts = getComputedStyle(surface);
  const sans = fonts.fontFamily;
  const mono = fonts.getPropertyValue('--font-jetbrains-mono').trim() || 'monospace';
  let cover: HTMLImageElement | undefined;
  let image: HTMLImageElement | undefined;
  let disposed = false;

  const paint = () => {
    if (disposed) return;
    const w = art.width, h = art.height, footer = asset.kind === 'audio' ? 142 : 158;
    ctx.clearRect(0, 0, w, h); ctx.save();
    ctx.beginPath(); ctx.roundRect(0, 0, w, h, 26); ctx.clip();
    const ground = ctx.createLinearGradient(0, 0, w, h);
    ground.addColorStop(0, '#102b56'); ground.addColorStop(0.45, '#061632'); ground.addColorStop(1, '#08152c');
    ctx.fillStyle = ground; ctx.fillRect(0, 0, w, h);
    const artHeight = h - footer;
    if (cover) {
      // Cover with its original aspect ratio: never stretch the product artwork.
      const targetAspect = w / artHeight;
      const ratio = cover.naturalWidth / cover.naturalHeight;
      const sw = ratio > targetAspect ? cover.naturalHeight * targetAspect : cover.naturalWidth;
      const sh = ratio > targetAspect ? cover.naturalHeight : cover.naturalWidth / targetAspect;
      ctx.drawImage(cover, (cover.naturalWidth - sw) / 2, (cover.naturalHeight - sh) / 2, sw, sh, 0, 0, w, artHeight);
    } else if (asset.kind === 'code') {
      [0, 1, 2].forEach(i => { ctx.beginPath(); ctx.arc(90 + i * 48, 85, 13, 0, Math.PI * 2); ctx.fillStyle = ['#c0ddff', '#76a8e3', '#487dbb'][i]; ctx.fill(); });
      ctx.font = `36px ${mono}`;
      const lines = ['contract Asset {', '  function mint() {', '    // on-chain', '  }', '}'];
      lines.forEach((line, i) => {
        ctx.fillStyle = '#7c9fc6'; ctx.fillText(String(i + 1), 80, 220 + i * 91);
        ctx.fillStyle = i === 2 ? '#83a9cb' : '#4bceff'; ctx.fillText(line, 160, 220 + i * 91);
      });
    } else if (asset.kind === 'audio') {
      const mid = artHeight * 0.52;
      ctx.strokeStyle = '#0686ed'; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.moveTo(90, mid); ctx.lineTo(935, mid); ctx.stroke();
      for (let i = 0; i < 72; i++) {
        const t = i / 71;
        const envelope = Math.sin(Math.PI * t) * (0.48 + 0.34 * Math.sin(t * 14) ** 2);
        const height = 18 + artHeight * 0.7 * envelope * (0.35 + 0.65 * Math.abs(Math.sin(i * 1.82)));
        ctx.fillStyle = i % 5 === 0 ? '#8fe6ff' : '#00a9ff';
        ctx.fillRect(92 + i * 11.65, mid - height / 2, 4.5, height);
      }
    } else if (asset.kind === 'geometry') {
      const light = ctx.createRadialGradient(w * 0.5, artHeight * 0.72, 1, w * 0.5, artHeight * 0.72, w * 0.62);
      light.addColorStop(0, '#076fbc'); light.addColorStop(0.4, '#072c5c'); light.addColorStop(1, '#061630');
      ctx.fillStyle = light; ctx.fillRect(0, 0, w, artHeight);
    }
    const footerWash = ctx.createLinearGradient(0, artHeight, w, h);
    footerWash.addColorStop(0, '#163d73'); footerWash.addColorStop(1, '#091b39');
    ctx.fillStyle = footerWash; ctx.fillRect(0, artHeight, w, footer);
    ctx.fillStyle = '#5394db'; ctx.fillRect(0, artHeight, w, 2);
    const baseline = artHeight + footer * 0.62;
    // File-type line icons are part of the Asset preview, not invented brand marks.
    ctx.strokeStyle = '#d7ebff'; ctx.lineWidth = 6; ctx.lineJoin = 'round';
    ctx.beginPath(); ctx.roundRect(40, baseline - 48, 64, 64, 8); ctx.stroke();
    ctx.beginPath();
    if (asset.kind === 'audio') {
      [50, 65, 80, 95].forEach((x, i) => { const n = [12, 28, 20, 9][i]; ctx.moveTo(x, baseline - 16 - n); ctx.lineTo(x, baseline - 16 + n); });
    } else if (asset.kind === 'code') {
      ctx.moveTo(47, baseline - 7); ctx.lineTo(72, baseline - 24); ctx.lineTo(97, baseline - 7);
      ctx.moveTo(47, baseline + 3); ctx.lineTo(72, baseline + 19); ctx.lineTo(97, baseline + 3);
    } else {
      ctx.moveTo(45, baseline + 8); ctx.lineTo(64, baseline - 18); ctx.lineTo(77, baseline - 3); ctx.lineTo(90, baseline - 27); ctx.lineTo(101, baseline - 7);
    }
    ctx.stroke();
    ctx.font = `600 ${asset.kind === 'code' || asset.kind === 'geometry' ? 51 : 47}px ${sans}`;
    ctx.fillStyle = '#f3f8ff'; ctx.fillText(asset.title, 133, baseline, 685);
    ctx.fillStyle = '#6490c2'; ctx.fillRect(828, artHeight + 44, 2, footer - 80);
    ctx.font = `40px ${mono}`; ctx.fillStyle = '#d7e7ff'; ctx.textAlign = 'center';
    ctx.fillText(asset.format, 923, baseline); ctx.textAlign = 'start';
    ctx.restore(); texture.needsUpdate = true; invalidate();
  };
  paint();
  if ('image' in asset) {
    image = new Image();
    image.onload = () => { cover = image; paint(); };
    image.src = asset.image;
  }
  void document.fonts?.ready.then(paint);
  return { texture, dispose() { disposed = true; if (image) { image.onload = null; image.onerror = null; } texture.dispose(); } };
}
