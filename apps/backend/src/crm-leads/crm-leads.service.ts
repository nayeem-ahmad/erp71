import {
    BadRequestException,
    ConflictException,
    Injectable,
    NotFoundException,
} from '@nestjs/common';
import { CustomFieldEntity, Prisma } from '@prisma/client';
import { DatabaseService } from '../database/database.service';
import { CustomersService } from '../customers/customers.service';
import { CUSTOM_FIELD_SLOTS, CustomFieldsService } from '../custom-fields/custom-fields.service';
import {
    BulkLeadActionDto,
    BulkLeadChangesDto,
    CreateLeadDto,
    isClosedStatus,
    LeadBulkAction,
    LeadEmailPresence,
    LeadPriority,
    LeadStatus,
    NO_TAXONOMY_FILTER,
    OPEN_LEAD_STATUS_FILTER,
    OPEN_LEAD_STATUSES,
    staleLeadCutoff,
    staleLeadWhere,
    UNASSIGNED_OWNER_FILTER,
    UpdateLeadDto,
} from './crm-leads.dto';
import { paginate } from '../common/pagination.dto';
import { computeLeadScore, DEFAULT_SOURCE_WEIGHT } from './lead-scoring.util';
import { runImport, ImportResult } from '../common/import.util';
import {
    identityDedupeKeys,
    identityMatchArms,
    labelForDedupeKey,
    LeadIdentity,
    LEAD_IDENTITY_FIELDS,
    leadIdentityOf,
    leadIdentityPatch,
    normalizeLeadMobile,
    normalizeProfileUrl,
} from '@erp71/shared-types';
import { resolveOrderBy, SortableMap } from '../common/sort.util';
import {
    codesContaining,
    ColumnFilters,
    containsInsensitive as containsText,
    escapeLikePattern,
    FilterableMap,
    NO_MATCH,
    resolveColumnFilters,
} from '../common/column-filter.util';
import { createdAtRange } from '../common/created-range.util';
import { parseTenantDateTime, zonedTodayWindow } from '../common/tenant-time.util';
import { CrmLeadTaxonomyService } from '../crm-lead-taxonomy/crm-lead-taxonomy.service';
import { AssetsService } from '../assets/assets.service';
import { CrmPhotosService } from '../crm-photos/crm-photos.service';
import { LeadStatusResolver, ResolvedStage } from './lead-status.resolver';
import { recordLeadStatusChange } from './lead-status-event.util';
import { STAGE_OPTION_SELECT, stageCounts } from './lead-stages.util';
import { LeadTaxonomyKind } from '../crm-lead-taxonomy/lead-taxonomy.dto';
import {
    buildTaxonomyIndex,
    coerceLegacyCategory,
    coerceLegacySource,
    lookupTaxonomy,
    resolveImportRef,
} from '../crm-lead-taxonomy/lead-taxonomy.util';

const taxonomySelect = { select: { id: true, code: true, name: true } } as const;

/**
 * The four rollup columns, blanked. A closed lead has no next step, and its
 * planned activities are cancelled alongside — leaving the cache populated
 * would keep a dead lead in every "due today" and "overdue" list.
 *
 * These columns are otherwise written only by CrmActivitiesService.recalculateRollup;
 * clearing them on close is the one exception, and it is inline for the same
 * import-cycle reason closeOutPlannedActivities is.
 */
const CLEARED_ROLLUP = {
    next_step: null,
    next_step_date: null,
    next_step_assigned_to: null,
    next_activity_id: null,
} as const;

const leadIncludes = {
    assignee: { select: { id: true, name: true, email: true } },
    nextStepAssignee: { select: { id: true, name: true, email: true } },
    creator: { select: { id: true, name: true, email: true } },
    convertedCustomer: { select: { id: true, name: true, phone: true } },
    sourceOption: { select: { id: true, code: true, name: true, score_weight: true } },
    categoryOption: taxonomySelect,
    // `is_system` lets a client tell a seeded stage it may translate from a
    // tenant-named one it must show verbatim; `lifecycle` drives its tone.
    statusOption: { select: { id: true, code: true, name: true, lifecycle: true, is_system: true } },
    contact: { select: { id: true, name: true } },
    organization: { select: { id: true, name: true } },
} as const;

// `category`/`source` sort through the relation so the list orders by the label
// the tenant actually sees, and so these keep working once the enum columns go.
const LEAD_SORTABLE: SortableMap = {
    name: (dir) => ({ name: dir }),
    category: (dir) => ({ categoryOption: { name: dir } }),
    source: (dir) => ({ sourceOption: { name: dir } }),
    priority: (dir) => ({ priority: dir }),
    // The tenant's own stage order, not the enum's.
    status: (dir) => ({ statusOption: { sort_order: dir } }),
    score: (dir) => ({ score: dir }),
    next_step_date: (dir) => ({ next_step_date: dir }),
    created_at: (dir) => ({ created_at: dir }),
};
const LEAD_DEFAULT_ORDER = [{ next_step_date: 'asc' as const }, { updated_at: 'desc' as const }];

/**
 * The spellings a custom-field value is tried in. Prisma's JSON path filter has
 * no case-insensitive mode, so "a" is also tried as "A", and "old dhaka" as
 * "OLD DHAKA" and "Old Dhaka". Only a mixed-case value typed in some other
 * casing ("mcdonald" for "McDonald") is missed.
 */
function caseVariants(value: string): string[] {
    const lower = value.toLowerCase();
    const titled = lower.replace(/(^|\s)(\S)/g, (_, space: string, ch: string) => space + ch.toUpperCase());
    return [...new Set([value, lower, value.toUpperCase(), titled])];
}

const customFieldContains = (slot: string) => (value: string): Prisma.LeadWhereInput => ({
    OR: caseVariants(value).map((variant) => ({
        custom_fields: { path: [slot], string_contains: escapeLikePattern(variant) },
    })),
});

/**
 * Columns of the leads table that take an advanced filter, keyed by the column
 * id the table sends. Each matches text the way the cell shows it: a contains,
 * ignoring case. Custom-field columns are `cf_<slot>` (the table prefixes the
 * slot key, which is itself `cf_N`).
 */
const LEAD_FILTERABLE: FilterableMap<Prisma.LeadWhereInput> = {
    name: (v) => ({ name: containsText(v) }),
    mobile: (v) => ({ mobile: containsText(v) }),
    email: (v) => ({ email: containsText(v) }),
    address: (v) => ({ address: containsText(v) }),
    remarks: (v) => ({ remarks: containsText(v) }),
    linkedin_url: (v) => ({ linkedin_url: containsText(v) }),
    fb_url: (v) => ({ fb_url: containsText(v) }),
    x_url: (v) => ({ x_url: containsText(v) }),
    website_url: (v) => ({ website_url: containsText(v) }),
    category: (v) => ({ categoryOption: { name: containsText(v) } }),
    source: (v) => ({ sourceOption: { name: containsText(v) } }),
    // The stage name, or the lifecycle for a lead not yet given a stage — the
    // same fallback the list's status cell makes.
    status: (v) => ({
        OR: [
            { statusOption: { name: containsText(v) } },
            { status_id: null, status: { in: codesContaining(Object.values(LeadStatus), v) } },
        ],
    }),
    priority: (v) => ({ priority: { in: codesContaining(Object.values(LeadPriority), v) } }),
    assignee: (v) => ({ assignee: { name: containsText(v) } }),
    // A number, so an exact match; text that is not one matches no lead.
    score: (v) => (/^\d+$/.test(v) ? { score: Number(v) } : NO_MATCH),
    ...Object.fromEntries(CUSTOM_FIELD_SLOTS.map((slot) => [`cf_${slot}`, customFieldContains(slot)])),
};

