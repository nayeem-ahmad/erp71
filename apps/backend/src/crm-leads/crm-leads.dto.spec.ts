import { BadRequestException, ValidationPipe } from '@nestjs/common';
import { BulkLeadActionDto, ListLeadsDto, UpdateLeadDto } from './crm-leads.dto';

/**
 * The lead edit form used to POST the next-step rollup columns. Those keys
 * were dropped from UpdateLeadDto in R1 (they are written only by
 * CrmActivitiesService.recalculateRollup), and the global pipe runs with
 * `forbidNonWhitelisted`. Sending them is a 400 on the whole save — editing
 * any other field on a lead that already has a next step failed.
 *
 * These run the real pipe configuration from main.ts rather than validating
 * the class directly, so the test fails the same way production did.
 */
describe('UpdateLeadDto', () => {
    const pipe = new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true });
    const metadata = { type: 'body' as const, metatype: UpdateLeadDto };

    it('accepts a typical edit payload without next_step fields', async () => {
        const payload = {
            name: 'Karim Traders',
            status: 'CONTACTED',
            priority: 'MEDIUM',
            source: 'src-1',
            category: '',
        };

        await expect(pipe.transform(payload, metadata)).resolves.toEqual(
            expect.objectContaining({ name: 'Karim Traders', status: 'CONTACTED' }),
        );
    });

    it('turns a blank owner into an explicit null, so a lead can be unassigned', async () => {
        const result: any = await pipe.transform({ name: 'Karim Traders', assigned_to: '' }, metadata);
        expect(result.assigned_to).toBeNull();
    });

    it('still rejects a malformed owner id', async () => {
        await expect(
            pipe.transform({ name: 'Karim Traders', assigned_to: 'not-a-uuid' }, metadata),
        ).rejects.toThrow(BadRequestException);
    });

    it('turns a blank address into an explicit null rather than storing an empty string', async () => {
        const result: any = await pipe.transform({ name: 'Karim Traders', address: '' }, metadata);
        expect(result.address).toBeNull();
    });

    it('rejects next_step keys the edit form used to send', async () => {
        await expect(
            pipe.transform(
                {
                    name: 'Karim Traders',
                    next_step: 'Call back Thursday',
                    next_step_date: '2026-09-01T10:00:00.000Z',
                    next_step_assigned_to: 'user-9',
                },
                metadata,
            ),
        ).rejects.toThrow(BadRequestException);
    });

    it('accepts a contact_id so Edit Lead can re-file the deal against a person', async () => {
        const result: any = await pipe.transform(
            { name: 'Karim Traders', contact_id: '3f9c1b8e-0000-4000-8000-000000000007' },
            metadata,
        );
        expect(result.contact_id).toBe('3f9c1b8e-0000-4000-8000-000000000007');
    });

    it('turns a blank contact_id into an explicit null, so a lead can be unlinked', async () => {
        const result: any = await pipe.transform({ name: 'Karim Traders', contact_id: '' }, metadata);
        expect(result.contact_id).toBeNull();
    });

    it('still rejects a malformed contact_id', async () => {
        await expect(
            pipe.transform({ name: 'Karim Traders', contact_id: 'not-a-uuid' }, metadata),
        ).rejects.toThrow(BadRequestException);
    });
});

/**
 * Query params arrive as strings, and the leads list sends every filter it has
 * on every request — including the ones sitting at their "no filter" default.
 */
describe('ListLeadsDto — emailPresence', () => {
    const pipe = new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true });
    const metadata = { type: 'query' as const, metatype: ListLeadsDto };

    it('accepts the two presence values', async () => {
        await expect(pipe.transform({ emailPresence: 'empty' }, metadata)).resolves.toEqual(
            expect.objectContaining({ emailPresence: 'empty' }),
        );
        await expect(pipe.transform({ emailPresence: 'has' }, metadata)).resolves.toEqual(
            expect.objectContaining({ emailPresence: 'has' }),
        );
    });

    it('treats the unset filter as no filter rather than a 400', async () => {
        const result: any = await pipe.transform({ emailPresence: '' }, metadata);
        expect(result.emailPresence).toBeUndefined();
    });

    it('rejects a value outside the two, so a stale bookmark 400s instead of 500ing', async () => {
        await expect(
            pipe.transform({ emailPresence: 'maybe' }, metadata),
        ).rejects.toThrow(BadRequestException);
    });
});

/**
 * `mine` arrives as a query string, so it is only ever the *text* "true" until
 * the transform runs. Without it, `whitelist` would hand the service the string
 * `'false'` — which is truthy, and would silently narrow the list to the caller
 * exactly when they asked for the opposite.
 */
describe('ListLeadsDto — mine', () => {
    const pipe = new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true });
    const metadata = { type: 'query' as const, metatype: ListLeadsDto };

    it('reads the literal true as on', async () => {
        const result: any = await pipe.transform({ mine: 'true' }, metadata);
        expect(result.mine).toBe(true);
    });

    it('reads anything else as off, including the string false', async () => {
        for (const value of ['false', '0', 'yes', '']) {
            const result: any = await pipe.transform({ mine: value }, metadata);
            expect(result.mine).toBe(false);
        }
    });

    it('leaves the scope unset when the param is absent', async () => {
        const result: any = await pipe.transform({}, metadata);
        expect(result.mine).toBeUndefined();
    });
});

/** The table's advanced column filters arrive as one JSON-encoded query param. */
describe('ListLeadsDto — filters', () => {
    const pipe = new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true });
    const metadata = { type: 'query' as const, metatype: ListLeadsDto };

    it('parses the column filters into an object', async () => {
        const result: any = await pipe.transform({ filters: '{"cf_cf_1":"A","name":"karim"}' }, metadata);
        expect(result.filters).toEqual({ cf_cf_1: 'A', name: 'karim' });
    });

    it('treats an empty param as no filters', async () => {
        const result: any = await pipe.transform({ filters: '' }, metadata);
        expect(result.filters).toBeUndefined();
    });

    it('rejects a param that is not an object of strings', async () => {
        for (const filters of ['not json', '["A"]', '{"score":5}']) {
            await expect(pipe.transform({ filters }, metadata)).rejects.toThrow(BadRequestException);
        }
    });
});

/**
 * The list's "Edit field" sends its change set nested under `changes`, so the
 * nested object has to be whitelisted too — without `@ValidateNested` a client
 * could slip `name` or `mobile` in and have it applied to every selected lead.
 */
describe('BulkLeadActionDto — changes', () => {
    const pipe = new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true });
    const metadata = { type: 'body' as const, metatype: BulkLeadActionDto };
    const ids = ['3f9c1b8e-0000-4000-8000-000000000001'];

    it('accepts one field to set', async () => {
        const result: any = await pipe.transform({ ids, action: 'update', changes: { priority: 'HIGH' } }, metadata);
        expect(result.changes).toEqual({ priority: 'HIGH' });
    });

    it('turns a blank owner into an explicit null, so leads can be unassigned', async () => {
        const result: any = await pipe.transform({ ids, action: 'update', changes: { assigned_to: '' } }, metadata);
        expect(result.changes.assigned_to).toBeNull();
    });

    it('refuses a field the bulk edit does not offer', async () => {
        await expect(
            pipe.transform({ ids, action: 'update', changes: { mobile: '01700000000' } }, metadata),
        ).rejects.toThrow(BadRequestException);
    });

    it('refuses a priority that does not exist', async () => {
        await expect(
            pipe.transform({ ids, action: 'update', changes: { priority: 'SOMEDAY' } }, metadata),
        ).rejects.toThrow(BadRequestException);
    });
});
