// Default avatar for accounts without an uploaded photo: a DiceBear "adventurer" face, the
// style the landing's AI Matching section uses. The seed is a hash of the account id, so every
// account gets its own face, it never changes between visits, and DiceBear never sees the id.
// Uploading a photo replaces it everywhere (callers pass the real URL first).

const BACKGROUNDS = 'ffd5dc,d1e4ff,c1f4c5,ffdfbf,e3d5ff';

/** FNV-1a 32-bit as hex: stable, short and not reversible to the account id. */
function seedOf(id: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < id.length; i++) {
    h ^= id.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(16);
}

export function defaultAvatar(id: string): string {
  return `https://api.dicebear.com/7.x/adventurer/svg?seed=${seedOf(id || 'prova')}&backgroundColor=${BACKGROUNDS}`;
}

/** The uploaded photo when it is a usable http(s) URL, otherwise the default face for `id`. */
export function avatarOrDefault(url: string | undefined | null, id: string): string {
  return url && /^https?:\/\//.test(url) ? url : defaultAvatar(id);
}