/**
 * A lead with no usable email address.
 *
 * Covers `''` as well as NULL: every write path normalises a blank email to NULL
 * (`emptyToUndefined` on the DTOs, and the CSV importer's own `|| null`), but
 * rows that predate that — and anything written straight to the database — can
 * still hold an empty string, and those are exactly the leads this filter exists
 * to surface. `HAS` is its negation, so the two halves can never disagree about
 * what counts as an email.
 */
const EMPTY_EMAIL_WHERE: Prisma.LeadWhereInput = { OR: [{ email: null }, { email: '' }] };

const CONTACT_LINK_SELECT = {
    id: true,
    mobile: true,
    mobile_norm: true,
    linkedin_url: true,
    linkedin_norm: true,
    organization_id: true,
    created_at: true,
} as const;

type ContactCandidate = {
    id: string;
    mobile: string | null;
    mobile_norm: string | null;
    linkedin_url: string | null;
    linkedin_norm: string | null;
    organization_id: string | null;
    created_at: Date | string;
};

type ContactSnapshot = {
    name: string;
    mobile?: string | null;
    email?: string | null;
    address?: string | null;
    linkedin_url?: string | null;
    identity: LeadIdentity;
};

function compareCreatedAtThenId(a: ContactCandidate, b: ContactCandidate): number {
    const at = new Date(a.created_at).getTime();
    const bt = new Date(b.created_at).getTime();
    if (at !== bt) return at - bt;
    if (a.id < b.id) return -1;
    if (a.id > b.id) return 1;
    return 0;
}

/** A set norm wins. A null norm falls through to the raw value. Email is not a key. */
function mobileMatches(row: ContactCandidate, norm: string): boolean {
    if (row.mobile_norm) return row.mobile_norm === norm;
    return normalizeLeadMobile(row.mobile) === norm;
}

function linkedinMatches(row: ContactCandidate, norm: string): boolean {
    if (row.linkedin_norm) return row.linkedin_norm === norm;
    return normalizeProfileUrl(row.linkedin_url) === norm;
}

/**
 * The contact's `organization_id` when the lead has none, otherwise null
 * ("do not write", so a set value is never cleared).
 */
function organizationToCopy(
    leadOrganizationId: string | null | undefined,
    contactOrganizationId: string | null | undefined,
): string | null {
    if (leadOrganizationId) return null;
    return contactOrganizationId || null;
}

function leadLinkFields(link: { contact_id: string; organization_id: string | null }) {
    return link.organization_id
        ? { contact_id: link.contact_id, organization_id: link.organization_id }
        : { contact_id: link.contact_id };
}

@Injectable()
export class CrmLeadsService {
    constructor(
        private db: DatabaseService,
        private customersService: CustomersService,
        private customFields: CustomFieldsService,
        private taxonomy: CrmLeadTaxonomyService,
        private assets: AssetsService,
        private photos: CrmPhotosService,
        private statuses: LeadStatusResolver,
    ) {}

    /**
     * Normalise the photo fields and refuse a key that is not this tenant's.
     *
     * Each half returns `undefined` when the field was absent (leave it alone),
     * `null` when explicitly cleared, and the value otherwise — the same
     * ''-means-clear rule the rest of the CRM DTOs follow, and what makes the
     * form's Remove button able to remove anything.
     */
    private resolvePhoto(
        tenantId: string,
        dto: CreateLeadDto | UpdateLeadDto,
    ): { url: string | null | undefined; key: string | null | undefined } {
        const rawUrl = dto.photo_url;
        const rawKey = dto.photo_storage_key;

        const url = rawUrl === undefined ? undefined : rawUrl.trim() || null;

        let key: string | null | undefined;
        if (rawKey === undefined) {
            key = undefined;
        } else {
            const trimmed = rawKey.trim();
            if (!trimmed) {
                key = null;
            } else {
                this.photos.assertTenantPhotoKey(tenantId, trimmed);
                key = trimmed;
            }
        }

        return { url, key };
    }

    /**
     * Drop the Cloudinary photos for leads about to be deleted. The rows go on
     * their own, but Cloudinary knows nothing about that.
     */
    private async purgePhotoAssets(tenantId: string, leadIds: string[]) {
        if (!leadIds.length) return;
        const rows = await this.db.lead.findMany({
            where: { tenant_id: tenantId, id: { in: leadIds } },
            select: { photo_storage_key: true },
        });
        await Promise.all(
            rows
                .map((row: { photo_storage_key: string | null }) => row.photo_storage_key)
                .filter((key: string | null): key is string => !!key)
                .map((key: string) => this.assets.deleteFile(key)),
        );
    }

    private mapLeadData(dto: CreateLeadDto | UpdateLeadDto) {
        // `source`/`category` are stripped: they name a taxonomy row rather than
        // holding a column value, and are resolved into source_id/category_id
        // (plus the dual-written legacy enum) by the caller.
        //
        // The three `next_step*` keys are stripped for a different reason: since
        // R1 they are a read-only rollup of the earliest PLANNED CrmActivity,
        // written only by CrmActivitiesService.recalculateRollup. They are gone
        // from UpdateLeadDto. The global pipe (`forbidNonWhitelisted`) 400s a
        // client that still sends them; this strip is the belt-and-braces for
        // callers that reach the service without going through the pipe.
        const {
            custom_fields: _ignoredCustomFields,
            source: _ignoredSource,
            category: _ignoredCategory,
            next_step: _ignoredNextStep,
            next_step_date: _ignoredNextStepDate,
            next_step_assigned_to: _ignoredNextStepAssignee,
            // Stripped so the `...rest` spread cannot write an untrimmed `''`
            // into the columns — resolvePhoto sets them explicitly instead.
            photo_url: _ignoredPhotoUrl,
            photo_storage_key: _ignoredPhotoKey,
            // Resolved through LeadStatusResolver into the status_id + status
            // pair by the caller, never written straight from the payload.
            status: _ignoredStatus,
            status_id: _ignoredStatusId,
            // Named through namedContactLink so a foreign UUID cannot land on
            // the row; update() writes contact_id only after that check.
            contact_id: _ignoredContactId,
            ...rest
        } = dto as any;
        return { ...rest } as Record<string, unknown>;
    }

    /**
     * Resolve a client-supplied source/category reference (row id, `code`, or
     * display name) against the tenant's own rows.
     *
     * Throws rather than falling back on an unknown value — silently rewriting a
     * lead's provenance to OTHER is what the old `resolveEnum` did, and it made
     * bad imports invisible.
     */
    private async resolveTaxonomy(
        tenantId: string,
        kind: LeadTaxonomyKind,
        value: string | null | undefined,
    ) {
        if (value === undefined) return undefined;
        if (value === null || String(value).trim() === '') return null;
        const row = await this.taxonomy.resolveByIdOrCode(tenantId, kind, String(value));
        if (!row) {
            const label = kind === LeadTaxonomyKind.SOURCE ? 'source' : 'category';
            throw new BadRequestException(`Unknown lead ${label}: "${value}".`);
        }
        return row;
    }

