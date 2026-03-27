const clampNonNegativeInteger = (value: number): number => {
  if (!Number.isFinite(value)) {
    return 0;
  }

  return Math.max(0, Math.floor(value));
};

export const splitMinutesForInputs = (
  totalMinutes: number | null | undefined,
): { hours: string; minutes: string } => {
  if (totalMinutes === null || totalMinutes === undefined) {
    return { hours: '', minutes: '' };
  }

  const normalizedMinutes = clampNonNegativeInteger(totalMinutes);
  const hours = Math.floor(normalizedMinutes / 60);
  const minutes = normalizedMinutes % 60;

  return {
    hours: String(hours),
    minutes: String(minutes),
  };
};

export const parseHoursMinutesToMinutes = (
  hoursValue: string,
  minutesValue: string,
): number | null => {
  const trimmedHours = hoursValue.trim();
  const trimmedMinutes = minutesValue.trim();

  if (trimmedHours === '' && trimmedMinutes === '') {
    return null;
  }

  const parsedHours = trimmedHours === '' ? 0 : Number(trimmedHours);
  const parsedMinutes = trimmedMinutes === '' ? 0 : Number(trimmedMinutes);

  if (!Number.isFinite(parsedHours) || !Number.isFinite(parsedMinutes)) {
    return null;
  }

  return clampNonNegativeInteger(parsedHours) * 60 + clampNonNegativeInteger(parsedMinutes);
};

export const formatMinutesAsHoursAndMinutes = (
  totalMinutes: number | null | undefined,
  emptyLabel = '0m',
): string => {
  if (totalMinutes === null || totalMinutes === undefined) {
    return emptyLabel;
  }

  const normalizedMinutes = clampNonNegativeInteger(totalMinutes);
  const hours = Math.floor(normalizedMinutes / 60);
  const minutes = normalizedMinutes % 60;

  if (hours <= 0) {
    return `${minutes}m`;
  }

  if (minutes <= 0) {
    return `${hours}h`;
  }

  return `${hours}h ${minutes}m`;
};
