'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useParams, useRouter, useSearchParams } from 'next/navigation';
import Link from 'next/link';
import { ListTree, Lock, Plus } from 'lucide-react';
import {
    PageShell,
    PageHeader,
    Button,
    Input,
    Field,
    Select,
    StatusBadge,
} from '@/components/ui';
import { RichTextEditor } from '@/components/ui/LazyRichTextEditor';
import ModalShell, { ModalHeader, ModalFooter } from '@/components/ModalShell';
import TaskDetailPanel from '@/components/projects/TaskDetailPanel';
import type { UserStory } from '@/components/projects/StoryFormModal';
import type { Epic } from '@/components/projects/EpicFormModal';
import ProjectTeamCard from '@/components/projects/ProjectTeamCard';
import ProjectSkillsCard from '@/components/projects/ProjectSkillsCard';
import type { ProjectSkillAssignment } from '@/lib/api';
import BacklogSummary from '@/components/projects/backlog/BacklogSummary';
import BurndownChart, { type BurndownPoint } from '@/components/projects/BurndownChart';
import { api } from '@/lib/api';
import { toast } from '@/lib/toast';
import { useI18n } from '@/lib/i18n';
import { routes } from '@/lib/routes';
import { modulePageBreadcrumbs } from '@/lib/page-breadcrumbs';
import { formatBDT, formatDate, formatDateTime } from '@/lib/format';
import { fetchMe } from '@/hooks/use-me';
import { getWorkspaceItem } from '@/lib/session-store';
import { hasPermission, isOwner } from '@/lib/permissions';

interface Progress {
    taskCount: number;
    doneTaskCount: number;
    percentComplete: number;
    estimatedHours: number;
    remainingHours: number;
    loggedHours: number;
    milestones: {
        milestoneId: string;
        taskCount: number;
        doneTaskCount: number;
        percentComplete: number;
    }[];
}

interface Project {
    id: string;
    code: string;
    name: string;
    description?: string | null;
    status: string;
    priority: string;
    visibility?: string;
    budget_amount?: string | null;
    start_date?: string | null;
    target_end_date?: string | null;
    customer?: { id: string; name: string } | null;
    projectType?: { id: string; name: string } | null;
    manager?: { id: string; name?: string | null; email: string } | null;
    members: {
        id: string;
        role: string;
        user?: { id: string; name?: string | null; email: string } | null;
        employee?: { id: string; name: string; employee_code: string } | null;
    }[];
    skills?: ProjectSkillAssignment[];
    milestones: { id: string; name: string; target_date?: string | null; completed_at?: string | null }[];
    progress: Progress;
}

interface Task {
    id: string;
    title: string;
    priority: string;
    due_date?: string | null;
    remaining_hours?: string | null;
    estimate_hours?: string | null;
    logged_hours?: number;
    status?: { id: string; name: string; category: string };
    userStory?: { id: string; reference: number; code: string; title: string } | null;
    sprint?: { id: string; name: string; status: string } | null;
    assignee?: { id: string; name?: string | null; email: string } | null;
    assigneeEmployee?: { id: string; name: string } | null;
}

const num = (value: unknown): number => (value == null ? 0 : Number(value));

const TASKS_PAGE_SIZE = 25;

/** A task goes to a user or to an employee with no login; show whichever holds it. */
function assigneeLabel(task: Task): string {
    if (task.assignee) return task.assignee.name || task.assignee.email;
    if (task.assigneeEmployee) return task.assigneeEmployee.name;
    return '—';
}