    /**
     * Fold a patch's source/category references into the update payload.
     *
     * A field absent from the patch (`undefined`) is left alone; an explicitly
     * cleared one (`null`/empty) is nulled — except source, which is NOT NULL on
     * the legacy column and so falls back to the tenant's OTHER row instead.
     */
    private async applyTaxonomyPatch(
        tenantId: string,
        dto: UpdateLeadDto,
        data: Record<string, unknown>,
    ) {
        const sourceRow = await this.resolveTaxonomy(tenantId, LeadTaxonomyKind.SOURCE, dto.source);
        if (sourceRow !== undefined) {
            const resolved = sourceRow ?? (await this.taxonomy.fallbackSource(tenantId));
            data.source_id = resolved?.id ?? null;
            data.source = coerceLegacySource(resolved?.code);
        }

        const categoryRow = await this.resolveTaxonomy(
            tenantId,
            LeadTaxonomyKind.CATEGORY,
            dto.category,
        );
        if (categoryRow !== undefined) {
            data.category_id = categoryRow?.id ?? null;
            data.category = coerceLegacyCategory(categoryRow?.code);
        }
    }

    /**
     * The lead already holding this mobile or LinkedIn, for import skip/upsert.
     * The caller omits `email_norm`: a shared inbox is not the same deal.
     * One query across the keys it was given. An import runs this per row.
     */
    private async findIdentityMatch(
        tenantId: string,
        identity: Partial<LeadIdentity>,
        exceptId?: string,
    ): Promise<{ id: string; field: keyof LeadIdentity } | null> {
        const arms = identityMatchArms(identity);
        // A lead with no mobile, email or LinkedIn cannot be matched against
        // anything. `OR: []` would match no rows, but returning early says so.
        if (!arms.length) return null;

        const existing = await this.db.lead.findFirst({
            where: {
                tenant_id: tenantId,
                ...(exceptId ? { id: { not: exceptId } } : {}),
                OR: arms,
            },
            select: { id: true, mobile_norm: true, email_norm: true, linkedin_norm: true },
        });
        if (!existing) return null;

        // Which key actually matched, so the message can name it. A lead can
        // match on several at once; the first is enough to tell the user why.
        const field = LEAD_IDENTITY_FIELDS.find(
            (key) => identity[key] != null && existing[key] === identity[key],
        );
        return { id: existing.id, field: field ?? 'mobile_norm' };
    }

    /**
     * Mobile, then LinkedIn. Oldest `created_at`, then `id`. A null norm matches
     * only when the raw value normalizes to the same string — never the raw
     * junk itself, and never an email.
     */
    private async findContact(
        tx: Prisma.TransactionClient,
        tenantId: string,
        identity: LeadIdentity,
    ): Promise<ContactCandidate | null> {
        if (identity.mobile_norm) {
            const rows = await tx.crmContact.findMany({
                where: {
                    tenant_id: tenantId,
                    OR: [
                        { mobile_norm: identity.mobile_norm },
                        { mobile_norm: null, mobile: { not: null } },
                    ],
                },
                orderBy: [{ created_at: 'asc' }, { id: 'asc' }],
                select: CONTACT_LINK_SELECT,
            });
            const match = rows
                .filter((row) => mobileMatches(row, identity.mobile_norm!))
                .sort(compareCreatedAtThenId)[0];
            if (match) return match;
        }

        if (identity.linkedin_norm) {
            const rows = await tx.crmContact.findMany({
                where: {
                    tenant_id: tenantId,
                    OR: [
                        { linkedin_norm: identity.linkedin_norm },
                        { linkedin_norm: null, linkedin_url: { not: null } },
                    ],
                },
                orderBy: [{ created_at: 'asc' }, { id: 'asc' }],
                select: CONTACT_LINK_SELECT,
            });
            const match = rows
                .filter((row) => linkedinMatches(row, identity.linkedin_norm!))
                .sort(compareCreatedAtThenId)[0];
            if (match) return match;
        }

        return null;
    }

    /**
     * One new person from the lead snapshot. The raw mobile is stored only when
     * it normalizes: `(tenant_id, mobile)` is unique, so a second `N/A` would
     * collide. An existing contact is not updated.
     */
    private async insertContact(
        tx: Prisma.TransactionClient,
        tenantId: string,
        snapshot: ContactSnapshot,
    ): Promise<{ id: string; organization_id: string | null }> {
        const storedMobile = snapshot.identity.mobile_norm ? (snapshot.mobile ?? null) : null;
        return tx.crmContact.create({
            data: {
                tenant_id: tenantId,
                name: snapshot.name,
                mobile: storedMobile,
                email: snapshot.email ?? null,
                address: snapshot.address ?? null,
                linkedin_url: snapshot.linkedin_url ?? null,
                mobile_norm: snapshot.identity.mobile_norm,
                email_norm: snapshot.identity.email_norm,
                linkedin_norm: snapshot.identity.linkedin_norm,
            },
            select: { id: true, organization_id: true },
        });
    }

    private async linkContact(
        tx: Prisma.TransactionClient,
        tenantId: string,
        snapshot: ContactSnapshot,
        leadOrganizationId: string | null | undefined,
    ): Promise<{ contact_id: string; organization_id: string | null }> {
        const found = await this.findContact(tx, tenantId, snapshot.identity);
        const contact = found ?? (await this.insertContact(tx, tenantId, snapshot));
        return {
            contact_id: contact.id,
            organization_id: organizationToCopy(leadOrganizationId, contact.organization_id),
        };
    }

    /**
     * The link for a lead filed from a contact ("Convert to lead"). The caller
     * named the person, so it is honoured as-is rather than re-derived from the
     * mobile/LinkedIn — a contact with neither would otherwise get a duplicate.
     */
    private async namedContactLink(
        tx: Prisma.TransactionClient,
        tenantId: string,
        contactId: string,
    ): Promise<{ contact_id: string; organization_id: string | null }> {
        const contact = await tx.crmContact.findFirst({
            where: { id: contactId, tenant_id: tenantId },
            select: { id: true, organization_id: true },
        });
        if (!contact) throw new NotFoundException('Contact not found');
        return { contact_id: contact.id, organization_id: contact.organization_id || null };
    }

    private contactIdentityChanged(
        existing: {
            mobile?: string | null;
            mobile_norm?: string | null;
            linkedin_url?: string | null;
            linkedin_norm?: string | null;
        },
        dto: UpdateLeadDto,
    ): boolean {
        if (dto.mobile !== undefined) {
            const current = existing.mobile_norm ?? normalizeLeadMobile(existing.mobile);
            if (normalizeLeadMobile(dto.mobile) !== current) return true;
        }
        if (dto.linkedin_url !== undefined) {
            const current = existing.linkedin_norm ?? normalizeProfileUrl(existing.linkedin_url);
            if (normalizeProfileUrl(dto.linkedin_url) !== current) return true;
        }
        return false;
    }

    /** The lead after this edit, so a mobile change still matches on the LinkedIn it kept. */
    private mergedContactSnapshot(
        existing: {
            name?: string | null;
            mobile?: string | null;
            email?: string | null;
            address?: string | null;
            linkedin_url?: string | null;
        },
        dto: UpdateLeadDto,
    ): ContactSnapshot {
        const mobile = dto.mobile !== undefined ? dto.mobile : existing.mobile;
        const email = dto.email !== undefined ? dto.email : existing.email;
        const address = dto.address !== undefined ? dto.address : existing.address;
        const linkedin_url = dto.linkedin_url !== undefined ? dto.linkedin_url : existing.linkedin_url;
        const name = dto.name !== undefined ? dto.name : existing.name;
        return {
            name: name || '',
            mobile,
            email,
            address,
            linkedin_url,
            identity: leadIdentityOf({ mobile, email, linkedin_url }),
        };
    }

