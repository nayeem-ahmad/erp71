import { Type } from 'class-transformer';
import {
    ArrayMaxSize,
    ArrayNotEmpty,
    IsArray,
    IsBoolean,
    IsDateString,
    IsEnum,
    IsIn,
    IsInt,
    IsNumber,
    IsOptional,
    IsString,
    IsUUID,
    Matches,
    Max,
    MaxLength,
    Min,
    MinLength,
    ValidateIf,
    ValidateNested,
} from 'class-validator';
import { BOARD_BACKGROUND_COLORS, type BoardBackgroundColor } from '@erp71/shared-types';
import { PROJECT_CODE_PATTERN } from './url-keys/project-code';
import { type ColumnFilters, ColumnFiltersParam } from '../common/column-filter.util';

export enum ProjectStatusDto {
    DRAFT = 'DRAFT',
    ACTIVE = 'ACTIVE',
    ON_HOLD = 'ON_HOLD',
    COMPLETED = 'COMPLETED',
    CANCELLED = 'CANCELLED',
}

export enum ProjectPriorityDto {
    LOW = 'LOW',
    MEDIUM = 'MEDIUM',
    HIGH = 'HIGH',
    URGENT = 'URGENT',
}

export enum ProjectVisibilityDto {
    PUBLIC = 'PUBLIC',
    PRIVATE = 'PRIVATE',
}

export enum ProjectMemberRoleDto {
    MANAGER = 'MANAGER',
    MEMBER = 'MEMBER',
    VIEWER = 'VIEWER',
}

export enum TaskStatusCategoryDto {
    TODO = 'TODO',
    IN_PROGRESS = 'IN_PROGRESS',
    DONE = 'DONE',
}

export enum ProjectLabelColorDto {
    GRAY = 'GRAY',
    BLUE = 'BLUE',
    EMERALD = 'EMERALD',
    AMBER = 'AMBER',
    RED = 'RED',
    PURPLE = 'PURPLE',
}

export enum SprintStatusDto {
    PLANNED = 'PLANNED',
    ACTIVE = 'ACTIVE',
    COMPLETED = 'COMPLETED',
}

export enum UserStoryStatusDto {
    BACKLOG = 'BACKLOG',
    READY = 'READY',
    IN_PROGRESS = 'IN_PROGRESS',
    DONE = 'DONE',
}

export enum EpicStatusDto {
    OPEN = 'OPEN',
    IN_PROGRESS = 'IN_PROGRESS',
    DONE = 'DONE',
    CANCELLED = 'CANCELLED',
}

export class ListProjectsDto {
    @IsOptional() @Type(() => Number) @IsInt() @Min(1)
    page?: number;

    @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(100)
    limit?: number;

    @IsOptional() @IsString()
    sortBy?: string;

    @IsOptional() @IsString()
    sortDir?: string;

    @IsOptional() @IsString() @MaxLength(200)
    search?: string;

    /** Comma-separated set, so a multi-status filter stays one request. */
    @IsOptional() @IsString()
    status?: string;

    @IsOptional() @IsEnum(ProjectVisibilityDto)
    visibility?: ProjectVisibilityDto;

    @IsOptional() @IsUUID()
    projectTypeId?: string;

    @IsOptional() @IsUUID()
    managerId?: string;

    @IsOptional() @IsUUID()
    customerId?: string;

    /** The table's advanced column filters — see PROJECT_FILTERABLE. */
    @ColumnFiltersParam()
    filters?: ColumnFilters;
}

/** Query for `GET /projects/staffing`. Empty / omitted uses ACTIVE,ON_HOLD. */
export class StaffingQueryDto {
    @IsOptional() @IsString()
    status?: string;
}

export class CreateProjectDto {
    @IsString() @MinLength(1) @MaxLength(200)
    name!: string;

    /**
     * The project's short key, which task keys are built from — `ERP-14`.
     * Generated as `PRJ-0001` when omitted. Changing it retires the old code
     * to history rather than breaking every key already shared.
     */
    @IsOptional()
    @IsString()
    @Matches(PROJECT_CODE_PATTERN, {
        message: 'code must be 2–12 characters, upper-case, starting with a letter (A–Z, 0–9 and - only)',
    })
    code?: string;

    /** Shown wherever the full name will not fit — a board card, a chip. */
    @IsOptional() @IsString() @MaxLength(20)
    shortName?: string;

    @IsOptional() @IsString() @MaxLength(5000)
    description?: string;

    /**
     * The links and dates below take `''` to mean "clear this", the same
     * spelling `UpdateTaskDto` uses: PATCH reads undefined as "leave alone", so
     * only the empty string can say "no project type" or "no target date".
     * `@IsOptional()` skips null and undefined only, so without `@ValidateIf`
     * the empty string reaches `@IsUUID()`/`@IsDateString()` and 400s — which is
     * what the edit form got the moment it grew a clearable field.
     *
     * `create` and `update` both normalise `'' -> null` before the column.
     */
    @IsOptional() @ValidateIf((_, value) => value !== '') @IsUUID()
    storeId?: string;

    @IsOptional() @ValidateIf((_, value) => value !== '') @IsUUID()
    customerId?: string;

    @IsOptional() @ValidateIf((_, value) => value !== '') @IsUUID()
    leadId?: string;

    @IsOptional() @ValidateIf((_, value) => value !== '') @IsUUID()
    projectTypeId?: string;

    @IsOptional() @IsEnum(ProjectStatusDto)
    status?: ProjectStatusDto;

    @IsOptional() @IsEnum(ProjectPriorityDto)
    priority?: ProjectPriorityDto;

    /**
     * PUBLIC unless asked otherwise. A private project is reachable only by its
     * members, its manager, the OWNER, and holders of VIEW_ALL_PROJECTS.
     */
    @IsOptional() @IsEnum(ProjectVisibilityDto)
    visibility?: ProjectVisibilityDto;

    @IsOptional() @ValidateIf((_, value) => value !== '') @IsUUID()
    managerId?: string;

    @IsOptional() @ValidateIf((_, value) => value !== '') @IsDateString()
    startDate?: string;

    @IsOptional() @ValidateIf((_, value) => value !== '') @IsDateString()
    targetEndDate?: string;

    @IsOptional() @Type(() => Number) @IsNumber() @Min(0)
    budgetAmount?: number;

    /** How the customer pays for the work. See `Project.billing_type`. */
    @IsOptional() @IsIn(['FIXED_PRICE', 'TIME_AND_MATERIALS', 'INTERNAL'])
    billingType?: 'FIXED_PRICE' | 'TIME_AND_MATERIALS' | 'INTERNAL';