export default function ProjectDetailPage() {
    const params = useParams<{ id: string }>();
    const projectId = params.id;
    // `?story=` / `?epic=` used to open that item in the cards this page
    // carried. The cards are the Backlog now, so an old link — bookmarked, or
    // pasted into a chat — is sent on to the same item there.
    const searchParams = useSearchParams();
    const router = useRouter();
    const linkedStory = searchParams.get('story');
    const linkedEpic = searchParams.get('epic');
    useEffect(() => {
        if (linkedStory) router.replace(routes.projects.storyInProject(projectId, linkedStory));
        else if (linkedEpic) router.replace(routes.projects.epicInProject(projectId, linkedEpic));
    }, [linkedStory, linkedEpic, projectId, router]);
    const { t, fmt } = useI18n();
    const m = t.projects;

    // Financials price hours from pay, so the way in is shown only to those
    // who may open it — the route refuses everyone else anyway.
    const [canViewFinancials, setCanViewFinancials] = useState(false);
    useEffect(() => {
        fetchMe()
            .then((me: any) => {
                const tenantId = getWorkspaceItem('tenant_id');
                const tenant = me?.tenants?.find((entry: any) => entry.id === tenantId) || me?.tenants?.[0];
                setCanViewFinancials(isOwner(tenant?.role) || hasPermission(tenant?.permissions, 'VIEW_PROJECT_FINANCIALS'));
            })
            .catch(() => setCanViewFinancials(false));
    }, []);

    const [project, setProject] = useState<Project | null>(null);
    const [tasks, setTasks] = useState<Task[]>([]);
    const [tasksTotal, setTasksTotal] = useState(0);
    const [taskPage, setTaskPage] = useState(1);
    const [tasksLoading, setTasksLoading] = useState(true);
    /** Drops a slow page's response if a newer one was requested meanwhile. */
    const tasksRequest = useRef(0);
    const [openTaskId, setOpenTaskId] = useState<string | null>(null);
    const [burndown, setBurndown] = useState<BurndownPoint[] | null>(null);
    const [hasIdeal, setHasIdeal] = useState(false);
    const [creating, setCreating] = useState(false);
    const [newTask, setNewTask] = useState({
        title: '',
        description: '',
        estimateHours: '',
        userStoryId: '',
    });
    const [saving, setSaving] = useState(false);
    /** Null until the backlog has been read, so the card can say "loading". */
    const [stories, setStories] = useState<UserStory[] | null>(null);
    const [epics, setEpics] = useState<Epic[] | null>(null);

    const load = useCallback(async () => {
        try {
            const detail = await api.getProject(projectId);
            setProject(detail as Project);
        } catch (error) {
            toast.error(error instanceof Error ? error.message : 'Could not load the project');
        }
    }, [projectId]);

    const loadTasks = useCallback(async () => {
        const requestId = ++tasksRequest.current;
        setTasksLoading(true);
        try {
            const page = await api.getProjectTasks({
                projectId,
                page: taskPage,
                limit: TASKS_PAGE_SIZE,
            });
            if (requestId !== tasksRequest.current) return;
            const total = page?.total ?? 0;
            const lastPage = Math.max(1, Math.ceil(total / TASKS_PAGE_SIZE));
            setTasks((page?.items ?? []) as Task[]);
            setTasksTotal(total);
            // Deleting the last task on the final page leaves us past the end.
            if (taskPage > lastPage) setTaskPage(lastPage);
        } catch (error) {
            if (requestId !== tasksRequest.current) return;
            toast.error(error instanceof Error ? error.message : 'Could not load the tasks');
        } finally {
            if (requestId === tasksRequest.current) setTasksLoading(false);
        }
    }, [projectId, taskPage]);

    useEffect(() => {
        load();
    }, [load]);

    useEffect(() => {
        setTaskPage(1);
    }, [projectId]);

    useEffect(() => {
        loadTasks();
    }, [loadTasks]);

    const refreshTasks = useCallback(async () => {
        await Promise.all([load(), loadTasks()]);
    }, [load, loadTasks]);

    const tasksLastPage = Math.max(1, Math.ceil(tasksTotal / TASKS_PAGE_SIZE));

    /**
     * The backlog is read here rather than inside the card, because two things
     * on this page need it — the card, and the story picker in the new-task
     * dialog — and fetching it twice would be a second request for the same
     * rows.
     */
    const loadStories = useCallback(async () => {
        try {
            const rows = await api.getProjectStories({ projectId });
            setStories((Array.isArray(rows) ? rows : []) as UserStory[]);
        } catch {
            setStories([]);
        }
    }, [projectId]);

    useEffect(() => {
        loadStories();
    }, [loadStories]);

    /** Read here for the same reason: the epic card and the story form's picker. */
    const loadEpics = useCallback(async () => {
        try {
            const rows = await api.getProjectEpics({ projectId });
            setEpics((Array.isArray(rows) ? rows : []) as Epic[]);
        } catch {
            setEpics([]);
        }
    }, [projectId]);

    useEffect(() => {
        loadEpics();
    }, [loadEpics]);

    // Loads on its own, after the page: a project whose burndown cannot be read
    // still opens, it simply has no chart.
    useEffect(() => {
        let live = true;
        api.getProjectBurndown(projectId)
            .then((result: unknown) => {
                if (!live) return;
                const payload = result as { series?: BurndownPoint[]; hasIdeal?: boolean } | null;
                setBurndown(payload?.series ?? []);
                setHasIdeal(Boolean(payload?.hasIdeal));
            })
            .catch(() => {
                if (live) setBurndown([]);
            });
        return () => {
            live = false;
        };
    }, [projectId]);

    const createTask = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!newTask.title.trim()) return;
        setSaving(true);
        try {
            await api.createProjectTask({
                projectId,
                title: newTask.title.trim(),
                description: newTask.description.trim() || undefined,
                estimateHours: newTask.estimateHours ? Number(newTask.estimateHours) : undefined,
                userStoryId: newTask.userStoryId || undefined,
            });
            toast.success(m.task.created);
            setCreating(false);
            setNewTask({ title: '', description: '', estimateHours: '', userStoryId: '' });
            await refreshTasks();
        } catch (error) {
            toast.error(error instanceof Error ? error.message : 'Could not create the task');
        } finally {
            setSaving(false);
        }
    };

    if (!project) {
        return (
            <PageShell>
                <p className="text-sm text-gray-500">{t.common.loading}</p>
            </PageShell>
        );
    }

    const progress = project.progress;

    return (
        <PageShell>
            <PageHeader
                title={`${project.code} · ${project.name}`}
                subtitle={project.customer?.name ?? project.projectType?.name ?? m.subtitle}
                breadcrumbs={modulePageBreadcrumbs(
                    t.dashboardHome.breadcrumbHome,
                    t.sidebar.modules.projects,
                    `${project.code} · ${project.name}`,
                    'projects',
                )}
                actions={
                    <div className="flex flex-wrap gap-2">
                        <Link href={routes.projects.backlog(projectId)}>
                            <Button variant="secondary" className="min-h-touch">
                                <ListTree className="h-4 w-4" />
                                {m.backlog.open}
                            </Button>
                        </Link>
                        {canViewFinancials && (
                            <Link href={routes.projects.financials(projectId)}>
                                <Button variant="secondary" className="min-h-touch">
                                    {m.financials.open}
                                </Button>
                            </Link>
                        )}
                        <Link href={routes.projects.edit(projectId)}>
                            <Button variant="secondary" className="min-h-touch">
                                {m.editProject}
                            </Button>
                        </Link>
                        <Button className="min-h-touch" onClick={() => setCreating(true)}>
                            <Plus className="h-4 w-4" />
                            {m.task.newTask}
                        </Button>
                    </div>
                }
            />

            {project.visibility === 'PRIVATE' && (
                // Said once, plainly, near the top: whoever is looking at this
                // needs to know the team list below is also the access list.
                <p className="flex items-center gap-1.5 text-xs text-gray-500">
                    <Lock className="h-3.5 w-3.5 shrink-0" aria-hidden />
                    <span>
                        <span className="font-medium text-gray-700">{m.visibility.PRIVATE}</span>
                        {' — '}
                        {m.visibilityHelp.PRIVATE}
                    </span>
                </p>
            )}

            <section className="grid grid-cols-2 gap-2 md:grid-cols-4">
                <Stat label={m.fields.progress} value={`${progress.percentComplete}% ${m.overview.complete}`} />
                <Stat label={m.overview.estimated} value={`${progress.estimatedHours}h`} />
                <Stat label={m.overview.logged} value={`${progress.loggedHours}h`} />
                <Stat label={m.overview.remaining} value={`${progress.remainingHours}h`} />
            </section>

            {/* Directly under the figure it is the history of. "Remaining: 120h"
                cannot tell a project converging from one that has been at 120h
                for three weeks, which is the question somebody opening a project
                is actually asking. Absent entirely until there is a shape to
                draw — a project logged against twice is not a burndown. */}
            {burndown && burndown.length > 1 && (
                <section className="rounded-md border border-gray-200 bg-white p-3">
                    <h2 className="mb-2 text-sm font-medium">{m.burndown.title}</h2>
                    <BurndownChart series={burndown} hideIdeal={!hasIdeal} />
                    {!hasIdeal && (
                        <p className="mt-1 text-xs text-gray-500">{m.burndown.noTarget}</p>
                    )}
                </section>
            )}

            <section className="grid gap-4 md:grid-cols-3">
                <div className="space-y-3 md:col-span-2">
                    {/* Above the task table rather than beside it: the scope is
                        what the tasks are *for*. The editing lives in the
                        Backlog; this is how much of it there is, and the way in. */}
                    <BacklogSummary projectId={projectId} epics={epics} stories={stories} />

                    <div className="rounded-md border border-gray-200 bg-white">
                        <h2 className="border-b border-gray-200 px-3 py-2 text-sm font-medium">
                            {m.tabs.tasks}
                        </h2>
                        {tasksLoading && tasks.length === 0 ? (
                            <p className="p-3 text-sm text-gray-500">{t.common.loading}</p>
                        ) : tasks.length === 0 ? (
                            <p className="p-3 text-sm text-gray-500">{m.task.noTasks}</p>
                        ) : (
                            <div className="overflow-x-auto">
                                <table className="w-full text-sm">
                                    <thead>
                                        <tr className="border-b border-gray-200 text-start text-xs text-gray-500">
                                            <th className="px-3 py-2 font-medium">{m.task.title}</th>
                                            <th className="px-3 py-2 font-medium">{m.fields.status}</th>
                                            <th className="hidden px-3 py-2 font-medium md:table-cell">
                                                {m.stories.field}
                                            </th>
                                            <th className="hidden px-3 py-2 font-medium md:table-cell">
                                                {m.fields.sprint}
                                            </th>
                                            <th className="hidden px-3 py-2 font-medium md:table-cell">
                                                {m.fields.assignee}
                                            </th>
                                            <th className="hidden px-3 py-2 font-medium md:table-cell">
                                                {m.fields.priority}
                                            </th>
                                            <th className="px-3 py-2 text-end font-medium">
                                                {m.overview.remaining}
                                            </th>
                                            <th className="hidden px-3 py-2 font-medium md:table-cell">
                                                {m.fields.dueDate}
                                            </th>
                                        </tr>
                                    </thead>
                                    <tbody className="divide-y divide-gray-200">
                                        {tasks.map((task) => (
                                            <tr
                                                key={task.id}
                                                onClick={() => setOpenTaskId(task.id)}
                                                className="cursor-pointer hover:bg-gray-50"
                                            >
                                                <td className="max-w-[16rem] truncate px-3 py-2" title={task.title}>
                                                    {task.title}
                                                </td>
                                                <td className="px-3 py-2">
                                                    {task.status ? (
                                                        <StatusBadge
                                                            tone={task.status.category === 'DONE' ? 'success' : 'neutral'}
                                                        >
                                                            {task.status.name}
                                                        </StatusBadge>
                                                    ) : (
                                                        '—'
                                                    )}
                                                </td>
                                                <td
                                                    className="hidden max-w-[10rem] truncate px-3 py-2 text-gray-600 md:table-cell"
                                                    title={task.userStory?.title}
                                                >
                                                    {task.userStory
                                                        ? `${task.userStory.code} · ${task.userStory.title}`
                                                        : '—'}
                                                </td>
                                                {/* No sprint IS the backlog — which is why the standalone
                                                    backlog page was redundant with this list. */}
                                                <td className="hidden px-3 py-2 text-gray-600 md:table-cell">
                                                    {task.sprint?.name ?? m.sprint.backlog}
                                                </td>
                                                <td className="hidden px-3 py-2 text-gray-600 md:table-cell">
                                                    {assigneeLabel(task)}
                                                </td>
                                                <td className="hidden px-3 py-2 text-gray-600 md:table-cell">
                                                    {m.priority[task.priority as keyof typeof m.priority] ?? task.priority}
                                                </td>
                                                <td className="px-3 py-2 text-end tabular-nums text-gray-600">
                                                    {num(task.remaining_hours)}h
                                                </td>
                                                <td className="hidden px-3 py-2 text-gray-600 md:table-cell">
                                                    {formatDateTime(task.due_date)}
                                                </td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            </div>
                        )}
                        {tasksLastPage > 1 && (
                            <div className="flex items-center justify-end gap-2 border-t border-gray-200 px-3 py-2 text-xs text-gray-600">
                                <Button
                                    variant="secondary"
                                    size="sm"
                                    onClick={() => setTaskPage((page) => page - 1)}
                                    disabled={taskPage <= 1 || tasksLoading}
                                >
                                    {m.task.previous}
                                </Button>
                                <span>
                                    {fmt(m.task.pageOf, {
                                        page: taskPage,
                                        pages: tasksLastPage,
                                    })}
                                </span>
                                <Button
                                    variant="secondary"
                                    size="sm"
                                    onClick={() => setTaskPage((page) => page + 1)}
                                    disabled={taskPage >= tasksLastPage || tasksLoading}
                                >
                                    {m.task.next}
                                </Button>
                            </div>
                        )}
                    </div>
                </div>

                <div className="space-y-3">
                    <div className="rounded-md border border-gray-200 bg-white p-3">
                        <h2 className="mb-2 text-sm font-medium">{m.tabs.overview}</h2>
                        <dl className="space-y-1.5 text-sm">
                            <Row label={m.fields.status}>
                                {m.status[project.status as keyof typeof m.status] ?? project.status}
                            </Row>
                            <Row label={m.fields.priority}>
                                {m.priority[project.priority as keyof typeof m.priority] ?? project.priority}
                            </Row>
                            <Row label={m.fields.manager}>
                                {project.manager?.name ?? project.manager?.email ?? '—'}
                            </Row>
                            <Row label={m.fields.targetEndDate}>
                                {formatDate(project.target_end_date)}
                            </Row>
                            <Row label={m.fields.budget}>
                                {project.budget_amount ? formatBDT(Number(project.budget_amount)) : '—'}
                            </Row>
                        </dl>
                    </div>

                    <div className="rounded-md border border-gray-200 bg-white p-3">
                        <h2 className="mb-2 text-sm font-medium">{m.tabs.milestones}</h2>
                        {project.milestones.length === 0 ? (
                            <p className="text-sm text-gray-500">{m.overview.noMilestones}</p>
                        ) : (
                            <ul className="space-y-1.5 text-sm">
                                {project.milestones.map((milestone) => {
                                    const stat = progress.milestones.find(
                                        (row) => row.milestoneId === milestone.id,
                                    );
                                    return (
                                        <li key={milestone.id} className="flex items-center justify-between gap-2">
                                            <span className="truncate">{milestone.name}</span>
                                            <span className="shrink-0 text-xs text-gray-500">
                                                {stat ? `${stat.percentComplete}%` : '0%'}
                                            </span>
                                        </li>
                                    );
                                })}
                            </ul>
                        )}
                    </div>

                    <ProjectTeamCard
                        projectId={projectId}
                        members={project.members}
                        isPrivate={project.visibility === 'PRIVATE'}
                        onChanged={load}
                    />

                    <ProjectSkillsCard
                        projectId={projectId}
                        assignments={project.skills ?? []}
                        onChanged={load}
                    />
                </div>
            </section>

            {creating && (
                /* Same as the task list's: a form with typed work in it
                   is not something a stray click should throw away. */
                <ModalShell onBackdropClick={() => setCreating(false)} dismissOnBackdrop={false}>
                    <form onSubmit={createTask}>
                        <ModalHeader title={m.task.newTask} onClose={() => setCreating(false)} />
                        <div className="space-y-3 p-4">
                            <Field label={m.task.titleField} required>
                                <Input
                                    value={newTask.title}
                                    onChange={(e) => setNewTask((p) => ({ ...p, title: e.target.value }))}
                                    autoFocus
                                />
                            </Field>
                            <Field label={m.description.title}>
                                <RichTextEditor
                                    rows={4}
                                    maxLength={5000}
                                    value={newTask.description}
                                    placeholder={m.description.placeholder}
                                    ariaLabel={m.description.title}
                                    onChange={(value) =>
                                        setNewTask((p) => ({ ...p, description: value }))
                                    }
                                />
                            </Field>
                            <Field label={m.task.estimate}>
                                <Input
                                    type="number"
                                    min="0"
                                    step="0.25"
                                    value={newTask.estimateHours}
                                    onChange={(e) =>
                                        setNewTask((p) => ({ ...p, estimateHours: e.target.value }))
                                    }
                                />
                            </Field>
                            {/* Only where there is a backlog to file against: an
                                empty select beside every new task would be a
                                field nobody can use. */}
                            {(stories?.length ?? 0) > 0 && (
                                <Field label={m.stories.field}>
                                    <Select
                                        value={newTask.userStoryId}
                                        onChange={(e) =>
                                            setNewTask((p) => ({ ...p, userStoryId: e.target.value }))
                                        }
                                    >
                                        <option value="">{m.stories.none}</option>
                                        {(stories ?? []).map((story) => (
                                            <option key={story.id} value={story.id}>
                                                {story.code} · {story.title}
                                            </option>
                                        ))}
                                    </Select>
                                </Field>
                            )}
                        </div>
                        <ModalFooter>
                            <Button type="button" variant="secondary" onClick={() => setCreating(false)}>
                                {t.common.cancel}
                            </Button>
                            <Button type="submit" disabled={saving}>
                                {t.common.save}
                            </Button>
                        </ModalFooter>
                    </form>
                </ModalShell>
            )}

            {openTaskId && (
                <TaskDetailPanel
                    taskId={openTaskId}
                    onClose={() => setOpenTaskId(null)}
                    onChanged={refreshTasks}
                />
            )}
        </PageShell>
    );
}

function Stat({ label, value }: { label: string; value: string }) {
    return (
        <div className="rounded-md border border-gray-200 bg-white p-3">
            <p className="text-xs text-gray-500">{label}</p>
            <p className="mt-0.5 text-sm font-medium">{value}</p>
        </div>
    );
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
    return (
        <div className="flex items-center justify-between gap-2">
            <dt className="text-gray-500">{label}</dt>
            <dd className="truncate text-end">{children}</dd>
        </div>
    );
}
