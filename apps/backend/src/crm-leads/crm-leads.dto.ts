import { Transform, Type } from 'class-transformer';
import { IsString, IsOptional, IsEnum, IsIn, IsUUID, IsEmail, IsDateString, IsObject, IsArray, ArrayNotEmpty, ArrayMaxSize, IsBoolean, IsInt, Max, Min, ValidateNested } from 'class-validator';
import { ColumnFilters, ColumnFiltersParam } from '../common/column-filter.util';

// Define enums locally since Prisma enums aren't exported at runtime
export enum LeadStatus {
    NEW = 'NEW',
    CONTACTED = 'CONTACTED',
    QUALIFIED = 'QUALIFIED',
    LOST = 'LOST',
    CONVERTED = 'CONVERTED',
}

/** Stages a lead is still being worked in — the open pipeline. */
export const OPEN_LEAD_STATUSES = [
    LeadStatus.NEW,
    LeadStatus.CONTACTED,
    LeadStatus.QUALIFIED,
] as const;

/** True for the two terminal statuses, which are the ones that stamp `closed_at`. */
export function isClosedStatus(status: LeadStatus | string): boolean {
    return status === LeadStatus.CONVERTED || status === LeadStatus.LOST;
}

/**
 * `status` sentinel meaning "anything still in the open pipeline". A real status
 * is upper-case, so this cannot collide with one.
 *
 * Exists because the CRM dashboard's attention tiles count *open* leads, and
 * their "View all" links have to land on exactly the rows they counted — a
 * per-stage filter cannot express "NEW or CONTACTED or QUALIFIED".
 */
export const OPEN_LEAD_STATUS_FILTER = 'open';

/** A lead with no contact for this long is going cold. */
export const STALE_AFTER_DAYS = 14;

/** The instant before which a lead counts as neglected. */
export function staleLeadCutoff(days: number = STALE_AFTER_DAYS, now: Date = new Date()): Date {
    const cutoff = new Date(now);
    cutoff.setDate(cutoff.getDate() - days);
    return cutoff;
}

/**
 * Prisma fragment for "nobody has touched this lead since `cutoff`".
 *
 * Shared by the leads list filter and the CRM dashboard's stale tile so the two
 * cannot drift: the tile's count and the list its "View all" opens are the same
 * query. A bare `last_activity_at: { lt: cutoff }` would be wrong on its own —
 * in SQL that EXCLUDES NULL, dropping every lead nobody has ever worked, which
 * is the strongest neglect signal there is. The second branch falls back to
 * `created_at` so a lead filed this morning is not immediately flagged.
 *
 * Reads `last_activity_at`, not `last_contacted_at`. The tile has always been
 * labelled "No activity in N days" but used to ask "have we spoken to them?",
 * so a lead whose owner had rewritten the conversation notes, scheduled a
 * follow-up and lined up a next step still sat in the count with nothing the
 * user could do about it short of marking it Lost. Every contact also stamps
 * `last_activity_at`, so this is a superset of the old rule, never a narrowing.
 */
export function staleLeadWhere(cutoff: Date) {
    return {
        OR: [
            { last_activity_at: { lt: cutoff } },
            { last_activity_at: null, created_at: { lt: cutoff } },
        ],
    };
}

export enum LeadPriority {
    LOW = 'LOW',
    MEDIUM = 'MEDIUM',
    HIGH = 'HIGH',
    URGENT = 'URGENT',
}

const emptyToUndefined = ({ value }: { value: unknown }) =>
    value === '' || value === null ? undefined : value;

/**
 * The counterpart to `emptyToUndefined`: `''` survives as an explicit `null`,
 * which `mapLeadData` writes to the column. Use it for a field the form shows
 * and therefore has to be able to *clear* — `undefined` means "leave alone",
 * which would make the control silently do nothing when emptied.
 *
 * `@IsOptional()` skips the type check for `null` as well as `undefined`, so a
 * nulled field still keeps its `@IsUUID()` / `@IsString()` guard on real values.
 */
const emptyToNull = ({ value }: { value: unknown }) =>
    value === '' || value === null ? null : value;

/**
 * Note on `source` / `category` across the DTOs below.
 *
 * They are tenant-managed rows in `LeadSourceOption` / `LeadCategoryOption`, not
 * enums, so there is no fixed set to validate against here. They accept a row
 * id, a `code`, or a display name, and are resolved — and rejected if unknown —
 * against the tenant's own rows in CrmLeadsService. That is stricter than the
 * `@IsEnum` check it replaces, not looser: it also verifies tenant ownership.
 *
 * They deliberately do NOT carry `@Transform(emptyToUndefined)`. An empty string
 * has to survive to the service as "clear this field", which is how a lead's
 * category gets removed; collapsing it to undefined would mean "leave alone" and
 * silently make the category unclearable.
 */
