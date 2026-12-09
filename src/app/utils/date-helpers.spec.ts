import { describe, expect, it } from 'vitest';
import { SEED_2027_DAYS } from '../data/seed-2027';
import { CalendarDay } from '../models/calendar.models';
import {
  computeSnapshotFingerprint,
  dateToIso,
  deriveSeasonFromDate,
  formatBytes,
  formatDateRangeLabel,
  formatDayDetailHeading,
  getDayOfWeekFull,
  getDayOfWeekIndex,
  getDayOfWeekShort,
  getDaysInMonth,
  getPresetRange,
  isDateEditable,
  isValidCloudFolderLocation,
  isValidHttpUrl,
  isValidIsoDate,
  isValidSupportedDate,
  isWeekendDate,
  parseIsoDate,
  resolveVisualCategory,
  toIsoDate,
} from './date-helpers';

describe('date-helpers', () => {
  describe('timezone-safe local date parsing and formatting', () => {
    it('parses YYYY-MM-DD into a local Date without UTC day-shifting', () => {
      const jan1 = parseIsoDate('2027-01-01');
      expect(jan1.getFullYear()).toBe(2027);
      expect(jan1.getMonth()).toBe(0);
      expect(jan1.getDate()).toBe(1);
      expect(jan1.getHours()).toBe(0);

      const dec31 = parseIsoDate('2026-12-31');
      expect(dec31.getFullYear()).toBe(2026);
      expect(dec31.getMonth()).toBe(11);
      expect(dec31.getDate()).toBe(31);
    });

    it('rejects malformed or non-existent calendar dates without rollover', () => {
      expect(Number.isNaN(parseIsoDate('2027-02-29').getTime())).toBe(true);
      expect(Number.isNaN(parseIsoDate('2027-04-31').getTime())).toBe(true);
      expect(Number.isNaN(parseIsoDate('2027-13-01').getTime())).toBe(true);
      expect(Number.isNaN(parseIsoDate('2027-00-10').getTime())).toBe(true);
      expect(Number.isNaN(parseIsoDate('not-a-date').getTime())).toBe(true);
    });

    it('formats year/month/day and Date objects back to YYYY-MM-DD', () => {
      expect(toIsoDate(2027, 1, 5)).toBe('2027-01-05');
      expect(toIsoDate(2028, 12, 31)).toBe('2028-12-31');
      expect(dateToIso(new Date(2027, 6, 4))).toBe('2027-07-04');
    });

    it('validates ISO dates and supported 2026-2028 dates', () => {
      expect(isValidIsoDate('2028-02-29')).toBe(true);
      expect(isValidIsoDate('2027-02-29')).toBe(false);
      expect(isValidSupportedDate('2026-01-01')).toBe(true);
      expect(isValidSupportedDate('2028-12-31')).toBe(true);
      expect(isValidSupportedDate('2025-12-31')).toBe(false);
      expect(isValidSupportedDate('2029-01-01')).toBe(false);
    });

    it('formats Day Detail headings and range labels accurately', () => {
      expect(formatDayDetailHeading('2027-01-14')).toBe('JAN 14, 2027 · Thursday');
      expect(formatDayDetailHeading('2027-01-01')).toBe('JAN 1, 2027 · Friday');
      expect(formatDateRangeLabel('2027-01-01', '2027-12-31')).toBe('Jan 1 – Dec 31, 2027');
      expect(formatDateRangeLabel('2027-05-09', '2027-05-09')).toBe('May 9, 2027');
      expect(formatDateRangeLabel('2026-12-20', '2027-01-05')).toBe(
        'Dec 20, 2026 – Jan 5, 2027',
      );
    });

    it('computes weekday index, short/full labels, and weekend flags accurately', () => {
      // 2027-01-01 is Friday (5), 2027-01-02 is Saturday (6), 2027-01-03 is Sunday (0)
      expect(getDayOfWeekIndex('2027-01-01')).toBe(5);
      expect(getDayOfWeekShort('2027-01-01')).toBe('FRI');
      expect(getDayOfWeekFull('2027-01-01')).toBe('Friday');
      expect(isWeekendDate('2027-01-01')).toBe(false);
      expect(isWeekendDate('2027-01-02')).toBe(true);
      expect(isWeekendDate('2027-01-03')).toBe(true);
    });
  });

  describe('leap year and month length handling', () => {
    it('handles February across leap and non-leap years', () => {
      expect(getDaysInMonth(2026, 2)).toBe(28);
      expect(getDaysInMonth(2027, 2)).toBe(28);
      expect(getDaysInMonth(2028, 2)).toBe(29);
    });

    it('returns exact day counts for 30-day and 31-day months', () => {
      expect(getDaysInMonth(2027, 1)).toBe(31);
      expect(getDaysInMonth(2027, 4)).toBe(30);
      expect(getDaysInMonth(2027, 6)).toBe(30);
      expect(getDaysInMonth(2027, 9)).toBe(30);
      expect(getDaysInMonth(2027, 11)).toBe(30);
      expect(getDaysInMonth(2027, 12)).toBe(31);
    });
  });

  describe('year editability rules', () => {
    it('allows editing in December 2026 and all of 2027', () => {
      expect(isDateEditable('2026-12-01')).toBe(true);
      expect(isDateEditable('2026-12-31')).toBe(true);
      expect(isDateEditable('2027-01-01')).toBe(true);
      expect(isDateEditable('2027-06-21')).toBe(true);
      expect(isDateEditable('2027-12-31')).toBe(true);
    });

    it('locks Jan-Nov 2026, all of 2028, and invalid dates', () => {
      expect(isDateEditable('2026-01-01')).toBe(false);
      expect(isDateEditable('2026-11-30')).toBe(false);
      expect(isDateEditable('2028-01-01')).toBe(false);
      expect(isDateEditable('2028-02-29')).toBe(false);
      expect(isDateEditable('2028-12-31')).toBe(false);
      expect(isDateEditable('2027-02-29')).toBe(false);
      expect(isDateEditable('2025-12-31')).toBe(false);
    });
  });

  describe('season derivation across solstice and equinox boundaries', () => {
    it('derives Winter from Dec 21 through Mar 19', () => {
      expect(deriveSeasonFromDate('2027-12-21')).toBe('Winter');
      expect(deriveSeasonFromDate('2027-12-31')).toBe('Winter');
      expect(deriveSeasonFromDate('2027-01-01')).toBe('Winter');
      expect(deriveSeasonFromDate('2027-03-19')).toBe('Winter');
    });

    it('derives Spring from Mar 20 through Jun 20', () => {
      expect(deriveSeasonFromDate('2027-03-20')).toBe('Spring');
      expect(deriveSeasonFromDate('2027-05-09')).toBe('Spring');
      expect(deriveSeasonFromDate('2027-06-20')).toBe('Spring');
    });

    it('derives Summer from Jun 21 through Sep 22', () => {
      expect(deriveSeasonFromDate('2027-06-21')).toBe('Summer');
      expect(deriveSeasonFromDate('2027-07-04')).toBe('Summer');
      expect(deriveSeasonFromDate('2027-09-22')).toBe('Summer');
    });

    it('derives Fall from Sep 23 through Dec 20', () => {
      expect(deriveSeasonFromDate('2027-09-23')).toBe('Fall');
      expect(deriveSeasonFromDate('2027-11-26')).toBe('Fall');
      expect(deriveSeasonFromDate('2027-12-20')).toBe('Fall');
    });
  });

  describe('visual category resolution precedence', () => {
    const makeDay = (overrides: Partial<CalendarDay>): CalendarDay => ({
      date: '2027-01-02',
      title: null,
      subtitle: null,
      category: 'None',
      season: 'Winter',
      is_season_start: false,
      is_key_event: false,
      ...overrides,
    });

    it('prioritizes Season Start over explicit category and Weekend', () => {
      // 2027-03-20 is a Saturday AND Spring begins
      const day = makeDay({
        date: '2027-03-20',
        category: 'Holiday',
        season: 'Spring',
        is_season_start: true,
      });
      expect(resolveVisualCategory(day, '2027-03-20')).toBe('Season Start');
    });

    it('prioritizes non-None DayCategory over Weekend', () => {
      // 2027-01-02 is Saturday with 'Campaign ideas'
      const day = makeDay({
        date: '2027-01-02',
        category: 'Campaign ideas',
      });
      expect(resolveVisualCategory(day, '2027-01-02')).toBe('Campaign ideas');

      // 2027-01-23 is Saturday with 'Trade Show / Event'
      const tradeShow = makeDay({
        date: '2027-01-23',
        category: 'Trade Show / Event',
      });
      expect(resolveVisualCategory(tradeShow, '2027-01-23')).toBe('Trade Show / Event');
    });

    it('falls back to Weekend on Sat/Sun when category is None or day is undefined', () => {
      expect(resolveVisualCategory(undefined, '2027-01-02')).toBe('Weekend');
      expect(resolveVisualCategory(makeDay({ date: '2027-01-03' }), '2027-01-03')).toBe('Weekend');
    });

    it('falls back to None on weekdays without category or season start', () => {
      expect(resolveVisualCategory(undefined, '2027-01-04')).toBe('None');
      expect(resolveVisualCategory(makeDay({ date: '2027-01-04' }), '2027-01-04')).toBe('None');
    });
  });

  describe('preset date ranges', () => {
    it('computes full_year and q1..q4 accurately', () => {
      expect(getPresetRange('full_year', 2027)).toEqual({
        startDate: '2027-01-01',
        endDate: '2027-12-31',
      });
      expect(getPresetRange('q1', 2027)).toEqual({
        startDate: '2027-01-01',
        endDate: '2027-03-31',
      });
      expect(getPresetRange('q2', 2027)).toEqual({
        startDate: '2027-04-01',
        endDate: '2027-06-30',
      });
      expect(getPresetRange('q3', 2027)).toEqual({
        startDate: '2027-07-01',
        endDate: '2027-09-30',
      });
      expect(getPresetRange('q4', 2027)).toEqual({
        startDate: '2027-10-01',
        endDate: '2027-12-31',
      });
    });

    it('computes today and clamps outside 2026-2028', () => {
      expect(getPresetRange('today', 2027, new Date(2027, 5, 15))).toEqual({
        startDate: '2027-06-15',
        endDate: '2027-06-15',
      });
      expect(getPresetRange('today', 2027, new Date(2025, 10, 10))).toEqual({
        startDate: '2026-01-01',
        endDate: '2026-01-01',
      });
      expect(getPresetRange('today', 2027, new Date(2029, 2, 1))).toEqual({
        startDate: '2028-12-31',
        endDate: '2028-12-31',
      });
    });

    it('computes this_month including leap February 2028 and out-of-range fallback', () => {
      expect(getPresetRange('this_month', 2027, new Date(2028, 1, 10))).toEqual({
        startDate: '2028-02-01',
        endDate: '2028-02-29',
      });
      expect(getPresetRange('this_month', 2027, new Date(2027, 1, 10))).toEqual({
        startDate: '2027-02-01',
        endDate: '2027-02-28',
      });
      expect(getPresetRange('this_month', 2027, new Date(2025, 3, 5))).toEqual({
        startDate: '2027-04-01',
        endDate: '2027-04-30',
      });
    });

    it('computes this_week Sunday-Saturday and clamps at year boundaries', () => {
      // Wednesday 2027-01-13 -> Sun 2027-01-10 .. Sat 2027-01-16
      expect(getPresetRange('this_week', 2027, new Date(2027, 0, 13))).toEqual({
        startDate: '2027-01-10',
        endDate: '2027-01-16',
      });
      // Friday 2027-01-01 -> clamped to 2027-01-01 .. 2027-01-02
      expect(getPresetRange('this_week', 2027, new Date(2027, 0, 1))).toEqual({
        startDate: '2027-01-01',
        endDate: '2027-01-02',
      });
      // Friday 2027-12-31 -> clamped to 2027-12-26 .. 2027-12-31
      expect(getPresetRange('this_week', 2027, new Date(2027, 11, 31))).toEqual({
        startDate: '2027-12-26',
        endDate: '2027-12-31',
      });
    });
  });

  describe('URL validation, byte formatting, and snapshot fingerprint', () => {
    it('validates HTTP and HTTPS URLs and rejects invalid protocols or strings', () => {
      expect(isValidHttpUrl('https://drive.google.com/drive/folders/abc123')).toBe(true);
      expect(isValidHttpUrl('http://assets.palomo1953.com/2027')).toBe(true);
      expect(isValidHttpUrl('  https://dropbox.com/s/test  ')).toBe(true);
      expect(isValidHttpUrl('ftp://files.example.com')).toBe(false);
      expect(isValidHttpUrl('javascript:alert(1)')).toBe(false);
      expect(isValidHttpUrl('not a url')).toBe(false);
      expect(isValidHttpUrl('')).toBe(false);
      expect(isValidHttpUrl('   ')).toBe(false);
      expect(isValidHttpUrl(null)).toBe(false);
      expect(isValidHttpUrl(undefined)).toBe(false);
    });

    it('validates Cloud Folder Locations including URLs, Windows drives, UNC shares, and POSIX mounts', () => {
      // Valid web/SMB/file URLs
      expect(isValidCloudFolderLocation('https://drive.google.com/drive/folders/abc123')).toBe(true);
      expect(isValidCloudFolderLocation('http://assets.palomo1953.com/2027')).toBe(true);
      expect(isValidCloudFolderLocation('smb://nas.palomo.local/DesignDuramas')).toBe(true);
      expect(isValidCloudFolderLocation('file:///Users/rodrigo/DesignDuramas')).toBe(true);
      expect(isValidCloudFolderLocation('file://nas/DesignDuramas')).toBe(true);

      // Valid Windows mapped drive paths
      expect(isValidCloudFolderLocation('L:\\DesignDuramas')).toBe(true);
      expect(isValidCloudFolderLocation('L:\\')).toBe(true);
      expect(isValidCloudFolderLocation('L:/DesignDuramas/2027')).toBe(true);
      expect(isValidCloudFolderLocation('C:\\Users\\Team\\Marketing')).toBe(true);

      // Valid UNC paths
      expect(isValidCloudFolderLocation('\\\\server\\share')).toBe(true);
      expect(isValidCloudFolderLocation('\\\\nas\\DesignDuramas\\2027')).toBe(true);
      expect(isValidCloudFolderLocation('//server/share')).toBe(true);

      // Valid POSIX/macOS mount paths
      expect(isValidCloudFolderLocation('/Volumes/DesignDuramas')).toBe(true);
      expect(isValidCloudFolderLocation('/Volumes/Design Duramas')).toBe(true);

      // Invalid / dangerous inputs
      expect(isValidCloudFolderLocation(null)).toBe(false);
      expect(isValidCloudFolderLocation(undefined)).toBe(false);
      expect(isValidCloudFolderLocation('')).toBe(false);
      expect(isValidCloudFolderLocation('   ')).toBe(false);
      expect(isValidCloudFolderLocation('not-a-url')).toBe(false);
      expect(isValidCloudFolderLocation('hello')).toBe(false);
      expect(isValidCloudFolderLocation('javascript:alert(1)')).toBe(false);
      expect(isValidCloudFolderLocation('data:text/html,<script>alert(1)</script>')).toBe(false);
      expect(isValidCloudFolderLocation('vbscript:msgbox(1)')).toBe(false);
      expect(isValidCloudFolderLocation('ftp://files.example.com')).toBe(false);
      expect(isValidCloudFolderLocation('/')).toBe(false);
      expect(isValidCloudFolderLocation('//')).toBe(false);
      expect(isValidCloudFolderLocation('//server')).toBe(false);
    });

    it('formats byte counts cleanly', () => {
      expect(formatBytes(0)).toBe('0 B');
      expect(formatBytes(-10)).toBe('0 B');
      expect(formatBytes(NaN)).toBe('0 B');
      expect(formatBytes(512)).toBe('512 B');
      expect(formatBytes(142 * 1024)).toBe('142 KB');
      expect(formatBytes(18.4 * 1024 * 1024)).toBe('18.4 MB');
    });

    it('produces deterministic snapshot fingerprints regardless of input order', () => {
      const a = [
        { id: 'b', updated_at: '2027-01-01T10:00:00Z' },
        { id: 'a', updated_at: '2027-01-01T09:00:00Z' },
      ];
      const b = [
        { id: 'a', updated_at: '2027-01-01T09:00:00Z' },
        { id: 'b', updated_at: '2027-01-01T10:00:00Z' },
      ];
      expect(computeSnapshotFingerprint(a)).toBe(computeSnapshotFingerprint(b));
      expect(computeSnapshotFingerprint([])).toBe('');

      const modified = [
        { id: 'a', updated_at: '2027-01-01T09:05:00Z' },
        { id: 'b', updated_at: '2027-01-01T10:00:00Z' },
      ];
      expect(computeSnapshotFingerprint(modified)).not.toBe(computeSnapshotFingerprint(a));
    });
  });

  describe('SEED_2027_DAYS completeness against Palomo Marketing Calendar 2027', () => {
    it('contains exactly 54 unique valid 2027 rows in chronological order', () => {
      expect(SEED_2027_DAYS).toHaveLength(54);
      const dates = SEED_2027_DAYS.map((d) => d.date);
      expect(new Set(dates).size).toBe(54);
      for (const day of SEED_2027_DAYS) {
        expect(day.date.startsWith('2027-')).toBe(true);
        expect(isValidIsoDate(day.date)).toBe(true);
      }
      const sorted = dates.slice().sort();
      expect(dates).toEqual(sorted);
    });

    it('includes all 4 season start markers and all Welcome Edition Paris & NY spans', () => {
      const byDate = new Map(SEED_2027_DAYS.map((d) => [d.date, d]));

      const seasonStarts = SEED_2027_DAYS.filter((d) => d.is_season_start);
      expect(seasonStarts.map((d) => [d.date, d.title, d.season])).toEqual([
        ['2027-03-20', 'Spring begins', 'Spring'],
        ['2027-06-21', 'Summer begins', 'Summer'],
        ['2027-09-23', 'Fall begins', 'Fall'],
        ['2027-12-21', 'Winter begins', 'Winter'],
      ]);

      const tradeShowDates = SEED_2027_DAYS.filter(
        (d) => d.category === 'Trade Show / Event',
      ).map((d) => d.date);
      expect(tradeShowDates).toEqual([
        '2027-01-21',
        '2027-01-22',
        '2027-01-23',
        '2027-01-24',
        '2027-01-26',
        '2027-01-27',
        '2027-01-28',
        '2027-06-24',
        '2027-06-25',
        '2027-06-26',
        '2027-06-27',
        '2027-07-21',
        '2027-07-22',
        '2027-07-23',
      ]);

      expect(byDate.get('2027-01-21')?.title).toContain('PARIS');
      expect(byDate.get('2027-01-26')?.title).toContain('NY');
      expect(byDate.get('2027-06-24')?.title).toContain('PARIS');
      expect(byDate.get('2027-07-21')?.title).toContain('NY');
    });

    it('contains all 44 distinct events from Palomo Marketing Calendar 2027', () => {
      const expectedSingleAndSpanStarts: Array<[string, string]> = [
        ['2027-01-01', "New Year's Day"],
        ['2027-01-02', 'Winter Essentials'],
        ['2027-01-21', 'Welcome Edition — Fall/Winter 2027-2028 PARIS'],
        ['2027-01-26', 'Welcome Edition — Fall/Winter 2027-2028 NY'],
        ['2027-02-01', 'Gifts for Him'],
        ['2027-02-14', "Valentine's Day / Super Bowl"],
        ['2027-02-15', "Presidents' Day"],
        ['2027-03-01', 'Spring Collection Launch'],
        ['2027-03-17', "St. Patrick's Day"],
        ['2027-03-20', 'Spring begins'],
        ['2027-03-26', 'Good Friday / Viernes santo'],
        ['2027-03-28', 'Easter Sunday'],
        ['2027-04-01', 'Spring wedding season'],
        ['2027-04-22', 'Earth Day'],
        ['2027-05-03', 'Summer Preview'],
        ['2027-05-09', "Mother's Day (US)"],
        ['2027-05-31', 'Memorial Day (US)'],
        ['2027-06-01', "Father's Day campaign"],
        ['2027-06-20', "Father's Day (US)"],
        ['2027-06-21', 'Summer begins'],
        ['2027-06-24', 'Welcome Edition — Spring/Summer 2028 PARIS'],
        ['2027-07-04', 'Independence Day (US)'],
        ['2027-07-05', 'US holiday observed'],
        ['2027-07-20', 'Summer Essentials'],
        ['2027-07-21', 'Welcome Edition — Spring/Summer 2028 NY'],
        ['2027-08-09', 'Back-to-work / fall prep'],
        ['2027-09-01', 'Fall collection launch'],
        ['2027-09-06', 'Labor Day (US)'],
        ['2027-09-23', 'Fall begins'],
        ['2027-10-01', 'Boots/suede focus'],
        ['2027-10-31', 'Halloween'],
        ['2027-11-01', 'Holiday giftguide'],
        ['2027-11-11', "Veterans Day (US) / Singles' Day"],
        ['2027-11-19', "International Men's Day"],
        ['2027-11-25', 'Thanksgiving (US)'],
        ['2027-11-26', 'Black Friday'],
        ['2027-11-27', 'Small Business Saturday'],
        ['2027-11-29', 'Cyber Monday'],
        ['2027-12-01', 'Holiday gifting'],
        ['2027-12-21', 'Winter begins'],
        ['2027-12-24', 'Christmas Eve'],
        ['2027-12-25', 'Christmas Day'],
        ['2027-12-26', 'Post-holiday / Boxing Day'],
        ['2027-12-31', "New Year's Eve"],
      ];

      expect(expectedSingleAndSpanStarts).toHaveLength(44);
      const byDate = new Map(SEED_2027_DAYS.map((d) => [d.date, d]));
      for (const [date, title] of expectedSingleAndSpanStarts) {
        const entry = byDate.get(date);
        expect(entry, `Missing seed entry for ${date}`).toBeDefined();
        expect(entry?.title).toBe(title);
      }
    });
  });
});