    /** Fixed price: the agreed price, before VAT. Null clears it. */
    @IsOptional() @ValidateIf((_, value) => value !== null) @Type(() => Number) @IsNumber({ maxDecimalPlaces: 2 }) @Min(0)
    contractValue?: number | null;

    /** Time and materials: what an hour is charged at, before VAT. Null clears it. */
    @IsOptional() @ValidateIf((_, value) => value !== null) @Type(() => Number) @IsNumber({ maxDecimalPlaces: 2 }) @Min(0)
    billRate?: number | null;
}

export class UpdateProjectDto extends CreateProjectDto {
    @IsOptional() @IsString() @MinLength(1) @MaxLength(200)
    declare name: string;

    @IsOptional() @ValidateIf((_, value) => value !== '') @IsDateString()
    actualEndDate?: string;
}

export class UpsertProjectMemberDto {
    /** Exactly one of userId / employeeId. Enforced in ProjectsService.addMember. */
    @IsOptional() @IsUUID()
    userId?: string;

    @IsOptional() @IsUUID()
    employeeId?: string;

    @IsOptional() @IsEnum(ProjectMemberRoleDto)
    role?: ProjectMemberRoleDto;
}

export class CreateMilestoneDto {
    @IsString() @MinLength(1) @MaxLength(200)
    name!: string;

    @IsOptional() @IsDateString()
    targetDate?: string;

    @IsOptional() @Type(() => Number) @IsInt() @Min(0)
    sortOrder?: number;

    /** What reaching it bills, on a fixed-price project. Null clears it. */
    @IsOptional() @ValidateIf((_, value) => value !== null) @Type(() => Number) @IsNumber({ maxDecimalPlaces: 2 }) @Min(0)
    amount?: number | null;
}

export class UpdateMilestoneDto extends CreateMilestoneDto {
    @IsOptional() @IsString() @MinLength(1) @MaxLength(200)
    declare name: string;

    @IsOptional() @IsBoolean()
    isCompleted?: boolean;
}

export class ListUserStoriesDto {
    /**
     * Optional: omitted lists every story the viewer can reach, which is what a
     * cross-project picker wants. Given, it is checked for visibility like any
     * other project route.
     */
    @IsOptional() @IsUUID()
    projectId?: string;

    @IsOptional() @IsEnum(UserStoryStatusDto)
    status?: UserStoryStatusDto;

    /**
     * Declared here as well as on the story itself so the cross-project backlog
     * can narrow to what is urgent without pulling every story down and sifting
     * it in the browser — the one filter the per-project card never needed,
     * because forty stories fit on a screen and four hundred do not.
     */
    @IsOptional() @IsEnum(ProjectPriorityDto)
    priority?: ProjectPriorityDto;

    /** Only the stories under this epic. */
    @IsOptional() @IsUUID()
    epicId?: string;

    /**
     * `true` returns only stories under no epic — the leftovers once a backlog
     * has been carved up. Separate from `epicId`, like `ListTasksDto.noUserStory`.
     */
    @IsOptional() @IsIn(['true', 'false'])
    noEpic?: string;

    @IsOptional() @IsString() @MaxLength(200)
    search?: string;

    /** Comma-separated. A single `status` / `priority` / `projectId` / `epicId` still works. */
    @IsOptional() @IsString() @MaxLength(200)
    statuses?: string;

    @IsOptional() @IsString() @MaxLength(200)
    priorities?: string;

    @IsOptional() @IsString() @MaxLength(4000)
    projectIds?: string;

    @IsOptional() @IsString() @MaxLength(4000)
    epicIds?: string;

    /** User ids, plus `none` for a story nobody created. */
    @IsOptional() @IsString() @MaxLength(4000)
    ownerIds?: string;

    @IsOptional() @IsString()
    createdFrom?: string;

    @IsOptional() @IsString()
    createdTo?: string;

    @IsOptional() @IsString()
    updatedFrom?: string;

    @IsOptional() @IsString()
    updatedTo?: string;

    /** `gt:4` or `between:1,8` — story points. */
    @IsOptional() @IsString() @MaxLength(40)
    points?: string;
}

/**
 * Everything a story carries except the project it is in. Split out because
 * `UpdateUserStoryDto` must not be able to name a project at all — moving a
 * story between projects would leave its tasks behind in the old one.
 */
class UserStoryFieldsDto {
    @IsString() @MinLength(1) @MaxLength(300)
    title!: string;

    /**
     * The story's ID, e.g. `OTB-3`. Optional on create — the service fills in
     * `<project.code>-<n>` — and editable after. No spaces, so it can be said,
     * typed and pasted as one token.
     */
    @IsOptional() @IsString() @MaxLength(40)
    @Matches(/^\S+$/, { message: 'Story ID cannot contain spaces' })
    code?: string;

    /**
     * "As a … I want … so that …" — three columns rather than one blob so the
     * card can compose the sentence in the reader's own language. `''` clears
     * one: the service stores `trim() || null`, and PATCH reads undefined as
     * "leave alone", so only the empty string can say "there is no why".
     */
    @IsOptional() @IsString() @MaxLength(500)
    asA?: string;

    @IsOptional() @IsString() @MaxLength(2000)
    iWant?: string;

    @IsOptional() @IsString() @MaxLength(2000)
    soThat?: string;

    @IsOptional() @IsString() @MaxLength(5000)
    acceptanceCriteria?: string;

    @IsOptional() @IsEnum(UserStoryStatusDto)
    status?: UserStoryStatusDto;

    @IsOptional() @IsEnum(ProjectPriorityDto)
    priority?: ProjectPriorityDto;

    /**
     * Relative size, never hours — those stay on the tasks. `null` clears it,
     * the spelling `UpdateProjectDto.budgetAmount` already uses for a number:
     * `''` would come through `@Type(() => Number)` as a genuine zero, which is
     * a story estimated at nothing rather than a story nobody has sized.
     */
    @IsOptional() @Type(() => Number) @IsInt() @Min(0) @Max(999)
    storyPoints?: number | null;

    /**
     * The epic this story is part of. Must be in the story's project. `''`
     * takes the story out of its epic — PATCH reads undefined as "leave alone".
     */
    @IsOptional() @ValidateIf((_, value) => value !== '') @IsUUID()
    epicId?: string;

    @IsOptional() @Type(() => Number) @IsInt() @Min(0)
    sortOrder?: number;
}