    async create(tenantId: string, userId: string, dto: CreateLeadDto, timezone: string) {
        const identity = leadIdentityOf(dto);

        const stage = await this.statuses.forCreate(tenantId, dto);
        const status = stage.lifecycle;
        if (status === LeadStatus.LOST && !dto.lost_reason) {
            throw new BadRequestException('lost_reason is required when creating a lead with status LOST.');
        }

        const priority = dto.priority ?? 'MEDIUM';

        // A lead always has a source. When none is named, fall back to the
        // tenant's OTHER row — which may itself be absent on a tenant that has
        // not been synced yet, hence the null-tolerant handling below.
        const sourceRow =
            (await this.resolveTaxonomy(tenantId, LeadTaxonomyKind.SOURCE, dto.source)) ??
            (await this.taxonomy.fallbackSource(tenantId));
        const categoryRow = await this.resolveTaxonomy(
            tenantId,
            LeadTaxonomyKind.CATEGORY,
            dto.category,
        );

        // A bare `2026-09-01T20:00` from a date picker means 8pm in the shop's
        // own zone, not 8pm wherever the server happens to run.
        const nextStepDate = parseTenantDateTime(dto.next_step_date, timezone);
        const score = computeLeadScore(
            {
                status,
                sourceWeight: sourceRow?.score_weight ?? DEFAULT_SOURCE_WEIGHT,
                priority,
                last_contacted_at: null,
                next_step_date: nextStepDate,
            },
            0,
        );

        const customFields = await this.customFields.sanitizeValues(
            tenantId,
            CustomFieldEntity.LEAD,
            dto.custom_fields,
        );

        const photo = this.resolvePhoto(tenantId, dto);

        const lead = await this.db.$transaction(async (tx) => {
            const link = dto.contact_id
                ? await this.namedContactLink(tx, tenantId, dto.contact_id)
                : await this.linkContact(
                    tx,
                    tenantId,
                    {
                        name: dto.name,
                        mobile: dto.mobile,
                        email: dto.email,
                        address: dto.address,
                        linkedin_url: dto.linkedin_url,
                        identity,
                    },
                    null,
                );
            const created = await tx.lead.create({
                data: {
                    tenant_id: tenantId,
                    name: dto.name,
                    mobile: dto.mobile,
                    email: dto.email,
                    address: dto.address,
                    ...identity,
                    ...leadLinkFields(link),
                    category_id: categoryRow?.id ?? null,
                    category: coerceLegacyCategory(categoryRow?.code),
                    priority,
                    remarks: dto.remarks,
                    source_id: sourceRow?.id ?? null,
                    source: coerceLegacySource(sourceRow?.code),
                    status,
                    status_id: stage.id,
                    lost_reason: status === LeadStatus.LOST ? dto.lost_reason : undefined,
                    // A lead can be filed already-lost (a walk-in who bought elsewhere),
                    // in which case it closed the moment it was created.
                    closed_at: isClosedStatus(status) ? new Date() : undefined,
                    score,
                    linkedin_url: dto.linkedin_url,
                    fb_url: dto.fb_url,
                    x_url: dto.x_url,
                    website_url: dto.website_url,
                    // A lead is always owned by somebody: whoever files it, unless the
                    // payload names someone else. An unowned lead is invisible to the
                    // `assignedTo` filter and to "my leads", which is how every lead
                    // created through the UI used to end up.
                    assigned_to: dto.assigned_to ?? userId,
                    store_id: dto.store_id,
                    photo_url: photo.url ?? null,
                    photo_storage_key: photo.key ?? null,
                    created_by: userId,
                    custom_fields: customFields ?? undefined,
                },
                include: leadIncludes,
            });
            await recordLeadStatusChange(tx, {
                tenantId,
                leadId: created.id,
                from: null,
                to: { id: stage.id, lifecycle: stage.lifecycle },
                actorId: userId,
            });
            return created;
        });

        // The opening next step becomes a PLANNED activity, and the rollup
        // columns are derived from it rather than written by hand.
        const withRollup = await this.seedOpeningActivity(
            tenantId,
            lead.id,
            userId,
            {
                next_step: dto.next_step,
                next_step_date: nextStepDate,
                next_step_assigned_to: dto.next_step_assigned_to,
            },
            'MANUAL',
        );
        return withRollup ?? lead;
    }

    /**
     * Materialise an opening `next_step` as a PLANNED activity, then derive the
     * rollup from it.
     *
     * Inline rather than via CrmActivitiesService: injecting it here would close
     * an import cycle (CrmActivitiesModule -> CrmLeadsModule -> CrmActivitiesModule).
     * The rollup rule is duplicated in exactly these two places and nowhere else;
     * both are covered by tests that assert the same four columns.
     *
     * Returns the updated lead when it acted, so the caller can hand back a row
     * whose rollup columns match what was just written; null when there was no
     * next step to materialise.
     */
    private async seedOpeningActivity(
        tenantId: string,
        leadId: string,
        userId: string | null,
        opening: {
            next_step?: string | null;
            next_step_date?: Date | null;
            next_step_assigned_to?: string | null;
        },
        origin: 'MANUAL' | 'IMPORT',
    ) {
        if (!opening.next_step) return null;

        const activity = await this.db.crmActivity.create({
            data: {
                tenant_id: tenantId,
                lead_id: leadId,
                subject: opening.next_step,
                status: 'PLANNED',
                due_at: opening.next_step_date ?? null,
                assigned_to: opening.next_step_assigned_to ?? null,
                created_by: userId,
                origin,
            },
            select: { id: true },
        });

        return this.db.lead.update({
            where: { id: leadId },
            data: {
                next_step: opening.next_step,
                next_step_date: opening.next_step_date ?? null,
                next_step_assigned_to: opening.next_step_assigned_to ?? null,
                next_activity_id: activity.id,
            },
            include: leadIncludes,
        });
    }

