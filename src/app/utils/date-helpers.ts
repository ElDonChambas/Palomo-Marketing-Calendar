import {
  CalendarDay,
  DatePreset,
  GridVisualCategory,
  Season,
  SupportedYear,
} from '../models/calendar.models';

const ISO_DATE_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;

const SHORT_WEEKDAYS = ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'] as const;
const FULL_WEEKDAYS = [
  'Sunday',
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
] as const;

const SHORT_MONTHS = [
  'JAN',
  'FEB',
  'MAR',
  'APR',
  'MAY',
  'JUN',
  'JUL',
  'AUG',
  'SEP',
  'OCT',
  'NOV',
  'DEC',
] as const;

const TITLE_MONTHS = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
] as const;

export const SUPPORTED_YEARS: readonly SupportedYear[] = [2026, 2027, 2028];

/**
 * Checks whether a string is a strictly valid Gregorian YYYY-MM-DD calendar date
 * without rollover (e.g. rejects '2027-02-29', accepts '2028-02-29').
 */
export function isValidIsoDate(dateStr: string): boolean {
  const match = ISO_DATE_PATTERN.exec(dateStr);
  if (!match) {
    return false;
  }
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (month < 1 || month > 12 || day < 1) {
    return false;
  }
  const maxDays = getDaysInMonth(year, month);
  return day <= maxDays;
}

/**
 * Checks whether a string is a valid calendar date inside the supported 2026–2028 range.
 */
export function isValidSupportedDate(dateStr: string): boolean {
  if (!isValidIsoDate(dateStr)) {
    return false;
  }
  const year = Number(dateStr.slice(0, 4));
  return year === 2026 || year === 2027 || year === 2028;
}

/**
 * Parses a 'YYYY-MM-DD' string into a local Date without UTC timezone shifting.
 * Returns an Invalid Date if the input is malformed or does not represent a real calendar date.
 */
export function parseIsoDate(dateStr: string): Date {
  if (!isValidIsoDate(dateStr)) {
    return new Date(NaN);
  }
  const [year, month, day] = dateStr.split('-').map(Number);
  return new Date(year, month - 1, day);
}

/**
 * Formats a (year, 1-indexed month, day) triple into 'YYYY-MM-DD'.
 */