export class CreateUserStoryDto extends UserStoryFieldsDto {
    @IsUUID()
    projectId!: string;
}

export class UpdateUserStoryDto extends UserStoryFieldsDto {
    @IsOptional() @IsString() @MinLength(1) @MaxLength(300)
    declare title: string;
}

export class ListEpicsDto {
    /** Optional, as for stories: omitted lists every epic the viewer can reach. */
    @IsOptional() @IsUUID()
    projectId?: string;

    @IsOptional() @IsEnum(EpicStatusDto)
    status?: EpicStatusDto;

    @IsOptional() @IsEnum(ProjectPriorityDto)
    priority?: ProjectPriorityDto;

    @IsOptional() @IsString() @MaxLength(200)
    search?: string;

    @IsOptional() @IsString() @MaxLength(200)
    statuses?: string;

    @IsOptional() @IsString() @MaxLength(200)
    priorities?: string;

    @IsOptional() @IsString() @MaxLength(4000)
    projectIds?: string;

    /** User ids, plus `none` for an epic nobody created. */
    @IsOptional() @IsString() @MaxLength(4000)
    ownerIds?: string;

    @IsOptional() @IsString()
    startFrom?: string;

    @IsOptional() @IsString()
    startTo?: string;

    @IsOptional() @IsString()
    targetFrom?: string;

    @IsOptional() @IsString()
    targetTo?: string;

    @IsOptional() @IsString()
    createdFrom?: string;

    @IsOptional() @IsString()
    createdTo?: string;
}

/** Everything an epic carries except its project — see `UserStoryFieldsDto`. */
class EpicFieldsDto {
    @IsString() @MinLength(1) @MaxLength(300)
    title!: string;

    /** The epic's ID, e.g. `OTB-E2`. Optional on create, editable after. */
    @IsOptional() @IsString() @MaxLength(40)
    @Matches(/^\S+$/, { message: 'Epic ID cannot contain spaces' })
    code?: string;

    /** `''` clears it; the service stores `trim() || null`. */
    @IsOptional() @IsString() @MaxLength(5000)
    description?: string;

    @IsOptional() @IsEnum(EpicStatusDto)
    status?: EpicStatusDto;

    @IsOptional() @IsEnum(ProjectPriorityDto)
    priority?: ProjectPriorityDto;

    @IsOptional() @IsEnum(ProjectLabelColorDto)
    color?: ProjectLabelColorDto;

    /** `''` clears the date, as on a task. */
    @IsOptional() @ValidateIf((_, value) => value !== '') @IsDateString()
    startDate?: string;

    @IsOptional() @ValidateIf((_, value) => value !== '') @IsDateString()
    targetDate?: string;

    @IsOptional() @Type(() => Number) @IsInt() @Min(0)
    sortOrder?: number;
}

export class CreateEpicDto extends EpicFieldsDto {
    @IsUUID()
    projectId!: string;
}

export class UpdateEpicDto extends EpicFieldsDto {
    @IsOptional() @IsString() @MinLength(1) @MaxLength(300)
    declare title: string;
}

export class ListTasksDto {
    @IsOptional() @IsUUID()
    projectId?: string;

    @IsOptional() @IsUUID()
    sprintId?: string;

    @IsOptional() @IsUUID()
    assigneeId?: string;

    @IsOptional() @IsUUID()
    milestoneId?: string;

    @IsOptional() @IsUUID()
    userStoryId?: string;

    /**
     * `true` returns only tasks under no story — what is left over once the
     * backlog has been groomed. A separate flag rather than an empty
     * `userStoryId`, for the reason `unassigned` below gives.
     */
    @IsOptional() @IsString()
    noUserStory?: string;

    @IsOptional() @IsString()
    search?: string;

    /** `true` returns only tasks with no sprint — the backlog. */
    @IsOptional() @IsString()
    backlogOnly?: string;

    @IsOptional() @IsUUID()
    statusId?: string;

    /**
     * TODO | IN_PROGRESS | DONE. Filters on what a column *means* rather than on
     * a column id, so "open tasks" is one parameter instead of the caller
     * enumerating this tenant's board columns.
     */
    @IsOptional() @IsString()
    statusCategory?: string;

    @IsOptional() @IsUUID()
    assigneeEmployeeId?: string;

    /**
     * `true` returns only tasks nobody holds — neither a user nor an employee.
     * A separate flag rather than an empty `assigneeId`, because "not filtered
     * on an assignee" and "filtered to no assignee" are different questions and
     * an absent query parameter cannot tell them apart.
     */
    @IsOptional() @IsString()
    unassigned?: string;

    @IsOptional() @IsEnum(ProjectPriorityDto)
    priority?: ProjectPriorityDto;

    /** Calendar days in the tenant's own zone — see `created-range.util.ts`. */
    @IsOptional() @IsString()
    createdFrom?: string;

    @IsOptional() @IsString()
    createdTo?: string;

    @IsOptional() @IsUUID()
    labelId?: string;

    /** The table's advanced column filters — see TASK_FILTERABLE. */
    @ColumnFiltersParam()
    filters?: ColumnFilters;

    @IsOptional() @Type(() => Number) @IsInt() @Min(1)
    page?: number;

    @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(200)
    limit?: number;

    @IsOptional() @IsString()
    sortBy?: string;

    @IsOptional() @IsString()
    sortDir?: string;

    /**
     * Multi-selects, comma-separated. A single `priority` / `projectId` /
     * `assigneeId` still means what it always meant; these are added when the
     * Tasks page ticks more than one. `none` on sprint, story and epic is
     * "no sprint" / "no story" / "story with no epic".
     */
    @IsOptional() @IsString() @MaxLength(2000)
    priorities?: string;

    @IsOptional() @IsString() @MaxLength(2000)
    statusCategories?: string;

    /**
     * Named board columns (`In review,Blocked`), so the Tasks filter can offer
     * every column the workspace actually has rather than the three categories.
     */
    @IsOptional() @IsString() @MaxLength(2000)
    statusNames?: string;

    @IsOptional() @IsString() @MaxLength(4000)
    projectIds?: string;

    /** `user:<uuid>`, `employee:<uuid>`, `unassigned`, comma-separated. */
    @IsOptional() @IsString() @MaxLength(4000)
    assignees?: string;

    @IsOptional() @IsString() @MaxLength(4000)
    labelIds?: string;

    @IsOptional() @IsString() @MaxLength(4000)
    sprintIds?: string;