    async findAll(
        tenantId: string,
        opts: {
            status?: string;
            statusId?: string;
            source?: string;
            category?: string;
            priority?: string;
            assignedTo?: string;
            /** "Only my leads" — resolved against `userId`, and wins over `assignedTo`. */
            mine?: boolean;
            emailPresence?: string;
            staleDays?: number;
            myActionsToday?: boolean;
            userId?: string;
            search?: string;
            page?: number;
            limit?: number;
            sortBy?: string;
            sortDir?: string;
            createdFrom?: string;
            createdTo?: string;
            /** The table's advanced column filters — see LEAD_FILTERABLE. */
            filters?: ColumnFilters;
            /** IANA zone the calendar-day bounds above are measured in. */
            timezone: string;
        },
    ) {
        const page = opts.page ?? 1;
        const limit = Math.min(opts.limit ?? 20, 100);
        const skip = (page - 1) * limit;

        const where: any = { tenant_id: tenantId };
        const created = createdAtRange(opts.createdFrom, opts.createdTo, opts.timezone);
        if (created) where.created_at = created;
        // The "open pipeline" sentinel stands for the three non-terminal stages at
        // once, which no single status value can express.
        if (opts.status === OPEN_LEAD_STATUS_FILTER) where.status = { in: [...OPEN_LEAD_STATUSES] };
        else if (opts.status) where.status = opts.status;
        if (opts.statusId) where.status_id = opts.statusId;
        // Filters carry a taxonomy row id. A stale bookmarked filter naming a
        // deleted row simply matches nothing, rather than erroring.
        if (opts.source === NO_TAXONOMY_FILTER) where.source_id = null;
        else if (opts.source) where.source_id = opts.source;
        if (opts.category === NO_TAXONOMY_FILTER) where.category_id = null;
        else if (opts.category) where.category_id = opts.category;
        if (opts.priority) where.priority = opts.priority;
        if (opts.assignedTo === UNASSIGNED_OWNER_FILTER) where.assigned_to = null;
        else if (opts.assignedTo) where.assigned_to = opts.assignedTo;
        // Last word on the owner, deliberately: the "only mine" scope is a
        // preference that outlives any one page, so a stale owner filter
        // remembered from an earlier visit must not quietly widen it back out to
        // somebody else's leads.
        if (opts.mine && opts.userId) where.assigned_to = opts.userId;
        // Goes in `AND` rather than beside the scalars because it is itself an
        // OR, and the top-level `OR` below already belongs to free-text search.
        const emailClause: Prisma.LeadWhereInput | null =
            opts.emailPresence === LeadEmailPresence.EMPTY
                ? EMPTY_EMAIL_WHERE
                : opts.emailPresence === LeadEmailPresence.HAS
                  ? { NOT: EMPTY_EMAIL_WHERE }
                  : null;
        if (emailClause) where.AND = [...(where.AND ?? []), emailClause];
        if (opts.myActionsToday && opts.userId) {
            where.next_step_assigned_to = opts.userId;
            where.next_step_date = zonedTodayWindow(opts.timezone);
        }
        if (opts.search) {
            where.OR = [
                { name: { contains: opts.search, mode: 'insensitive' } },
                { mobile: { contains: opts.search, mode: 'insensitive' } },
                { email: { contains: opts.search, mode: 'insensitive' } },
                { remarks: { contains: opts.search, mode: 'insensitive' } },
            ];
        }
        // Nested under AND, not merged into the top-level OR above: staleness is
        // itself an OR, and dropping it there would turn "matches the search AND
        // is stale" into "matches the search OR is stale". Appended rather than
        // assigned, or it would drop whatever the email-presence filter above
        // put there.
        if (opts.staleDays) {
            where.AND = [...(where.AND ?? []), staleLeadWhere(staleLeadCutoff(opts.staleDays))];
        }
        // In the query, not on the page afterwards, so the count and the pages
        // cover only the matching leads. AND-ed for the same reason as above:
        // several of these are ORs themselves.
        const columnClauses = resolveColumnFilters(opts.filters, LEAD_FILTERABLE);
        if (columnClauses.length) where.AND = [...(where.AND ?? []), ...columnClauses];

        const [items, total] = await Promise.all([
            this.db.lead.findMany({
                where,
                include: leadIncludes,
                orderBy: resolveOrderBy(opts.sortBy, opts.sortDir, LEAD_SORTABLE, LEAD_DEFAULT_ORDER),
                skip,
                take: limit,
            }),
            this.db.lead.count({ where }),
        ]);

        return paginate(items, total, page, limit);
    }

    async findOne(tenantId: string, id: string) {
        const lead = await this.db.lead.findFirst({
            where: { id, tenant_id: tenantId },
            include: leadIncludes,
        });
        if (!lead) throw new NotFoundException('Lead not found');
        return lead;
    }

    /**
     * Folds a status change into the update payload: the lost reason it requires,
     * and the close timestamp the CRM dashboard counts periods by.
     *
     * Only a *transition* stamps `closed_at` — re-saving an already-lost lead must
     * not move it, or won/lost-in-period would follow whoever edited the row last.
     * Reopening a closed lead clears it.
     */
    private applyStatusTransition(
        // `status` is typed loosely because the row comes back carrying Prisma's
        // own LeadStatus enum, which is structurally identical but nominally
        // distinct from the DTO's.
        existing: { status: string; lost_reason: string | null },
        dto: UpdateLeadDto,
        data: Record<string, unknown>,
    ) {
        const changed = Boolean(dto.status) && dto.status !== existing.status;
        const nextStatus = dto.status ?? existing.status;

        if (nextStatus === LeadStatus.LOST) {
            const reason = dto.lost_reason ?? existing.lost_reason;
            if (!reason) {
                throw new BadRequestException('lost_reason is required when marking a lead as LOST.');
            }
            data.lost_reason = reason;
        } else if (changed) {
            data.lost_reason = null;
        }

        if (changed) {
            data.closed_at = isClosedStatus(nextStatus) ? new Date() : null;
        }
    }

    async update(tenantId: string, id: string, dto: UpdateLeadDto) {
        const existing = await this.db.lead.findFirst({ where: { id, tenant_id: tenantId } });
        if (!existing) throw new NotFoundException('Lead not found');
        if (existing.status === LeadStatus.CONVERTED) {
            throw new BadRequestException('Converted leads cannot be edited.');
        }

        // Only the identity fields the patch actually names — an edit that never
        // mentions the email must not clear `email_norm`.
        const identity = leadIdentityPatch(dto);
        // An explicit contact_id is the person they picked; identity matching
        // must not override it, including when they also changed the mobile.
        const namedContact = dto.contact_id !== undefined;
        const relink = !namedContact && this.contactIdentityChanged(existing, dto);

        const data = this.mapLeadData(dto);
        Object.assign(data, identity);

        const photo = this.resolvePhoto(tenantId, dto);
        if (photo.url !== undefined) data.photo_url = photo.url;
        if (photo.key !== undefined) data.photo_storage_key = photo.key;

        await this.applyTaxonomyPatch(tenantId, dto, data);

        const customFields = await this.customFields.sanitizeValues(
            tenantId,
            CustomFieldEntity.LEAD,
            dto.custom_fields,
        );
        if (customFields !== undefined) {
            data.custom_fields = customFields;
        }

        // The stage is resolved first and its lifecycle stands in for `dto.status`
        // from here on, so every rule below sees the lifecycle the lead will
        // actually carry — whichever of status_id / status the client sent.
        const stage = await this.statuses.forUpdate(tenantId, existing, dto);
        if (stage) {
            data.status = stage.lifecycle;
            data.status_id = stage.id;
        }
        const nextStatus = stage?.lifecycle ?? existing.status;
        this.applyStatusTransition(existing, { ...dto, status: stage?.lifecycle }, data);

        // Same rule convert() applies, on the other way a lead closes.
        const closing = nextStatus !== existing.status && isClosedStatus(nextStatus);
        if (closing) {
            await this.closeOutPlannedActivities(tenantId, id);
            Object.assign(data, CLEARED_ROLLUP);
        }

        // Weight comes from the lead's (possibly just-changed) source row; an
        // unbackfilled lead has no row yet and scores at the default.
        const effectiveSourceId = (data.source_id as string | null | undefined) ?? existing.source_id;
        const weightRow = effectiveSourceId
            ? await this.db.leadSourceOption.findFirst({
                where: { id: effectiveSourceId, tenant_id: tenantId },
                select: { score_weight: true },
            })
            : null;

        // DONE activities, not LeadConversation rows, since R2 — the same source
        // CrmActivitiesService.rescoreLead counts. The two must agree, or a lead's
        // score would change depending on which path last touched it. After the
        // backfill the counts are identical, so no lead is rescored by this move.
        const conversationCount = await this.db.crmActivity.count({
            where: { tenant_id: tenantId, lead_id: id, status: 'DONE' },
        });
        data.score = computeLeadScore(
            {
                status: nextStatus,
                sourceWeight: weightRow?.score_weight ?? DEFAULT_SOURCE_WEIGHT,
                priority: dto.priority ?? existing.priority,
                last_contacted_at: existing.last_contacted_at,
                next_step_date:
                    'next_step_date' in data
                        ? (data.next_step_date as Date | null)
                        : existing.next_step_date,
            },
            conversationCount,
        );

        const updated = await this.db.$transaction(async (tx) => {
            if (namedContact) {
                if (dto.contact_id) {
                    if (dto.contact_id !== existing.contact_id) {
                        const link = await this.namedContactLink(tx, tenantId, dto.contact_id);
                        data.contact_id = link.contact_id;
                        data.organization_id = link.organization_id;
                    }
                } else {
                    data.contact_id = null;
                }
            } else if (relink) {
                const link = await this.linkContact(
                    tx,
                    tenantId,
                    this.mergedContactSnapshot(existing, dto),
                    existing.organization_id,
                );
                Object.assign(data, leadLinkFields(link));
            }
            const result = await tx.lead.update({
                where: { id },
                data,
                include: leadIncludes,
            });
            if (stage) {
                await recordLeadStatusChange(tx, {
                    tenantId,
                    leadId: id,
                    from: { id: existing.status_id, lifecycle: existing.status },
                    to: { id: stage.id, lifecycle: stage.lifecycle },
                });
            }
            return result;
        });

        // After the row, not before: a failed delete here leaves a stray file,
        // while the other order leaves a row pointing at nothing. Only when the
        // key actually changed — re-saving a form with an untouched photo must
        // not delete the photo it is still using.
        if (
            photo.key !== undefined &&
            existing.photo_storage_key &&
            existing.photo_storage_key !== photo.key
        ) {
            await this.assets.deleteFile(existing.photo_storage_key);
        }

        return updated;
    }

