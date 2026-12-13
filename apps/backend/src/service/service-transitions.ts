import { serviceBadRequest } from './service-errors';

export type ServiceWoStatus = 'OPEN' | 'ASSIGNED' | 'IN_PROGRESS' | 'CLOSED' | null;

export type ServiceCommand =
    | 'create'
    | 'assign'
    | 'start'
    | 'diagnose'
    | 'issueSpare'
    | 'estimateBill'
    | 'confirmBill'
    | 'collectBill'
    | 'ackDelivery'
    | 'close'
    | 'cancel';

const ALLOWED: Record<string, readonly ServiceCommand[]> = {
    '': ['create'],
    OPEN: ['assign', 'cancel'],
    ASSIGNED: ['assign', 'start', 'cancel'],
    IN_PROGRESS: [
        'diagnose',
        'issueSpare',
        'estimateBill',
        'confirmBill',
        'collectBill',
        'ackDelivery',
        'close',
    ],
    CLOSED: [],
};

export function assertTransition(from: ServiceWoStatus, command: ServiceCommand): void {
    const key = from ?? '';
    if (ALLOWED[key]?.includes(command)) return;
    if (command === 'start') {
        serviceBadRequest('WO_NOT_ASSIGNED', 'Start is only allowed after a technician is assigned.');
    }
    if (command === 'cancel') {
        serviceBadRequest('CANCEL_NOT_ALLOWED', 'Cancel is only allowed from OPEN or ASSIGNED, before any spare is issued.');
    }
    serviceBadRequest('ILLEGAL_TRANSITION', `Cannot ${command} from ${from ?? 'none'}.`, { from, command });
}

export const IN_FLIGHT_WO_STATUSES = ['OPEN', 'ASSIGNED', 'IN_PROGRESS'] as const;