    @IsOptional() @IsString() @MaxLength(4000)
    storyIds?: string;

    @IsOptional() @IsString() @MaxLength(4000)
    epicIds?: string;

    @IsOptional() @IsString() @MaxLength(40)
    due?: string;

    @IsOptional() @IsString()
    dueFrom?: string;

    @IsOptional() @IsString()
    dueTo?: string;

    @IsOptional() @IsString() @MaxLength(40)
    updated?: string;

    @IsOptional() @IsString()
    updatedFrom?: string;

    @IsOptional() @IsString()
    updatedTo?: string;

    /** `true` hides tasks whose column means DONE. */
    @IsOptional() @IsString()
    hideDone?: string;

    /** `over`, `none`, `no-estimate`, comma-separated. */
    @IsOptional() @IsString() @MaxLength(80)
    time?: string;

    /** `gt:4` or `between:1,8` — logged hours. */
    @IsOptional() @IsString() @MaxLength(40)
    hours?: string;

    /** `true` asks for per-option counts beside the page. Lists that omit it stay the payload they were. */
    @IsOptional() @IsString()
    counts?: string;
}

/**
 * The Tasks page's "delete selected" action.
 *
 * One request for the whole selection rather than a `DELETE /project-tasks/:id`
 * per row: the platform's default throttle was 20 requests a minute per
 * address, not raised in production, so a selection of any real size used to
 * spend the caller's whole budget and come back as `429 Too Many Requests` on
 * everything past the twentieth — a partial delete reported as a failure. It is
 * now 120 a minute per signed-in user (`THROTTLE_LIMIT`, see
 * `common/default-throttle.util.ts`), still well under a large selection.
 *
 * Capped at the same 200 as a task page's `limit`: a selection cannot hold more
 * rows than one page of the list it was made on.
 */
export class BulkDeleteTasksDto {
    @IsArray()
    @ArrayNotEmpty()
    @ArrayMaxSize(200)
    @IsUUID(undefined, { each: true })
    ids!: string[];
}

/**
 * One change set over a selection of tasks, from any number of projects — the
 * board's bulk edit. Each field is optional and an absent one is left alone;
 * `null` clears the ones that can be cleared. Labels are added and removed
 * rather than replaced, because a selection rarely shares one label set and
 * "tag these five Blocked" must not strip whatever else each of them carries.
 * Boards work the same way: `addBoardIds` puts the selection on those boards
 * without taking them off any other.
 */
export class BulkUpdateTasksDto {
    @IsArray()
    @ArrayNotEmpty()
    @ArrayMaxSize(200)
    @IsUUID(undefined, { each: true })
    ids!: string[];

    /** Moves each task to this project — see `ProjectTasksService.update`. */
    @IsOptional() @IsUUID()
    projectId?: string;

    /** `null` takes the tasks out of their sprint. */
    @IsOptional() @IsUUID()
    sprintId?: string | null;

    /**
     * A board column's *name*, not its id: every project has columns of its
     * own, so a selection from three projects is three different "In
     * Progress" rows. Each task takes the column of this name in its own
     * project (the one it is moving to, with `projectId`); a task whose
     * project has none is skipped.
     */
    @IsOptional() @IsString() @MinLength(1) @MaxLength(100)
    status?: string;

    /** A story of the tasks' own project — see `assertUserStory`; `null` takes them out of theirs. */
    @IsOptional() @IsUUID()
    userStoryId?: string | null;

    /** `user:<id>` / `employee:<id>`, the key the task list uses; `null` unassigns. */
    @IsOptional() @IsString() @MaxLength(80)
    assignee?: string | null;

    @IsOptional() @IsEnum(ProjectPriorityDto)
    priority?: ProjectPriorityDto;

    /** `null` clears the due date. */
    @IsOptional() @IsDateString()
    dueDate?: string | null;

    @IsOptional() @IsArray() @ArrayMaxSize(50) @IsUUID(undefined, { each: true })
    addLabelIds?: string[];

    @IsOptional() @IsArray() @ArrayMaxSize(50) @IsUUID(undefined, { each: true })
    removeLabelIds?: string[];

    /**
     * Boards to put every selected task on. Re-adding a card already on a
     * board is a no-op, the same as `POST /projects/boards/:id/tasks`.
     */
    @IsOptional() @IsArray() @ArrayMaxSize(50) @IsUUID(undefined, { each: true })
    addBoardIds?: string[];
}

export class CreateTaskDto {
    @IsUUID()
    projectId!: string;

    @IsString() @MinLength(1) @MaxLength(300)
    title!: string;

    @IsOptional() @IsString() @MaxLength(5000)
    description?: string;

    /**
     * The links and dates below take `''` to mean "not set", the same spelling
     * `UpdateTaskDto` and `CreateProjectDto` use. The New Task dialog builds its
     * two assignee columns with the same `assigneeColumns()` helper an inline
     * edit uses, which sends `''` for whichever column the chosen holder does
     * not fill. `@IsOptional()` skips null and undefined only, so before this
     * that empty sibling reached `@IsUUID()` and picking *anyone* 400'd with
     * "assigneeEmployeeId must be a UUID". The service already normalises
     * `'' -> null` on the way to the column.
     */
    @IsOptional() @ValidateIf((_, value) => value !== '') @IsUUID()
    statusId?: string;

    @IsOptional() @IsEnum(ProjectPriorityDto)
    priority?: ProjectPriorityDto;

    @IsOptional() @ValidateIf((_, value) => value !== '') @IsUUID()
    assigneeId?: string;

    /** Alternative to assigneeId for a team member who has no login. */
    @IsOptional() @ValidateIf((_, value) => value !== '') @IsUUID()
    assigneeEmployeeId?: string;

    @IsOptional() @ValidateIf((_, value) => value !== '') @IsUUID()
    milestoneId?: string;

    /** The story this task delivers part of. Must be in the same project. */
    @IsOptional() @ValidateIf((_, value) => value !== '') @IsUUID()
    userStoryId?: string;

    @IsOptional() @ValidateIf((_, value) => value !== '') @IsUUID()
    sprintId?: string;

    @IsOptional() @ValidateIf((_, value) => value !== '') @IsUUID()
    parentTaskId?: string;

    @IsOptional() @ValidateIf((_, value) => value !== '') @IsDateString()
    startDate?: string;

    @IsOptional() @ValidateIf((_, value) => value !== '') @IsDateString()
    dueDate?: string;

