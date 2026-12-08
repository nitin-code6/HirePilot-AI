import { isAxiosError } from 'axios';

export const formatCurrency = (amount: number): string => {
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    maximumFractionDigits: 0
  }).format(amount);
};

/**
 * The API stores times in UTC without a timezone suffix ("2026-12-08T10:00:00").
 * Browsers would read those as local time, so mark them as UTC first.
 */
export const parseServerDate = (value: string): Date => {
  const hasTime = /T\d{2}:\d{2}/.test(value);
  const hasZone = /(Z|[+-]\d{2}:?\d{2})$/.test(value);
  return new Date(hasTime && !hasZone ? `${value}Z` : value);
};

export const formatDate = (dateString: string): string => {
  return parseServerDate(dateString).toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric'
  });
};

export const formatDateTime = (dateString: string): string => {
  return parseServerDate(dateString).toLocaleString([], {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit'
  });
};

/** "just now", "5 minutes ago", "yesterday", "3 days ago", then a date. */
export const timeAgo = (dateString: string, now: Date = new Date()): string => {
  const then = parseServerDate(dateString);
  const secs = Math.round((now.getTime() - then.getTime()) / 1000);
  if (secs < 45) return 'just now';
  const mins = Math.round(secs / 60);
  if (mins < 60) return `${mins} minute${mins === 1 ? '' : 's'} ago`;
  const hours = Math.round(mins / 60);
  if (hours < 24) return `${hours} hour${hours === 1 ? '' : 's'} ago`;
  const days = Math.round(hours / 24);
  if (days === 1) return 'yesterday';
  if (days < 7) return `${days} days ago`;
  return formatDate(dateString);
};

/** "interview_scheduled" -> "Interview scheduled" */
export const formatLabel = (value?: string | null): string => {
  if (!value) return '';
  const spaced = value.replace(/_/g, ' ').trim().toLowerCase().replace(/\b(hr|ai|ml)\b/g, (m) => m.toUpperCase());
  return spaced.charAt(0).toUpperCase() + spaced.slice(1);
};

/** Best human-readable message from an API/network error. */
export const getErrorMessage = (err: unknown, fallback = 'Something went wrong. Please try again.'): string => {
  if (isAxiosError(err)) {
    const detail = err.response?.data?.detail;
    if (typeof detail === 'string') return detail;
    if (Array.isArray(detail) && detail[0]?.msg) return String(detail[0].msg);
    if (!err.response) return 'Cannot reach the HirePilot server. Check that the backend is running.';
  }
  if (err instanceof Error && err.message) return err.message;
  return fallback;
};