export function toIsoDate(year: number, month1to12: number, day: number): string {
  const yyyy = String(year).padStart(4, '0');
  const mm = String(month1to12).padStart(2, '0');
  const dd = String(day).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

/**
 * Converts a local Date object to 'YYYY-MM-DD'.
 */
export function dateToIso(date: Date): string {
  return toIsoDate(date.getFullYear(), date.getMonth() + 1, date.getDate());
}

/**
 * Returns the number of days in the given 1-indexed month, accounting for leap years.
 */
export function getDaysInMonth(year: number, month1to12: number): number {
  return new Date(year, month1to12, 0).getDate();
}

/**
 * Returns the day-of-week index (0 = Sunday .. 6 = Saturday) for a 'YYYY-MM-DD' string.
 */
export function getDayOfWeekIndex(dateStr: string): number {
  const date = parseIsoDate(dateStr);
  return date.getDay();
}

/**
 * Returns the 3-letter uppercase weekday ('SUN'..'SAT').
 */
export function getDayOfWeekShort(dateStr: string): string {
  const idx = getDayOfWeekIndex(dateStr);
  return SHORT_WEEKDAYS[idx] ?? '';
}

/**
 * Returns the full English weekday name ('Sunday'..'Saturday').
 */
export function getDayOfWeekFull(dateStr: string): string {
  const idx = getDayOfWeekIndex(dateStr);
  return FULL_WEEKDAYS[idx] ?? '';
}

/**
 * Returns true if the 'YYYY-MM-DD' date falls on Saturday (6) or Sunday (0).
 */
export function isWeekendDate(dateStr: string): boolean {
  const idx = getDayOfWeekIndex(dateStr);
  return idx === 0 || idx === 6;
}

/**
 * Derives the meteorological/astronomical marketing season for a 'YYYY-MM-DD' date:
 * - Dec 21–31 and Jan 1–Mar 19 -> 'Winter'
 * - Mar 20–Jun 20 -> 'Spring'
 * - Jun 21–Sep 22 -> 'Summer'
 * - Sep 23–Dec 20 -> 'Fall'
 */
export function deriveSeasonFromDate(dateStr: string): Season {
  const date = parseIsoDate(dateStr);
  if (Number.isNaN(date.getTime())) {
    return 'Winter';
  }
  const month = date.getMonth() + 1; // 1..12
  const day = date.getDate(); // 1..31
  const mmdd = month * 100 + day;

  if (mmdd >= 1221 || mmdd <= 319) {
    return 'Winter';
  }
  if (mmdd >= 320 && mmdd <= 620) {
    return 'Spring';
  }
  if (mmdd >= 621 && mmdd <= 922) {
    return 'Summer';
  }
  return 'Fall';
}

/**
 * Returns true ONLY for December 2026 and all of 2027 (valid calendar dates).
 * Jan–Nov 2026 and all of 2028 are strictly read-only.
 */
export function isDateEditable(dateStr: string): boolean {
  if (!isValidIsoDate(dateStr)) {
    return false;
  }
  return dateStr.startsWith('2026-12-') || dateStr.startsWith('2027-');
}

/**
 * Resolves the visual cell category for grid rendering with explicit precedence:
 * 1. Season Start (`is_season_start`)
 * 2. Explicit Day Category (when !== 'None')
 * 3. Weekend (Sat / Sun)
 * 4. None
 */
export function resolveVisualCategory(
  day: CalendarDay | undefined,
  dateStr: string,
): GridVisualCategory {
  if (day?.is_season_start) {
    return 'Season Start';
  }
  if (day && day.category !== 'None') {
    return day.category;
  }
  if (isWeekendDate(dateStr)) {
    return 'Weekend';
  }
  return 'None';
}

/**
 * Formats a 'YYYY-MM-DD' date for the Day Detail View header, e.g. 'JAN 14, 2027 · Thursday'.
 */
export function formatDayDetailHeading(dateStr: string): string {
  const date = parseIsoDate(dateStr);
  if (Number.isNaN(date.getTime())) {
    return dateStr;
  }
  const monthLabel = SHORT_MONTHS[date.getMonth()];
  const dayNum = date.getDate();
  const year = date.getFullYear();
  const weekday = FULL_WEEKDAYS[date.getDay()];
  return `${monthLabel} ${dayNum}, ${year} · ${weekday}`;
}

/**
 * Formats a compact date range label for header trigger pills, e.g. 'Jan 1 – Dec 31, 2027'.
 */
export function formatDateRangeLabel(startDate: string, endDate: string): string {
  const start = parseIsoDate(startDate);
  const end = parseIsoDate(endDate);
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) {
    return `${startDate} – ${endDate}`;
  }
  const sMonth = TITLE_MONTHS[start.getMonth()];
  const eMonth = TITLE_MONTHS[end.getMonth()];
  const sYear = start.getFullYear();
  const eYear = end.getFullYear();
  if (startDate === endDate) {
    return `${sMonth} ${start.getDate()}, ${sYear}`;
  }
  if (sYear === eYear) {
    return `${sMonth} ${start.getDate()} – ${eMonth} ${end.getDate()}, ${eYear}`;
  }
  return `${sMonth} ${start.getDate()}, ${sYear} – ${eMonth} ${end.getDate()}, ${eYear}`;
}

/**
 * Formats byte counts cleanly for compression summaries, e.g. '18.4 MB' or '142 KB'.
 */
export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) {
    return '0 B';
  }
  if (bytes < 1024) {
    return `${Math.round(bytes)} B`;
  }
  if (bytes < 1024 * 1024) {
    return `${Math.round(bytes / 1024)} KB`;
  }
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

/**
 * Validates that a string is a well-formed HTTP or HTTPS URL.
 */
export function isValidHttpUrl(value: string | null | undefined): boolean {
  if (!value) {
    return false;
  }
  const trimmed = value.trim();
  if (!trimmed) {
    return false;
  }
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

const DANGEROUS_PROTOCOL_PATTERN = /^(javascript|data|vbscript):/i;
const WINDOWS_DRIVE_PATH_PATTERN = /^[A-Za-z]:([\\/].*)?$/;
const UNC_NETWORK_PATH_PATTERN = /^(\\\\|\/\/)[^\\/\s]+[\\/][^\\/].*$/;
const POSIX_MOUNT_PATH_PATTERN = /^\/[^/\s].*$/;

/**
 * Validates a Cloud Folder Location, supporting web/SMB/file URLs as well as
 * Windows mapped drives (e.g. L:\DesignDuramas), UNC network paths (\\server\share),
 * and POSIX/macOS mounted share paths (/Volumes/Design Duramas).
 */
export function isValidCloudFolderLocation(value: string | null | undefined): boolean {
  if (!value) {
    return false;
  }
  const trimmed = value.trim();
  if (!trimmed || DANGEROUS_PROTOCOL_PATTERN.test(trimmed)) {
    return false;
  }

  if (
    WINDOWS_DRIVE_PATH_PATTERN.test(trimmed) ||
    UNC_NETWORK_PATH_PATTERN.test(trimmed) ||
    POSIX_MOUNT_PATH_PATTERN.test(trimmed)
  ) {
    return true;
  }

  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:' || parsed.protocol === 'smb:') {
      return Boolean(parsed.hostname);
    }
    if (parsed.protocol === 'file:') {
      return Boolean(parsed.hostname || (parsed.pathname && parsed.pathname !== '/'));
    }
    return false;
  } catch {
    return false;
  }
}