    /** Replaces the whole label set. An empty array clears it. */
    @IsOptional() @IsArray() @IsUUID(undefined, { each: true })
    labelIds?: string[];

    @IsOptional() @IsEnum(ProjectLabelColorDto)
    coverColor?: ProjectLabelColorDto;

    @IsOptional() @Type(() => Number) @IsNumber() @Min(0) @Max(9999)
    estimateHours?: number;

    /**
     * Optional on create — when omitted the estimate is used, which is the only
     * sensible opening position for work nobody has started.
     */
    @IsOptional() @Type(() => Number) @IsNumber() @Min(0) @Max(9999)
    remainingHours?: number;
}

export class UpdateTaskDto {
    /**
     * Moves the task, with its subtasks and its whole record, to another
     * project — see `ProjectTasksService.update`. No `''` spelling, unlike the
     * links below: a task cannot be left without a project.
     */
    @IsOptional() @IsUUID()
    projectId?: string;

    @IsOptional() @IsString() @MinLength(1) @MaxLength(300)
    title?: string;

    @IsOptional() @IsString() @MaxLength(5000)
    description?: string;

    @IsOptional() @IsUUID()
    statusId?: string;

    @IsOptional() @IsEnum(ProjectPriorityDto)
    priority?: ProjectPriorityDto;

    /**
     * `''` unassigns, for the same reason the dates below take one: PATCH reads
     * undefined as "leave alone", so only the empty string can mean "nobody".
     * The service already stores `dto.assigneeId || null` — without the
     * `@ValidateIf` the empty string never gets past `@IsUUID()`.
     */
    @IsOptional() @ValidateIf((_, value) => value !== '') @IsUUID()
    assigneeId?: string;

    /** Alternative to assigneeId for a team member who has no login. */
    @IsOptional() @ValidateIf((_, value) => value !== '') @IsUUID()
    assigneeEmployeeId?: string;

    @IsOptional() @ValidateIf((_, value) => value !== '') @IsUUID()
    milestoneId?: string;

    /** `''` takes the task out of its story, for the PATCH reason above. */
    @IsOptional() @ValidateIf((_, value) => value !== '') @IsUUID()
    userStoryId?: string;

    @IsOptional() @ValidateIf((_, value) => value !== '') @IsUUID()
    sprintId?: string;

    /**
     * `''` clears the date. `@IsOptional()` alone would not allow it — it skips
     * only null and undefined, so an empty string reaches `@IsDateString()` and
     * 400s, and PATCH reads undefined as "leave alone". `@ValidateIf` is what
     * makes "no start date" expressible at all.
     */
    @IsOptional() @ValidateIf((_, value) => value !== '') @IsDateString()
    startDate?: string;

    @IsOptional() @ValidateIf((_, value) => value !== '') @IsDateString()
    dueDate?: string;

    /** Replaces the whole label set. An empty array clears it. */
    @IsOptional() @IsArray() @IsUUID(undefined, { each: true })
    labelIds?: string[];

    /** `''` removes the cover, for the same PATCH reason as the dates above. */
    @IsOptional() @ValidateIf((_, value) => value !== '') @IsEnum(ProjectLabelColorDto)
    coverColor?: ProjectLabelColorDto | '';

    @IsOptional() @Type(() => Number) @IsNumber() @Min(0) @Max(9999)
    estimateHours?: number;

    /** A deliberate re-estimate. Always logged as RE_ESTIMATED. */
    @IsOptional() @Type(() => Number) @IsNumber() @Min(0) @Max(9999)
    remainingHours?: number;

    @IsOptional() @IsString() @MaxLength(500)
    remainingNote?: string;
}

/** Drag-and-drop: the board sends where the card landed, not a whole task. */
export class MoveTaskDto {
    @IsUUID()
    statusId!: string;

    @Type(() => Number) @IsInt() @Min(0)
    sortOrder!: number;

    @IsOptional() @IsUUID()
    sprintId?: string;

    /** Explicitly clear the sprint — dragging a card back to the backlog. */
    @IsOptional() @IsBoolean()
    clearSprint?: boolean;
}

export class CreateLabelDto {
    @IsString() @MinLength(1) @MaxLength(40)
    name!: string;

    @IsOptional() @IsEnum(ProjectLabelColorDto)
    color?: ProjectLabelColorDto;
}

export class UpdateLabelDto {
    @IsOptional() @IsString() @MinLength(1) @MaxLength(40)
    name?: string;

    @IsOptional() @IsEnum(ProjectLabelColorDto)
    color?: ProjectLabelColorDto;

    @IsOptional() @Type(() => Number) @IsInt() @Min(0)
    sortOrder?: number;
}

export class CreateChecklistItemDto {
    @IsString() @MinLength(1) @MaxLength(300)
    text!: string;
}

export class UpdateChecklistItemDto {
    @IsOptional() @IsString() @MinLength(1) @MaxLength(300)
    text?: string;

    @IsOptional() @IsBoolean()
    isDone?: boolean;

    @IsOptional() @Type(() => Number) @IsInt() @Min(0)
    sortOrder?: number;
}

/**
 * The whole order, not a pair to swap. Moving one item by PATCHing two
 * `sortOrder`s races: a half-applied swap leaves two items sharing a position,
 * and `checklistItems` only orders by `sort_order`, so the list would then
 * shuffle on every read.
 */
export class ReorderChecklistDto {
    @IsArray()
    @IsUUID(undefined, { each: true })
    itemIds!: string[];
}

/**
 * `HH:mm`, 24-hour. Deliberately not `IsDateString`: the client is stating a
 * time of day against a work date it has already sent, and letting it post a
 * full timestamp would let the two disagree about which day the hours land on.
 */
const TIME_OF_DAY = /^([01]\d|2[0-3]):[0-5]\d$/;

export class CreateTimeEntryDto {
    @IsUUID()
    taskId!: string;

    @IsDateString()
    workDate!: string;

    /**
     * Required even when a span is given, because the client cannot be the one
     * to decide what a span is worth. With both ends present the service
     * overwrites this with the derived figure; on its own it is the entry.
     */
    @Type(() => Number) @IsNumber() @Min(0.01) @Max(24)
    hours!: number;

    /**
     * Optional wall-clock span, as `HH:mm` on `workDate`. Both or neither —
     * `assertSpan` rejects half a span rather than storing something no screen
     * can render. An end before the start is read as crossing midnight.
     */
    @IsOptional() @Matches(TIME_OF_DAY)
    startTime?: string;

    @IsOptional() @Matches(TIME_OF_DAY)
    endTime?: string;

