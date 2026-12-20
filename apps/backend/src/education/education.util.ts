import { educationConflict } from './education-errors';

export const WEEKDAYS = ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'] as const;
export type Weekday = (typeof WEEKDAYS)[number];

export const ATTENDANCE_STATUSES = ['PRESENT', 'ABSENT', 'LATE', 'LEAVE'] as const;
export type AttendanceStatus = (typeof ATTENDANCE_STATUSES)[number];

export const OPEN_CHARGE_STATUSES = ['ISSUED', 'PART_PAID'] as const;
export const MONEY_EPSILON = 0.005;

export function dateOnly(value: string | Date): Date {
    if (value instanceof Date) {
        return new Date(Date.UTC(value.getUTCFullYear(), value.getUTCMonth(), value.getUTCDate()));
    }
    const [year, month, day] = value.split('-').map(Number);
    return new Date(Date.UTC(year, month - 1, day));
}

export function ymd(value: Date | string): string {
    if (typeof value === 'string' && /^\d{4}-\d{2}-\d{2}/.test(value)) return value.slice(0, 10);
    const d = value instanceof Date ? value : new Date(value);
    return d.toISOString().slice(0, 10);
}

export function periodKeyFromDate(value: Date | string): string {
    return ymd(value).slice(0, 7);
}

export function nextRollNo(taken: number[]): number {
    const used = new Set(taken);
    let n = 1;
    while (used.has(n)) n += 1;
    return n;
}

export function assertSectionNotFull(enrolledCount: number, capacity: number | null | undefined): void {
    if (capacity != null && enrolledCount >= capacity) {
        educationConflict('SECTION_FULL', 'This section has no remaining seats.');
    }
}

export function monthlyPeriodKeys(enrolledOn: Date | string, yearEndsOn: Date | string): string[] {
    const start = periodKeyFromDate(enrolledOn);
    const end = periodKeyFromDate(yearEndsOn);
    const keys: string[] = [];
    let [year, month] = start.split('-').map(Number);
    const [endYear, endMonth] = end.split('-').map(Number);
    while (year < endYear || (year === endYear && month <= endMonth)) {
        keys.push(`${year}-${String(month).padStart(2, '0')}`);
        month += 1;
        if (month > 12) {
            month = 1;
            year += 1;
        }
    }
    return keys;
}

export function dueOnForMonth(periodKey: string, dueDay: number): Date {
    const [year, month] = periodKey.split('-').map(Number);
    const day = Math.min(Math.max(1, dueDay), 28);
    return new Date(Date.UTC(year, month - 1, day));
}

export type AttendanceRow = { enrollmentId: string; date: string; status: string };

function eachYmd(from: string, to: string): string[] {
    const days: string[] = [];
    let cursor = dateOnly(from);
    const end = dateOnly(to);
    while (cursor.getTime() <= end.getTime()) {
        days.push(cursor.toISOString().slice(0, 10));
        cursor = new Date(cursor.getTime() + 24 * 60 * 60 * 1000);
    }
    return days;
}

function presentWeight(status: string): number {
    if (status === 'PRESENT' || status === 'LATE') return 1;
    if (status === 'LEAVE') return 0.5;
    return 0;
}

/**
 * Month-end attendance %. Unmarked days (no row for anyone in the section)
 * sit outside the base. Once any student has a row that date, missing rows
 * for the others count as ABSENT.
 */
export function attendancePercents(input: {
    rows: AttendanceRow[];
    enrollmentIds: string[];
    from: string;
    to: string;
}): Record<string, number> {
    const from = ymd(input.from);
    const to = ymd(input.to);
    const byDate = new Map<string, Map<string, string>>();
    for (const row of input.rows) {
        const day = ymd(row.date);
        if (day < from || day > to) continue;
        let inner = byDate.get(day);
        if (!inner) {
            inner = new Map();
            byDate.set(day, inner);
        }
        inner.set(row.enrollmentId, row.status);
    }

    const savedDays = eachYmd(from, to).filter((day) => {
        const inner = byDate.get(day);
        if (!inner) return false;
        return input.enrollmentIds.some((id) => inner.has(id));
    });

    const result: Record<string, number> = {};
    for (const id of input.enrollmentIds) {
        if (savedDays.length === 0) {
            result[id] = 0;
            continue;
        }
        let weight = 0;
        for (const day of savedDays) {
            const status = byDate.get(day)?.get(id) ?? 'ABSENT';
            weight += presentWeight(status);
        }
        result[id] = Math.round((weight / savedDays.length) * 10000) / 100;
    }
    return result;
}

export type FifoCharge = {
    id: string;
    remaining: number;
    dueOn: Date | string;
    chargeNumber: string;
};

