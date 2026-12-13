'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import ModalShell, { ModalHeader, ModalFooter } from '@/components/ModalShell';
import FilterBar, { type ResolvedListFilter } from '@/components/data-table/FilterBar';
import { Button, Checkbox, Field, Input, StatusBadge, type StatusBadgeTone } from '@/components/ui';
import { api } from '@/lib/api';
import { formatCalendarDate } from '@/lib/format';
import { toast } from '@/lib/toast';
import { useI18n } from '@/lib/i18n';
import {
    PRIORITIES,
    STATUS_CATEGORIES,
    labelClass,
    labelsOf,
    projectLabelOf,
    type BoardProject,
    type BoardSprint,
    type BoardTask,
    type ProjectLabel,
} from './board-tasks';
import { assigneeLabelOf } from './task-assignee';
import {
    EMPTY_TASK_FILTERS,
    taskListParams,
    type TaskFilterState,
} from './work-list-filters';

interface PickerProject {
    id: string;
    code: string;
    name: string;
}

interface PickerAssignee {
    key: string;
    name?: string;
    label?: string;
}

interface PickerStory {
    id: string;
    code: string;
    title: string;
}

type PickerTask = Pick<
    BoardTask,
    'id' | 'title' | 'priority' | 'due_date' | 'project' | 'status' | 'assignee' | 'assigneeEmployee' | 'sprint' | 'labels'
>;

interface AddBoardTasksModalProps {
    boardId: string;
    /**
     * Task ids already on the board. They are filtered out of the list: the
     * picker offers what can be added, and a row that cannot be picked is only
     * something to scroll past. The board itself is what shows what is on it.
     */
    onBoardTaskIds?: string[];
    /**
     * Opens the picker on this project rather than on the whole workspace. The
     * board page passes its own project when every card comes from one.
     */
    defaultProjectId?: string;
    onClose: () => void;
    onAdded: () => void;
}

/**
 * How many tasks one page of the picker holds.
 *
 * 200 is the ceiling `ProjectTasksService.list` clamps `limit` to, so asking for
 * more is silently reduced rather than honoured. At this size most boards are
 * filled from a single page and the paging controls never appear at all.
 */
const PAGE_SIZE = 200;

function rowsOf<T>(res: unknown): T[] {
    if (Array.isArray(res)) return res as T[];
    if (res && typeof res === 'object' && Array.isArray((res as { items?: unknown }).items)) {
        return (res as { items: T[] }).items;
    }
    return [];
}

/** The Tasks list's query builder, without the counts this picker never draws. */
function pickerParams(
    filters: TaskFilterState,
    search: string,
    userId: string | null,
): Record<string, string | undefined> {
    const { counts: _counts, ...params } = taskListParams({ ...filters, search }, userId);
    return params;
}

function statusTone(category: string | undefined): StatusBadgeTone {
    if (category === 'DONE') return 'success';
    if (category === 'IN_PROGRESS') return 'info';
    return 'neutral';
}