export class CreateLeadDto {
    @IsString()
    name: string;

    @IsOptional()
    @IsString()
    mobile?: string;

    @IsOptional()
    @Transform(emptyToUndefined)
    @IsEmail()
    email?: string;

    @IsOptional()
    @Transform(emptyToNull)
    @IsString()
    address?: string | null;

    @IsOptional()
    @IsString()
    category?: string;

    @IsOptional()
    @IsEnum(LeadPriority)
    priority?: LeadPriority;

    @IsOptional()
    @IsString()
    remarks?: string;

    @IsOptional()
    @IsString()
    source?: string;

    /**
     * The bare lifecycle code. Kept for clients that predate tenant-managed
     * stages; it maps onto the tenant's seeded stage of that code. Current
     * clients send `status_id` instead, which wins when both are present.
     */
    @IsOptional()
    @IsEnum(LeadStatus)
    status?: LeadStatus;

    /** A `LeadStatusOption` id — the tenant's pipeline stage. */
    @IsOptional()
    @IsString()
    status_id?: string;

    @IsOptional()
    @IsString()
    lost_reason?: string;

    @IsOptional()
    @IsString()
    linkedin_url?: string;

    @IsOptional()
    @IsString()
    fb_url?: string;

    @IsOptional()
    @IsString()
    x_url?: string;

    @IsOptional()
    @IsString()
    website_url?: string;

    /**
     * Set from the photo picker, which uploads to `POST /crm/photos` first.
     * `''` clears the photo rather than meaning "leave it alone" — otherwise a
     * photo could never be removed once set.
     */
    @IsOptional()
    @IsString()
    photo_url?: string;

    @IsOptional()
    @IsString()
    photo_storage_key?: string;

    @IsOptional()
    @IsString()
    next_step?: string;

    @IsOptional()
    @Transform(emptyToUndefined)
    @IsDateString()
    next_step_date?: string;

    @IsOptional()
    @Transform(emptyToUndefined)
    @IsUUID()
    next_step_assigned_to?: string;

    /**
     * The lead's owner. Cleared with `''`/`null` (see `emptyToNull`) rather than
     * left alone, because the lead form's owner picker offers "Unassigned" — the
     * same clear the list's bulk assign has always supported.
     */
    @IsOptional()
    @Transform(emptyToNull)
    @IsUUID()
    assigned_to?: string | null;

    @IsOptional()
    @Transform(emptyToUndefined)
    @IsString()
    store_id?: string;

    @IsOptional()
    @IsObject()
    custom_fields?: Record<string, string>;

    /**
     * The contact this lead is filed from ("Convert to lead"). When present the
     * lead is linked to exactly that contact instead of one matched by mobile or
     * LinkedIn.
     */
    @IsOptional()
    @Transform(emptyToUndefined)
    @IsUUID()
    contact_id?: string;
}

export class UpdateLeadDto {
    @IsOptional()
    @IsString()
    name?: string;

    @IsOptional()
    @IsString()
    mobile?: string;

    @IsOptional()
    @Transform(emptyToUndefined)
    @IsEmail()
    email?: string;

    @IsOptional()
    @Transform(emptyToNull)
    @IsString()
    address?: string | null;

    @IsOptional()
    @IsString()
    category?: string;

    @IsOptional()
    @IsEnum(LeadPriority)
    priority?: LeadPriority;

    @IsOptional()
    @IsString()
    remarks?: string;

    @IsOptional()
    @IsString()
    source?: string;

    /**
     * The bare lifecycle code. Kept for clients that predate tenant-managed
     * stages; it maps onto the tenant's seeded stage of that code. Current
     * clients send `status_id` instead, which wins when both are present.
     */
    @IsOptional()
    @IsEnum(LeadStatus)
    status?: LeadStatus;

    /** A `LeadStatusOption` id — the tenant's pipeline stage. */
    @IsOptional()
    @IsString()
    status_id?: string;

    @IsOptional()
    @IsString()
    lost_reason?: string;

    @IsOptional()
    @IsString()
    linkedin_url?: string;

    @IsOptional()
    @IsString()
    fb_url?: string;

    @IsOptional()
    @IsString()
    x_url?: string;

    @IsOptional()
    @IsString()
    website_url?: string;