    /**
     * Overlap is refused by default and this is the way past it. Deliberately
     * an explicit flag rather than a silent allowance: two spans over the same
     * minute is nearly always a mistake, but "nearly" is why editing a bad
     * entry must not be able to trap someone.
     */
    @IsOptional() @IsBoolean() @Type(() => Boolean)
    allowOverlap?: boolean;

    /** Replaces the entry's tags wholesale. `[]` clears them. */
    @IsOptional() @IsArray() @IsUUID('4', { each: true })
    tagIds?: string[];

    @IsOptional() @IsString() @MaxLength(500)
    note?: string;

    /**
     * The re-estimate to store alongside the log. Omitted means "accept the
     * suggestion" (`max(0, remaining - hours)`); it is never forced, because a
     * task can absorb hours without getting any closer to done.
     */
    @IsOptional() @Type(() => Number) @IsNumber() @Min(0) @Max(9999)
    remainingHours?: number;
}

export class UpdateTimeEntryDto {
    @IsOptional() @IsDateString()
    workDate?: string;

    @IsOptional() @Type(() => Number) @IsNumber() @Min(0.01) @Max(24)
    hours?: number;

    /**
     * `''` clears the span, the way `''` clears an optional relation elsewhere
     * in this file — PATCH reads `undefined` as "leave alone", so only an empty
     * string can mean "there is no span". `@ValidateIf` is what lets it past
     * the pattern, exactly as the assignee fields do.
     */
    @IsOptional() @ValidateIf((_, value) => value !== '') @Matches(TIME_OF_DAY)
    startTime?: string;

    @IsOptional() @ValidateIf((_, value) => value !== '') @Matches(TIME_OF_DAY)
    endTime?: string;

    @IsOptional() @IsBoolean() @Type(() => Boolean)
    allowOverlap?: boolean;

    @IsOptional() @IsArray() @IsUUID('4', { each: true })
    tagIds?: string[];

    @IsOptional() @IsString() @MaxLength(500)
    note?: string;
}

export class ListTimeEntriesDto {
    @IsOptional() @IsUUID()
    projectId?: string;

    @IsOptional() @IsUUID()
    taskId?: string;

    /**
     * Whose hours to show. `me` is resolved against the caller in the
     * controller so the client never has to know its own user id.
     */
    @IsOptional() @IsString()
    userId?: string;

    @IsOptional() @IsDateString()
    from?: string;

    @IsOptional() @IsDateString()
    to?: string;

    /** Matches the task title or the entry's note. */
    @IsOptional() @IsString() @MaxLength(200)
    search?: string;

    @IsOptional() @IsUUID()
    tagId?: string;

    /**
     * A table column id. Unknown ones fall back to the work date rather than
     * 400ing — the client sends whatever header was clicked, and a sort is
     * never worth failing a page load over.
     */
    @IsOptional() @IsString()
    sortBy?: string;

    @IsOptional() @IsString()
    sortDir?: string;

    @IsOptional() @Type(() => Number) @IsInt() @Min(1)
    page?: number;

    @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(200)
    limit?: number;
}

/**
 * The dimension an hour-log report collapses to. `week` and `month` are date
 * buckets rather than columns — they are folded from `work_date` in the
 * service, which keeps every grouping on the same indexed query.
 */
export enum TimeReportGroupByDto {
    TASK = 'task',
    DATE = 'date',
    WEEK = 'week',
    MONTH = 'month',
    USER = 'user',
    PROJECT = 'project',
    TAG = 'tag',
}

export class TimeReportQueryDto {
    @IsOptional() @IsEnum(TimeReportGroupByDto)
    groupBy?: TimeReportGroupByDto;

    @IsOptional() @IsUUID()
    projectId?: string;

    @IsOptional() @IsUUID()
    taskId?: string;

    @IsOptional() @IsString()
    userId?: string;

    /** Same match as the list: the task title or the entry's note. */
    @IsOptional() @IsString() @MaxLength(200)
    search?: string;

    @IsOptional() @IsUUID()
    tagId?: string;

    @IsDateString()
    from!: string;

    @IsDateString()
    to!: string;
}


export class StartTimerDto {
    @IsUUID()
    taskId!: string;

    @IsOptional() @IsString() @MaxLength(500)
    note?: string;

    @IsOptional() @IsArray() @IsUUID('4', { each: true })
    tagIds?: string[];
}

/** Everything a running timer can be edited to while it runs. */
export class UpdateTimerDto {
    @IsOptional() @IsString() @MaxLength(500)
    note?: string;

    @IsOptional() @IsArray() @IsUUID('4', { each: true })
    tagIds?: string[];

    /**
     * A correction to where the clock started, as a Dhaka `HH:mm` — the same
     * shape a manual entry's span takes, so the two fields on the screen read
     * alike. It resolves to the last instant that read that time, which is why
     * no date comes with it. Never sent at `start`: see `ProjectTimerService`.
     */
    @IsOptional() @Matches(TIME_OF_DAY)
    startTime?: string;
}

export class StopTimerDto {
    /**
     * The re-estimate to carry onto the task, same meaning as on a manual log.
     */
    @IsOptional() @Type(() => Number) @IsNumber() @Min(0) @Max(9999)
    remainingHours?: number;

    @IsOptional() @IsString() @MaxLength(500)
    note?: string;
}

export class TimeTagDto {
    @IsString() @MinLength(1) @MaxLength(40)
    name!: string;

    @IsOptional() @IsEnum(ProjectLabelColorDto)
    color?: ProjectLabelColorDto;

    @IsOptional() @Type(() => Number) @IsInt() @Min(0)
    sortOrder?: number;

    /** False makes the hours carrying this tag non-billable. */
    @IsOptional() @IsBoolean()
    billable?: boolean;
}

export class CreateSprintDto {
    @IsString() @MinLength(1) @MaxLength(200)
    name!: string;

    @IsOptional() @IsString() @MaxLength(1000)
    goal?: string;

    @IsDateString()
    startDate!: string;

    @IsDateString()
    endDate!: string;
}

export class UpdateSprintDto {
    @IsOptional() @IsString() @MinLength(1) @MaxLength(200)
    name?: string;

    @IsOptional() @IsString() @MaxLength(1000)
    goal?: string;

    @IsOptional() @IsDateString()
    startDate?: string;

    @IsOptional() @IsDateString()
    endDate?: string;

