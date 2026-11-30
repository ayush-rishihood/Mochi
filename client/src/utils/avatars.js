export const JAPANESE_AVATARS = [
  { id: 'avatar-01', name: 'Sakura Branch', url: '/avatars/avatar-01.svg' },
  { id: 'avatar-02', name: 'Tsuru Crane', url: '/avatars/avatar-02.svg' },
  { id: 'avatar-03', name: 'Mist Peaks', url: '/avatars/avatar-03.svg' },
  { id: 'avatar-04', name: 'Sakura Crest', url: '/avatars/avatar-04.svg' },
  { id: 'avatar-05', name: 'Chochin Lantern', url: '/avatars/avatar-05.svg' },
  { id: 'avatar-06', name: 'Koi Pond', url: '/avatars/avatar-06.svg' },
  { id: 'avatar-07', name: 'Fuji Sunrise', url: '/avatars/avatar-07.svg' },
  { id: 'avatar-08', name: 'Zen Torii', url: '/avatars/avatar-08.svg' },
  { id: 'avatar-09', name: 'Wagasa Umbrella', url: '/avatars/avatar-09.svg' },
  { id: 'avatar-10', name: 'Crescent Moon', url: '/avatars/avatar-10.svg' },
];

export function sanitizeAvatarSrc(url) {
  const raw = String(url || '').trim();
  if (!raw) return '';
  if (raw.startsWith('/avatars/') || raw.startsWith('/icons/')) return raw;
  try {
    const parsed = new URL(raw);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') return raw;
  } catch {
    return '';
  }
  return '';
}

export function getAvatarUrl(avatarId, fallbackUrl = '') {
  const found = JAPANESE_AVATARS.find((a) => a.id === avatarId);
  if (found) return found.url;
  const safe = sanitizeAvatarSrc(fallbackUrl);
  return safe || JAPANESE_AVATARS[0].url;
}