    /**
     * Set from the photo picker, which uploads to `POST /crm/photos` first.
     * `''` clears the photo rather than meaning "leave it alone" — otherwise a
     * photo could never be removed once set.
     */
    @IsOptional()
    @IsString()
    photo_url?: string;

    @IsOptional()
    @IsString()
    photo_storage_key?: string;

    // `next_step` / `next_step_date` / `next_step_assigned_to` were dropped from
    // the update DTO in R1. They are a read-only rollup of the earliest PLANNED
    // CrmActivity now, written only by CrmActivitiesService.recalculateRollup —
    // reschedule through PATCH /crm/activities/:id instead. They survive on
    // CreateLeadDto only because a lead filed with an opening next step has no
    // activity to attach to yet, and create() materialises one from them.

    /**
     * The lead's owner. Cleared with `''`/`null` (see `emptyToNull`) rather than
     * left alone, because the lead form's owner picker offers "Unassigned" — the
     * same clear the list's bulk assign has always supported.
     */
    @IsOptional()
    @Transform(emptyToNull)
    @IsUUID()
    assigned_to?: string | null;

    /**
     * Re-file this lead against a contact. `''`/`null` unlinks. Omitted, the
     * contact still follows identity (a mobile or LinkedIn change).
     */
    @IsOptional()
    @Transform(emptyToNull)
    @IsUUID()
    contact_id?: string | null;

    @IsOptional()
    @IsObject()
    custom_fields?: Record<string, string>;
}

/**
 * Query params for GET /crm/leads.
 *
 * `status` and `priority` are still enum-validated, which matters more than it
 * looks: these previously arrived as raw strings and went straight into a Prisma
 * `where`, so a stale bookmarked filter (or a renamed value) returned a 500
 * instead of a 400. `source` and `category` are free strings because they now
 * hold tenant-defined row ids.
 */
/**
 * `assignedTo` sentinel meaning "leads nobody owns". A real owner is a UUID, so
 * this cannot collide with one. Needed because an empty `assignedTo` already
 * means "do not filter on owner" — without a sentinel the unowned leads (every
 * lead created before the owner field existed) are unreachable from the list.
 */
export const UNASSIGNED_OWNER_FILTER = 'unassigned';

/**
 * `category` / `source` sentinel meaning "leads with none set" — the same gap
 * `UNASSIGNED_OWNER_FILTER` fills for the owner. The leads board needs it for
 * the None column when grouping by either; a real value is a row id (a UUID),
 * so this cannot collide with one.
 */
export const NO_TAXONOMY_FILTER = 'none';

/**
 * `emailPresence` filter for GET /crm/leads — "does this lead have an email at
 * all", not a match on its value (free-text `search` already covers that).
 *
 * EMPTY is the one people actually reach for: it lists the leads that no email
 * campaign can ever reach, so someone can go and collect the missing addresses.
 */
export enum LeadEmailPresence {
    HAS = 'has',
    EMPTY = 'empty',
}

/** Every value `status` accepts: a real stage, or the "open pipeline" sentinel. */
const LIST_STATUS_VALUES: string[] = [...Object.values(LeadStatus), OPEN_LEAD_STATUS_FILTER];

export class ListLeadsDto {
    // `@IsIn` rather than `@IsEnum`, because OPEN_LEAD_STATUS_FILTER is a valid
    // value here that is deliberately not a LeadStatus. Still rejects anything
    // else, which is the point of validating this at all.
    @IsOptional()
    @Transform(emptyToUndefined)
    @IsIn(LIST_STATUS_VALUES)
    status?: string;

    /**
     * One pipeline stage (a `LeadStatusOption` id). `status` above filters on the
     * lifecycle instead — the "open pipeline" sentinel and older clients use it.
     */
    @IsOptional()
    @Transform(emptyToUndefined)
    @IsString()
    statusId?: string;

    /**
     * "Nobody has touched this lead in N days" — the list-side half of the
     * dashboard's stale tile.
     *
     * A day count rather than a boolean so the number is always supplied by the
     * caller that also *displays* it: the tile links with the same
     * `stale_after_days` it rendered, and the list labels its toggle with the
     * number it queried. Neither side can claim one window and filter by another.
     *
     * Orthogonal to `status` — purely the time rule — so the tile's link pairs it
     * with `status=open` to land on exactly the rows it counted.
     */
    @IsOptional()
    @Transform(({ value }) => (value === '' || value == null ? undefined : Number(value)))
    @IsInt()
    @Min(1)
    // Ten years. Only a guard against a number large enough to overflow the
    // cutoff arithmetic into an Invalid Date; nothing legitimate goes near it.
    @Max(3650)
    staleDays?: number;