export function allocateFifo(
    charges: FifoCharge[],
    amount: number,
    chargeIds?: string[],
): Array<{ chargeId: string; amount: number }> {
    const allowed = chargeIds?.length ? new Set(chargeIds) : null;
    const ordered = [...charges]
        .filter((c) => c.remaining > MONEY_EPSILON && (!allowed || allowed.has(c.id)))
        .sort((a, b) => {
            const da = ymd(a.dueOn);
            const db = ymd(b.dueOn);
            if (da !== db) return da < db ? -1 : 1;
            return a.chargeNumber < b.chargeNumber ? -1 : a.chargeNumber > b.chargeNumber ? 1 : 0;
        });

    let left = Math.round(amount * 100) / 100;
    const lines: Array<{ chargeId: string; amount: number }> = [];
    for (const charge of ordered) {
        if (left <= MONEY_EPSILON) break;
        const take = Math.min(charge.remaining, left);
        const rounded = Math.round(take * 100) / 100;
        if (rounded <= MONEY_EPSILON) continue;
        lines.push({ chargeId: charge.id, amount: rounded });
        left = Math.round((left - rounded) * 100) / 100;
    }
    return lines;
}

export type GradeBand = {
    min_percent: number;
    max_percent: number;
    letter: string;
    gpa?: number | null;
    sort_order?: number;
};

export function bandsAreValid(bands: GradeBand[]): boolean {
    if (bands.length === 0) return false;
    const sorted = [...bands].sort((a, b) => a.min_percent - b.min_percent);
    if (Number(sorted[0].min_percent) > 0) return false;
    if (Number(sorted[sorted.length - 1].max_percent) < 100) return false;
    for (let i = 0; i < sorted.length; i++) {
        const band = sorted[i];
        if (Number(band.min_percent) > Number(band.max_percent)) return false;
        if (i === 0) continue;
        const prev = sorted[i - 1];
        if (Number(band.min_percent) <= Number(prev.max_percent)) return false;
        if (Number(band.min_percent) > Number(prev.max_percent) + 1) return false;
    }
    return true;
}

export function assertBandsValid(bands: GradeBand[]): void {
    if (!bandsAreValid(bands)) {
        educationConflict('BANDS_INVALID', 'Grade bands must cover 0–100 with no overlap.');
    }
}

export function lookupGrade(bands: GradeBand[], percent: number): { letter: string; gpa: number | null } | null {
    const match = bands.find(
        (band) => Number(band.min_percent) <= percent && percent <= Number(band.max_percent),
    );
    if (!match) return null;
    return { letter: match.letter, gpa: match.gpa == null ? null : Number(match.gpa) };
}

export function weightsSumTo100(weights: number[]): boolean {
    const sum = weights.reduce((acc, w) => acc + Number(w), 0);
    return Math.abs(sum - 100) <= MONEY_EPSILON;
}

export function attemptPct(marks: number | null | undefined, isAbsent: boolean, maxMarks: number): number {
    if (isAbsent || marks == null) return 0;
    if (maxMarks <= 0) return 0;
    return (100 * Number(marks)) / maxMarks;
}

export function bestNOfM(percents: number[], countBest: number): number {
    if (countBest <= 0) return 0;
    const take = percents.slice().sort((a, b) => b - a).slice(0, countBest);
    while (take.length < countBest) take.push(0);
    const sum = take.reduce((acc, n) => acc + n, 0);
    return sum / countBest;
}

export function subjectPct(components: Array<{ pct: number; weight: number }>): number {
    return components.reduce((acc, row) => acc + row.pct * (Number(row.weight) / 100), 0);
}

export function effectiveDue(componentDue: Date | null | undefined, termDue: Date | null | undefined): Date | null {
    return componentDue ?? termDue ?? null;
}

export function isMarksDeadlineLocked(now: Date, due: Date | null | undefined): boolean {
    if (!due) return false;
    return now.getTime() > due.getTime();
}

export function attemptsInUse(existingAttemptNos: number[], newAttemptCount: number): boolean {
    return existingAttemptNos.some((n) => n > newAttemptCount);
}

export function letterForMode(resultMode: string, letter: string | null): string | null {
    if (resultMode === 'MARKS') return null;
    return letter;
}

export function weekdayOf(instant: Date, timeZone: string): Weekday {
    const short = new Intl.DateTimeFormat('en-US', { weekday: 'short', timeZone }).format(instant).toUpperCase();
    const map: Record<string, Weekday> = {
        SUN: 'SUN',
        MON: 'MON',
        TUE: 'TUE',
        WED: 'WED',
        THU: 'THU',
        FRI: 'FRI',
        SAT: 'SAT',
    };
    return map[short.slice(0, 3)] ?? 'SUN';
}

export const STARTER_GRADE_BANDS: GradeBand[] = [
    { min_percent: 80, max_percent: 100, letter: 'A+', gpa: 5, sort_order: 0 },
    { min_percent: 70, max_percent: 79, letter: 'A', gpa: 4, sort_order: 1 },
    { min_percent: 60, max_percent: 69, letter: 'A-', gpa: 3.5, sort_order: 2 },
    { min_percent: 50, max_percent: 59, letter: 'B', gpa: 3, sort_order: 3 },
    { min_percent: 40, max_percent: 49, letter: 'C', gpa: 2, sort_order: 4 },
    { min_percent: 33, max_percent: 39, letter: 'D', gpa: 1, sort_order: 5 },
    { min_percent: 0, max_percent: 32, letter: 'F', gpa: 0, sort_order: 6 },
];
