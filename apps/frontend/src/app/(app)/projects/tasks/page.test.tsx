import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import TasksPage from './page';
import { toast } from '@/lib/toast';

const getProjectTasks = jest.fn();

/** Reassigned per test to deep-link the list at a staffing slice. */
let searchParams = new URLSearchParams();

jest.mock('next/navigation', () => ({
    useRouter: () => ({ push: jest.fn(), back: jest.fn(), replace: jest.fn() }),
    usePathname: () => '/projects/tasks',
    useSearchParams: () => searchParams,
    useParams: () => ({}),
}));

// jsdom answers no media query, so `useIsMdUp` reads false and `DataTable`
// drops every `hideOnMobile` column — assignee and remaining among them. These
// suites are about a desktop list, so say so once here.
beforeAll(() => {
    Object.defineProperty(window, 'matchMedia', {
        writable: true,
        value: (query: string) => ({
            matches: query.includes('min-width'),
            media: query,
            onchange: null,
            addEventListener: () => {},
            removeEventListener: () => {},
            addListener: () => {},
            removeListener: () => {},
            dispatchEvent: () => false,
        }),
    });
});

jest.mock('@/lib/api', () => ({
    api: {
        getMe: jest.fn().mockResolvedValue({ id: 'user-me', tenants: [] }),
        getProjects: jest.fn().mockResolvedValue({ items: [{ id: 'p1', code: 'PRJ-0001', name: 'P1' }] }),
        getProjectTasks: (...args: unknown[]) => getProjectTasks(...args),
        getProjectTaskAssignees: jest.fn(),
        getProjectLabels: jest.fn(),
        getProjectColumns: jest.fn(),
        getProject: jest.fn(),
        createProjectTask: jest.fn(),
        updateProjectTask: jest.fn(),
        deleteProjectTask: jest.fn(),
        bulkDeleteProjectTasks: jest.fn(),
        bulkUpdateProjectTasks: jest.fn(),
        getSprints: jest.fn(),
        getBoards: jest.fn(),
        getProjectStories: jest.fn(),
        getProjectEpics: jest.fn().mockResolvedValue([]),
        getProjectTaskStatuses: jest.fn(),
        importProjectTasks: jest.fn(),
    },
}));

// The panel loads a task's whole detail tree of its own; this suite only cares
// that creating a task hands off to it.
jest.mock('@/components/projects/TaskDetailPanel', () => {
    const MockPanel = ({ taskId }: { taskId: string }) => (
        <div data-testid="task-detail-panel">{taskId}</div>
    );
    MockPanel.displayName = 'TaskDetailPanel';
    return { __esModule: true, default: MockPanel };
});

const task = (overrides: Record<string, unknown> = {}) => ({
    id: 't1',
    title: 'Wire the meter',
    reference: 14,
    priority: 'MEDIUM',
    created_at: '2026-08-19T04:00:00.000Z',
    estimate_hours: '8',
    remaining_hours: '4',
    logged_hours: 3,
    status: { id: 's1', name: 'To do', category: 'TODO' },
    project: { id: 'p1', code: 'PRJ-0001', name: 'P1' },
    userStory: { id: 'us1', code: 'US-1', title: 'Take a bKash payment' },
    ...overrides,
});

/** The last query the list sent, whatever re-fetches happened before it. */
const lastQuery = () => getProjectTasks.mock.calls.at(-1)?.[0];

const isFilter = (element: HTMLElement) => !element.getAttribute('data-testid');

/** The assignee chip. Rows and the composer also say Assignee, so take the one that opens a dialog. */
const assigneeChip = () =>
    screen.getAllByRole('button', { name: /^Assignee/ }).find((button) => button.getAttribute('aria-haspopup') === 'dialog') as HTMLElement;

const openAssignee = async () => {
    fireEvent.click(assigneeChip());
    return screen.findByRole('dialog', { name: 'Assignee' });
};


beforeEach(() => {
    const { api } = jest.requireMock('@/lib/api');
    // Filters are remembered per tab; a leftover slice would decide the next test.
    sessionStorage.clear();
    searchParams = new URLSearchParams();
    getProjectTasks.mockReset();
    getProjectTasks.mockResolvedValue({ items: [task()], total: 1, page: 1, limit: 25, pages: 1 });
    api.getProjects.mockResolvedValue({ items: [{ id: 'p1', code: 'PRJ-0001', name: 'P1' }] });
    api.getProjectTaskAssignees.mockReset().mockResolvedValue([
        { key: 'user:user-9', userId: 'user-9', name: 'Karim', hint: 'karim@acme.test', noLogin: false },
        { key: 'employee:emp-3', employeeId: 'emp-3', name: 'Rahim Uddin', hint: 'EMP-003', noLogin: true },
    ]);
    api.getMe.mockReset().mockResolvedValue({ id: 'user-me', tenants: [] });
    api.getProjectLabels.mockReset().mockResolvedValue([
        { id: 'l1', name: 'Bug' },
        { id: 'l2', name: 'Client waiting' },
    ]);
    api.getProjectColumns.mockReset().mockResolvedValue([
        { id: 's1', name: 'To do', category: 'TODO' },
        { id: 's2', name: 'Done', category: 'DONE' },
    ]);
    api.getProject.mockReset().mockResolvedValue({
        id: 'p1',
        members: [
            { user: { id: 'user-9', name: 'Karim', email: 'karim@acme.test' } },
            { employee: { id: 'emp-3', name: 'Rahim Uddin' } },
        ],
    });
    api.createProjectTask.mockReset().mockResolvedValue({ id: 'task-new' });
    api.updateProjectTask.mockReset().mockResolvedValue({ id: 't1' });
    api.deleteProjectTask.mockReset().mockResolvedValue({ success: true });
    api.bulkDeleteProjectTasks.mockReset().mockResolvedValue({ deleted: 1, skipped: 0 });
    api.bulkUpdateProjectTasks.mockReset().mockResolvedValue({ updated: 2, skipped: [] });
    api.getSprints.mockReset().mockResolvedValue([{ id: 'sp5', name: 'Sprint 5', status: 'PLANNED' }]);
    api.getBoards.mockReset().mockResolvedValue([
        { id: 'b1', name: 'Release 4' },
        { id: 'b2', name: 'Support queue' },
    ]);
    api.getProjectStories.mockReset().mockResolvedValue([]);
    api.getProjectTaskStatuses.mockReset().mockResolvedValue([
        { id: 's1', name: 'To do', category: 'TODO' },
        { id: 's2', name: 'In progress', category: 'IN_PROGRESS' },
        { id: 's3', name: 'In review', category: 'IN_PROGRESS' },
        { id: 's4', name: 'Done', category: 'DONE' },
        { id: 's5', name: 'Blocked', category: 'TODO' },
    ]);
    api.importProjectTasks.mockReset().mockResolvedValue({
        created: 0, updated: 0, skipped: 0, errors: [],
    });
});

