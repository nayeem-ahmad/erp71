import { HttpException } from '@nestjs/common';
import {
    allocateFifo,
    assertBandsValid,
    assertSectionNotFull,
    attemptPct,
    attemptsInUse,
    attendancePercents,
    bandsAreValid,
    bestNOfM,
    effectiveDue,
    isMarksDeadlineLocked,
    letterForMode,
    lookupGrade,
    monthlyPeriodKeys,
    nextRollNo,
    subjectPct,
    weightsSumTo100,
} from './education.util';

function codeOf(err: unknown): string | undefined {
    const res = (err as HttpException).getResponse?.();
    if (res && typeof res === 'object' && 'code' in res) return (res as { code: string }).code;
    return undefined;
}

describe('education.util', () => {
    describe('roll allocation', () => {
        it('picks the next free roll starting at 1', () => {
            expect(nextRollNo([])).toBe(1);
            expect(nextRollNo([1, 2, 4])).toBe(3);
            expect(nextRollNo([2, 3])).toBe(1);
        });

        it('refuses SECTION_FULL at capacity', () => {
            expect(() => assertSectionNotFull(30, 30)).toThrow();
            try {
                assertSectionNotFull(30, 30);
            } catch (err) {
                expect(codeOf(err)).toBe('SECTION_FULL');
            }
            expect(() => assertSectionNotFull(29, 30)).not.toThrow();
            expect(() => assertSectionNotFull(10, null)).not.toThrow();
        });
    });

    describe('monthly period keys', () => {
        it('starts at enrolled_on month and includes year.ends_on', () => {
            expect(monthlyPeriodKeys('2026-04-15', '2026-06-30')).toEqual([
                '2026-04',
                '2026-05',
                '2026-06',
            ]);
        });

        it('does not create months before enrolled_on', () => {
            expect(monthlyPeriodKeys('2026-03-01', '2026-03-31')).toEqual(['2026-03']);
            expect(monthlyPeriodKeys('2026-11-20', '2027-01-15')).toEqual([
                '2026-11',
                '2026-12',
                '2027-01',
            ]);
        });
    });

    describe('attendance percent', () => {
        it('ignores unmarked days until any student in the section has a row', () => {
            const percents = attendancePercents({
                rows: [],
                enrollmentIds: ['e1', 'e2'],
                from: '2026-01-01',
                to: '2026-01-05',
            });
            expect(percents.e1).toBe(0);
            expect(percents.e2).toBe(0);
        });

        it('counts missing rows as ABSENT once the register is saved that date', () => {
            const percents = attendancePercents({
                rows: [
                    { enrollmentId: 'e1', date: '2026-01-02', status: 'PRESENT' },
                    { enrollmentId: 'e1', date: '2026-01-03', status: 'PRESENT' },
                ],
                enrollmentIds: ['e1', 'e2'],
                from: '2026-01-01',
                to: '2026-01-03',
            });
            expect(percents.e1).toBe(100);
            expect(percents.e2).toBe(0);
        });

        it('weights LATE as present and LEAVE as half', () => {
            const percents = attendancePercents({
                rows: [
                    { enrollmentId: 'e1', date: '2026-01-01', status: 'LATE' },
                    { enrollmentId: 'e1', date: '2026-01-02', status: 'LEAVE' },
                    { enrollmentId: 'e1', date: '2026-01-03', status: 'ABSENT' },
                    { enrollmentId: 'e1', date: '2026-01-04', status: 'PRESENT' },
                ],
                enrollmentIds: ['e1'],
                from: '2026-01-01',
                to: '2026-01-04',
            });
            // 1 + 0.5 + 0 + 1 = 2.5 / 4 = 62.5
            expect(percents.e1).toBe(62.5);
        });
    });

    describe('FIFO allocation', () => {
        const charges = [
            { id: 'c-late', remaining: 200, dueOn: '2026-05-01', chargeNumber: 'FCH-2' },
            { id: 'c-early', remaining: 100, dueOn: '2026-04-01', chargeNumber: 'FCH-9' },
            { id: 'c-same-day', remaining: 50, dueOn: '2026-04-01', chargeNumber: 'FCH-1' },
        ];

        it('pays oldest due_on then charge_number', () => {
            expect(allocateFifo(charges, 120)).toEqual([
                { chargeId: 'c-same-day', amount: 50 },
                { chargeId: 'c-early', amount: 70 },
            ]);
        });

        it('ticks a subset instead of household FIFO', () => {
            expect(allocateFifo(charges, 200, ['c-late'])).toEqual([
                { chargeId: 'c-late', amount: 200 },
            ]);
        });

        it('allows a partial last line', () => {
            expect(allocateFifo(charges, 30)).toEqual([
                { chargeId: 'c-same-day', amount: 30 },
            ]);
        });
    });

    describe('issue/waive due math', () => {
        const { customerLedgerDueDelta } = require('../customers/customer-credit.utils');
        it('raises due on EDUCATION_INVOICE and lowers it on PAYMENT and waive remainder', () => {
            expect(customerLedgerDueDelta('EDUCATION_INVOICE', 500)).toBe(500);
            expect(customerLedgerDueDelta('PAYMENT', 200)).toBe(-200);
            expect(customerLedgerDueDelta('EDUCATION_INVOICE', -150)).toBe(-150);
        });
    });

    describe('grade bands', () => {
        const valid = [
            { min_percent: 80, max_percent: 100, letter: 'A+' },
            { min_percent: 70, max_percent: 79, letter: 'A' },
            { min_percent: 0, max_percent: 69, letter: 'F' },
        ];

        it('looks up the inclusive band', () => {
            expect(lookupGrade(valid, 80)?.letter).toBe('A+');
            expect(lookupGrade(valid, 79)?.letter).toBe('A');
            expect(lookupGrade(valid, 0)?.letter).toBe('F');
        });

        it('refuses overlapping and gapped bands', () => {
            expect(bandsAreValid([
                { min_percent: 50, max_percent: 100, letter: 'P' },
                { min_percent: 0, max_percent: 60, letter: 'F' },
            ])).toBe(false);
            expect(bandsAreValid([
                { min_percent: 80, max_percent: 100, letter: 'A' },
                { min_percent: 0, max_percent: 50, letter: 'F' },
            ])).toBe(false);
            expect(bandsAreValid(valid)).toBe(true);
            expect(() => assertBandsValid([])).toThrow();
            try {
                assertBandsValid([]);
            } catch (err) {
                expect(codeOf(err)).toBe('BANDS_INVALID');
            }
        });
    });

    describe('weights and scoring', () => {
        it('requires weights to sum 100', () => {
            expect(weightsSumTo100([10, 10, 30, 50])).toBe(true);
            expect(weightsSumTo100([10, 20])).toBe(false);
        });

        it('builds a weighted subject percent with ATTENDANCE from the register', () => {
            const pct = subjectPct([
                { pct: 72, weight: 10 },
                { pct: 92, weight: 10 },
                { pct: 80, weight: 80 },
            ]);
            expect(Math.round(pct * 10) / 10).toBe(80.4);
        });

        it('averages the best 3 of 5 and treats null/absent as 0', () => {
            const percents = [
                attemptPct(18, false, 25),
                attemptPct(12, false, 25),
                attemptPct(20, false, 25),
                attemptPct(9, false, 25),
                attemptPct(16, false, 25),
            ];
            expect(bestNOfM(percents, 3)).toBe(72);
            expect(attemptPct(null, false, 100)).toBe(0);
            expect(attemptPct(40, true, 100)).toBe(0);
            expect(bestNOfM([80], 3)).toBeCloseTo(80 / 3);
        });
    });

    describe('attempts and deadlines', () => {
        it('refuses a decrease when higher attempts have marks', () => {
            expect(attemptsInUse([1, 2, 5], 3)).toBe(true);
            expect(attemptsInUse([1, 2, 3], 3)).toBe(false);
        });

        it('locks teachers after due and does not lock when due is missing', () => {
            const due = new Date('2026-12-20T10:00:00.000Z');
            expect(isMarksDeadlineLocked(new Date('2026-12-20T10:00:01.000Z'), due)).toBe(true);
            expect(isMarksDeadlineLocked(new Date('2026-12-20T09:59:00.000Z'), due)).toBe(false);
            expect(isMarksDeadlineLocked(new Date(), null)).toBe(false);
        });

        it('lets a component deadline win over the term deadline', () => {
            const term = new Date('2026-12-20T10:00:00.000Z');
            const component = new Date('2026-12-18T10:00:00.000Z');
            expect(effectiveDue(component, term)).toEqual(component);
            expect(effectiveDue(null, term)).toEqual(term);
        });

        it('omits the letter in MARKS mode', () => {
            expect(letterForMode('MARKS', 'A+')).toBeNull();
            expect(letterForMode('GRADES', 'A+')).toBe('A+');
            expect(letterForMode('BOTH', 'A+')).toBe('A+');
        });
    });
});
