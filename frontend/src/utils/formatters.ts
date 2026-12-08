import { isAxiosError } from 'axios';

export const formatCurrency = (amount: number): string => {
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    maximumFractionDigits: 0
  }).format(amount);
};

export const formatDate = (dateString: string): string => {
  return new Date(dateString).toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric'
  });
};

export const formatDateTime = (dateString: string): string => {
  return new Date(dateString).toLocaleString([], {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit'
  });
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