/** Cross-project task picker used to add existing tasks to a board. */
export default function AddBoardTasksModal({
    boardId,
    onBoardTaskIds,
    defaultProjectId = '',
    onClose,
    onAdded,
}: AddBoardTasksModalProps) {
    const { t, fmt, locale } = useI18n();
    const m = t.projects.boards;
    const f = t.projects.board.filters;

    const [filters, setFilters] = useState<TaskFilterState>(() => ({
        ...EMPTY_TASK_FILTERS,
        // Anyone, not the Tasks page's "me" — this picker is for filling a board,
        // and defaulting to the viewer's own tasks would hide most of the offer.
        assignees: [],
        hideDone: true,
        projectIds: defaultProjectId ? [defaultProjectId] : [],
    }));
    const [search, setSearch] = useState('');
    const [debouncedSearch, setDebouncedSearch] = useState('');
    const [userId, setUserId] = useState<string | null>(null);
    const [projects, setProjects] = useState<PickerProject[]>([]);
    const [assignees, setAssignees] = useState<PickerAssignee[]>([]);
    const [sprints, setSprints] = useState<BoardSprint[]>([]);
    const [labels, setLabels] = useState<ProjectLabel[]>([]);
    const [stories, setStories] = useState<PickerStory[]>([]);
    const [tasks, setTasks] = useState<PickerTask[]>([]);
    const [total, setTotal] = useState(0);
    const [page, setPage] = useState(1);
    const [loading, setLoading] = useState(true);
    const [loadingMore, setLoadingMore] = useState(false);
    const [selected, setSelected] = useState<Set<string>>(new Set());
    const [submitting, setSubmitting] = useState(false);

    const onBoard = useMemo(() => new Set(onBoardTaskIds ?? []), [onBoardTaskIds]);
    const storyProjectId = filters.projectIds.length === 1 ? filters.projectIds[0] : '';

    const patchFilters = useCallback((partial: Partial<TaskFilterState>) => {
        setFilters((prev) => {
            const next = { ...prev, ...partial };
            // Stories belong to one project. Leaving a pick behind after the
            // project chip changes would filter against a story that is not there.
            if ('projectIds' in partial) {
                const ids = partial.projectIds ?? [];
                if (ids.length !== 1 || ids[0] !== prev.projectIds[0]) next.storyIds = [];
            }
            return next;
        });
    }, []);

    useEffect(() => {
        api.getProjects({ limit: 100 })
            .then((res) => setProjects(rowsOf<PickerProject>(res)))
            .catch(() => setProjects([]));
        api.getProjectTaskAssignees()
            .then((res) => setAssignees(rowsOf<PickerAssignee>(res)))
            .catch(() => setAssignees([]));
        api.getSprints()
            .then((res) => setSprints(rowsOf<BoardSprint>(res)))
            .catch(() => setSprints([]));
        api.getProjectLabels()
            .then((res) => setLabels(rowsOf<ProjectLabel>(res)))
            .catch(() => setLabels([]));
        api.getMe()
            .then((me: { id?: string } | null) => setUserId(typeof me?.id === 'string' ? me.id : null))
            .catch(() => setUserId(null));
    }, []);

    useEffect(() => {
        setStories([]);
        if (!storyProjectId) return;
        let live = true;
        api.getProjectStories({ projectId: storyProjectId })
            .then((res) => {
                if (live) setStories(rowsOf<PickerStory>(res));
            })
            .catch(() => {
                if (live) setStories([]);
            });
        return () => {
            live = false;
        };
    }, [storyProjectId]);

    // Debounced like the workspace-wide tasks list (projects/tasks/page.tsx) — a
    // fetch per keystroke would hammer the endpoint for no benefit.
    useEffect(() => {
        const timer = setTimeout(() => setDebouncedSearch(search.trim()), 300);
        return () => clearTimeout(timer);
    }, [search]);

    // Only the newest request is allowed to write state: a slow first page that
    // lands after a narrower one would otherwise overwrite it with stale rows.
    const requestId = useRef(0);

    const listQuery = useCallback(
        (nextPage: number) => ({
            ...pickerParams(filters, debouncedSearch, userId),
            page: nextPage,
            limit: PAGE_SIZE,
        }),
        [filters, debouncedSearch, userId],
    );

    const load = useCallback(
        async (nextPage: number, append: boolean) => {
            const seq = ++requestId.current;
            if (append) setLoadingMore(true);
            else setLoading(true);
            try {
                const res = await api.getProjectTasks(listQuery(nextPage));
                if (seq !== requestId.current) return;
                const items = (res?.items ?? []) as PickerTask[];
                setTasks((prev) => (append ? [...prev, ...items] : items));
                // `total` is the server's count for the whole filter, not the
                // page — it is what tells the reader there is more to load.
                setTotal(typeof res?.total === 'number' ? res.total : items.length);
                setPage(nextPage);
            } catch {
                if (seq !== requestId.current) return;
                if (!append) {
                    setTasks([]);
                    setTotal(0);
                }
            } finally {
                if (seq === requestId.current) {
                    setLoading(false);
                    setLoadingMore(false);
                }
            }
        },
        [listQuery],
    );

    // Back to page one whenever the filter changes; `load`'s identity changes
    // with it, so this fires exactly when the results would differ.
    useEffect(() => {
        load(1, false);
    }, [load]);

    const toggle = (taskId: string) => {
        // A Set (not an array) so re-narrowing the filter never silently drops an
        // earlier pick that has scrolled out of the current results.
        setSelected((prev) => {
            const next = new Set(prev);
            if (next.has(taskId)) next.delete(taskId);
            else next.add(taskId);
            return next;
        });
    };

    /**
     * What the picker lists — and, since nothing unpickable is shown any more,
     * also exactly what "select all" acts on.
     */
    const selectable = useMemo(
        () => tasks.filter((task) => !onBoard.has(task.id)),
        [tasks, onBoard],
    );
    const allSelected =
        selectable.length > 0 && selectable.every((task) => selected.has(task.id));
    const someSelected = selectable.some((task) => selected.has(task.id));

    /**
     * The server counts the board's own cards in `total`, because it does not
     * know which of them are already here. Reporting that number raw would
     * overstate what is on offer, so the hidden rows are discounted.
     *
     * Only the ones actually seen can be discounted — a card sitting on a page
     * nobody has loaded is still inside the server's count — so this closes the
     * gap as paging proceeds rather than guessing at it up front.
     */
    const hiddenSoFar = tasks.length - selectable.length;
    const pickableTotal = Math.max(total - hiddenSoFar, selectable.length);

    /**
     * Whether more rows exist, measured against what was *fetched* rather than
     * what is shown: a page made entirely of cards already on the board hides
     * every row it brought back, and comparing visible rows to the total would
     * read that as "nothing more to load" and strand the rest.
     */
    const hasMore = tasks.length < total;

    const toggleAll = () => {
        setSelected((prev) => {
            const next = new Set(prev);
            for (const task of selectable) {
                if (allSelected) next.delete(task.id);
                else next.add(task.id);
            }
            return next;
        });
    };

    /**
     * Fetch every remaining page in one go.
     *
     * A loop rather than one enormous request because the backend clamps a page
     * to 200 however much is asked for. Each round reads the response it just
     * received instead of component state, which the pending re-render has not
     * applied yet; and it stops the moment `requestId` moves, so changing the
     * filter mid-loop abandons it rather than appending rows from the old one.
     */
    const loadAll = useCallback(async () => {
        const seq = requestId.current;
        setLoadingMore(true);
        try {
            let nextPage = page;
            let loaded = tasks.length;
            let expected = total;

            while (loaded < expected) {
                nextPage += 1;
                const res = await api.getProjectTasks(listQuery(nextPage));
                if (seq !== requestId.current) return;

                const items = (res?.items ?? []) as PickerTask[];
                // A page that comes back empty means the count and the rows
                // disagree — stop rather than spin until the count is met.
                if (items.length === 0) break;

                loaded += items.length;
                if (typeof res?.total === 'number') expected = res.total;
                setTasks((prev) => [...prev, ...items]);
                setTotal(expected);
                setPage(nextPage);
            }
        } catch {
            // Whatever arrived stays listed and `Load more` remains, so the
            // reader can retry a page without losing the ones already in.
        } finally {
            if (seq === requestId.current) setLoadingMore(false);
        }
    }, [listQuery, page, tasks.length, total]);

    const submit = async () => {
        if (selected.size === 0) return;
        setSubmitting(true);
        try {
            await api.addBoardTasks(boardId, [...selected]);
            toast.success(m.added);
            onAdded();
            onClose();
        } catch (error) {
            toast.error(error instanceof Error ? error.message : t.common.error);
        } finally {
            setSubmitting(false);
        }
    };

    const listFilters = useMemo<ResolvedListFilter[]>(() => {
        const chips: ResolvedListFilter[] = [
            {
                id: 'project',
                type: 'multi-select',
                label: f.project,
                options: projects.map((project) => ({
                    value: project.id,
                    label: `${project.code} · ${project.name}`,
                })),
                value: filters.projectIds,
                onChange: (projectIds) => patchFilters({ projectIds }),
            },
            {
                id: 'assignee',
                type: 'multi-select',
                label: f.assignee,
                options: [
                    { value: 'me', label: f.me },
                    ...assignees.map((person) => ({
                        value: person.key,
                        label: person.name || person.label || person.key,
                    })),
                    { value: 'unassigned', label: f.unassigned },
                ],
                value: filters.assignees,
                onChange: (next) => patchFilters({ assignees: next }),
            },
            {
                id: 'status',
                type: 'multi-select',
                label: f.status,
                options: STATUS_CATEGORIES.map((category) => ({
                    value: category,
                    label: t.projects.statusCategory[category],
                })),
                value: filters.statusCategories,
                onChange: (statusCategories) => patchFilters({ statusCategories }),
            },
            {
                id: 'sprint',
                type: 'multi-select',
                label: f.sprint,
                options: [
                    { value: 'none', label: f.noSprint },
                    ...sprints.map((sprint) => ({
                        value: sprint.id,
                        label:
                            sprint.status === 'ACTIVE'
                                ? f.sprintActive.replace('{name}', sprint.name)
                                : sprint.name,
                    })),
                ],
                value: filters.sprintIds,
                onChange: (sprintIds) => patchFilters({ sprintIds }),
            },
            {
                id: 'priority',
                type: 'multi-select',
                label: f.priority,
                options: PRIORITIES.map((value) => ({
                    value,
                    label: t.projects.priority[value],
                })),
                value: filters.priorities,
                onChange: (priorities) => patchFilters({ priorities }),
            },
            {
                id: 'labels',
                type: 'multi-select',
                label: f.label,
                options: [
                    { value: 'none', label: f.noLabel },
                    ...labels.map((label) => ({ value: label.id, label: label.name })),
                ],
                value: filters.labelIds,
                onChange: (labelIds) => patchFilters({ labelIds }),
            },
        ];
        if (storyProjectId) {
            chips.push({
                id: 'story',
                type: 'multi-select',
                label: f.story,
                options: [
                    { value: 'none', label: f.noStory },
                    ...stories.map((story) => ({
                        value: story.id,
                        label: `${story.code} · ${story.title}`,
                    })),
                ],
                value: filters.storyIds,
                onChange: (storyIds) => patchFilters({ storyIds }),
            });
        }
        return chips;
    }, [
        assignees,
        f,
        filters.assignees,
        filters.labelIds,
        filters.priorities,
        filters.projectIds,
        filters.sprintIds,
        filters.statusCategories,
        filters.storyIds,
        labels,
        patchFilters,
        projects,
        sprints,
        stories,
        storyProjectId,
        t.projects.priority,
        t.projects.statusCategory,
    ]);

    return (
        <ModalShell size="xl" onBackdropClick={onClose}>
            <ModalHeader title={m.addTasksTitle} onClose={onClose} />
            <div className="space-y-3 p-3 md:p-4">
                <div className="flex flex-col gap-2 sm:flex-row sm:items-end">
                    <Field label={m.searchTasks} htmlFor="board-task-search" className="min-w-0 flex-1">
                        <Input
                            id="board-task-search"
                            value={search}
                            onChange={(event) => setSearch(event.target.value)}
                        />
                    </Field>
                    {/*
                      Hide done sits outside FilterBar on purpose. It is on by
                      default, and a FilterBar toggle that starts pressed would
                      keep "Clear all" lit and steal the selection's Clear all.
                    */}
                    <label className="flex min-h-touch shrink-0 items-center gap-2 sm:pb-0.5">
                        <Checkbox
                            checked={filters.hideDone}
                            onChange={(event) => patchFilters({ hideDone: event.target.checked })}
                        />
                        <span className="whitespace-nowrap text-sm text-gray-700">{f.hideDone}</span>
                    </label>
                </div>

                <FilterBar filters={listFilters} compact={false} layout="wrap" />

                {loading ? (
                    <p className="text-sm text-gray-500">{t.common.loading}</p>
                ) : selectable.length === 0 && !hasMore ? (
                    // Two different empty states. "Nothing matched" and "it is
                    // all here already" look identical in an empty list, and
                    // telling them apart is what stops a reader hunting for a
                    // task the picker deliberately removed.
                    //
                    // Guarded on `!hasMore`: a page made entirely of the board's
                    // own cards is empty but not finished, and settling on an
                    // empty state there would strand the pages behind it.
                    <p className="text-sm text-gray-500">
                        {tasks.length > 0 ? m.allOnBoard : m.noResults}
                    </p>
                ) : (
                    <div className="space-y-2">
                        <div className="flex flex-wrap items-center gap-3 border-b border-gray-200 pb-2">
                            <label className="flex min-h-touch items-center gap-2">
                                <Checkbox
                                    aria-label={t.common.selectAll}
                                    checked={allSelected}
                                    disabled={selectable.length === 0}
                                    ref={(el) => {
                                        if (el) el.indeterminate = someSelected && !allSelected;
                                    }}
                                    onChange={toggleAll}
                                />
                                <span className="text-sm text-gray-700">{t.common.selectAll}</span>
                            </label>
                            <span className="text-xs text-gray-500">
                                {fmt(m.showingCount, {
                                    shown: selectable.length,
                                    total: pickableTotal,
                                })}
                            </span>
                            {selected.size > 0 && (
                                <button
                                    type="button"
                                    onClick={() => setSelected(new Set())}
                                    className="ms-auto text-xs font-medium text-blue-600 hover:underline"
                                >
                                    {t.common.clearAll}
                                </button>
                            )}
                        </div>

                        {selectable.map((task) => (
                            <PickerTaskRow
                                key={task.id}
                                task={task}
                                checked={selected.has(task.id)}
                                locale={locale}
                                onToggle={() => toggle(task.id)}
                            />
                        ))}

                        {hasMore && (
                            <div className="flex gap-2">
                                <Button
                                    variant="secondary"
                                    className="flex-1 justify-center"
                                    loading={loadingMore}
                                    onClick={() => load(page + 1, true)}
                                >
                                    {m.loadMore}
                                </Button>
                                <Button
                                    variant="secondary"
                                    className="flex-1 justify-center"
                                    disabled={loadingMore}
                                    onClick={loadAll}
                                >
                                    {m.loadAll}
                                </Button>
                            </div>
                        )}
                    </div>
                )}
            </div>
            <ModalFooter>
                <Button variant="secondary" onClick={onClose}>
                    {t.common.cancel}
                </Button>
                <Button onClick={submit} disabled={submitting || selected.size === 0}>
                    {t.common.add} ({m.selectedCount.replace('{count}', String(selected.size))})
                </Button>
            </ModalFooter>
        </ModalShell>
    );
}

