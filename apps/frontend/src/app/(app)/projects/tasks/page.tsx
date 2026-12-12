'use client';

import { Suspense, useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import {
    CheckCircle2,
    CircleDashed,
    Link2,
    ListTodo,
    Pencil,
    Plus,
    RefreshCw,
    Trash2,
    Upload,
} from 'lucide-react';
import {
    PageShell,
    PageHeader,
    Button,
    ConfirmDialog,
} from '@/components/ui';
import DataTable from '@/components/data-table/DataTable';
import { createdAtColumn } from '@/components/data-table/created-at-column';
import { createColumnHelper } from '@tanstack/react-table';
import type { BulkAction, ListFilter, ListStat } from '@/components/data-table';
import { RowActions, RowActionButton } from '@/components/table';
import { ImportDialog, type ImportField } from '@/components/import-dialog';
import TaskDetailPanel from '@/components/projects/TaskDetailPanel';
import BulkEditCardsModal from '@/components/projects/BulkEditCardsModal';
import { labelClass, labelsOf, type ProjectLabel } from '@/components/projects/board-tasks';
import { copyTaskLink } from '@/components/projects/task-link';
import { taskKeyOf } from '@/components/projects/task-card/model';
import TaskQuickAdd from '@/components/projects/TaskQuickAdd';
import TaskEntryModal, { type TaskEntryValues } from '@/components/projects/TaskEntryModal';
import TaskRowSelect, {
    assigneeOptions,
    statusOptions,
} from '@/components/projects/TaskRowSelect';
import { useProjectMeta } from '@/components/projects/use-project-meta';
import {
    assigneeColumns,
    assigneeKeyOf,
    assigneeLabelOf,
    assigneeNoteFor,
} from '@/components/projects/task-assignee';
import { Sparkline } from '@/components/dashboard/Sparkline';
import { useServerList } from '@/hooks/useServerList';
import { api, type BulkTaskChanges } from '@/lib/api';
import { fetchMe } from '@/hooks/use-me';
import { toast } from '@/lib/toast';
import { useI18n } from '@/lib/i18n';
import { routes } from '@/lib/routes';
import { formatDate } from '@/lib/format';
import { modulePageBreadcrumbs } from '@/lib/page-breadcrumbs';
import { useRememberedFilters } from '@/lib/use-remembered-filters';
import { useFilterUrl } from '@/components/projects/use-filter-url';
import { composerAssigneeKey } from '@/components/projects/sprint-filters';
import {
    EMPTY_TASK_FILTERS,
    coerceTaskFilters,
    parseTaskFilters,
    taskFiltersToQuery,
    taskListParams,
    type TaskFilterState,
} from '@/components/projects/work-list-filters';
import type { NumberCondition } from '@/lib/number-condition';
import { readsOwnRecordsOnly, tenantFromMe } from '@/lib/permissions';
import { getWorkspaceItem } from '@/lib/session-store';

interface TaskRow {
    id: string;
    title: string;
    priority: string;
    created_at: string;
    start_date?: string | null;
    due_date?: string | null;
    estimate_hours?: string | null;
    remaining_hours?: string | null;
    logged_hours?: number | string | null;
    /** Recent remaining readings, oldest first. Absent below two readings. */
    remaining_trend?: number[];
    status?: { id: string; name: string; category: string };
    project?: { id: string; code: string; name: string };
    /** With the project's code, the task's key (`ERP-14`) — what its short link is built from. */
    reference?: number;
    sprint?: { id: string; name: string; status: string } | null;
    assignee?: { id: string; name?: string | null; email: string } | null;
    assigneeEmployee?: { id: string; name: string } | null;
    userStory?: { id: string; code: string; title: string } | null;
    milestone?: { id: string; name: string } | null;
    labels?: { label: ProjectLabel }[];
}

/** A row of `/project-tasks/assignees` — whoever holds a task the viewer can see. */
interface AssigneeOption {
    key: string;
    name: string;
    hint?: string | null;
    noLogin?: boolean;
}

const columnHelper = createColumnHelper<TaskRow>();

const CATEGORY_TONE: Record<string, 'neutral' | 'success' | 'warning' | 'info'> = {
    TODO: 'neutral',
    IN_PROGRESS: 'info',
    DONE: 'success',
};

/**
 * The columns an import file may carry. Project, board column, assignee, story,
 * milestone, sprint and labels are named the way a person writes them — a
 * project code, the column's name, an email, a story ID — and the server
 * resolves each one, so nobody has to paste an id into a spreadsheet.
 */
const IMPORT_FIELDS: ImportField[] = [
    { key: 'project', label: 'Project (code or name)', required: true },
    { key: 'title', label: 'Title', required: true },
    { key: 'description', label: 'Description', required: false },
    { key: 'status', label: 'Board column', required: false },
    { key: 'priority', label: 'Priority (LOW/MEDIUM/HIGH/URGENT)', required: false },
    { key: 'assignee', label: 'Assignee (email or name)', required: false },
    { key: 'startDate', label: 'Start date', required: false },
    { key: 'dueDate', label: 'Due date', required: false },
    { key: 'estimateHours', label: 'Estimate hours', required: false },
    { key: 'remainingHours', label: 'Remaining hours', required: false },
    { key: 'userStory', label: 'User story (ID or title)', required: false },
    { key: 'milestone', label: 'Milestone', required: false },
    { key: 'sprint', label: 'Sprint', required: false },
    { key: 'labels', label: 'Labels (comma-separated)', required: false },
];

/**
 * The assignee filter's own value space: `me`, `anyone` and `unassigned` are
 * scopes rather than people, and everything else is one of the
 * `user:`/`employee:` keys the server hands back — the same key space the task
 * detail panel's picker uses.
 */
const num = (value: unknown): number => (value == null ? 0 : Number(value));

const assigneeLabel = (task: TaskRow): string => assigneeLabelOf(task);

function TasksPage() {
    const { t, fmt, locale, localeInfo } = useI18n();
    const m = t.projects;
    const listUi = m.tasks.listUi;
    const copy = m.sprint.filters;
    const work = m.workList;

    // Filters can arrive in the URL so staffing can link at a specific slice —
    // a cell that counted Rina's remaining hours on one project is a lie if the
    // list it opens is still "my tasks". Read once: from here on the controls
    // own these, and write them back so the link is the view.
    const searchParams = useSearchParams();
    // Read once, at mount: from here on the controls own these.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    const urlSeed = useMemo(() => parseTaskFilters(searchParams), []);

    const [rawFilters, setFilter, filtersReady] = useRememberedFilters<TaskFilterState>(
        'project-tasks',
        urlSeed.filters,
        urlSeed.owned,
    );
    const filters = useMemo(() => {
        if (!filtersReady) return rawFilters;
        return coerceTaskFilters(rawFilters as unknown as Record<string, unknown>, rawFilters);
    }, [filtersReady, rawFilters]);
    useFilterUrl(filtersReady, filters, taskFiltersToQuery);
    const { search, assignees, projectIds } = filters;

    const [debouncedSearch, setDebouncedSearch] = useState('');
    const [typing, setTyping] = useState(false);
    const [userId, setUserId] = useState<string | null>(null);
    // Narrowed members read only their own rows, so the assignee filter has
    // nothing to offer them — see `readsOwnRecordsOnly`. The server filters
    // regardless; this only decides whether the control is worth rendering.
    const [ownRecordsOnly, setOwnRecordsOnly] = useState(false);
    const [scopeReady, setScopeReady] = useState(false);
    const [projects, setProjects] = useState<{ id: string; code: string; name: string }[]>([]);
    const [holders, setHolders] = useState<AssigneeOption[]>([]);
    const [openTaskId, setOpenTaskId] = useState<string | null>(null);
    /** The New Task dialog, open on these values; null while it is closed. */
    const [creating, setCreating] = useState<Partial<TaskEntryValues> | null>(null);
    const [importOpen, setImportOpen] = useState(false);
    const [pendingDelete, setPendingDelete] = useState<TaskRow | null>(null);
    const [pendingBulkDelete, setPendingBulkDelete] = useState<TaskRow[] | null>(null);
    /** The rows the bulk edit dialog is open over; null while it is closed. */
    const [bulkEditing, setBulkEditing] = useState<TaskRow[] | null>(null);
    const [selectionEpoch, setSelectionEpoch] = useState(0);
    const [busy, setBusy] = useState(false);
    // The composer's own project, held across saves so a run of tasks for one
    // project is one choice rather than one per task.
    const [quickProject, setQuickProject] = useState('');
    const [allLabels, setAllLabels] = useState<ProjectLabel[]>([]);
    const [sprints, setSprints] = useState<{ id: string; name: string }[]>([]);
    const [storyOptions, setStoryOptions] = useState<
        { id: string; code: string; title: string; project?: { id: string } | null; project_id?: string }[]
    >([]);
    const [epicOptions, setEpicOptions] = useState<{ id: string; code: string; title: string }[]>([]);
    const [namedStatuses, setNamedStatuses] = useState<{ name: string; category: string }[]>([]);
    const projectMeta = useProjectMeta();

    // Debounced only while somebody is actually typing, so a remembered search
    // restored on arrival reaches the query at once rather than 300ms late.
    useEffect(() => {
        if (!typing) {
            setDebouncedSearch(search.trim());
            return;
        }
        const timer = setTimeout(() => setDebouncedSearch(search.trim()), 300);
        return () => clearTimeout(timer);
    }, [search, typing]);

    useEffect(() => {
        fetchMe()
            .then((me: unknown) => {
                const payload = me as {
                    id?: string;
                    tenants?: { id: string; role?: string | null; record_scope?: string | null }[];
                };
                setUserId(payload?.id ?? null);
                setOwnRecordsOnly(
                    readsOwnRecordsOnly(tenantFromMe(payload, getWorkspaceItem('tenant_id'))),
                );
            })
            .catch(() => setUserId(null))
            .finally(() => setScopeReady(true));
        api.getProjects({ limit: 100 })
            .then((res) => setProjects((res?.items ?? []) as { id: string; code: string; name: string }[]))
            .catch(() => setProjects([]));
        api.getProjectTaskAssignees()
            .then((rows: unknown) => setHolders(Array.isArray(rows) ? (rows as AssigneeOption[]) : []))
            .catch(() => setHolders([]));
        // For the composer's `#label` tokens. A tenant with no labels simply has
        // no `#` grammar; nothing else depends on this.
        api.getProjectLabels()
            .then((rows: unknown) => setAllLabels(Array.isArray(rows) ? (rows as ProjectLabel[]) : []))
            .catch(() => setAllLabels([]));
        api.getSprints()
            .then((rows: unknown) => setSprints(Array.isArray(rows) ? (rows as { id: string; name: string }[]) : []))
            .catch(() => setSprints([]));
        api.getProjectStories()
            .then((rows: unknown) =>
                setStoryOptions(
                    Array.isArray(rows)
                        ? (rows as { id: string; code: string; title: string; project?: { id: string } | null; project_id?: string }[])
                        : [],
                ),
            )
            .catch(() => setStoryOptions([]));
        api.getProjectEpics()
            .then((rows: unknown) => setEpicOptions(Array.isArray(rows) ? (rows as { id: string; code: string; title: string }[]) : []))
            .catch(() => setEpicOptions([]));
        api.getProjectTaskStatuses(false, true)
            .then((rows: unknown) => {
                const list = Array.isArray(rows) ? (rows as { name?: string; category?: string }[]) : [];
                const seen = new Set<string>();
                const unique: { name: string; category: string }[] = [];
                for (const row of list) {
                    const name = row.name?.trim();
                    if (!name || seen.has(name)) continue;
                    seen.add(name);
                    unique.push({ name, category: row.category ?? 'TODO' });
                }
                setNamedStatuses(unique);
            })
            .catch(() => setNamedStatuses([]));
    }, []);

    /**
     * What the chosen assignee means for a member who reads only their own
     * records: nothing. The server already limits them to the rows they hold,
     * and the page's own `me` default would narrow that *further* — dropping the
     * tasks they raised that nobody has picked up yet.
     *
     * Read through rather than written back, so their remembered choice survives
     * their scope being widened later, and so the list is fetched once rather
     * than once per correction.
     */
    // A member who reads only their own records has nothing to pick: the server
    // already limits them, and "me" would drop tasks they raised that nobody holds.
    const queryFilters: TaskFilterState = ownRecordsOnly ? { ...filters, assignees: [] } : { ...filters, search: debouncedSearch };
    const meUnresolved = !ownRecordsOnly && filters.assignees.includes('me') && userId === null;

    // Holding the fetch until the user id resolves keeps the default filter from
    // briefly showing everyone's tasks and then narrowing; holding it until the
    // remembered filters land keeps a return visit from fetching the default
    // slice and then the remembered one. `scopeReady` is the same argument for
    // the record scope: fetching before it lands would send a filter the member
    // does not in fact have.
    const ready = filtersReady && scopeReady && !meUnresolved;

    const { items, loading, serverPagination, reload, response } = useServerList<TaskRow>({
        tableId: 'project-tasks',
        enabled: ready,
        initialSort: { id: 'due_date', desc: false },
        deps: [JSON.stringify(taskListParams(queryFilters, userId))],
        columnFilters: true,
        fetch: (params) =>
            api.getProjectTasks({
                ...params,
                ...taskListParams(queryFilters, userId),
            }),
    });
    const counts = response?.counts;

    const filtered = Boolean(debouncedSearch) || JSON.stringify(queryFilters) !== JSON.stringify({ ...EMPTY_TASK_FILTERS, search: '', assignees: ownRecordsOnly ? [] : ['me'] });

    const typeSearch = useCallback((next: string) => {
        setTyping(true);
        setFilter('search', next);
    }, [setFilter]);

    // DataTable owns the selection; bumping this is how a caller clears it.
    const clearSelection = useCallback(() => setSelectionEpoch((epoch) => epoch + 1), []);

    // Whatever project the list is filtered to is almost always the one a new
    // task belongs to; a single-project workspace never has to choose.
    const presetProject = projectIds.length === 1 ? projectIds[0] : (projects.length === 1 ? projects[0].id : '');

    const openCreate = () => {
        setCreating({
            projectId: quickProject || presetProject,
            // The holder the task would get anyway, shown rather than implied —
            // the field is there to be changed, not to be a surprise.
            assignee: composerAssigneeKey(assignees, userId),
        });
    };

    /** One line from the composer: parsed tokens, then the same defaults. */
    const quickCreate = async (parsed: {
        title: string;
        assigneeId?: string;
        assigneeEmployeeId?: string;
        labelIds?: string[];
        priority?: string;
        estimateHours?: number;
        dueDate?: string;
    }) => {
        const holder =
            parsed.assigneeId || parsed.assigneeEmployeeId
                ? { assigneeId: parsed.assigneeId, assigneeEmployeeId: parsed.assigneeEmployeeId }
                : (() => {
                    const key = composerAssigneeKey(assignees, userId);
                    if (!key) return {};
                    return key.startsWith('employee:')
                        ? { assigneeEmployeeId: key.slice('employee:'.length) }
                        : { assigneeId: key.slice('user:'.length) };
                })();
        try {
            await api.createProjectTask({
                projectId: quickProject || presetProject,
                title: parsed.title.trim(),
                ...holder,
                ...(parsed.labelIds ? { labelIds: parsed.labelIds } : {}),
                ...(parsed.priority ? { priority: parsed.priority } : {}),
                ...(parsed.estimateHours != null ? { estimateHours: parsed.estimateHours } : {}),
                ...(parsed.dueDate ? { dueDate: parsed.dueDate } : {}),
            });
            toast.success(m.task.created);
            await reload();
        } catch (error) {
            toast.error(error instanceof Error ? error.message : m.task.createFailed);
        }
    };

    /**
     * The New Task dialog's save. The dialog validates, reports, and closes —
     * or clears itself for the next task of a run.
     */
    const createTask = async (values: TaskEntryValues) => {
        await api.createProjectTask({
            projectId: values.projectId,
            title: values.title.trim(),
            description: values.description.trim() || undefined,
            priority: values.priority,
            statusId: values.statusId || undefined,
            userStoryId: values.userStoryId || undefined,
            sprintId: values.sprintId || undefined,
            labelIds: values.labelIds.length ? values.labelIds : undefined,
            startDate: values.startDate || undefined,
            dueDate: values.dueDate || undefined,
            estimateHours: values.estimateHours ? Number(values.estimateHours) : undefined,
            remainingHours: values.remainingHours ? Number(values.remainingHours) : undefined,
            // An explicit choice wins; an untouched field falls back to the
            // same default the composer uses.
            ...(values.assignee
                ? assigneeColumns(values.assignee)
                : (() => {
                    const key = composerAssigneeKey(assignees, userId);
                    return key ? assigneeColumns(key) : { assigneeId: '', assigneeEmployeeId: '' };
                })()),
        });
        // The task now lands inside the current filter, so the list showing
        // it is the confirmation — no second dialog, which is what the
        // forced-open detail panel used to be standing in for.
        void reload();
    };

    /** An inline row edit. Saves, then refreshes just the list behind it. */
    const patchRow = async (taskId: string, data: Record<string, unknown>) => {
        try {
            await api.updateProjectTask(taskId, data);
            await reload();
        } catch (error) {
            toast.error(error instanceof Error ? error.message : m.task.saveFailed);
        }
    };

    const confirmDelete = async () => {
        if (!pendingDelete) return;
        setBusy(true);
        try {
            await api.deleteProjectTask(pendingDelete.id);
            toast.success(m.task.deleted);
            setPendingDelete(null);
            await reload();
        } catch (error) {
            toast.error(error instanceof Error ? error.message : m.task.deleteFailed);
        } finally {
            setBusy(false);
        }
    };

    const confirmBulkDelete = async () => {
        const rows = pendingBulkDelete;
        if (!rows?.length) return;
        setBusy(true);
        try {
            // One request for the whole selection. The obvious version — a
            // `deleteProjectTask` per row — spent the caller's entire rate-limit
            // budget (20 requests a minute per address, and not raised in
            // production), so past the twentieth row every delete came back 429
            // and the page reported a half-finished job as a failure.
            const { deleted, skipped } = await api.bulkDeleteProjectTasks(
                rows.map((row) => row.id),
            );
            if (deleted > 0) toast.success(fmt(m.tasks.deletedCount, { count: deleted }));
            // Rows somebody else deleted first, or in a project this viewer
            // cannot manage: the server skips them rather than failing the batch.
            if (skipped > 0) toast.error(fmt(m.tasks.deleteFailedCount, { count: skipped }));
            setPendingBulkDelete(null);
            clearSelection();
            await reload();
        } catch (error) {
            toast.error(error instanceof Error ? error.message : m.task.deleteFailed);
        } finally {
            setBusy(false);
        }
    };

    /**
     * The bulk edit dialog's change set, in one request for the rate-limit
     * reason the bulk delete gives. The server runs each task through the same
     * update a single edit does and skips, rather than fails on, one that
     * refuses — a status name its project has no column for, say.
     */
    const confirmBulkEdit = async (changes: BulkTaskChanges) => {
        const rows = bulkEditing;
        if (!rows?.length) return;
        setBusy(true);
        try {
            const { updated, skipped } = await api.bulkUpdateProjectTasks({
                ids: rows.map((row) => row.id),
                ...changes,
            });
            if (updated > 0) toast.success(fmt(m.tasks.updatedCount, { count: updated }));
            if (skipped.length > 0) {
                toast.error(fmt(m.tasks.updateFailedCount, { count: skipped.length, reason: skipped[0].reason }));
            }
            setBulkEditing(null);
            clearSelection();
            await reload();
        } catch (error) {
            toast.error(error instanceof Error ? error.message : m.task.saveFailed);
        } finally {
            setBusy(false);
        }
    };

    /** The projects the rows being edited come from, whose teams and columns the dialog offers. */
    const bulkProjectIds = useMemo(
        () => [
            ...new Set(
                (bulkEditing ?? [])
                    .map((row) => row.project?.id)
                    .filter((id): id is string => Boolean(id)),
            ),
        ],
        [bulkEditing],
    );

    const pageHours = useMemo(
        () => ({
            estimate: items.reduce((sum, row) => sum + num(row.estimate_hours), 0),
            remaining: items.reduce((sum, row) => sum + num(row.remaining_hours), 0),
            logged: items.reduce((sum, row) => sum + num(row.logged_hours), 0),
        }),
        [items],
    );
    const hoursFooter = (value: number) => `${value}h`;

    const columns = useMemo(
        () => [
            {
                id: 'key',
                header: m.fields.id,
                accessorFn: (row: TaskRow) => taskKeyOf(row.reference, row.project),
                size: 120,
                cell: ({ row }: { row: { original: TaskRow } }) => {
                    const key = taskKeyOf(row.original.reference, row.original.project);
                    return (
                        <button
                            type="button"
                            onClick={() => setOpenTaskId(row.original.id)}
                            className="text-start font-medium text-blue-600 hover:underline"
                        >
                            {key || '—'}
                        </button>
                    );
                },
            },
            {
                id: 'title',
                header: m.task.title,
                accessorKey: 'title',
                cell: ({ row }: { row: { original: TaskRow } }) => (
                    <button
                        type="button"
                        onClick={() => setOpenTaskId(row.original.id)}
                        className="text-start font-medium text-blue-600 hover:underline"
                    >
                        {row.original.title}
                    </button>
                ),
            },
            {
                id: 'story',
                header: m.stories.field,
                accessorFn: (row: TaskRow) => row.userStory?.title ?? '',
                meta: { hideOnMobile: true },
                cell: ({ row }: { row: { original: TaskRow } }) =>
                    row.original.userStory?.title ?? '—',
            },
            {
                id: 'project',
                header: m.fields.project,
                accessorFn: (row: TaskRow) => row.project?.code ?? '',
                cell: ({ row }: { row: { original: TaskRow } }) =>
                    row.original.project ? (
                        <Link
                            href={routes.projects.detail(row.original.project.id)}
                            className="text-blue-600 hover:underline"
                        >
                            {row.original.project.code}
                        </Link>
                    ) : (
                        '—'
                    ),
            },
            {
                id: 'status',
                header: m.fields.status,
                accessorFn: (row: TaskRow) => row.status?.name ?? '',
                // Editable in place: "mark it done" and "move it along" are the
                // two commonest edits in the module, and neither is worth the
                // ten requests of opening the card.
                cell: ({ row }: { row: { original: TaskRow } }) => {
                    const task = row.original;
                    const project = task.project?.id ?? '';
                    if (!task.status || !project) return '—';
                    return (
                        <TaskRowSelect
                            testId="row-status"
                            label={m.fields.status}
                            value={task.status.id}
                            current={task.status.name}
                            options={statusOptions(projectMeta.peek(project))}
                            onOpen={() => void projectMeta.load(project)}
                            onChange={(statusId) => patchRow(task.id, { statusId })}
                            disabled={busy}
                            tone={CATEGORY_TONE[task.status.category] === 'success'
                                ? 'text-emerald-700'
                                : undefined}
                        />
                    );
                },
            },
            {
                id: 'assignee',
                header: m.fields.assignee,
                accessorFn: (row: TaskRow) => assigneeLabel(row),
                meta: { hideOnMobile: true },
                cell: ({ row }: { row: { original: TaskRow } }) => {
                    const task = row.original;
                    const project = task.project?.id ?? '';
                    if (!project) return assigneeLabel(task);
                    return (
                        <TaskRowSelect
                            testId="row-assignee"
                            label={m.fields.assignee}
                            value={assigneeKeyOf(task)}
                            current={assigneeLabel(task)}
                            options={assigneeOptions(projectMeta.peek(project), m.task.unassigned)}
                            note={assigneeNoteFor(projectMeta.peek(project), m.task)}
                            onOpen={() => void projectMeta.load(project)}
                            onChange={(key) => patchRow(task.id, assigneeColumns(key))}
                            disabled={busy}
                        />
                    );
                },
            },
            {
                id: 'sprint',
                header: m.fields.sprint,
                accessorFn: (row: TaskRow) => row.sprint?.name ?? '',
                meta: { hideOnMobile: true },
                cell: ({ row }: { row: { original: TaskRow } }) => row.original.sprint?.name ?? m.sprint.backlog,
            },
            {
                id: 'priority',
                header: m.fields.priority,
                accessorKey: 'priority',
                meta: { hideOnMobile: true },
                cell: ({ row }: { row: { original: TaskRow } }) =>
                    m.priority[row.original.priority as keyof typeof m.priority] ?? row.original.priority,
            },
            {
                id: 'labels',
                header: m.labels.title,
                enableSorting: false,
                meta: { hideOnMobile: true },
                cell: ({ row }: { row: { original: TaskRow } }) => {
                    const labels = labelsOf(row.original);
                    if (labels.length === 0) return '—';
                    return (
                        <span className="flex flex-wrap gap-1">
                            {labels.map((label) => (
                                <span
                                    key={label.id}
                                    className={`rounded px-1.5 py-0.5 font-medium ${labelClass(label.color)}`}
                                >
                                    {label.name}
                                </span>
                            ))}
                        </span>
                    );
                },
            },
            {
                id: 'estimate',
                header: m.overview.estimated,
                accessorKey: 'estimate_hours',
                meta: { hideOnMobile: true, align: 'end' },
                footer: () => hoursFooter(pageHours.estimate),
                cell: ({ row }: { row: { original: TaskRow } }) => (
                    <span className="tabular-nums">{num(row.original.estimate_hours)}h</span>
                ),
            },
            {
                id: 'remaining',
                header: m.overview.remaining,
                accessorKey: 'remaining_hours',
                // The figure plus the 56px trend. The 150px default clips a
                // long hour value once the sparkline is beside it.
                size: 180,
                minSize: 180,
                meta: { hideOnMobile: true, align: 'end' },
                footer: () => hoursFooter(pageHours.remaining),
                // The figure, and where it has been. A column of bare numbers
                // cannot tell a task converging from one stuck at 12h for a
                // fortnight, which is the whole question somebody scanning this
                // list is asking.
                cell: ({ row }: { row: { original: TaskRow } }) => {
                    const trend = row.original.remaining_trend;
                    return (
                        <span className="flex items-center justify-end gap-2 whitespace-nowrap">
                            <span className="shrink-0 whitespace-nowrap tabular-nums">{num(row.original.remaining_hours)}h</span>
                            {trend && trend.length > 1 && (
                                <span className="w-14 shrink-0" data-testid="remaining-trend">
                                    <Sparkline
                                        points={trend}
                                        // Down is the good direction here, which
                                        // is the opposite of a sales tile.
                                        positive={trend[trend.length - 1] <= trend[0]}
                                    />
                                </span>
                            )}
                        </span>
                    );
                },
            },
            {
                id: 'logged',
                header: m.overview.logged,
                accessorFn: (row: TaskRow) => num(row.logged_hours),
                enableSorting: false,
                meta: { hideOnMobile: true, align: 'end' },
                footer: () => hoursFooter(pageHours.logged),
                cell: ({ row }: { row: { original: TaskRow } }) => (
                    <span className="tabular-nums">{num(row.original.logged_hours)}h</span>
                ),
            },
            {
                id: 'start_date',
                header: m.dates.start,
                accessorKey: 'start_date',
                enableColumnFilter: false,
                meta: { hideOnMobile: true },
                cell: ({ row }: { row: { original: TaskRow } }) =>
                    formatDate(row.original.start_date),
            },
            {
                id: 'due_date',
                header: m.fields.dueDate,
                accessorKey: 'due_date',
                enableColumnFilter: false,
                meta: { hideOnMobile: true },
                cell: ({ row }: { row: { original: TaskRow } }) =>
                    formatDate(row.original.due_date),
            },
            createdAtColumn(columnHelper, { header: t.common.createdAt, enableColumnFilter: false }),
            {
                id: 'milestone',
                header: m.task.milestone,
                accessorFn: (row: TaskRow) => row.milestone?.name ?? '',
                meta: { hideOnMobile: true },
                cell: ({ row }: { row: { original: TaskRow } }) =>
                    row.original.milestone?.name ?? '—',
            },
            {
                id: 'actions',
                header: m.fields.actions,
                enableSorting: false,
                enableColumnFilter: false,
                enableResizing: false,
                size: 130,
                cell: ({ row }: { row: { original: TaskRow } }) => (
                    <RowActions>
                        <RowActionButton icon={<Pencil />} label={t.common.edit} onClick={() => setOpenTaskId(row.original.id)} />
                        <RowActionButton
                            icon={<Link2 />}
                            label={m.task.copyLink}
                            onClick={() =>
                                void copyTaskLink(
                                    { id: row.original.id, key: taskKeyOf(row.original.reference, row.original.project) },
                                    m.task,
                                )
                            }
                        />
                        <RowActionButton
                            icon={<Trash2 />}
                            label={t.common.delete}
                            intent="danger"
                            onClick={() => setPendingDelete(row.original)}
                        />
                    </RowActions>
                ),
            },
        ],
        // `patchRow` closes over `reload`, which useServerList recreates every
        // render; listing it would rebuild every column on every keystroke in
        // the search box.
        // eslint-disable-next-line react-hooks/exhaustive-deps
        [m, t.common.createdAt, t.common.delete, t.common.edit, busy, projectMeta, pageHours],
    );

    /**
     * Page-owned: each goes to the server with the page query. Clearing the
     * assignee (Clear all, or the chip's ✕) widens to the whole workspace
     * rather than back to the signed-in user, the page's own default.
     */
    const listFilters = useMemo<ListFilter[]>(() => {
        const count = (group: string, key: string) => counts?.[group]?.[key];
        const dueRange = filters.dueFrom || filters.dueTo
            ? { ...(filters.dueFrom ? { from: filters.dueFrom } : {}), ...(filters.dueTo ? { to: filters.dueTo } : {}) }
            : null;
        const updatedRange = filters.updatedFrom || filters.updatedTo
            ? { ...(filters.updatedFrom ? { from: filters.updatedFrom } : {}), ...(filters.updatedTo ? { to: filters.updatedTo } : {}) }
            : null;
        const createdRange = filters.createdFrom || filters.createdTo
            ? { ...(filters.createdFrom ? { from: filters.createdFrom } : {}), ...(filters.createdTo ? { to: filters.createdTo } : {}) }
            : null;
        return [
            ...(ownRecordsOnly ? [] : [{
                id: 'assignee',
                type: 'multi-select' as const,
                label: m.fields.assignee,
                value: filters.assignees,
                onChange: (next: string[]) => setFilter('assignees', next),
                options: [
                    { value: 'me', label: copy.me, count: userId ? count('assignee', `user:${userId}`) : undefined },
                    { value: 'unassigned', label: copy.unassigned, count: count('assignee', 'unassigned') },
                    ...holders.map((person) => ({
                        value: person.key,
                        label: person.noLogin ? `${person.name} (${m.team.noLogin})` : person.name,
                        count: count('assignee', person.key),
                    })),
                ],
            }]),
            {
                id: 'status',
                type: 'multi-select',
                label: m.fields.status,
                value: filters.statusNames,
                onChange: (statusNames) => setFilter('statusNames', statusNames),
                options: (namedStatuses.length
                    ? namedStatuses
                    : (['TODO', 'IN_PROGRESS', 'DONE'] as const).map((key) => ({
                        name: m.statusCategory[key],
                        category: key,
                    }))
                ).map((status) => ({
                    value: status.name,
                    label: status.name,
                    count: count('status', status.name) ?? count('status', status.category),
                })),
            },
            {
                id: 'hideDone',
                type: 'toggle',
                label: copy.hideDone,
                pressed: filters.hideDone,
                onChange: (hideDone) => setFilter('hideDone', hideDone),
            },
            {
                id: 'priority',
                type: 'multi-select',
                label: m.fields.priority,
                value: filters.priorities,
                onChange: (priorities) => setFilter('priorities', priorities),
                options: (['LOW', 'MEDIUM', 'HIGH', 'URGENT'] as const).map((key) => ({
                    value: key,
                    label: m.priority[key],
                    count: count('priority', key),
                })),
            },
            {
                id: 'due',
                type: 'multi-select',
                label: copy.due,
                value: filters.due,
                onChange: (due) => setFilter('due', due.filter((value): value is TaskFilterState['due'][number] => value === 'overdue' || value === 'today' || value === 'week')),
                options: [
                    { value: 'overdue', label: copy.overdue, count: count('due', 'overdue') },
                    { value: 'today', label: copy.today, count: count('due', 'today') },
                    { value: 'week', label: copy.thisWeek, count: count('due', 'week') },
                ],
            },
            {
                id: 'project',
                type: 'multi-select',
                label: m.fields.project,
                value: filters.projectIds,
                onChange: (next) => setFilter('projectIds', next),
                options: projects.map((project) => ({
                    value: project.id,
                    label: `${project.code} · ${project.name}`,
                    count: count('project', project.id),
                })),
            },
            {
                id: 'sprint',
                type: 'multi-select',
                label: m.board.filters.sprint,
                more: true,
                value: filters.sprintIds,
                onChange: (sprintIds) => setFilter('sprintIds', sprintIds),
                options: [
                    { value: 'none', label: m.board.filters.noSprint, count: count('sprint', 'none') },
                    ...sprints.map((sprint) => ({ value: sprint.id, label: sprint.name, count: count('sprint', sprint.id) })),
                ],
            },
            {
                id: 'epic',
                type: 'multi-select',
                label: m.epics.field,
                more: true,
                value: filters.epicIds,
                onChange: (epicIds) => setFilter('epicIds', epicIds),
                options: [
                    { value: 'none', label: m.epics.none, count: count('epic', 'none') },
                    ...epicOptions.map((epic) => ({ value: epic.id, label: `${epic.code} · ${epic.title}`, count: count('epic', epic.id) })),
                ],
            },
            {
                id: 'story',
                type: 'multi-select',
                label: m.stories.field,
                more: true,
                value: filters.storyIds,
                onChange: (storyIds) => setFilter('storyIds', storyIds),
                options: [
                    { value: 'none', label: m.stories.none, count: count('story', 'none') },
                    ...storyOptions.map((story) => ({ value: story.id, label: `${story.code} · ${story.title}`, count: count('story', story.id) })),
                ],
            },
            {
                id: 'labels',
                type: 'multi-select',
                label: copy.labels,
                more: true,
                value: filters.labelIds,
                onChange: (labelIds) => setFilter('labelIds', labelIds),
                options: allLabels.map((label) => ({ value: label.id, label: label.name, count: count('label', label.id) })),
            },
            {
                id: 'dueBetween',
                type: 'date-range',
                label: copy.dueBetween,
                more: true,
                value: dueRange,
                presets: [],
                onChange: (next) => {
                    setFilter('dueFrom', next?.from ?? '');
                    setFilter('dueTo', next?.to ?? '');
                },
            },
            {
                id: 'time',
                type: 'multi-select',
                label: copy.time,
                more: true,
                value: filters.time,
                onChange: (time) => setFilter('time', time),
                options: [
                    { value: 'over', label: copy.overEstimate, count: count('time', 'over') },
                    { value: 'none', label: copy.noHours, count: count('time', 'none') },
                    { value: 'no-estimate', label: copy.noEstimate, count: count('time', 'no-estimate') },
                ],
            },
            {
                id: 'hours',
                type: 'number',
                label: copy.loggedHours,
                more: true,
                value: filters.hours,
                onChange: (hours: NumberCondition | null) => setFilter('hours', hours),
            },
            {
                id: 'updated',
                type: 'multi-select',
                label: copy.updated,
                more: true,
                value: filters.updated,
                onChange: (updated) => setFilter('updated', updated.filter((value): value is TaskFilterState['updated'][number] => value === 'd2' || value === 'd3' || value === 'd7')),
                options: [
                    { value: 'd2', label: copy.stale2, count: count('updated', 'd2') },
                    { value: 'd3', label: copy.stale3, count: count('updated', 'd3') },
                    { value: 'd7', label: copy.stale7, count: count('updated', 'd7') },
                ],
            },
            {
                id: 'updatedBetween',
                type: 'date-range',
                label: copy.updatedBetween,
                more: true,
                value: updatedRange,
                presets: [],
                onChange: (next) => {
                    setFilter('updatedFrom', next?.from ?? '');
                    setFilter('updatedTo', next?.to ?? '');
                },
            },
            {
                id: 'created',
                type: 'date-range',
                label: work.createdBetween,
                more: true,
                value: createdRange,
                presets: [],
                onChange: (next) => {
                    setFilter('createdFrom', next?.from ?? '');
                    setFilter('createdTo', next?.to ?? '');
                },
            },
        ];
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [m, copy, work, filters, ownRecordsOnly, holders, projects, sprints, storyOptions, epicOptions, allLabels, namedStatuses, counts, userId, setFilter]);

    const stats = useMemo(() => {
        const n = (value: number) => value.toLocaleString(locale);
        const itemsStat: ListStat[] = [
            {
                id: 'count',
                icon: <ListTodo aria-hidden />,
                label: listUi.stats.tasks,
                value: n(serverPagination.total),
            },
            {
                id: 'todo',
                icon: <CircleDashed aria-hidden />,
                label: listUi.stats.todo,
                value: n(items.filter((task) => task.status?.category === 'TODO').length),
            },
            {
                id: 'inProgress',
                icon: <ListTodo aria-hidden />,
                label: listUi.stats.inProgress,
                value: n(items.filter((task) => task.status?.category === 'IN_PROGRESS').length),
            },
            {
                id: 'done',
                icon: <CheckCircle2 aria-hidden />,
                label: listUi.stats.done,
                value: n(items.filter((task) => task.status?.category === 'DONE').length),
            },
        ];
        return { items: itemsStat, loading: loading || !ready, label: listUi.statsLabel };
    }, [items, loading, ready, locale, listUi, serverPagination.total]);

    const bulkActions: BulkAction<TaskRow>[] = useMemo(
        () => [
            {
                label: t.common.edit,
                icon: <Pencil className="h-4 w-4" />,
                onClick: (rows) => setBulkEditing(rows),
            },
            {
                label: t.common.delete,
                tone: 'danger',
                icon: <Trash2 className="h-4 w-4" />,
                onClick: (rows) => setPendingBulkDelete(rows),
            },
        ],
        [t.common.edit, t.common.delete],
    );

    return (
        <PageShell>
            <PageHeader
                title={m.tasks.title}
                subtitle={m.tasks.subtitle}
                breadcrumbs={modulePageBreadcrumbs(
                    t.dashboardHome.breadcrumbHome,
                    t.sidebar.modules.projects,
                    m.tasks.title,
                    'projects',
                )}
                actions={
                    <>
                        <Button
                            variant="secondary"
                            className="min-h-touch"
                            aria-label={t.common.refresh}
                            title={t.common.refresh}
                            onClick={() => void reload()}
                        >
                            <RefreshCw className="h-4 w-4" />
                        </Button>
                        <Button
                            variant="secondary"
                            className="min-h-touch"
                            onClick={() => setImportOpen(true)}
                        >
                            <Upload className="h-4 w-4" />
                            {t.common.import}
                        </Button>
                        <Button className="min-h-touch" onClick={openCreate}>
                            <Plus className="h-4 w-4" />
                            {m.task.newTask}
                        </Button>
                    </>
                }
            />

            <TaskQuickAdd
                projects={projects}
                projectId={quickProject || presetProject}
                onProjectChange={setQuickProject}
                vocabulary={{
                    labels: allLabels,
                    assignees: holders
                        .filter((option) => option.key.includes(':'))
                        .map((option) => ({ key: option.key, name: option.name })),
                    locale: localeInfo.dateLocale,
                    today: m.quickAdd.today,
                    tomorrow: m.quickAdd.tomorrow,
                }}
                labels={{
                    placeholder: m.quickAdd.placeholder,
                    suggestions: m.quickAdd.suggestions,
                    hint: m.quickAdd.hint,
                    project: m.fields.project,
                    selectProject: m.task.selectProject,
                    add: m.quickAdd.add,
                    more: m.quickAdd.more,
                    noProjects: m.task.noProjects,
                }}
                busy={busy}
                onCreate={quickCreate}
                onOpenFull={openCreate}
            />

            <DataTable
                title={m.tasks.title}
                tableId="project-tasks"
                columns={columns as never}
                data={items}
                isLoading={loading || !ready}
                serverPagination={serverPagination}
                // The table's box searches the server; a remembered term shows in it.
                searchPlaceholder={m.tasks.searchPlaceholder}
                onSearchChange={typeSearch}
                searchValue={search}
                filters={listFilters}
                filterLayout="row"
                scrollFilterRow
                stats={stats}
                enableColumnFilters={false}
                viewOptions
                enableRowSelection
                getRowId={(row) => row.id}
                clearSelectionSignal={selectionEpoch}
                bulkActions={bulkActions}
                bulkActionsDisabled={busy}
                emptyMessage={filtered ? m.tasks.empty : m.task.noTasks}
                emptyIcon={<ListTodo className="h-16 w-16 text-gray-200" />}
                footerLabel={t.common.total}
            />

            <ImportDialog
                open={importOpen}
                onClose={() => setImportOpen(false)}
                entityLabel={m.tasks.title}
                fields={IMPORT_FIELDS}
                importFn={(rows, mode) => api.importProjectTasks(rows, mode)}
                onSuccess={() => void reload()}
            />

            {creating && (
                <TaskEntryModal
                    projects={projects}
                    initial={creating}
                    projectMeta={projectMeta}
                    catalog={{ stories: storyOptions, sprints, labels: allLabels }}
                    assigneeName={(key) => holders.find((a) => a.key === key)?.name}
                    onSubmit={createTask}
                    onClose={() => setCreating(null)}
                />
            )}

            {bulkEditing && bulkEditing.length > 0 && (
                <BulkEditCardsModal
                    noun="task"
                    count={bulkEditing.length}
                    projectIds={bulkProjectIds}
                    projects={projects}
                    labels={allLabels}
                    assignees={holders
                        .filter((option) => option.key.includes(':'))
                        .map((option) => ({ key: option.key, label: option.name }))}
                    projectMeta={projectMeta}
                    busy={busy}
                    onSubmit={(changes) => void confirmBulkEdit(changes)}
                    onClose={() => setBulkEditing(null)}
                />
            )}

            <ConfirmDialog
                open={pendingDelete !== null}
                title={m.task.deleteTask}
                prompt={fmt(m.task.deletePrompt, { title: pendingDelete?.title ?? '' })}
                confirmLabel={t.common.delete}
                cancelLabel={t.common.cancel}
                loading={busy}
                danger
                onConfirm={confirmDelete}
                onCancel={() => setPendingDelete(null)}
            />

            <ConfirmDialog
                open={pendingBulkDelete !== null}
                title={m.task.deleteTask}
                prompt={fmt(m.tasks.bulkDeletePrompt, { count: pendingBulkDelete?.length ?? 0 })}
                confirmLabel={t.common.delete}
                cancelLabel={t.common.cancel}
                loading={busy}
                danger
                onConfirm={confirmBulkDelete}
                onCancel={() => setPendingBulkDelete(null)}
            />

            {openTaskId && (
                <TaskDetailPanel
                    taskId={openTaskId}
                    onClose={() => setOpenTaskId(null)}
                    onChanged={reload}
                />
            )}
        </PageShell>
    );
}

export default function TasksPageWrapper() {
    // useSearchParams needs a Suspense boundary to keep the route statically
    // renderable under the app router.
    return (
        <Suspense fallback={null}>
            <TasksPage />
        </Suspense>
    );
}