describe('Tasks page', () => {
    // The toolbar search goes to the server, so matches are paged together
    // rather than left wherever they fell in the unfiltered list.
    it('searches on the server, from page 1, through the Sales-style toolbar', async () => {
        render(<TasksPage />);
        await waitFor(() => expect(getProjectTasks).toHaveBeenCalled());

        fireEvent.change(screen.getByPlaceholderText(/search task titles/i), {
            target: { value: 'roof' },
        });

        await waitFor(() =>
            expect(lastQuery()).toEqual(expect.objectContaining({ page: 1, search: 'roof' })),
        );
        expect(screen.getByRole('region', { name: 'Tasks summary' })).toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'View options' })).toBeInTheDocument();
    });

    it('opens on the signed-in user’s tasks, preserving what My Tasks used to show', async () => {
        render(<TasksPage />);

        await waitFor(() => expect(getProjectTasks).toHaveBeenCalled());
        expect(getProjectTasks).toHaveBeenCalledWith(
            expect.objectContaining({ assigneeId: 'user-me' }),
        );
    });

    // Staffing cells and person names link here with projectId + assignee. A
    // leftover "me" from the last visit must not replace the slice the cell
    // counted — same contract as CRM leads' URL-seeded filters.
    it('opens the staffing deep link, not a remembered My Tasks slice', async () => {
        sessionStorage.setItem(
            'filters:project-tasks',
            JSON.stringify({ assignee: 'me', projectId: '' }),
        );
        searchParams = new URLSearchParams('projectId=p1&assignee=user:rina');
        render(<TasksPage />);

        await waitFor(() => expect(getProjectTasks).toHaveBeenCalled());
        expect(lastQuery()).toEqual(
            expect.objectContaining({ projectId: 'p1', assigneeId: 'rina' }),
        );
    });

    it('never fetches before the user id resolves, so it cannot flash everyone’s tasks', async () => {
        // The default filter needs the id. Firing first and narrowing after would
        // briefly show the whole workspace.
        const { api } = jest.requireMock('@/lib/api');
        let resolveMe: (v: unknown) => void = () => {};
        api.getMe.mockReturnValueOnce(new Promise((r) => { resolveMe = r; }));

        render(<TasksPage />);
        expect(getProjectTasks).not.toHaveBeenCalled();

        resolveMe({ id: 'user-me' });
        await waitFor(() => expect(getProjectTasks).toHaveBeenCalled());
    });

    it('shows the project on every row — it is the one list where it is not implied', async () => {
        render(<TasksPage />);
        await waitFor(() => expect(screen.getByText('Wire the meter')).toBeInTheDocument());
        expect(screen.getAllByText('PRJ-0001').length).toBeGreaterThan(0);
    });

    it('creates a task from the header, against the project the list is filtered to', async () => {
        const { api } = jest.requireMock('@/lib/api');
        render(<TasksPage />);
        await waitFor(() => expect(getProjectTasks).toHaveBeenCalled());
        await screen.findByText('Wire the meter');

        fireEvent.click(screen.getByRole('button', { name: /new task/i }));
        fireEvent.change(screen.getByLabelText(/^title/i), {
            target: { value: 'Paint the shutters' },
        });
        fireEvent.click(screen.getByRole('button', { name: /^save$/i }));

        await waitFor(() =>
            expect(api.createProjectTask).toHaveBeenCalledWith(
                // The one project in the workspace is picked for them, and the
                // task lands on its creator so the default "assigned to me"
                // filter can show it.
                expect.objectContaining({
                    projectId: 'p1',
                    title: 'Paint the shutters',
                    assigneeId: 'user-me',
                }),
            ),
        );
    });

    /**
     * The dialog used to force the detail panel open after every create, because
     * an unheld task fell outside the page's own default filter and the list
     * looked broken. Giving the task a holder fixes the cause, so the second
     * dialog can go.
     */
    it('does not open the task after creating it — the list shows it', async () => {
        render(<TasksPage />);
        await screen.findByText('Wire the meter');

        fireEvent.click(screen.getByRole('button', { name: /new task/i }));
        fireEvent.change(screen.getByLabelText(/^title/i), { target: { value: 'Paint it' } });
        fireEvent.click(screen.getByRole('button', { name: /^save$/i }));

        await waitFor(() => expect(getProjectTasks).toHaveBeenCalledTimes(2));
        expect(screen.queryByTestId('task-detail-panel')).not.toBeInTheDocument();
    });

    it('keeps the dialog and the project for Save and add another', async () => {
        const { api } = jest.requireMock('@/lib/api');
        render(<TasksPage />);
        await screen.findByText('Wire the meter');

        fireEvent.click(screen.getByRole('button', { name: /new task/i }));
        fireEvent.change(screen.getByLabelText(/^title/i), { target: { value: 'First' } });
        fireEvent.click(screen.getByRole('button', { name: /save and add another/i }));

        await waitFor(() => expect(api.createProjectTask).toHaveBeenCalledTimes(1));
        // Still open, title cleared, project kept.
        expect(await screen.findByLabelText(/^title/i)).toHaveValue('');
        expect(screen.getByRole('button', { name: /save and add another/i })).toBeInTheDocument();
    });

    it('opens the full new-task form, not a collapsed subset', async () => {
        render(<TasksPage />);
        await screen.findByText('Wire the meter');
        fireEvent.click(screen.getByRole('button', { name: /new task/i }));

        const dialog = within(screen.getByRole('dialog'));
        expect(dialog.getByLabelText(/^priority/i)).toBeInTheDocument();
        expect(dialog.getByLabelText(/^description/i)).toBeInTheDocument();
        expect(dialog.getByLabelText(/^status/i)).toBeInTheDocument();
        expect(dialog.getByLabelText(/user story/i)).toBeInTheDocument();
        expect(dialog.getByLabelText(/^sprint/i)).toBeInTheDocument();
        expect(dialog.getByLabelText(/start date/i)).toBeInTheDocument();
    });

    /**
     * The rest of the remembering is covered by the toolbar suite below. The
     * search box is the one filter that debounces, so a restored term has to
     * bypass the debounce: applying it 300ms late would send one request for
     * the unsearched list first, and flash it.
     */
    it('restores a search term with the first request, not 300ms after it', async () => {
        const first = render(<TasksPage />);
        await screen.findByText('Wire the meter');

        fireEvent.change(screen.getByPlaceholderText(/search task title/i), {
            target: { value: 'meter' },
        });
        await waitFor(() => expect(getProjectTasks.mock.calls.at(-1)![0].search).toBe('meter'));
        first.unmount();

        getProjectTasks.mockClear();
        render(<TasksPage />);
        await screen.findByText('Wire the meter');

        for (const call of getProjectTasks.mock.calls) {
            expect(call[0].search).toBe('meter');
        }
    });

    /**
     * The rest of the module imports its lists through the shared dialog; a
     * screen that can only be filled a row at a time is the odd one out.
     */
    it('offers the standard spreadsheet import', async () => {
        render(<TasksPage />);
        await waitFor(() => expect(getProjectTasks).toHaveBeenCalled());

        fireEvent.click(screen.getByRole('button', { name: /^import$/i }));

        expect(await screen.findByText(/map fields/i)).toBeInTheDocument();
        // The file names its columns in words, so nothing has to hold an id.
        expect(screen.getByText(/upload/i)).toBeInTheDocument();
    });

    it('flags a missing project and title inline rather than posting them', async () => {
        const { api } = jest.requireMock('@/lib/api');
        // Two projects, so nothing is preselected and the choice is really required.
        api.getProjects.mockResolvedValue({
            items: [
                { id: 'p1', code: 'PRJ-0001', name: 'P1' },
                { id: 'p2', code: 'PRJ-0002', name: 'P2' },
            ],
        });
        render(<TasksPage />);
        await waitFor(() => expect(getProjectTasks).toHaveBeenCalled());

        fireEvent.click(screen.getByRole('button', { name: /new task/i }));
        fireEvent.click(screen.getByRole('button', { name: /^save$/i }));

        expect(await screen.findByText(/pick the project this task belongs to/i)).toBeInTheDocument();
        expect(screen.getByText(/give the task a title/i)).toBeInTheDocument();
        expect(api.createProjectTask).not.toHaveBeenCalled();
    });

    describe('assignee filter', () => {
        it('offers everyone who holds a task, not just me and anyone', async () => {
            render(<TasksPage />);
            await waitFor(() => expect(getProjectTasks).toHaveBeenCalled());

            const dialog = await openAssignee();
            const boxes = within(dialog).getAllByRole('checkbox');
            expect(boxes.map((box) => box.closest('label')?.textContent)).toEqual([
                expect.stringMatching(/^Me/),
                expect.stringMatching(/^Unassigned/),
                expect.stringMatching(/^Karim/),
                expect.stringMatching(/^Rahim Uddin/),
            ]);
            expect(within(dialog).getByRole('checkbox', { name: /^Me/ })).toBeChecked();
        });

        it('marks an employee with no workspace account, who cannot be “me”', async () => {
            render(<TasksPage />);
            await waitFor(() => expect(getProjectTasks).toHaveBeenCalled());

            const dialog = await openAssignee();
            expect(within(dialog).getByRole('checkbox', { name: /Rahim Uddin \(no login\)/ })).toBeInTheDocument();
        });

        it('filters to one person by their user id', async () => {
            render(<TasksPage />);
            await waitFor(() => expect(getProjectTasks).toHaveBeenCalled());

            const dialog = await openAssignee();
            fireEvent.click(within(dialog).getByRole('button', { name: 'Clear' }));
            fireEvent.click(within(dialog).getByRole('checkbox', { name: /^Karim/ }));

            await waitFor(() => expect(lastQuery()).toMatchObject({ assigneeId: 'user-9' }));
            expect(lastQuery().unassigned).toBeUndefined();
        });

        it('filters to an employee through the other column entirely', async () => {
            // A login-less employee holds a task in `assignee_employee_id`; sending
            // their id as `assigneeId` would quietly match nothing.
            render(<TasksPage />);
            await waitFor(() => expect(getProjectTasks).toHaveBeenCalled());

            const dialog = await openAssignee();
            fireEvent.click(within(dialog).getByRole('button', { name: 'Clear' }));
            fireEvent.click(within(dialog).getByRole('checkbox', { name: /Rahim Uddin/ }));

            await waitFor(() => expect(lastQuery()).toMatchObject({ assigneeEmployeeId: 'emp-3' }));
            expect(lastQuery().assigneeId).toBeUndefined();
        });

        it('asks for tasks nobody holds as its own filter, not an empty assignee', async () => {
            render(<TasksPage />);
            await waitFor(() => expect(getProjectTasks).toHaveBeenCalled());

            const dialog = await openAssignee();
            fireEvent.click(within(dialog).getByRole('button', { name: 'Clear' }));
            fireEvent.click(within(dialog).getByRole('checkbox', { name: /^Unassigned/ }));

            await waitFor(() => expect(lastQuery()).toMatchObject({ unassigned: 'true' }));
            expect(lastQuery().assigneeId).toBeUndefined();
        });

        it('drops the assignee filter entirely for “anyone”', async () => {
            render(<TasksPage />);
            await waitFor(() => expect(getProjectTasks).toHaveBeenCalled());

            const dialog = await openAssignee();
            fireEvent.click(within(dialog).getByRole('button', { name: 'Clear' }));

            await waitFor(() => expect(lastQuery().assigneeId).toBeUndefined());
            expect(lastQuery().unassigned).toBeUndefined();
        });

        it('still lists everyone when the roster cannot be read', async () => {
            const { api } = jest.requireMock('@/lib/api');
            api.getProjectTaskAssignees.mockRejectedValue(new Error('403'));

            render(<TasksPage />);
            await waitFor(() => expect(getProjectTasks).toHaveBeenCalled());

            const dialog = await openAssignee();
            expect(within(dialog).getAllByRole('checkbox')).toHaveLength(2);
        });
    });

    describe('row actions', () => {
        it('opens the task for editing', async () => {
            render(<TasksPage />);
            await screen.findByText('Wire the meter');

            fireEvent.click(screen.getByRole('button', { name: /^edit$/i }));

            expect(await screen.findByTestId('task-detail-panel')).toHaveTextContent('t1');
        });

        it('asks before deleting, naming the task', async () => {
            const { api } = jest.requireMock('@/lib/api');
            render(<TasksPage />);
            await screen.findByText('Wire the meter');

            fireEvent.click(screen.getByRole('button', { name: /^delete$/i }));

            expect(await screen.findByText(/Delete Wire the meter\?/)).toBeInTheDocument();
            expect(api.deleteProjectTask).not.toHaveBeenCalled();
        });

        it('deletes and reloads once confirmed', async () => {
            const { api } = jest.requireMock('@/lib/api');
            render(<TasksPage />);
            await screen.findByText('Wire the meter');
            const before = getProjectTasks.mock.calls.length;

            fireEvent.click(screen.getByRole('button', { name: /^delete$/i }));
            const dialog = await screen.findByRole('dialog');
            fireEvent.click(within(dialog).getByRole('button', { name: /^delete$/i }));

            await waitFor(() => expect(api.deleteProjectTask).toHaveBeenCalledWith('t1'));
            await waitFor(() => expect(getProjectTasks.mock.calls.length).toBeGreaterThan(before));
        });

        it('leaves the task alone when the dialog is cancelled', async () => {
            const { api } = jest.requireMock('@/lib/api');
            render(<TasksPage />);
            await screen.findByText('Wire the meter');

            fireEvent.click(screen.getByRole('button', { name: /^delete$/i }));
            const dialog = await screen.findByRole('dialog');
            fireEvent.click(within(dialog).getByRole('button', { name: /^cancel$/i }));

            await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
            expect(api.deleteProjectTask).not.toHaveBeenCalled();
        });
    });

    describe('the rest of the standard list toolbar', () => {
        it('puts the search box and every filter in the table toolbar, with View options', async () => {
            render(<TasksPage />);
            await screen.findByText('Wire the meter');

            expect(screen.getAllByPlaceholderText(/search task title/i)).toHaveLength(1);
            const chip = (name: RegExp) =>
                screen.getAllByRole('button', { name }).find((button) => button.getAttribute('aria-haspopup') === 'dialog');
            expect(chip(/^Project/)).toBeTruthy();
            // Rows carry a status picker of the same name; the filter is the chip.
            expect(chip(/^Status/)).toBeTruthy();
            expect(screen.getByRole('button', { name: 'View options' })).toBeInTheDocument();
            const remaining = screen.getByRole('columnheader', { name: /remaining/i });
            expect(remaining.className).toContain('text-end');
        });

        it('lists the task key, story title and hour columns', async () => {
            render(<TasksPage />);
            await screen.findByText('Wire the meter');

            expect(screen.getByRole('columnheader', { name: /^id$/i })).toBeInTheDocument();
            expect(screen.getByText('PRJ-0001-14')).toBeInTheDocument();
            expect(screen.getByRole('columnheader', { name: /user story/i })).toBeInTheDocument();
            expect(screen.getByText('Take a bKash payment')).toBeInTheDocument();
            expect(screen.getByRole('columnheader', { name: /^description$/i })).toBeInTheDocument();
            expect(screen.getByRole('columnheader', { name: /estimated/i })).toBeInTheDocument();
            expect(screen.getByRole('columnheader', { name: /^logged$/i })).toBeInTheDocument();
        });

        it('lists the description as plain text, not markdown', async () => {
            getProjectTasks.mockResolvedValue({
                items: [
                    task({
                        description:
                            'Needs an **idempotency** key.\n\n![shot](https://cdn/x.png)',
                    }),
                ],
                total: 1,
                page: 1,
                limit: 25,
                pages: 1,
            });
            render(<TasksPage />);
            await screen.findByText('Wire the meter');

            expect(screen.getByText('Needs an idempotency key.')).toBeInTheDocument();
            expect(screen.queryByText(/\*\*idempotency\*\*/)).not.toBeInTheDocument();
            expect(screen.queryByText(/cdn\/x\.png/)).not.toBeInTheDocument();
            expect(screen.queryByRole('button', { name: /show more/i })).not.toBeInTheDocument();
        });

        it('clamps a long description, and the toggle does not open or select the row', async () => {
            const description = `${'Replace the meter seal and photograph the board. '.repeat(8)}https://files.example.com/${'a'.repeat(80)}`;
            getProjectTasks.mockResolvedValue({
                items: [task({ description })],
                total: 1,
                page: 1,
                limit: 25,
                pages: 1,
            });
            render(<TasksPage />);
            await screen.findByText('Wire the meter');

            expect(screen.getByTestId('task-description-text')).toHaveClass('line-clamp-3');
            expect(screen.getByTestId('task-description')).toHaveClass('task-description-preview');

            fireEvent.click(screen.getByRole('button', { name: 'Show more' }));

            expect(screen.queryByTestId('task-detail-panel')).not.toBeInTheDocument();
            expect(screen.getByRole('checkbox', { name: 'Select row' })).not.toBeChecked();
            expect(screen.getByTestId('task-description-text')).not.toHaveClass('line-clamp-3');

            fireEvent.click(screen.getByRole('button', { name: 'Show less' }));

            expect(screen.getByTestId('task-description-text')).toHaveClass('line-clamp-3');
            expect(screen.queryByTestId('task-detail-panel')).not.toBeInTheDocument();
        });

        it('offers every named board column in the status filter, not only the three categories', async () => {
            render(<TasksPage />);
            await screen.findByText('Wire the meter');

            fireEvent.click(
                screen.getAllByRole('button', { name: /^Status/ }).find((button) => button.getAttribute('aria-haspopup') === 'dialog')!,
            );
            const dialog = await screen.findByRole('dialog', { name: 'Status' });
            expect(within(dialog).getByRole('checkbox', { name: /To do/i })).toBeInTheDocument();
            expect(within(dialog).getByRole('checkbox', { name: /In progress/i })).toBeInTheDocument();
            expect(within(dialog).getByRole('checkbox', { name: /In review/i })).toBeInTheDocument();
            expect(within(dialog).getByRole('checkbox', { name: /Blocked/i })).toBeInTheDocument();
            expect(within(dialog).getByRole('checkbox', { name: /^Done/i })).toBeInTheDocument();
        });

        it('filters by the named status, not the category bucket', async () => {
            render(<TasksPage />);
            await screen.findByText('Wire the meter');

            fireEvent.click(
                screen.getAllByRole('button', { name: /^Status/ }).find((button) => button.getAttribute('aria-haspopup') === 'dialog')!,
            );
            fireEvent.click(screen.getByRole('checkbox', { name: /In review/i }));

            await waitFor(() => expect(lastQuery()).toMatchObject({ statusNames: 'In review' }));
        });

        it('asks the server to sort when a column header is clicked', async () => {
            render(<TasksPage />);
            await screen.findByText('Wire the meter');

            fireEvent.click(screen.getByRole('columnheader', { name: /^id$/i }).querySelector('button')!);

            await waitFor(() => expect(lastQuery()).toMatchObject({ sortBy: 'key' }));
        });

        it('totals estimate, remaining and logged hours on the current page', async () => {
            render(<TasksPage />);
            await screen.findByText('Wire the meter');

            const footer = screen.getByRole('rowheader', { name: 'Total' }).closest('tr') as HTMLElement;
            expect(footer.querySelector('[data-column-id="estimate"]')).toHaveTextContent('8h');
            expect(footer.querySelector('[data-column-id="remaining"]')).toHaveTextContent('4h');
            expect(footer.querySelector('[data-column-id="logged"]')).toHaveTextContent('3h');
        });

        it('narrows by priority', async () => {
            render(<TasksPage />);
            await waitFor(() => expect(getProjectTasks).toHaveBeenCalled());

            fireEvent.click(screen.getAllByRole('button', { name: /^Priority/ }).find((button) => button.getAttribute('aria-haspopup') === 'dialog')!);
            fireEvent.click(screen.getByRole('checkbox', { name: /^Urgent/ }));

            await waitFor(() => expect(lastQuery()).toMatchObject({ priority: 'URGENT' }));
        });

        it('clears every filter back to the whole workspace, not back to me', async () => {
            render(<TasksPage />);
            await waitFor(() => expect(getProjectTasks).toHaveBeenCalled());
            fireEvent.click(screen.getAllByRole('button', { name: /^Priority/ }).find((button) => button.getAttribute('aria-haspopup') === 'dialog')!);
            fireEvent.click(screen.getByRole('checkbox', { name: /^High/ }));
            await waitFor(() => expect(lastQuery()).toMatchObject({ priority: 'HIGH' }));

            fireEvent.click(screen.getByRole('button', { name: /clear all/i }));

            await waitFor(() => expect(lastQuery().priority).toBeUndefined());
            expect(lastQuery().assigneeId).toBeUndefined();
        });

        it('remembers the slice for the next visit to the page', async () => {
            const { unmount } = render(<TasksPage />);
            await waitFor(() => expect(getProjectTasks).toHaveBeenCalled());
            const dialog = await openAssignee();
            fireEvent.click(within(dialog).getByRole('button', { name: 'Clear' }));
            fireEvent.click(within(dialog).getByRole('checkbox', { name: /^Karim/ }));
            await waitFor(() => expect(lastQuery()).toMatchObject({ assigneeId: 'user-9' }));
            unmount();

            getProjectTasks.mockClear();
            render(<TasksPage />);

            await waitFor(() => expect(lastQuery()).toMatchObject({ assigneeId: 'user-9' }));
        });

        it('lets rows be selected for a bulk delete', async () => {
            const { api } = jest.requireMock('@/lib/api');
            render(<TasksPage />);
            await screen.findByText('Wire the meter');

            const boxes = screen.getAllByRole('checkbox');
            // The first is the header's select-all; the row's own is next.
            fireEvent.click(boxes[boxes.length - 1]);

            // Scoped to the bulk bar: the row's own Delete carries the same label.
            const bar = (await screen.findByText(/1 selected/)).closest('div') as HTMLElement;
            fireEvent.click(within(bar).getByRole('button', { name: /^delete$/i }));

            const dialog = await screen.findByRole('dialog');
            fireEvent.click(within(dialog).getByRole('button', { name: /^delete$/i }));

            // One request for the whole selection, not one per row: fanning out
            // over `deleteProjectTask` burns the 20-per-minute rate limit and a
            // real selection comes back 429 on everything past the twentieth.
            await waitFor(() => expect(api.bulkDeleteProjectTasks).toHaveBeenCalledWith(['t1']));
            expect(api.deleteProjectTask).not.toHaveBeenCalled();
        });
    });

    describe('bulk edit', () => {
        beforeEach(() => {
            getProjectTasks.mockResolvedValue({
                items: [
                    task(),
                    task({
                        id: 't2',
                        title: 'Count the stock',
                        project: { id: 'p2', code: 'PRJ-0002', name: 'P2' },
                    }),
                ],
                total: 2,
                page: 1,
                limit: 25,
                pages: 1,
            });
        });

        /** Both rows picked with the header's select-all, and the bar's Edit opened. */
        const editBoth = async () => {
            render(<TasksPage />);
            await screen.findByText('Count the stock');
            fireEvent.click(screen.getAllByRole('checkbox')[0]);
            const bar = (await screen.findByText(/2 selected/)).closest('div') as HTMLElement;
            fireEvent.click(within(bar).getByRole('button', { name: /^edit$/i }));
            return screen.findByRole('dialog');
        };

        it('applies one change set to the whole selection in one request', async () => {
            const { api } = jest.requireMock('@/lib/api');
            const success = jest.spyOn(toast, 'success').mockImplementation(() => '');
            const dialog = await editBoth();
            expect(within(dialog).getByRole('heading', { name: 'Edit 2 tasks' })).toBeInTheDocument();

            const sprint = within(dialog).getByLabelText('Sprint');
            await within(sprint).findByRole('option', { name: 'Sprint 5' });
            fireEvent.change(sprint, { target: { value: 'sp5' } });
            fireEvent.change(within(dialog).getByLabelText('Status'), { target: { value: 'Done' } });
            getProjectTasks.mockClear();
            fireEvent.click(within(dialog).getByRole('button', { name: 'Apply to 2 tasks' }));

            await waitFor(() =>
                expect(api.bulkUpdateProjectTasks).toHaveBeenCalledWith({
                    ids: ['t1', 't2'],
                    sprintId: 'sp5',
                    status: 'Done',
                }),
            );
            await waitFor(() => expect(getProjectTasks).toHaveBeenCalled());
            expect(success).toHaveBeenCalledWith('2 tasks updated');
            await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
            expect(screen.queryByText(/2 selected/)).not.toBeInTheDocument();
            success.mockRestore();
        });

        it('knows the selection spans two projects, so no single story applies', async () => {
            const { api } = jest.requireMock('@/lib/api');
            const dialog = await editBoth();

            expect(within(dialog).getByText(/stories belong to one project/i)).toBeInTheDocument();
            // Both projects' teams and columns, for the assignee and status pickers.
            await waitFor(() => expect(api.getProjectColumns).toHaveBeenCalledWith('p2'));
            expect(api.getProjectColumns).toHaveBeenCalledWith('p1');
        });

        it('says which tasks the server could not change, and why', async () => {
            const { api } = jest.requireMock('@/lib/api');
            api.bulkUpdateProjectTasks.mockResolvedValue({
                updated: 1,
                skipped: [{ id: 't2', reason: 'Its project has no “Review” column.' }],
            });
            const error = jest.spyOn(toast, 'error').mockImplementation(() => '');
            jest.spyOn(toast, 'success').mockImplementation(() => '');
            const dialog = await editBoth();

            fireEvent.change(within(dialog).getByLabelText('Priority'), { target: { value: 'HIGH' } });
            fireEvent.click(within(dialog).getByRole('button', { name: 'Apply to 2 tasks' }));

            await waitFor(() =>
                expect(error).toHaveBeenCalledWith('1 task could not be updated: Its project has no “Review” column.'),
            );
            jest.restoreAllMocks();
        });

        it('keeps the selection when the dialog is cancelled', async () => {
            const { api } = jest.requireMock('@/lib/api');
            const dialog = await editBoth();

            fireEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }));

            expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
            expect(api.bulkUpdateProjectTasks).not.toHaveBeenCalled();
            expect(screen.getByText(/2 selected/)).toBeInTheDocument();
        });

        it('adds the selection to the boards picked in the same edit', async () => {
            const { api } = jest.requireMock('@/lib/api');
            const dialog = await editBoth();
            const adding = await within(dialog).findByRole('group', { name: 'Add to boards' });

            fireEvent.click(within(adding).getByRole('button', { name: 'Release 4' }));
            fireEvent.click(within(adding).getByRole('button', { name: 'Support queue' }));
            fireEvent.click(within(dialog).getByRole('button', { name: 'Apply to 2 tasks' }));

            await waitFor(() =>
                expect(api.bulkUpdateProjectTasks).toHaveBeenCalledWith({
                    ids: ['t1', 't2'],
                    addBoardIds: ['b1', 'b2'],
                }),
            );
        });
    });
    /**
     * A member whose every role is narrowed to their own records. The server
     * filters the list either way; what the page owes them is not offering a
     * filter whose every other option returns nothing.
     */
    describe('a member who reads only their own records', () => {
        const narrowMe = {
            id: 'user-me',
            tenants: [{ id: 'tenant-1', role: 'CASHIER', record_scope: 'OWN' }],
        };

        beforeEach(() => {
            const { api } = jest.requireMock('@/lib/api');
            sessionStorage.setItem('tenant_id', 'tenant-1');
            api.getMe.mockReset().mockResolvedValue(narrowMe);
        });

        it('hides the assignee filter', async () => {
            render(<TasksPage />);

            await waitFor(() => expect(getProjectTasks).toHaveBeenCalled());
            expect(screen.queryAllByLabelText(/assignee/i).filter(isFilter)).toHaveLength(0);
        });

        it('asks for everything and lets the server narrow it, in one request', async () => {
            // "Assigned to me" would drop the tasks they raised that nobody has
            // picked up yet, which are theirs by any reading. And the scope is
            // read through rather than written back over the remembered filter,
            // so the list is fetched once rather than fetched and corrected.
            render(<TasksPage />);

            await waitFor(() => expect(getProjectTasks).toHaveBeenCalled());
            expect(getProjectTasks).toHaveBeenCalledTimes(1);
            expect(getProjectTasks).toHaveBeenCalledWith(
                expect.not.objectContaining({ assigneeId: expect.anything() }),
            );
        });

        it('still shows the filter to everybody else', async () => {
            const { api } = jest.requireMock('@/lib/api');
            api.getMe.mockResolvedValue({
                id: 'user-me',
                tenants: [{ id: 'tenant-1', role: 'CASHIER', record_scope: 'ALL' }],
            });

            render(<TasksPage />);

            await waitFor(() => expect(getProjectTasks).toHaveBeenCalled());
            expect(assigneeChip()).toBeInTheDocument();
        });
    });
});