    @IsOptional()
    @IsString()
    source?: string;

    @IsOptional()
    @IsString()
    category?: string;

    @IsOptional()
    @Transform(emptyToUndefined)
    @IsEnum(LeadPriority)
    priority?: LeadPriority;

    @IsOptional()
    @Transform(emptyToUndefined)
    @IsString()
    assignedTo?: string;

    /**
     * "Only my leads" — narrows to the caller's own, and wins over `assignedTo`.
     *
     * A flag rather than the caller's own id, so the id is resolved from the
     * session and never crosses the wire — the shape
     * `GET /crm/lead-conversations?mine` already uses. It is not merely a
     * shorthand for `assignedTo=<me>`: it lets the UI keep one remembered
     * "only mine" preference across every CRM list without first having to look
     * up who the signed-in user is.
     */
    @IsOptional()
    @Transform(({ value }) => value === true || value === 'true' || value === '1')
    @IsBoolean()
    mine?: boolean;

    @IsOptional()
    @Transform(emptyToUndefined)
    @IsEnum(LeadEmailPresence)
    emailPresence?: LeadEmailPresence;

    @IsOptional()
    @Transform(({ value }) => value === true || value === 'true' || value === '1')
    @IsBoolean()
    myActionsToday?: boolean;

    @IsOptional()
    @Transform(emptyToUndefined)
    @IsString()
    search?: string;

    @IsOptional()
    @Transform(({ value }) => (value === '' || value == null ? undefined : Number(value)))
    @IsInt()
    @Min(1)
    page?: number;

    @IsOptional()
    @Transform(({ value }) => (value === '' || value == null ? undefined : Number(value)))
    @IsInt()
    @Min(1)
    limit?: number;

    @IsOptional()
    @Transform(emptyToUndefined)
    @IsString()
    sortBy?: string;

    @IsOptional()
    @Transform(emptyToUndefined)
    @IsString()
    sortDir?: string;

    @IsOptional()
    @Transform(emptyToUndefined)
    @IsString()
    createdFrom?: string;

    @IsOptional()
    @Transform(emptyToUndefined)
    @IsString()
    createdTo?: string;

    /**
     * The list table's advanced column filters, as JSON: `{ "<column id>": "<text>" }`.
     * Applied in the query, before the page is cut, so they narrow the whole
     * list. See LEAD_FILTERABLE in crm-leads.service.ts for the columns that take one.
     */
    @ColumnFiltersParam()
    filters?: ColumnFilters;
}

export enum LeadBulkAction {
    DELETE = 'delete',
    /** Kept for older clients; the same as UPDATE with `status_id`. */
    STATUS = 'status',
    /** Kept for older clients; the same as UPDATE with `assigned_to`. */
    ASSIGN = 'assign',
    UPDATE = 'update',
}

/**
 * The fields the leads list's "Edit field" can set on many leads at once — the
 * ones a group of leads plausibly shares. Name, mobile, email and the free-text
 * fields are left out: one value for all of them is never what anyone means.
 */
export class BulkLeadChangesDto {
    /** A stage id. Open stages only — see LeadStatusResolver.forBulk. */
    @IsOptional()
    @IsString()
    status_id?: string;

    /** `''`/`null` unassigns, as on the lead form. */
    @IsOptional()
    @Transform(emptyToNull)
    @IsUUID()
    assigned_to?: string | null;

    /** A category row id; `''` clears it. */
    @IsOptional()
    @IsString()
    category?: string;

    /** A source row id. */
    @IsOptional()
    @IsString()
    source?: string;

    @IsOptional()
    @IsEnum(LeadPriority)
    priority?: LeadPriority;

    /** Merged into each lead's own values; `''` clears a field. */
    @IsOptional()
    @IsObject()
    custom_fields?: Record<string, string>;
}

export class BulkLeadActionDto {
    /**
     * A selection spans one page of the list (100 rows at most), so this is
     * headroom, not a limit anyone meets. It exists because an edit applies
     * lead by lead: an unbounded list would be an unbounded request.
     */
    @IsArray()
    @ArrayNotEmpty()
    @ArrayMaxSize(500)
    @IsString({ each: true })
    ids: string[];

    @IsEnum(LeadBulkAction)
    action: LeadBulkAction;

    @IsOptional()
    @IsString()
    value?: string;

    /** For UPDATE: the fields to set. */
    @IsOptional()
    @ValidateNested()
    @Type(() => BulkLeadChangesDto)
    changes?: BulkLeadChangesDto;
}