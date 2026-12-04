import { useState } from 'react';

export interface AvatarProps {
  username: string | null;
  avatarUrl?: string | null;
  size?: 'xs' | 'sm' | 'md';
  className?: string;
}

const SIZE_CLASSES: Record<'xs' | 'sm' | 'md', string> = {
  xs: 'w-5 h-5 text-[9px]',
  sm: 'w-6 h-6 text-[10px]',
  md: 'w-8 h-8 text-xs',
};

const TONE_SWATCHES = [
  'bg-[var(--proof-red-soft)] text-[var(--proof-red)] border-[var(--proof-red)]',
  'bg-[var(--approval-forest-soft)] text-[var(--approval-forest)] border-[var(--approval-forest)]',
  'bg-[var(--warning-ochre-soft)] text-[var(--warning-ochre)] border-[var(--warning-ochre)]',
  'bg-[var(--bg-paper-sunk)] text-[var(--ink-primary)] border-[var(--border-strong)]',
] as const;

function getInitials(username: string | null): string {
  if (!username) return '?';
  const cleaned = username.replace(/^u\//i, '').replace(/[^a-zA-Z0-9_-]/g, '');
  if (!cleaned) return '?';
  const parts = cleaned.split(/[_-]+/).filter(Boolean);
  if (parts.length >= 2 && parts[0] && parts[1]) {
    return `${parts[0][0] ?? ''}${parts[1][0] ?? ''}`.toUpperCase();
  }
  return cleaned.slice(0, 2).toUpperCase();
}

function getToneClass(username: string | null): string {
  if (!username) {
    return 'bg-[var(--bg-paper-sunk)] text-[var(--ink-secondary)] border-[var(--border-strong)]';
  }
  let hash = 0;
  for (let i = 0; i < username.length; i += 1) {
    hash = (hash * 31 + username.charCodeAt(i)) | 0;
  }
  const idx = Math.abs(hash) % TONE_SWATCHES.length;
  return TONE_SWATCHES[idx] ?? TONE_SWATCHES[0];
}

/**
 * User avatar with resilient initials fallback on missing URL or CSP/network error.
 */
export function Avatar({
  username,
  avatarUrl = null,
  size = 'sm',
  className = '',
}: AvatarProps) {
  const [failedUrl, setFailedUrl] = useState<string | null>(null);

  const showImage = Boolean(avatarUrl) && failedUrl !== avatarUrl;
  const label = username ? `u/${username}` : 'Guest reviewer';

  if (showImage && avatarUrl) {
    return (
      <img
        src={avatarUrl}
        alt={label}
        onError={() => setFailedUrl(avatarUrl)}
        className={`rounded-full object-cover border border-[var(--border-strong)] shrink-0 ${SIZE_CLASSES[size]} ${className}`}
      />
    );
  }

  return (
    <span
      role="img"
      aria-label={label}
      className={`inline-flex items-center justify-center rounded-full border font-spec font-bold leading-none shrink-0 select-none ${SIZE_CLASSES[size]} ${getToneClass(username)} ${className}`}
    >
      {getInitials(username)}
    </span>
  );
}