/**
 * The one-line composer. The whole point is that capturing a title costs one
 * keystroke and no dialog, so these pin the keystroke path rather than the
 * button.
 */
describe('Tasks page quick add', () => {
    const composer = () => screen.getByLabelText(/add a task/i);

    const type = async (value: string) => {
        render(<TasksPage />);
        await screen.findByText('Wire the meter');
        fireEvent.change(composer(), { target: { value } });
        return composer();
    };

    it('creates on Enter, with the project the list is filtered to', async () => {
        const { api } = jest.requireMock('@/lib/api');
        const input = await type('Paint the shutters');

        fireEvent.keyDown(input, { key: 'Enter' });

        await waitFor(() =>
            expect(api.createProjectTask).toHaveBeenCalledWith(
                expect.objectContaining({
                    projectId: 'p1',
                    title: 'Paint the shutters',
                    assigneeId: 'user-me',
                }),
            ),
        );
    });

    it('clears the line and keeps focus, so the next task is just typing', async () => {
        const input = await type('Paint the shutters');
        fireEvent.keyDown(input, { key: 'Enter' });

        await waitFor(() => expect(composer()).toHaveValue(''));
        expect(composer()).toHaveFocus();
    });

    it('reads the tokens into real fields', async () => {
        const { api } = jest.requireMock('@/lib/api');
        const input = await type('Rewire the board @karim #bug !high ~4h');

        fireEvent.keyDown(input, { key: 'Enter' });

        await waitFor(() =>
            expect(api.createProjectTask).toHaveBeenCalledWith(
                expect.objectContaining({
                    title: 'Rewire the board',
                    assigneeId: 'user-9',
                    labelIds: ['l1'],
                    priority: 'HIGH',
                    estimateHours: 4,
                }),
            ),
        );
    });

    it('says which tokens it will apply before you commit', async () => {
        await type('Rewire @karim !high');

        expect(await screen.findByTestId('quick-add-applied')).toHaveTextContent('@karim');
    });

    // The rule the grammar is built around, asserted end to end.
    it('leaves a title that merely looks like tokens alone', async () => {
        const { api } = jest.requireMock('@/lib/api');
        const input = await type('Email @bkash about #f3f4f6');

        fireEvent.keyDown(input, { key: 'Enter' });

        await waitFor(() => expect(api.createProjectTask).toHaveBeenCalled());
        const sent = api.createProjectTask.mock.calls[0][0];
        expect(sent.title).toBe('Email @bkash about #f3f4f6');
        expect(sent.labelIds).toBeUndefined();
    });

    it('will not create a task that is only tokens', async () => {
        const { api } = jest.requireMock('@/lib/api');
        const input = await type('@karim !high');

        fireEvent.keyDown(input, { key: 'Enter' });

        await waitFor(() => expect(screen.getByTestId('quick-add-applied')).toBeInTheDocument());
        expect(api.createProjectTask).not.toHaveBeenCalled();
    });

    it('opens the full dialog for the fields the line does not carry', async () => {
        render(<TasksPage />);
        await screen.findByText('Wire the meter');

        fireEvent.click(screen.getByRole('button', { name: /more fields/i }));

        expect(await screen.findByRole('dialog')).toBeInTheDocument();
    });
});