function PickerTaskRow({
    task,
    checked,
    locale,
    onToggle,
}: {
    task: PickerTask;
    checked: boolean;
    locale: string;
    onToggle: () => void;
}) {
    const { t } = useI18n();
    const assignee = assigneeLabelOf(task, '');
    const priority =
        task.priority && (PRIORITIES as readonly string[]).includes(task.priority)
            ? t.projects.priority[task.priority as (typeof PRIORITIES)[number]]
            : task.priority;
    const chips = labelsOf(task);
    const due = task.due_date ? formatCalendarDate(task.due_date, locale) : '';

    return (
        <label className="flex min-h-touch items-start gap-3 rounded-lg border border-gray-200 p-3">
            <Checkbox
                aria-label={task.title}
                checked={checked}
                onChange={onToggle}
                className="mt-0.5"
            />
            <span className="min-w-0 flex-1 space-y-1">
                <span className="flex flex-wrap items-center gap-2">
                    <span className="min-w-0 flex-1 text-sm text-gray-900">{task.title}</span>
                    {task.status?.name ? (
                        <StatusBadge tone={statusTone(task.status.category)}>{task.status.name}</StatusBadge>
                    ) : null}
                    {task.project ? (
                        <span className="rounded-full bg-gray-100 px-2 py-0.5 text-xs text-gray-600">
                            {projectLabelOf(task.project as BoardProject)}
                        </span>
                    ) : null}
                </span>
                <span className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-gray-500">
                    {assignee ? <span>{assignee}</span> : null}
                    {priority ? <span>{priority}</span> : null}
                    {task.sprint?.name ? <span>{task.sprint.name}</span> : null}
                    {due ? <span className="tabular-nums">{due}</span> : null}
                    {chips.map((label) => (
                        <span
                            key={label.id}
                            className={`rounded-full px-1.5 py-0.5 ${labelClass(label.color)}`}
                        >
                            {label.name}
                        </span>
                    ))}
                </span>
            </span>
        </label>
    );
}