/**
 * Computes a deterministic multi-row optimistic locking fingerprint from sorted `id:updated_at` pairs.
 */
export function computeSnapshotFingerprint(
  rows: ReadonlyArray<{ id: string; updated_at?: string | null }>,
): string {
  return rows
    .slice()
    .sort((a, b) => a.id.localeCompare(b.id))
    .map((row) => `${row.id}:${row.updated_at ?? ''}`)
    .join('|');
}

function clampYearToSupported(year: number): SupportedYear {
  if (year <= 2026) {
    return 2026;
  }
  if (year >= 2028) {
    return 2028;
  }
  return 2027;
}

function clampIsoToBounds(dateStr: string, minIso: string, maxIso: string): string {
  if (dateStr < minIso) {
    return minIso;
  }
  if (dateStr > maxIso) {
    return maxIso;
  }
  return dateStr;
}

/**
 * Computes start/end ISO date bounds for any non-custom DatePreset.
 * Relative presets ('today', 'this_month', 'this_week') use `referenceDate` (defaulting to now)
 * and clamp cleanly to the supported 2026–2028 bounds.
 */
export function getPresetRange(
  preset: Exclude<DatePreset, 'custom'>,
  activeYear: SupportedYear,
  referenceDate: Date = new Date(),
): { startDate: string; endDate: string } {
  switch (preset) {
    case 'full_year':
      return {
        startDate: `${activeYear}-01-01`,
        endDate: `${activeYear}-12-31`,
      };
    case 'q1':
      return {
        startDate: `${activeYear}-01-01`,
        endDate: `${activeYear}-03-31`,
      };
    case 'q2':
      return {
        startDate: `${activeYear}-04-01`,
        endDate: `${activeYear}-06-30`,
      };
    case 'q3':
      return {
        startDate: `${activeYear}-07-01`,
        endDate: `${activeYear}-09-30`,
      };
    case 'q4':
      return {
        startDate: `${activeYear}-10-01`,
        endDate: `${activeYear}-12-31`,
      };
    case 'today': {
      const refIso = dateToIso(referenceDate);
      const clamped = clampIsoToBounds(refIso, '2026-01-01', '2028-12-31');
      return { startDate: clamped, endDate: clamped };
    }
    case 'this_month': {
      const refYear = referenceDate.getFullYear();
      const targetYear: SupportedYear =
        refYear === 2026 || refYear === 2027 || refYear === 2028 ? refYear : activeYear;
      const month = referenceDate.getMonth() + 1;
      const days = getDaysInMonth(targetYear, month);
      return {
        startDate: toIsoDate(targetYear, month, 1),
        endDate: toIsoDate(targetYear, month, days),
      };
    }
    case 'this_week': {
      const refYear = referenceDate.getFullYear();
      const isSupportedRefYear = refYear === 2026 || refYear === 2027 || refYear === 2028;
      const targetYear = isSupportedRefYear ? refYear : clampYearToSupported(refYear);
      const localRef = new Date(
        referenceDate.getFullYear(),
        referenceDate.getMonth(),
        referenceDate.getDate(),
      );
      const sunday = new Date(
        localRef.getFullYear(),
        localRef.getMonth(),
        localRef.getDate() - localRef.getDay(),
      );
      const saturday = new Date(
        sunday.getFullYear(),
        sunday.getMonth(),
        sunday.getDate() + 6,
      );
      const minYearIso = `${targetYear}-01-01`;
      const maxYearIso = `${targetYear}-12-31`;
      const rawStart = dateToIso(sunday);
      const rawEnd = dateToIso(saturday);
      if (rawEnd < minYearIso) {
        return { startDate: minYearIso, endDate: minYearIso };
      }
      if (rawStart > maxYearIso) {
        return { startDate: maxYearIso, endDate: maxYearIso };
      }
      return {
        startDate: clampIsoToBounds(rawStart, minYearIso, maxYearIso),
        endDate: clampIsoToBounds(rawEnd, minYearIso, maxYearIso),
      };
    }
  }
}