describe('Tasks page inline row editing', () => {
    const statusCell = () => screen.getAllByTestId('row-status')[0];

    it('shows the row’s own value before any options are loaded', async () => {
        const { api } = jest.requireMock('@/lib/api');
        render(<TasksPage />);
        await screen.findByText('Wire the meter');

        expect(statusCell()).toHaveTextContent('To do');
        // Nothing fetched for a list nobody has touched a picker on.
        expect(api.getProjectColumns).not.toHaveBeenCalled();
    });

    it('loads the row’s own project’s columns when the picker is touched', async () => {
        const { api } = jest.requireMock('@/lib/api');
        render(<TasksPage />);
        await screen.findByText('Wire the meter');

        fireEvent.focus(statusCell());

        await waitFor(() => expect(api.getProjectColumns).toHaveBeenCalledWith('p1'));
    });

    /**
     * Per project, not per row — the obvious implementation is an N+1 that grows
     * with the page.
     */
    it('fetches a project once however many of its rows are touched', async () => {
        const { api } = jest.requireMock('@/lib/api');
        getProjectTasks.mockResolvedValue({
            items: [task(), task({ id: 't2', title: 'Second' })],
            total: 2,
            page: 1,
            limit: 25,
            pages: 1,
        });
        render(<TasksPage />);
        await screen.findByText('Second');

        for (const cell of screen.getAllByTestId('row-status')) fireEvent.focus(cell);

        await waitFor(() => expect(api.getProjectColumns).toHaveBeenCalled());
        expect(api.getProjectColumns).toHaveBeenCalledTimes(1);
    });

    it('saves a status change without opening the card', async () => {
        const { api } = jest.requireMock('@/lib/api');
        render(<TasksPage />);
        await screen.findByText('Wire the meter');

        fireEvent.focus(statusCell());
        await waitFor(() => expect(api.getProjectColumns).toHaveBeenCalled());
        fireEvent.change(statusCell(), { target: { value: 's2' } });

        await waitFor(() =>
            expect(api.updateProjectTask).toHaveBeenCalledWith('t1', { statusId: 's2' }),
        );
        expect(screen.queryByTestId('task-detail-panel')).not.toBeInTheDocument();
    });

    it('clears both holder columns when the assignee changes', async () => {
        const { api } = jest.requireMock('@/lib/api');
        render(<TasksPage />);
        await screen.findByText('Wire the meter');

        // Re-queried each time: the row re-renders once the roster lands, and a
        // captured node is detached by then.
        const cell = () => screen.getAllByTestId('row-assignee')[0];
        fireEvent.focus(cell());
        await waitFor(() => expect(within(cell()).getByText('Rahim Uddin')).toBeInTheDocument());
        fireEvent.change(cell(), { target: { value: 'employee:emp-3' } });

        await waitFor(() =>
            expect(api.updateProjectTask).toHaveBeenCalledWith('t1', {
                assigneeId: '',
                assigneeEmployeeId: 'emp-3',
            }),
        );
    });

    /**
     * The inline picker is a native `<select>`, so a roster that arrives after
     * the popup has opened does not repaint it. These say what it offers when
     * there is nothing to offer, rather than leaving it silently blank.
     */
    it('says a project has no team rather than offering an empty list', async () => {
        const { api } = jest.requireMock('@/lib/api');
        api.getProject.mockResolvedValue({ id: 'p1', members: [] });
        render(<TasksPage />);
        await screen.findByText('Wire the meter');

        const cell = () => screen.getAllByTestId('row-assignee')[0];
        fireEvent.focus(cell());

        await waitFor(() =>
            expect(
                within(cell()).getByText("No one is on this project's team yet."),
            ).toBeInTheDocument(),
        );
    });

    it('says so when the roster could not be read at all', async () => {
        const { api } = jest.requireMock('@/lib/api');
        api.getProject.mockRejectedValue(new Error('403'));
        render(<TasksPage />);
        await screen.findByText('Wire the meter');

        const cell = () => screen.getAllByTestId('row-assignee')[0];
        fireEvent.focus(cell());

        await waitFor(() =>
            expect(
                within(cell()).getByText("Could not read this project's team."),
            ).toBeInTheDocument(),
        );
    });
});