    /**
     * Accepted only to be refused with a reason: a status change goes through
     * `POST /sprints/:id/start` or `/complete`, which take the burndown point
     * and close the sprint's history. Declared so the request fails loudly
     * rather than having the field silently stripped.
     */
    @IsOptional() @IsEnum(SprintStatusDto)
    status?: SprintStatusDto;

    /**
     * A palette key, or `null` for the plain sprint — the same contract as
     * `UpdateBoardDto.backgroundColor`, and validated against the same list.
     */
    @IsOptional()
    @IsIn(BOARD_BACKGROUND_COLORS)
    backgroundColor?: BoardBackgroundColor | null;
}

/** Where a completing sprint's unfinished tasks go. */
export class CarryToDto {
    @IsIn(['backlog', 'sprint', 'new'])
    kind!: 'backlog' | 'sprint' | 'new';

    /** `kind: 'sprint'` — a PLANNED sprint in this tenant. */
    @ValidateIf((dto: CarryToDto) => dto.kind === 'sprint')
    @IsUUID()
    sprintId?: string;

    /** `kind: 'new'` — the sprint to create, validated like `CreateSprintDto`. */
    @ValidateIf((dto: CarryToDto) => dto.kind === 'new')
    @IsString() @MinLength(1) @MaxLength(200)
    name?: string;

    @ValidateIf((dto: CarryToDto) => dto.kind === 'new')
    @IsDateString()
    startDate?: string;

    @ValidateIf((dto: CarryToDto) => dto.kind === 'new')
    @IsDateString()
    endDate?: string;

    @IsOptional() @IsString() @MaxLength(1000)
    goal?: string;

    /** `kind: 'new'` — start the new sprint straight away. */
    @IsOptional() @IsBoolean()
    start?: boolean;
}

export class CompleteSprintDto {
    /** Omitted means the backlog — what completing always did. */
    @IsOptional()
    @ValidateNested()
    @Type(() => CarryToDto)
    carryTo?: CarryToDto;
}

export class AssignTasksToSprintDto {
    @IsArray()
    @IsUUID('4', { each: true })
    taskIds!: string[];
}

export class AssignStoriesToSprintDto {
    @IsArray()
    @IsUUID('4', { each: true })
    storyIds!: string[];
}

export class CreateProjectTypeDto {
    @IsString() @MinLength(1) @MaxLength(100)
    name!: string;

    @IsOptional() @Type(() => Number) @IsInt() @Min(0)
    sortOrder?: number;
}

export class UpdateProjectTypeDto {
    @IsOptional() @IsString() @MinLength(1) @MaxLength(100)
    name?: string;

    @IsOptional() @IsBoolean()
    isActive?: boolean;

    @IsOptional() @Type(() => Number) @IsInt() @Min(0)
    sortOrder?: number;
}

export class CreateTaskStatusDto {
    @IsString() @MinLength(1) @MaxLength(100)
    name!: string;

    @IsEnum(TaskStatusCategoryDto)
    category!: TaskStatusCategoryDto;

    @IsOptional() @Type(() => Number) @IsInt() @Min(0)
    sortOrder?: number;

    @IsOptional() @IsBoolean()
    isDefault?: boolean;

    /** Cards allowed at once. Advisory — the board warns, it does not block. */
    @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(999)
    wipLimit?: number;
}

export class UpdateTaskStatusDto {
    @IsOptional() @IsString() @MinLength(1) @MaxLength(100)
    name?: string;

    @IsOptional() @IsEnum(TaskStatusCategoryDto)
    category?: TaskStatusCategoryDto;

    @IsOptional() @Type(() => Number) @IsInt() @Min(0)
    sortOrder?: number;

    @IsOptional() @IsBoolean()
    isActive?: boolean;

    @IsOptional() @IsBoolean()
    isDefault?: boolean;

    /**
     * `null` removes the limit. `@IsOptional()` skips null, so the validators
     * below never see it and "no limit" stays expressible over PATCH.
     */
    @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(999)
    wipLimit?: number | null;
}

/**
 * Base64 over JSON rather than multipart, matching the CRM contact-card path —
 * one upload mechanism in the codebase is worth more than the few bytes
 * multipart would save.
 */
export class CreateAttachmentDto {
    @IsString() @MinLength(1)
    fileBase64!: string;

    @IsOptional() @IsString() @MaxLength(200)
    fileName?: string;

    @IsOptional() @IsString() @MaxLength(100)
    mimeType?: string;

    /**
     * Voice-note length in ms. Capped at five minutes — the same ceiling the
     * browser recorder enforces — so a forged client cannot store nonsense.
     */
    @IsOptional() @Type(() => Number) @IsInt() @Min(0) @Max(5 * 60_000)
    durationMs?: number;
}

export class CreateCommentDto {
    @IsString() @MinLength(1) @MaxLength(5000)
    body!: string;
}

export class UpdateCommentDto {
    @IsString() @MinLength(1) @MaxLength(5000)
    body!: string;
}

// ── Backlog tree ───────────────────────────────────────────────────────────

/**
 * `parentId`: absent keeps the item where it is (a reorder among siblings), a
 * UUID moves it under that parent, and `null` moves it to the parentless group
 * — "No epic" for a story, "Tasks without a story" for a task.
 */
class BacklogParentDto {
    @IsOptional()
    @ValidateIf((_, value) => value !== null)
    @IsUUID()
    parentId?: string | null;
}

/**
 * One drop in the Backlog tree: the item moved, and the whole order of the group
 * it landed in, as the page now shows it. A whole-order write rather than an
 * index, for the reason `ReorderChecklistDto` gives — two indexes computed from
 * two stale views of the same group collide, a full order simply wins.
 */
export class ReorderBacklogScopeDto extends BacklogParentDto {
    @IsIn(['epic', 'story'])
    kind!: 'epic' | 'story';

    @IsUUID()
    id!: string;

    @IsArray()
    @ArrayMaxSize(500)
    @IsUUID(undefined, { each: true })
    orderedIds!: string[];
}

export class ReorderBacklogTasksDto extends BacklogParentDto {
    @IsUUID()
    id!: string;

    @IsArray()
    @ArrayMaxSize(500)
    @IsUUID(undefined, { each: true })
    orderedIds!: string[];
}

export const BACKLOG_SCOPE_ACTIONS = ['delete', 'priority', 'status', 'epic'] as const;
export const BACKLOG_TASK_ACTIONS = ['delete', 'priority', 'status', 'story', 'assignee'] as const;

/**
 * One action over a selection of epics or stories. `value` is the new
 * priority, status or epic id; `null` for "no epic". Capped like
 * `BulkDeleteTasksDto`.
 */
