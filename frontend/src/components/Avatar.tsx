import React from 'react';

// Soft, warm pairs; each person always gets the same one
const TONES = [
  'bg-brand-100 text-brand-800',
  'bg-accent-100 text-accent-700',
  'bg-amber-100 text-amber-800',
  'bg-sky-100 text-sky-800',
  'bg-violet-100 text-violet-800',
  'bg-rose-100 text-rose-800',
  'bg-lime-100 text-lime-800',
];

const SIZES = {
  sm: 'w-8 h-8 text-xs',
  md: 'w-10 h-10 text-sm',
  lg: 'w-14 h-14 text-lg',
};

export const initialsOf = (name?: string | null): string => {
  const parts = (name || '').trim().split(/\s+/).filter((p) => /[A-Za-z]/.test(p));
  if (parts.length === 0) return '?';
  const first = parts[0][0];
  const last = parts.length > 1 ? parts[parts.length - 1][0] : '';
  return (first + last).toUpperCase();
};

const toneFor = (seed: string): string => {
  let hash = 0;
  for (let i = 0; i < seed.length; i++) hash = (hash * 31 + seed.charCodeAt(i)) | 0;
  return TONES[Math.abs(hash) % TONES.length];
};

interface AvatarProps {
  name?: string | null;
  size?: keyof typeof SIZES;
  className?: string;
}

export const Avatar: React.FC<AvatarProps> = ({ name, size = 'md', className = '' }) => (
  <span
    aria-hidden="true"
    className={`inline-flex shrink-0 items-center justify-center rounded-full font-bold ${SIZES[size]} ${toneFor(name || '?')} ${className}`}
  >
    {initialsOf(name)}
  </span>
);