describe('Tasks page new-task assignee', () => {
    /** The filter bar carries an "Assignee" control too, so scope to the modal. */
    const modal = () => within(screen.getByRole('dialog'));

    /** One project in the fixture, so the modal opens with it already chosen. */
    const openModal = async () => {
        render(<TasksPage />);
        await screen.findByText('Wire the meter');
        fireEvent.click(screen.getByRole('button', { name: /new task/i }));
        await screen.findByRole('dialog');
    };

    /**
     * The roster used to load on the picker's `onFocus`, which fires in the same
     * gesture that opens a native select's popup — so the popup was painted
     * before the names arrived and the first open showed nobody. Whether you saw
     * a team depended on your connection, which is what made a global bug look
     * like a per-user one.
     */
    it('fetches the roster when the project is chosen, before the picker is touched', async () => {
        const { api } = jest.requireMock('@/lib/api');
        render(<TasksPage />);
        await screen.findByText('Wire the meter');
        api.getProject.mockClear();

        fireEvent.click(screen.getByRole('button', { name: /new task/i }));
        await screen.findByRole('dialog');

        // Nothing has focused or clicked the Assignee select — choosing the
        // project is enough, which is the whole point.
        await waitFor(() => expect(api.getProject).toHaveBeenCalledWith('p1'));
    });

    it('offers the roster in the picker', async () => {
        await openModal();

        await waitFor(() =>
            expect(
                within(modal().getByLabelText('Assignee')).getByRole('option', { name: 'Karim' }),
            ).toBeInTheDocument(),
        );
    });

    it('explains an empty team under the field instead of leaving it blank', async () => {
        const { api } = jest.requireMock('@/lib/api');
        api.getProject.mockResolvedValue({ id: 'p1', members: [] });
        await openModal();

        expect(
            await modal().findByText("No one is on this project's team yet."),
        ).toBeInTheDocument();
        expect(modal().getByRole('link', { name: 'Add team members' })).toHaveAttribute(
            'href',
            '/projects/p1',
        );
    });

    it('distinguishes a roster that failed to read from an empty one', async () => {
        const { api } = jest.requireMock('@/lib/api');
        api.getProject.mockRejectedValue(new Error('403'));
        await openModal();

        expect(
            await modal().findByText("Could not read this project's team."),
        ).toBeInTheDocument();
    });

    it('says nothing when there is somebody to pick', async () => {
        await openModal();
        await waitFor(() =>
            expect(
                within(modal().getByLabelText('Assignee')).getByRole('option', { name: 'Karim' }),
            ).toBeInTheDocument(),
        );

        expect(
            modal().queryByText("No one is on this project's team yet."),
        ).not.toBeInTheDocument();
    });
});

describe('Tasks page remaining hours', () => {
    it('shows the figure with no trend chart', async () => {
        getProjectTasks.mockResolvedValue({
            items: [task({ remaining_hours: '5', remaining_trend: [16, 12, 9, 5] })],
            total: 1,
            page: 1,
            limit: 25,
            pages: 1,
        });
        render(<TasksPage />);
        await screen.findByText('Wire the meter');

        const cell = document.querySelector('tbody [data-column-id="remaining"]');
        expect(cell).toHaveTextContent('5h');
        expect(screen.queryByTestId('remaining-trend')).not.toBeInTheDocument();
        expect(cell?.querySelector('svg')).toBeNull();
        expect(screen.getByRole('columnheader', { name: /remaining/i })).not.toHaveStyle({
            width: '180px',
        });
    });
});
