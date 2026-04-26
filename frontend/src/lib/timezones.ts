import type { DropdownSelectItem } from '../components/ui/DropdownSelect';

const FALLBACK_TIMEZONES = [
  'UTC',
  'Europe/Madrid',
  'Europe/London',
  'America/New_York',
  'America/Los_Angeles',
  'America/Mexico_City',
  'America/Bogota',
  'America/Argentina/Buenos_Aires',
  'Asia/Tokyo',
  'Asia/Dubai',
] as const;

const getSupportedTimeZones = (): string[] => {
  if (typeof Intl.supportedValuesOf === 'function') {
    try {
      const supported = Intl.supportedValuesOf('timeZone');
      if (supported.length > 0) {
        return supported;
      }
    } catch {
      // Fallback to a curated list when the runtime does not expose IANA zones.
    }
  }

  return [...FALLBACK_TIMEZONES];
};

const describeTimeZone = (timeZone: string): string => {
  if (timeZone === 'UTC') {
    return 'Coordinated Universal Time';
  }

  const parts = timeZone
    .split('/')
    .slice(1)
    .map((part) => part.replace(/_/g, ' '));

  return parts.join(' / ') || timeZone;
};

const buildKeywords = (timeZone: string): string[] => {
  const normalized = timeZone.replace(/_/g, ' ');
  const parts = normalized.split('/');

  return [
    normalized,
    normalized.replace(/\//g, ' '),
    ...parts,
  ].filter(Boolean);
};

export const TIMEZONE_DROPDOWN_ITEMS: DropdownSelectItem[] = getSupportedTimeZones().map((timeZone) => ({
  id: timeZone,
  label: timeZone,
  description: describeTimeZone(timeZone),
  keywords: buildKeywords(timeZone),
}));