export class BulkBacklogScopeDto {
    @IsIn(['epic', 'story'])
    kind!: 'epic' | 'story';

    @IsArray()
    @ArrayNotEmpty()
    @ArrayMaxSize(200)
    @IsUUID(undefined, { each: true })
    ids!: string[];

    @IsIn(BACKLOG_SCOPE_ACTIONS as unknown as string[])
    action!: (typeof BACKLOG_SCOPE_ACTIONS)[number];

    @IsOptional()
    @ValidateIf((_, value) => value !== null)
    @IsString()
    @MaxLength(80)
    value?: string | null;
}

/**
 * One action over a selection of tasks. `value` is a priority, a board-column
 * id, a story id (`null` for none) or an assignee as the task list keys it —
 * `user:<id>` / `employee:<id>`, `null` to unassign.
 */
export class BulkBacklogTasksDto {
    @IsArray()
    @ArrayNotEmpty()
    @ArrayMaxSize(200)
    @IsUUID(undefined, { each: true })
    ids!: string[];

    @IsIn(BACKLOG_TASK_ACTIONS as unknown as string[])
    action!: (typeof BACKLOG_TASK_ACTIONS)[number];

    @IsOptional()
    @ValidateIf((_, value) => value !== null)
    @IsString()
    @MaxLength(80)
    value?: string | null;
}

/** How a monthly salary becomes an hourly cost. See `ProjectCostingSettings`. */
export class CostingSettingsDto {
    @Type(() => Number)
    @IsNumber({ maxDecimalPlaces: 2 })
    @Min(1)
    @Max(744)
    standardMonthlyHours: number;

    @Type(() => Number)
    @IsNumber({ maxDecimalPlaces: 2 })
    @Min(0)
    @Max(500)
    overheadPct: number;

    /** The service product project invoices bill as. Null clears it; omitted leaves it. */
    @IsOptional()
    @ValidateIf((_, value) => value !== null)
    @IsUUID()
    billingProductId?: string | null;
}

/** A cost on a project beyond its hours. See `ProjectCostEntry`. */
export class CreateProjectCostDto {
    @IsIn(['MATERIAL', 'SERVICES', 'EXPENSE', 'OVERHEAD', 'OTHER'])
    category: 'MATERIAL' | 'SERVICES' | 'EXPENSE' | 'OVERHEAD' | 'OTHER';

    @Type(() => Number)
    @IsNumber({ maxDecimalPlaces: 2 })
    @Min(0.01)
    @Max(1_000_000_000)
    amount: number;

    @IsDateString()
    costDate: string;

    @IsString()
    @MinLength(1)
    @MaxLength(200)
    description: string;

    /** A service bill line this cost is a share of. Capped at the line's total. */
    @IsOptional()
    @IsUUID()
    sourcePurchaseItemId?: string;
}

export class MaterialIssueLineDto {
    @IsUUID()
    productId: string;

    @Type(() => Number)
    @IsInt()
    @Min(1)
    quantity: number;
}

/** Goods taken out of a warehouse for a project. See `ProjectMaterialIssue`. */
export class IssueMaterialsDto {
    @IsUUID()
    warehouseId: string;

    @IsDateString()
    issueDate: string;

    @IsOptional()
    @IsString()
    @MaxLength(500)
    note?: string;

    @IsArray()
    @ArrayNotEmpty()
    @ArrayMaxSize(100)
    @ValidateNested({ each: true })
    @Type(() => MaterialIssueLineDto)
    items: MaterialIssueLineDto[];
}

export class CostSourcesQueryDto {
    @IsOptional()
    @IsString()
    @MaxLength(100)
    search?: string;
}

/** Raise an invoice for a project. See `ProjectBillingService.invoice`. */
export class CreateProjectInvoiceDto {
    @IsIn(['MILESTONE', 'HOURS', 'AMOUNT'])
    kind: 'MILESTONE' | 'HOURS' | 'AMOUNT';

    @IsOptional() @IsUUID()
    milestoneId?: string;

    /** Hours: bill those worked up to and including this day. */
    @IsOptional() @IsDateString()
    upTo?: string;

    @IsOptional() @Type(() => Number) @IsNumber({ maxDecimalPlaces: 2 }) @Min(0.01) @Max(1_000_000_000)
    amount?: number;

    @IsOptional() @IsString() @MaxLength(200)
    description?: string;

    /** The service product to bill as; defaults to the workspace's billing product. */
    @IsOptional() @IsUUID()
    productId?: string;

    /** False grosses the amount up by the product's VAT. Defaults to true. */
    @IsOptional() @IsBoolean()
    amountIncludesVat?: boolean;

    @IsOptional() @IsDateString()
    saleDate?: string;
}

export class BillRateDto {
    /** Null falls back to the project's bill rate. */
    @ValidateIf((_, value) => value !== null) @Type(() => Number) @IsNumber({ maxDecimalPlaces: 2 }) @Min(0)
    billRate: number | null;
}

export class BillingQueryDto {
    @IsOptional() @IsDateString()
    upTo?: string;
}

// ── Project costing, Phase D ────────────────────────────────────────────────

export const PROJECT_BUDGET_CATEGORIES = ['LABOUR', 'MATERIAL', 'SERVICES', 'EXPENSE', 'OVERHEAD', 'OTHER'] as const;

export class ProjectBudgetLineDto {
    @IsIn(PROJECT_BUDGET_CATEGORIES as unknown as string[])
    category: (typeof PROJECT_BUDGET_CATEGORIES)[number];

    @Type(() => Number)
    @IsNumber({ maxDecimalPlaces: 2 })
    @Min(0)
    @Max(1_000_000_000_000)
    amount: number;
}

export class SetProjectBudgetDto {
    @IsArray()
    @ArrayMaxSize(PROJECT_BUDGET_CATEGORIES.length)
    @ValidateNested({ each: true })
    @Type(() => ProjectBudgetLineDto)
    lines: ProjectBudgetLineDto[];
}

/** Query for the cross-project profitability report. */
export class ProfitabilityQueryDto {
    /** Comma-separated statuses; empty means every status but CANCELLED. */
    @IsOptional() @IsString() @MaxLength(100)
    status?: string;

    @IsOptional() @IsIn(['FIXED_PRICE', 'TIME_AND_MATERIALS', 'INTERNAL'])
    billingType?: 'FIXED_PRICE' | 'TIME_AND_MATERIALS' | 'INTERNAL';
}