    async remove(tenantId: string, id: string) {
        const existing = await this.db.lead.findFirst({ where: { id, tenant_id: tenantId } });
        if (!existing) throw new NotFoundException('Lead not found');
        await this.purgePhotoAssets(tenantId, [id]);
        await this.db.lead.delete({ where: { id } });
        return { success: true };
    }

    /** Apply a single action to many leads at once. All operations are tenant-scoped. */
    async bulkAction(tenantId: string, dto: BulkLeadActionDto) {
        const { ids, action, value } = dto;

        if (action === LeadBulkAction.DELETE) {
            await this.purgePhotoAssets(tenantId, ids);
            const res = await this.db.lead.deleteMany({ where: { tenant_id: tenantId, id: { in: ids } } });
            return { count: res.count };
        }

        if (action === LeadBulkAction.ASSIGN) {
            return this.bulkUpdate(tenantId, ids, { assigned_to: value?.trim() || null });
        }

        if (action === LeadBulkAction.STATUS) {
            // A stage id, or a bare code from an older client.
            return this.bulkUpdate(tenantId, ids, { status_id: value ?? '' });
        }

        if (action === LeadBulkAction.UPDATE) {
            return this.bulkUpdate(tenantId, ids, dto.changes ?? {});
        }

        throw new BadRequestException('Unsupported bulk action.');
    }

    /**
     * One change set over many leads — the list's "Edit field".
     *
     * Each lead goes through update(), not an updateMany, so it gets everything a
     * single edit does: the stage rules and a fresh score (source and priority
     * both feed it). Converted leads are skipped, as update() would refuse them;
     * the old updateMany moved them back onto an open stage instead.
     *
     * Every value is checked before the first lead is written, so a bad stage or
     * source fails the whole request rather than half of it.
     */
    private async bulkUpdate(
        tenantId: string,
        ids: string[],
        changes: BulkLeadChangesDto,
    ): Promise<{ count: number; skipped: number }> {
        const patch: UpdateLeadDto = {};
        if (changes.status_id !== undefined) {
            // Open stages only: closing needs a lost reason or a customer record.
            const stage = await this.statuses.forBulk(tenantId, changes.status_id);
            patch.status_id = stage.id ?? undefined;
            patch.status = stage.lifecycle;
        }
        if (changes.assigned_to !== undefined) patch.assigned_to = changes.assigned_to || null;
        if (changes.priority !== undefined) patch.priority = changes.priority;
        if (changes.category !== undefined) {
            await this.resolveTaxonomy(tenantId, LeadTaxonomyKind.CATEGORY, changes.category);
            patch.category = changes.category;
        }
        if (changes.source !== undefined) {
            await this.resolveTaxonomy(tenantId, LeadTaxonomyKind.SOURCE, changes.source);
            patch.source = changes.source;
        }

        let customFields: Record<string, string> | undefined;
        if (changes.custom_fields && Object.keys(changes.custom_fields).length) {
            customFields = await this.customFields.sanitizeValues(
                tenantId,
                CustomFieldEntity.LEAD,
                changes.custom_fields,
            );
            if (!customFields) throw new BadRequestException('Unknown custom field.');
        }

        const hasPatch = Object.keys(patch).length > 0;
        if (!hasPatch && !customFields) throw new BadRequestException('Nothing to change.');

        const leads = await this.db.lead.findMany({
            where: { tenant_id: tenantId, id: { in: ids } },
            select: { id: true, status: true, custom_fields: true },
        });

        let count = 0;
        let skipped = 0;
        for (const lead of leads) {
            if (lead.status === LeadStatus.CONVERTED) {
                skipped++;
                continue;
            }
            if (hasPatch) await this.update(tenantId, lead.id, patch);
            if (customFields) {
                // Written here rather than through update(), which replaces the
                // whole map with the sanitized input: that would drop this lead's
                // values for any field the tenant has since retired.
                const own =
                    lead.custom_fields && typeof lead.custom_fields === 'object' && !Array.isArray(lead.custom_fields)
                        ? (lead.custom_fields as Record<string, string>)
                        : {};
                await this.db.lead.update({
                    where: { id: lead.id },
                    data: { custom_fields: { ...own, ...customFields } },
                });
            }
            count++;
        }
        return { count, skipped };
    }

    /**
     * The people a lead, contact or activity can be assigned to: every member of
     * the workspace, as id, name and email only.
     *
     * The CRM pickers used to read `/team/members`, which is the Team admin
     * screen's list and asserts MANAGE_USERS — so for anyone but an admin it
     * 403'd, the pickers came up empty, and the current owner showed as a raw
     * user id. Roles, branches and permission counts stay behind that endpoint.
     */
    async listAssignees(tenantId: string) {
        const members = await this.db.tenantUser.findMany({
            where: { tenant_id: tenantId },
            select: { user: { select: { id: true, name: true, email: true } } },
            orderBy: [{ user: { name: 'asc' } }, { user: { email: 'asc' } }],
        });
        return members.map(({ user }) => ({ userId: user.id, name: user.name, email: user.email }));
    }

    /**
     * Counts of leads for the CRM hub: `counts`/`open` by lifecycle (what older
     * clients read; custom stages count under QUALIFIED), and `stages` by the
     * tenant's own pipeline stages.
     */
    async getStatusSummary(tenantId: string) {
        const [grouped, byStage, options] = await Promise.all([
            this.db.lead.groupBy({
                by: ['status'],
                where: { tenant_id: tenantId },
                _count: { _all: true },
            }),
            this.db.lead.groupBy({
                by: ['status_id'],
                where: { tenant_id: tenantId },
                _count: { _all: true },
            }),
            this.db.leadStatusOption.findMany({
                where: { tenant_id: tenantId },
                select: STAGE_OPTION_SELECT,
            }),
        ]);

        const counts: Record<string, number> = {};
        for (const status of Object.values(LeadStatus)) {
            counts[status] = 0;
        }
        for (const row of grouped) {
            counts[row.status] = row._count._all;
        }

        const open = counts.NEW + counts.CONTACTED + counts.QUALIFIED;
        return { counts, open, stages: stageCounts(options, byStage as any) };
    }

