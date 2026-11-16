import { describe, expect, it } from 'vitest';
import { avatarOrDefault, defaultAvatar } from './avatar';

const id = '3f2a9c1e-7b4d-4e8a-9c2f-1a2b3c4d5e6f';

describe('defaultAvatar', () => {
  it('TestDefaultAvatar_SameId_SameFace', () => {
    expect(defaultAvatar(id)).toBe(defaultAvatar(id));
    expect(defaultAvatar(id)).toMatch(/^https:\/\/api\.dicebear\.com\/7\.x\/adventurer\/svg\?seed=[0-9a-f]+&/);
  });
  it('TestDefaultAvatar_OtherId_OtherFace', () => {
    expect(defaultAvatar(id)).not.toBe(defaultAvatar('another-account'));
  });
  it('TestDefaultAvatar_DoesNotSendAccountId', () => {
    expect(defaultAvatar(id)).not.toContain(id);
  });
  it('TestAvatarOrDefault_UploadedPhotoWins', () => {
    expect(avatarOrDefault('https://cdn.example/a.webp', id)).toBe('https://cdn.example/a.webp');
    expect(avatarOrDefault('', id)).toBe(defaultAvatar(id));
    expect(avatarOrDefault('profiles/key.webp', id)).toBe(defaultAvatar(id));
  });
});
