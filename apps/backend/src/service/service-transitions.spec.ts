import { BadRequestException } from '@nestjs/common';
import { assertTransition } from './service-transitions';

function codeOf(err: unknown): string | undefined {
    const res = (err as BadRequestException).getResponse?.();
    if (res && typeof res === 'object' && 'code' in res) {
        return (res as { code: string }).code;
    }
    return undefined;
}

describe('assertTransition', () => {
    it('allows create only when there is no work order yet', () => {
        expect(() => assertTransition(null, 'create')).not.toThrow();
        expect(() => assertTransition('OPEN', 'create')).toThrow(BadRequestException);
        expect(codeOf(catchErr(() => assertTransition('OPEN', 'create')))).toBe('ILLEGAL_TRANSITION');
    });

    it('allows assign and cancel from OPEN', () => {
        expect(() => assertTransition('OPEN', 'assign')).not.toThrow();
        expect(() => assertTransition('OPEN', 'cancel')).not.toThrow();
    });

    it('refuses start from OPEN with WO_NOT_ASSIGNED', () => {
        const err = catchErr(() => assertTransition('OPEN', 'start'));
        expect(err).toBeInstanceOf(BadRequestException);
        expect(codeOf(err)).toBe('WO_NOT_ASSIGNED');
    });

    it('allows assign, start and cancel from ASSIGNED', () => {
        expect(() => assertTransition('ASSIGNED', 'assign')).not.toThrow();
        expect(() => assertTransition('ASSIGNED', 'start')).not.toThrow();
        expect(() => assertTransition('ASSIGNED', 'cancel')).not.toThrow();
    });

    it('allows in-progress commands only from IN_PROGRESS', () => {
        for (const command of [
            'diagnose',
            'issueSpare',
            'estimateBill',
            'confirmBill',
            'collectBill',
            'ackDelivery',
            'close',
        ] as const) {
            expect(() => assertTransition('IN_PROGRESS', command)).not.toThrow();
            expect(codeOf(catchErr(() => assertTransition('OPEN', command)))).toBe('ILLEGAL_TRANSITION');
        }
    });

    it('refuses cancel from IN_PROGRESS', () => {
        expect(codeOf(catchErr(() => assertTransition('IN_PROGRESS', 'cancel')))).toBe('CANCEL_NOT_ALLOWED');
    });

    it('refuses every command from CLOSED', () => {
        expect(codeOf(catchErr(() => assertTransition('CLOSED', 'assign')))).toBe('ILLEGAL_TRANSITION');
        expect(codeOf(catchErr(() => assertTransition('CLOSED', 'start')))).toBe('WO_NOT_ASSIGNED');
        expect(codeOf(catchErr(() => assertTransition('CLOSED', 'cancel')))).toBe('CANCEL_NOT_ALLOWED');
    });
});

function catchErr(fn: () => void): unknown {
    try {
        fn();
        throw new Error('expected throw');
    } catch (err) {
        if (err instanceof Error && err.message === 'expected throw') throw err;
        return err;
    }
}