    private resolveEnum<T extends string>(raw: unknown, allowed: T[]): T | undefined {
        if (raw === undefined || raw === null) return undefined;
        const value = String(raw).trim().toUpperCase();
        return allowed.includes(value as T) ? (value as T) : undefined;
    }

    async importRows(
        tenantId: string,
        rows: Record<string, unknown>[],
        mode: 'skip' | 'upsert',
        timezone: string,
    ): Promise<ImportResult> {
        const defs = await this.customFields.listDefinitions(
            tenantId,
            CustomFieldEntity.LEAD,
        );

        // Prefetched once, not per row: the importer accepts up to 5000 rows.
        // Inactive rows are included so importing historical data onto a
        // retired source still lands on the right row instead of failing.
        const [sourceRows, categoryRows, statusRows] = await Promise.all([
            this.taxonomy.list(tenantId, LeadTaxonomyKind.SOURCE, true),
            this.taxonomy.list(tenantId, LeadTaxonomyKind.CATEGORY, true),
            this.taxonomy.list(tenantId, LeadTaxonomyKind.STATUS, true),
        ]);
        const statusIndex = buildTaxonomyIndex(statusRows);
        const seededStageId = (code: string) => statusRows.find((r) => r.code === code)?.id ?? null;
        /**
         * A status cell names a stage by id, code or name. A bare lifecycle code
         * the tenant has no row for still lands on that lifecycle, and anything
         * unrecognised falls back to NEW — the importer's behaviour before stages.
         */
        type ImportStage = ResolvedStage & { seeded: boolean };
        const importStage = (raw: unknown): ImportStage | undefined => {
            if (raw == null || String(raw).trim() === '') return undefined;
            const row = lookupTaxonomy(statusIndex, raw);
            if (row?.lifecycle) {
                return {
                    id: row.id,
                    lifecycle: row.lifecycle as LeadStatus,
                    seeded: row.code === row.lifecycle,
                };
            }
            const lifecycle =
                this.resolveEnum(raw, Object.values(LeadStatus) as string[]) ?? LeadStatus.NEW;
            return { id: seededStageId(lifecycle), lifecycle: lifecycle as LeadStatus, seeded: true };
        };
        const sourceIndex = buildTaxonomyIndex(sourceRows);
        const categoryIndex = buildTaxonomyIndex(categoryRows);
        const fallbackSource = await this.taxonomy.fallbackSource(tenantId);

        return runImport(rows, mode, tenantId, {
            requiredFields: ['name'],
            castRow: (raw) => {
                const rawStage = importStage(raw.status);
                if (rawStage?.lifecycle === LeadStatus.LOST) {
                    throw new Error('status LOST requires a lost_reason, which import does not support — set status after import instead');
                }
                const row = {
                    name: String(raw.name ?? '').trim(),
                    mobile: String(raw.mobile ?? '').trim() || null,
                    email: raw.email ? String(raw.email).trim() || null : null,
                    address: raw.address ? String(raw.address).trim() || null : null,
                    remarks: raw.remarks ? String(raw.remarks).trim() || null : null,
                    // Unknown values fail the row rather than being silently
                    // rewritten to OTHER. runImport turns the throw into
                    // "Row N: <message>", which tells the shop owner exactly
                    // which cell to fix — the old behaviour corrupted the
                    // lead's provenance and reported success.
                    category: resolveImportRef(raw.category, categoryIndex, 'category') ?? null,
                    priority: raw.priority != null && String(raw.priority).trim() !== ''
                        ? (this.resolveEnum(raw.priority, Object.values(LeadPriority) as string[]) ?? LeadPriority.MEDIUM)
                        : undefined,
                    source: resolveImportRef(raw.source, sourceIndex, 'source'),
                    stage: rawStage,
                    linkedin_url: raw.linkedin_url ? String(raw.linkedin_url).trim() || null : null,
                    fb_url: raw.fb_url ? String(raw.fb_url).trim() || null : null,
                    x_url: raw.x_url ? String(raw.x_url).trim() || null : null,
                    website_url: raw.website_url ? String(raw.website_url).trim() || null : null,
                    next_step: raw.next_step ? String(raw.next_step).trim() || null : null,
                    // A spreadsheet column carries no offset either, so an
                    // imported next step is read in the tenant's zone too.
                    next_step_date: parseTenantDateTime(
                        raw.next_step_date == null ? null : String(raw.next_step_date).trim(),
                        timezone,
                    ),
                    custom_fields: defs.reduce<Record<string, string>>((acc, def) => {
                        const target = def.label.trim().toLowerCase();
                        const matchKey = Object.keys(raw).find(
                            (k) => k === def.key || k.trim().toLowerCase() === target,
                        );
                        const raw2 = matchKey !== undefined ? raw[matchKey] : undefined;
                        if (raw2 !== undefined && raw2 !== null && String(raw2).trim() !== '') {
                            acc[def.key] = String(raw2).trim().slice(0, 500);
                        }
                        return acc;
                    }, {}),
                };
                // Derived from the cast row rather than from `raw`, so import
                // compares exactly the values it is about to store.
                return { ...row, identity: leadIdentityOf(row) };
            },
            // Two rows of the same file describing one lead: the database cannot
            // see it in `skip` mode, because the first row was never written.
            // Email is not that lead. Drop it here; do not change identityDedupeKeys.
            dedupeKeys: (row) =>
                identityDedupeKeys(row.identity).filter((key) => !key.startsWith('email_norm:')),
            describeDedupeKey: labelForDedupeKey,
            findDuplicate: async (row) => {
                const { mobile_norm, linkedin_norm } = row.identity;
                const match = await this.findIdentityMatch(tenantId, { mobile_norm, linkedin_norm });
                return match?.id ?? null;
            },
            create: async (row) => {
                const source = row.source ?? fallbackSource;
                const score = computeLeadScore(
                    {
                        status: row.stage?.lifecycle ?? LeadStatus.NEW,
                        sourceWeight: source?.score_weight ?? DEFAULT_SOURCE_WEIGHT,
                        priority: row.priority ?? LeadPriority.MEDIUM as any,
                        last_contacted_at: null,
                        next_step_date: row.next_step_date ?? null,
                    },
                    0,
                );
                const created = await this.db.lead.create({
                    data: {
                        tenant_id: tenantId,
                        name: row.name,
                        mobile: row.mobile ?? undefined,
                        email: row.email ?? undefined,
                        ...row.identity,
                        address: row.address ?? undefined,
                        remarks: row.remarks ?? undefined,
                        category_id: row.category?.id ?? null,
                        category: coerceLegacyCategory(row.category?.code),
                        priority: row.priority ?? LeadPriority.MEDIUM,
                        source_id: source?.id ?? null,
                        source: coerceLegacySource(source?.code),
                        status: row.stage?.lifecycle ?? LeadStatus.NEW,
                        status_id: row.stage?.id ?? seededStageId(LeadStatus.NEW),
                        // Import can carry CONVERTED (a backlog of already-won deals);
                        // LOST is rejected upstream for want of a reason.
                        closed_at: isClosedStatus(row.stage?.lifecycle ?? LeadStatus.NEW) ? new Date() : undefined,
                        linkedin_url: row.linkedin_url ?? undefined,
                        fb_url: row.fb_url ?? undefined,
                        x_url: row.x_url ?? undefined,
                        website_url: row.website_url ?? undefined,
                        score,
                        custom_fields: Object.keys(row.custom_fields ?? {}).length
                            ? row.custom_fields
                            : undefined,
                    } as any,
                    select: { id: true },
                });
                await recordLeadStatusChange(this.db, {
                    tenantId,
                    leadId: created.id,
                    from: null,
                    to: {
                        id: row.stage?.id ?? seededStageId(LeadStatus.NEW),
                        lifecycle: row.stage?.lifecycle ?? LeadStatus.NEW,
                    },
                    actorId: null,
                });

                await this.seedOpeningActivity(
                    tenantId,
                    created.id,
                    null,
                    {
                        next_step: row.next_step,
                        next_step_date: row.next_step_date,
                    },
                    'IMPORT',
                );
            },
            update: async (id, row) => {
                // A seeded stage naming the lifecycle the lead already has is not a
                // move — the same rule LeadStatusResolver.forUpdate applies. A sheet
                // that says "Qualified" for a lead on "Negotiation" (an export from
                // before stage names were exported, or hand-typed) must not pull
                // the lead off the tenant's own stage on every upsert.
                let stage = row.stage;
                let current: { status: string; status_id: string | null } | null = null;
                if (stage !== undefined) {
                    current = await this.db.lead.findUnique({
                        where: { id },
                        select: { status: true, status_id: true },
                    });
                    if (stage.seeded && current?.status === stage.lifecycle) stage = undefined;
                }
                await this.db.lead.update({
                    where: { id },
                    data: {
                        name: row.name,
                        // Each normalized column is written under exactly the
                        // condition its raw column is, or the two would drift.
                        // Matching trusts a set norm and ignores the raw value.
                        //
                        // A shared email does not conflict. `Lead_tenant_id_email_norm_key`
                        // is gone, so another lead already holding this address is
                        // not a row error and this lead does not absorb that one.
                        mobile: row.mobile,
                        mobile_norm: row.identity.mobile_norm,
                        ...(row.email    !== null      ? { email: row.email, email_norm: row.identity.email_norm } : {}),
                        ...(row.address  !== null      ? { address: row.address }   : {}),
                        ...(row.remarks  !== null      ? { remarks: row.remarks }   : {}),
                        ...(row.category !== null
                            ? {
                                category_id: row.category.id,
                                category: coerceLegacyCategory(row.category.code),
                            }
                            : {}),
                        ...(row.priority !== undefined ? { priority: row.priority } : {}),
                        ...(row.source !== undefined
                            ? {
                                source_id: row.source.id,
                                source: coerceLegacySource(row.source.code),
                            }
                            : {}),
                        // `closed_at` is deliberately not touched here. An upsert
                        // import is a bulk sync, not a deal being closed, and it
                        // re-runs over unchanged rows — stamping would re-date every
                        // won deal on every import. A lead moved to CONVERTED this
                        // way still counts in the all-time totals, just not in
                        // won-this-period until someone edits it for real.
                        ...(stage !== undefined
                            ? { status: stage.lifecycle, status_id: stage.id }
                            : {}),
                        ...(row.linkedin_url !== null
                            ? { linkedin_url: row.linkedin_url, linkedin_norm: row.identity.linkedin_norm }
                            : {}),
                        ...(row.fb_url       !== null ? { fb_url: row.fb_url }             : {}),
                        ...(row.x_url        !== null ? { x_url: row.x_url }               : {}),
                        ...(row.website_url  !== null ? { website_url: row.website_url }   : {}),
                        // next_step* are not written here: they are a rollup of
                        // the earliest PLANNED activity now, seeded below.
                        ...(Object.keys(row.custom_fields ?? {}).length
                            ? { custom_fields: row.custom_fields }
                            : {}),
                    } as any,
                });

                if (stage !== undefined && current && stage.id !== current.status_id) {
                    await recordLeadStatusChange(this.db, {
                        tenantId,
                        leadId: id,
                        from: { id: current.status_id, lifecycle: current.status },
                        to: { id: stage.id, lifecycle: stage.lifecycle },
                        actorId: null,
                    });
                }

                // An upsert import is a bulk sync that re-runs over unchanged
                // rows. Seeding unconditionally would add one duplicate activity
                // per run, so an equivalent open one short-circuits it.
                if (row.next_step) {
                    const alreadyPlanned = await this.db.crmActivity.count({
                        where: {
                            tenant_id: tenantId,
                            lead_id: id,
                            status: 'PLANNED',
                            subject: row.next_step,
                            due_at: row.next_step_date ?? null,
                        },
                    });
                    if (alreadyPlanned === 0) {
                        await this.seedOpeningActivity(
                            tenantId,
                            id,
                            null,
                            { next_step: row.next_step, next_step_date: row.next_step_date },
                            'IMPORT',
                        );
                    }
                }
            },
        });
    }

    /**
     * A closed lead is done being worked. Leaving its planned activities open
     * kept them in the overdue count forever, while CrmActivitiesService refused
     * to add new ones to a closed lead — the two halves disagreed.
     *
     * Written straight to `crmActivity` rather than through CrmActivitiesService:
     * injecting that here would close an import cycle
     * (CrmActivitiesModule -> CrmLeadsModule -> CrmActivitiesModule).
     */
    private async closeOutPlannedActivities(tenantId: string, leadId: string) {
        await this.db.crmActivity.updateMany({
            where: { tenant_id: tenantId, lead_id: leadId, status: 'PLANNED' },
            data: { status: 'CANCELLED' },
        });
    }

    /** `storeId`: the branch the new customer is added at — the header branch. */
    async convert(tenantId: string, id: string, storeId?: string) {
        const lead = await this.db.lead.findFirst({ where: { id, tenant_id: tenantId } });
        if (!lead) throw new NotFoundException('Lead not found');
        if (lead.status === LeadStatus.CONVERTED) {
            throw new BadRequestException('Lead is already converted.');
        }

        const existingCustomer = await this.db.customer.findFirst({
            where: { tenant_id: tenantId, phone: lead.mobile, deleted_at: null },
            select: { id: true, name: true, phone: true },
        });
        if (existingCustomer) {
            throw new ConflictException({
                message: 'A customer with this mobile number already exists.',
                customerId: existingCustomer.id,
            });
        }

        const customer = await this.customersService.create(tenantId, {
            name: lead.name,
            phone: lead.mobile,
            email: lead.email ?? undefined,
            address: lead.address ?? undefined,
        }, { storeId });

        await this.closeOutPlannedActivities(tenantId, id);

        const convertedStage = await this.statuses.seeded(tenantId, LeadStatus.CONVERTED);
        const updatedLead = await this.db.lead.update({
            where: { id },
            data: {
                status: LeadStatus.CONVERTED,
                status_id: convertedStage.id,
                converted_customer_id: customer.id,
                closed_at: new Date(),
                score: 100,
                ...CLEARED_ROLLUP,
            },
            include: leadIncludes,
        });
        await recordLeadStatusChange(this.db, {
            tenantId,
            leadId: id,
            from: { id: lead.status_id, lifecycle: lead.status },
            to: { id: convertedStage.id, lifecycle: convertedStage.lifecycle },
        });

        // The person behind the deal, and only when they are not already a customer.
        // Name, phone, email, and company stay as they are.
        if (lead.contact_id) {
            const contact = await this.db.crmContact.findFirst({
                where: { id: lead.contact_id, tenant_id: tenantId },
                select: { customer_id: true },
            });
            if (contact && contact.customer_id == null) {
                await this.db.crmContact.update({
                    where: { id: lead.contact_id },
                    data: { customer_id: customer.id },
                });
            }
        }

        return { lead: updatedLead, customer };
    }
}