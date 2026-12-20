import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import TaskDetailPanel from './TaskDetailPanel';
import { useProjectTimerStore } from '@/lib/project-timer-store';

/**
 * Types into a `RichTextEditor`, which is a contenteditable rather than a
 * textarea — `fireEvent.change` has no value setter to reach for.
 *
 * Goes through ProseMirror's own paste handling rather than poking at the
 * DOM: that is the one path that produces a real document, and a document is
 * what the editor serializes back to markdown.
 */
const typeInEditor = (editor: HTMLElement, text: string) => {
    fireEvent.focus(editor);
    // Over whatever is there, the way typing into a box you have selected
    // would be — so this reads "the description is now X", not "X as well".
    selectAll(editor);
    fireEvent.paste(editor, {
        clipboardData: {
            files: [],
            getData: (type: string) => (type === 'text/plain' ? text : ''),
            types: ['text/plain'],
        },
    });
};

/** Ctrl+A, which is how a person selects an editor's whole contents. */
const selectAll = (editor: HTMLElement) => {
    fireEvent.focus(editor);
    fireEvent.keyDown(editor, { key: 'a', ctrlKey: true });
};

jest.mock('@/lib/toast', () => ({
    toast: { success: jest.fn(), error: jest.fn(), info: jest.fn() },
}));

const getProjectTask = jest.fn();
const getProjectLabels = jest.fn();
const updateProjectTask = jest.fn();
const addTaskChecklistItem = jest.fn();
const updateTaskChecklistItem = jest.fn();
const deleteTaskChecklistItem = jest.fn();
const reorderTaskChecklist = jest.fn();
const getTaskComments = jest.fn();
const getTaskActivity = jest.fn();
const getTaskWatchers = jest.fn();
const addTaskComment = jest.fn();
const updateTaskComment = jest.fn();
const deleteTaskComment = jest.fn();
const watchTask = jest.fn();
const unwatchTask = jest.fn();
const getProjectColumns = jest.fn();
const getTaskAttachments = jest.fn();
const addTaskAttachment = jest.fn();
const deleteTaskAttachment = jest.fn();
const getProject = jest.fn();
const getProjectStories = jest.fn();
const getSprints = jest.fn();
const getProjects = jest.fn();
const logProjectTime = jest.fn();
const getProjectTimer = jest.fn();
const startProjectTimer = jest.fn();
const stopProjectTimer = jest.fn();

jest.mock('@/lib/api', () => ({
    api: {
        getProjectTask: (...args: unknown[]) => getProjectTask(...args),
        getProjectLabels: (...args: unknown[]) => getProjectLabels(...args),
        updateProjectTask: (...args: unknown[]) => updateProjectTask(...args),
        getTaskRemainingHistory: jest.fn().mockResolvedValue([]),
        getProjectTaskStatuses: jest.fn().mockResolvedValue([]),
        addTaskChecklistItem: (...args: unknown[]) => addTaskChecklistItem(...args),
        updateTaskChecklistItem: (...args: unknown[]) => updateTaskChecklistItem(...args),
        deleteTaskChecklistItem: (...args: unknown[]) => deleteTaskChecklistItem(...args),
        reorderTaskChecklist: (...args: unknown[]) => reorderTaskChecklist(...args),
        getMe: jest.fn().mockResolvedValue({ id: 'user-me' }),
        getTaskComments: (...args: unknown[]) => getTaskComments(...args),
        getTaskActivity: (...args: unknown[]) => getTaskActivity(...args),
        getTaskWatchers: (...args: unknown[]) => getTaskWatchers(...args),
        addTaskComment: (...args: unknown[]) => addTaskComment(...args),
        updateTaskComment: (...args: unknown[]) => updateTaskComment(...args),
        deleteTaskComment: (...args: unknown[]) => deleteTaskComment(...args),
        watchTask: (...args: unknown[]) => watchTask(...args),
        unwatchTask: (...args: unknown[]) => unwatchTask(...args),
        getProjectColumns: (...args: unknown[]) => getProjectColumns(...args),
        getTaskAttachments: (...args: unknown[]) => getTaskAttachments(...args),
        addTaskAttachment: (...args: unknown[]) => addTaskAttachment(...args),
        deleteTaskAttachment: (...args: unknown[]) => deleteTaskAttachment(...args),
        getProject: (...args: unknown[]) => getProject(...args),
        getProjectStories: (...args: unknown[]) => getProjectStories(...args),
        getSprints: (...args: unknown[]) => getSprints(...args),
        getProjects: (...args: unknown[]) => getProjects(...args),
        logProjectTime: (...args: unknown[]) => logProjectTime(...args),
        // Left unmocked the timer read threw, `TimerButton` caught it and
        // rendered nothing — so every assertion about the clock passed against
        // an absent button. Mocked to "no timer running" so it actually renders.
        getProjectTimer: (...args: unknown[]) => getProjectTimer(...args),
        startProjectTimer: (...args: unknown[]) => startProjectTimer(...args),
        stopProjectTimer: (...args: unknown[]) => stopProjectTimer(...args),
        deleteProjectTimeEntry: jest.fn().mockResolvedValue({}),
    },
}));

const blocked = { id: 'l1', name: 'Blocked', color: 'RED' };
const waiting = { id: 'l2', name: 'Client waiting', color: 'AMBER' };

const item = (id: string, text: string, isDone = false, sortOrder = 0) => ({
    id,
    text,
    is_done: isDone,
    sort_order: sortOrder,
});

/** What a clipboard hands over when you paste a screenshot. */
const screenshot = (name = 'shot.png') => new File(['binary'], name, { type: 'image/png' });

const withChecklist = (items: ReturnType<typeof item>[]) => ({
    id: 't1',
    title: 'Wire the meter',
    project: { id: 'project-1', code: 'PRJ-0001', name: 'Fit-out' },
    checklistItems: items,
    timeEntries: [],
});

beforeEach(() => {
    for (const mock of [
        getProjectTask,
        getProjectLabels,
        updateProjectTask,
        addTaskChecklistItem,
        updateTaskChecklistItem,
        deleteTaskChecklistItem,
        reorderTaskChecklist,
        getTaskComments,
        getTaskActivity,
        getTaskWatchers,
        addTaskComment,
        updateTaskComment,
        deleteTaskComment,
        watchTask,
        unwatchTask,
        getProjectColumns,
        getTaskAttachments,
        addTaskAttachment,
        deleteTaskAttachment,
        getProject,
        getProjectStories,
        getSprints,
        getProjects,
        logProjectTime,
        getProjectTimer,
        startProjectTimer,
        stopProjectTimer,
    ]) {
        mock.mockReset();
        mock.mockResolvedValue({});
    }
    getProjects.mockResolvedValue({ items: [] });
    getProject.mockResolvedValue({ id: 'project-1', members: [] });
    getProjectLabels.mockResolvedValue([]);
    getTaskComments.mockResolvedValue([]);
    getTaskActivity.mockResolvedValue([]);
    getTaskWatchers.mockResolvedValue([]);
    getProjectColumns.mockResolvedValue([]);
    getProjectStories.mockResolvedValue([]);
    getSprints.mockResolvedValue([]);
    getTaskAttachments.mockResolvedValue([]);
    // No timer running, so the button offers Start.
    getProjectTimer.mockResolvedValue(null);
    getProjectTask.mockResolvedValue(
        withChecklist([item('c1', 'Pull the cable', true), item('c2', 'Fit the box', false, 1)]),
    );
});

const panel = () => render(<TaskDetailPanel taskId="t1" onClose={jest.fn()} />);

/**
 * Attachments, time entries, the remaining log, the activity feed and the label
 * catalogue are collapsed now, and fetch only when opened — six of the ten
 * requests opening a card used to make were for them.
 */
const openSection = async (name: RegExp) =>
    fireEvent.click(await screen.findByRole('button', { name }));

/**
 * The record sections are a tab strip at the foot of the card now, not four
 * stacked collapsibles — so they are reached by role `tab`, and only the
 * selected one is mounted. Comments is the tab a card opens on.
 */
const openTab = async (name: RegExp) =>
    fireEvent.click(await screen.findByRole('tab', { name }));

describe('TaskDetailPanel checklist', () => {
    it('renders the items the task already carries', async () => {
        panel();

        expect(await screen.findByText('Pull the cable')).toBeInTheDocument();
        expect(screen.getByText('Fit the box')).toBeInTheDocument();
    });

    it('shows progress against the total', async () => {
        panel();
        expect(await screen.findByText('1 of 2')).toBeInTheDocument();
    });

    it('says all done rather than 2 of 2', async () => {
        getProjectTask.mockResolvedValue(
            withChecklist([item('c1', 'Pull the cable', true), item('c2', 'Fit the box', true, 1)]),
        );
        panel();

        expect(await screen.findByText('All done')).toBeInTheDocument();
    });

    it('ticking an item sends only the done flag', async () => {
        panel();
        fireEvent.click(await screen.findByLabelText('Fit the box'));

        await waitFor(() =>
            expect(updateTaskChecklistItem).toHaveBeenCalledWith('c2', { isDone: true }),
        );
    });

    it('unticks an item that is already done', async () => {
        panel();
        fireEvent.click(await screen.findByLabelText('Pull the cable'));

        await waitFor(() =>
            expect(updateTaskChecklistItem).toHaveBeenCalledWith('c1', { isDone: false }),
        );
    });

    it('adds an item and clears the field', async () => {
        panel();
        await screen.findByText('Pull the cable');

        fireEvent.click(screen.getByRole('button', { name: 'Add item' }));
        const field = screen.getByPlaceholderText('What needs doing?');
        fireEvent.change(field, { target: { value: '  Test the circuit  ' } });
        fireEvent.click(screen.getByRole('button', { name: 'Add an item' }));

        await waitFor(() =>
            // Trimmed — a leading space should not become part of the item.
            expect(addTaskChecklistItem).toHaveBeenCalledWith('t1', { text: 'Test the circuit' }),
        );
        await waitFor(() => expect(field).toHaveValue(''));
    });

    it('refuses to add a blank item', async () => {
        panel();
        await screen.findByText('Pull the cable');

        fireEvent.click(screen.getByRole('button', { name: 'Add item' }));
        const field = screen.getByPlaceholderText('What needs doing?');
        fireEvent.change(field, { target: { value: '   ' } });
        fireEvent.click(screen.getByRole('button', { name: 'Add an item' }));

        expect(addTaskChecklistItem).not.toHaveBeenCalled();
    });

    it('renames an item on Enter', async () => {
        panel();
        fireEvent.click(await screen.findByText('Fit the box'));

        const editor = screen.getByDisplayValue('Fit the box');
        fireEvent.change(editor, { target: { value: 'Fit the junction box' } });
        fireEvent.keyDown(editor, { key: 'Enter' });

        await waitFor(() =>
            expect(updateTaskChecklistItem).toHaveBeenCalledWith('c2', {
                text: 'Fit the junction box',
            }),
        );
    });

    it('discards the edit on Escape', async () => {
        panel();
        fireEvent.click(await screen.findByText('Fit the box'));

        const editor = screen.getByDisplayValue('Fit the box');
        fireEvent.change(editor, { target: { value: 'Something else' } });
        fireEvent.keyDown(editor, { key: 'Escape' });

        expect(updateTaskChecklistItem).not.toHaveBeenCalled();
        expect(screen.getByText('Fit the box')).toBeInTheDocument();
    });

    it('does not save a rename that changed nothing', async () => {
        panel();
        fireEvent.click(await screen.findByText('Fit the box'));
        fireEvent.blur(screen.getByDisplayValue('Fit the box'));

        expect(updateTaskChecklistItem).not.toHaveBeenCalled();
    });

    // Two PATCHes swapping a pair can half-apply and leave both items on the
    // same sort_order, and checklistItems only orders by sort_order.
    it('reordering sends the whole order, not the swapped pair', async () => {
        panel();
        await screen.findByText('Pull the cable');

        fireEvent.click(screen.getAllByLabelText('Move up')[1]);

        await waitFor(() =>
            expect(reorderTaskChecklist).toHaveBeenCalledWith('t1', ['c2', 'c1']),
        );
        expect(updateTaskChecklistItem).not.toHaveBeenCalled();
    });

    it('cannot move the first item up or the last item down', async () => {
        panel();
        await screen.findByText('Pull the cable');

        expect(screen.getAllByLabelText('Move up')[0]).toBeDisabled();
        expect(screen.getAllByLabelText('Move down')[1]).toBeDisabled();
    });

    it('deletes an item', async () => {
        panel();
        await screen.findByText('Pull the cable');

        fireEvent.click(screen.getAllByLabelText('Delete item')[0]);

        await waitFor(() => expect(deleteTaskChecklistItem).toHaveBeenCalledWith('c1'));
    });

    it('reloads the task after a change so the panel shows the saved state', async () => {
        panel();
        await screen.findByText('Pull the cable');
        expect(getProjectTask).toHaveBeenCalledTimes(1);

        fireEvent.click(screen.getByLabelText('Fit the box'));

        await waitFor(() => expect(getProjectTask).toHaveBeenCalledTimes(2));
    });

    it('says so when there is no checklist yet', async () => {
        getProjectTask.mockResolvedValue(withChecklist([]));
        panel();

        expect(await screen.findByText('No checklist items yet.')).toBeInTheDocument();
    });

    it('hides the progress bar when there is nothing to track', async () => {
        getProjectTask.mockResolvedValue(withChecklist([]));
        panel();

        await screen.findByText('No checklist items yet.');
        expect(screen.queryByRole('progressbar')).not.toBeInTheDocument();
    });

    it('reports a failed save instead of silently dropping it', async () => {
        const { toast } = jest.requireMock('@/lib/toast');
        updateTaskChecklistItem.mockRejectedValue(new Error('Nope'));
        panel();

        fireEvent.click(await screen.findByLabelText('Fit the box'));

        await waitFor(() => expect(toast.error).toHaveBeenCalledWith('Nope'));
        // There is no optimistic tick to roll back — the panel only re-reads the
        // task on success, so a failed save leaves the item as the server has it.
        expect(screen.getByLabelText('Fit the box')).not.toBeChecked();
        expect(screen.getByText('1 of 2')).toBeInTheDocument();
    });
});

describe('TaskDetailPanel labels', () => {
    beforeEach(() => {
        getProjectLabels.mockResolvedValue([blocked, waiting]);
    });

    /**
     * The labels a task wears are on the card as their own chips now, and the
     * picker is a click on them away. It lists the workspace's catalogue, which
     * loads the first time it opens — so every case waits for a row that only
     * the catalogue carries.
     */
    const openLabels = async () => {
        fireEvent.click(await screen.findByRole('button', { name: 'Labels' }));
        await screen.findByRole('option', { name: 'Client waiting' });
    };

    it('shows the labels a task wears without opening anything', async () => {
        getProjectTask.mockResolvedValue({ ...withChecklist([]), labels: [{ label: blocked }] });
        panel();

        // It was a collapsed section: a card's labels could not be seen without
        // opening it. The chips come with the task, so nothing is fetched.
        expect(await screen.findByRole('button', { name: 'Labels' })).toHaveTextContent('Blocked');
        expect(getProjectLabels).not.toHaveBeenCalled();
    });

    it('offers every label in the workspace', async () => {
        panel();
        await openLabels();

        expect(screen.getByRole('option', { name: 'Blocked' })).toBeInTheDocument();
        expect(screen.getByRole('option', { name: 'Client waiting' })).toBeInTheDocument();
        expect(screen.getByRole('listbox', { name: 'Labels' })).toHaveAttribute(
            'aria-multiselectable',
            'true',
        );
    });

    it('shows which are on the task', async () => {
        getProjectTask.mockResolvedValue({ ...withChecklist([]), labels: [{ label: blocked }] });
        panel();
        await openLabels();

        expect(screen.getByRole('option', { name: 'Blocked' })).toHaveAttribute('aria-selected', 'true');
        expect(screen.getByRole('option', { name: 'Client waiting' })).toHaveAttribute(
            'aria-selected',
            'false',
        );
    });

    // The endpoint replaces the set rather than patching it, so a toggle has to
    // send everything that should remain — not just the one that changed.
    it('adds a label by sending the whole set', async () => {
        getProjectTask.mockResolvedValue({ ...withChecklist([]), labels: [{ label: blocked }] });
        panel();
        await openLabels();

        fireEvent.click(screen.getByRole('option', { name: 'Client waiting' }));

        await waitFor(() =>
            expect(updateProjectTask).toHaveBeenCalledWith('t1', {
                labelIds: ['l1', 'l2'],
                // The cover follows the FIRST label, which the addition did not
                // change — it is still Blocked.
                coverColor: blocked.color,
            }),
        );
    });

    it('removes a label by sending the set without it', async () => {
        getProjectTask.mockResolvedValue({
            ...withChecklist([]),
            labels: [{ label: blocked }, { label: waiting }],
        });
        panel();
        await openLabels();

        fireEvent.click(screen.getByRole('option', { name: 'Blocked' }));

        await waitFor(() =>
            expect(updateProjectTask).toHaveBeenCalledWith('t1', {
                labelIds: ['l2'],
                // Removing the first label hands the cover to what is now first.
                coverColor: waiting.color,
            }),
        );
    });

    it('clears the last label with an empty array, not by omitting the field', async () => {
        getProjectTask.mockResolvedValue({ ...withChecklist([]), labels: [{ label: blocked }] });
        panel();
        await openLabels();

        fireEvent.click(screen.getByRole('option', { name: 'Blocked' }));

        await waitFor(() =>
            expect(updateProjectTask).toHaveBeenCalledWith('t1', { labelIds: [], coverColor: '' }),
        );
    });

    // Ticking three labels is three clicks, not three trips back to the chip.
    it('stays open while labels are ticked', async () => {
        panel();
        await openLabels();

        fireEvent.click(screen.getByRole('option', { name: 'Blocked' }));
        await waitFor(() => expect(updateProjectTask).toHaveBeenCalled());

        expect(screen.getByRole('listbox', { name: 'Labels' })).toBeInTheDocument();
    });

    it('says so when the workspace has no labels', async () => {
        getProjectLabels.mockResolvedValue([]);
        panel();

        fireEvent.click(await screen.findByRole('button', { name: 'Labels' }));

        expect(await screen.findByText('No labels yet.')).toBeInTheDocument();
        expect(screen.queryByRole('option', { name: 'Blocked' })).not.toBeInTheDocument();
    });
});

describe('TaskDetailPanel dates', () => {
    it('shows the dates the task carries, trimmed to the date part', async () => {
        getProjectTask.mockResolvedValue({
            ...withChecklist([]),
            start_date: '2026-08-01T00:00:00.000Z',
            due_date: '2026-08-10T00:00:00.000Z',
        });
        panel();

        // Start date came off the card: the first hour logged already says when
        // work began, and two sources for one fact is how they drift. The
        // column is untouched — only the input is gone.
        // UTC midnight is 6:00 in the default workspace zone (Asia/Dhaka).
        expect(await screen.findByLabelText('Due date/time')).toHaveValue('2026-08-10T06:00');
        expect(screen.queryByLabelText('Start date')).not.toBeInTheDocument();
    });

    // PATCH reads undefined as "leave alone", so only '' can mean "no date" —
    // and the DTO has a ValidateIf so the empty string is not a 400.
    it('clears a date by sending an empty string, not undefined', async () => {
        getProjectTask.mockResolvedValue({
            ...withChecklist([]),
            due_date: '2026-08-10T00:00:00.000Z',
        });
        panel();

        fireEvent.change(await screen.findByLabelText('Due date/time'), { target: { value: '' } });

        await waitFor(() => expect(updateProjectTask).toHaveBeenCalledWith('t1', { dueDate: '' }));
    });

    it('says nothing when the dates are in order', async () => {
        getProjectTask.mockResolvedValue({
            ...withChecklist([]),
            start_date: '2026-08-01T00:00:00.000Z',
            due_date: '2026-08-10T00:00:00.000Z',
        });
        panel();

        await screen.findByLabelText('Due date/time');
        expect(screen.queryByText('The start is after the due date.')).not.toBeInTheDocument();
    });

    it('reports a failed save', async () => {
        const { toast } = jest.requireMock('@/lib/toast');
        updateProjectTask.mockRejectedValue(new Error('Nope'));
        panel();

        fireEvent.change(await screen.findByLabelText('Due date/time'), {
            target: { value: '2026-08-05T15:30' },
        });

        await waitFor(() => expect(toast.error).toHaveBeenCalledWith('Nope'));
    });
});

describe('TaskDetailPanel activity', () => {
    const comment = (id: string, at: string, userId = 'user-me') => ({
        id,
        body: `Comment ${id}`,
        created_at: at,
        user: { id: userId, name: 'Karim', email: 'k@x.com' },
    });

    const statusMove = {
        id: 'a1',
        type: 'STATUS_CHANGED',
        data: { from: 'To do', to: 'Doing' },
        created_at: '2026-08-03T11:00:00Z',
        actor: { id: 'user-2', name: 'Rahim', email: 'r@x.com' },
    };

    it('keeps the activity log out of the comments tab', async () => {
        // They were one timeline until 2026-09-14, which buried a two-line
        // reply between six status moves. One fetch still, two tabs.
        getTaskComments.mockResolvedValue([comment('c1', '2026-08-03T10:00:00Z')]);
        getTaskActivity.mockResolvedValue([statusMove]);
        panel();
        await openTab(/^Comments/);

        expect(await screen.findByText('Comment c1')).toBeInTheDocument();
        expect(screen.queryByText(/moved it from To do to Doing/)).not.toBeInTheDocument();
    });

    it('keeps comments out of the activity tab, and offers no box to write one', async () => {
        getTaskComments.mockResolvedValue([comment('c1', '2026-08-03T10:00:00Z')]);
        getTaskActivity.mockResolvedValue([statusMove]);
        panel();
        await openTab(/^Activity/);

        expect(await screen.findByText(/moved it from To do to Doing/)).toBeInTheDocument();
        expect(screen.queryByText('Comment c1')).not.toBeInTheDocument();
        // Nothing to write on a log of what the system saw.
        expect(screen.queryByLabelText('Add a comment…')).not.toBeInTheDocument();
    });

    it('posts a comment and clears the box', async () => {
        panel();
        await openTab(/^Comments/);
        const box = await screen.findByLabelText('Add a comment…');
        typeInEditor(box, '  Looks done  ');
        fireEvent.click(screen.getByRole('button', { name: 'Comment' }));

        await waitFor(() => expect(addTaskComment).toHaveBeenCalledWith('t1', 'Looks done'));
        await waitFor(() => expect(box).toHaveTextContent(''));
    });

    it('posts a comment on Ctrl/⌘+Enter', async () => {
        panel();
        await openTab(/^Comments/);
        const box = await screen.findByLabelText('Add a comment…');
        typeInEditor(box, 'Looks done');
        fireEvent.keyDown(box, { key: 'Enter', ctrlKey: true });

        await waitFor(() => expect(addTaskComment).toHaveBeenCalledWith('t1', 'Looks done'));
    });

    it('will not post an empty comment', async () => {
        panel();
        await openTab(/^Comments/);
        await screen.findByLabelText('Add a comment…');
        expect(screen.getByRole('button', { name: 'Comment' })).toBeDisabled();
    });

    it('renders a comment as markdown, image and all', async () => {
        // Shown as the literal `![…](…)` it would be the one part of a comment
        // nobody can read.
        getTaskComments.mockResolvedValue([
            {
                ...comment('c1', '2026-08-03T10:00:00Z'),
                body: 'Same crash here:\n\n![shot.png](https://cdn/shot.png)',
            },
        ]);
        panel();
        await openTab(/^Comments/);

        expect(await screen.findByAltText('shot.png')).toHaveAttribute(
            'src',
            'https://cdn/shot.png',
        );
    });

    it('attaches an image pasted into the comment box', async () => {
        addTaskAttachment.mockResolvedValue({
            id: 'a1',
            file_url: 'https://cdn/shot.png',
            file_name: 'shot.png',
        });
        panel();
        await openTab(/^Comments/);
        const box = await screen.findByLabelText('Add a comment…');

        fireEvent.paste(box, { clipboardData: { files: [screenshot()], getData: () => '', types: ['Files'] } });

        await waitFor(() => expect(addTaskAttachment).toHaveBeenCalled());
        await waitFor(() => expect(box.querySelector('img')).toHaveAttribute('src', 'https://cdn/shot.png'));

        fireEvent.click(screen.getByRole('button', { name: 'Comment' }));
        await waitFor(() =>
            expect(addTaskComment).toHaveBeenCalledWith('t1', '![shot.png](https://cdn/shot.png)'),
        );
    });

    it('drops the attachment when the only comment showing it is deleted', async () => {
        const withShot = {
            ...comment('c1', '2026-08-03T10:00:00Z'),
            body: 'See ![shot.png](https://cdn/shot.png)',
        };
        let gone = false;
        getTaskComments.mockImplementation(() => Promise.resolve(gone ? [] : [withShot]));
        getTaskAttachments.mockResolvedValue([
            {
                id: 'a1',
                file_url: 'https://cdn/shot.png',
                file_name: 'shot.png',
                mime_type: 'image/png',
                file_size: 1000,
                created_at: '2026-08-03T10:00:00Z',
            },
        ]);
        deleteTaskComment.mockImplementation(() => {
            gone = true;
            return Promise.resolve({});
        });
        panel();
        await openTab(/^Comments/);

        fireEvent.click(await screen.findByRole('button', { name: 'Delete' }));

        await waitFor(() => expect(deleteTaskComment).toHaveBeenCalledWith('c1'));
        await waitFor(() => expect(deleteTaskAttachment).toHaveBeenCalledWith('a1'));
    });

    it('offers edit and delete only on your own comment', async () => {
        getTaskComments.mockResolvedValue([
            comment('mine', '2026-08-03T10:00:00Z', 'user-me'),
            comment('theirs', '2026-08-03T09:00:00Z', 'user-2'),
        ]);
        panel();
        await openTab(/^Comments/);

        await screen.findByText('Comment mine');
        // One Edit and one Delete — for the one comment that is yours.
        expect(screen.getAllByRole('button', { name: 'Edit' })).toHaveLength(1);
        expect(screen.getAllByRole('button', { name: 'Delete' })).toHaveLength(1);
    });

    // Scoped to the comment: the re-estimate form above has its own Save.
    const commentEditor = () =>
        within(screen.getByLabelText('Edit comment').closest('li') as HTMLElement);

    it('edits your own comment', async () => {
        getTaskComments.mockResolvedValue([comment('c1', '2026-08-03T10:00:00Z')]);
        panel();
        await openTab(/^Comments/);

        fireEvent.click(await screen.findByRole('button', { name: 'Edit' }));
        typeInEditor(screen.getByLabelText('Edit comment'), 'Revised');
        fireEvent.click(commentEditor().getByRole('button', { name: 'Save' }));

        await waitFor(() => expect(updateTaskComment).toHaveBeenCalledWith('c1', 'Revised'));
    });

    it('does not save an edit that changed nothing', async () => {
        getTaskComments.mockResolvedValue([comment('c1', '2026-08-03T10:00:00Z')]);
        panel();
        await openTab(/^Comments/);

        fireEvent.click(await screen.findByRole('button', { name: 'Edit' }));
        fireEvent.click(commentEditor().getByRole('button', { name: 'Save' }));

        expect(updateTaskComment).not.toHaveBeenCalled();
    });

    it('drops an edit through the cross', async () => {
        getTaskComments.mockResolvedValue([comment('c1', '2026-08-03T10:00:00Z')]);
        panel();
        await openTab(/^Comments/);

        fireEvent.click(await screen.findByRole('button', { name: 'Edit' }));
        typeInEditor(screen.getByLabelText('Edit comment'), 'Revised');
        fireEvent.click(commentEditor().getByRole('button', { name: 'Cancel' }));

        expect(await screen.findByText('Comment c1')).toBeInTheDocument();
        expect(screen.queryByLabelText('Edit comment')).not.toBeInTheDocument();
        expect(updateTaskComment).not.toHaveBeenCalled();
    });

    // An empty timeline and a broken one look identical otherwise — the trap
    // logged against useServerList, in miniature.
    it('says the feed failed rather than showing it as empty', async () => {
        getTaskActivity.mockRejectedValue(new Error('nope'));
        panel();
        await openTab(/^Comments/);

        expect(await screen.findByText('Could not load the activity.')).toBeInTheDocument();
        expect(screen.queryByText('Nothing has happened here yet.')).not.toBeInTheDocument();
    });

    it('says so when there is genuinely nothing yet', async () => {
        panel();
        await openTab(/^Comments/);
        expect(await screen.findByText('Nothing has happened here yet.')).toBeInTheDocument();
    });
});

/**
 * Watching is the task's, not its comment feed's: the button moved from inside
 * the Comments tab to the card's header, and whether the viewer watches comes
 * with the task read (`viewer_watching`) instead of a watcher-list fetch.
 */
describe('TaskDetailPanel watching', () => {
    it('watches a task you are not watching, from the header', async () => {
        panel();

        fireEvent.click(await screen.findByRole('button', { name: 'Watch' }));

        await waitFor(() => expect(watchTask).toHaveBeenCalledWith('t1'));
        // Reachable without opening a tab, and without the watcher list.
        expect(getTaskWatchers).not.toHaveBeenCalled();
    });

    it('unwatches one you are', async () => {
        getProjectTask.mockResolvedValue({ ...withChecklist([]), viewer_watching: true });
        panel();

        fireEvent.click(await screen.findByRole('button', { name: 'Watching' }));

        await waitFor(() => expect(unwatchTask).toHaveBeenCalledWith('t1'));
    });

    it('shows you are already watching when you are', async () => {
        getProjectTask.mockResolvedValue({ ...withChecklist([]), viewer_watching: true });
        panel();

        expect(await screen.findByRole('button', { name: 'Watching' })).toHaveAttribute(
            'aria-pressed',
            'true',
        );
    });

    // Neither endpoint answers with the task, and re-reading it would cost the
    // round trip `apply` exists to avoid.
    it('flips the button from what it just did, without re-reading the card', async () => {
        panel();

        fireEvent.click(await screen.findByRole('button', { name: 'Watch' }));

        expect(await screen.findByRole('button', { name: 'Watching' })).toHaveAttribute(
            'aria-pressed',
            'true',
        );
        expect(getProjectTask).toHaveBeenCalledTimes(1);
    });
});

describe('TaskDetailPanel title', () => {
    /**
     * The title used to be a heading you clicked to turn into an input — a
     * hidden affordance, and one of five different ways this panel saved a
     * field. It is simply a field now, under the same rule as every other.
     */
    const field = async () => (await screen.findAllByDisplayValue('Wire the meter'))[0];

    it('is a field from the start, with no click to discover', async () => {
        panel();

        expect(await field()).toBeInTheDocument();
        expect(screen.queryByRole('button', { name: /^Edit title/ })).not.toBeInTheDocument();
    });

    it('saves on Enter', async () => {
        panel();
        const input = await field();

        fireEvent.change(input, { target: { value: '  Wire the sub-meter  ' } });
        fireEvent.keyDown(input, { key: 'Enter' });
        fireEvent.blur(input);

        await waitFor(() =>
            // Trimmed — trailing whitespace is never part of what they meant.
            expect(updateProjectTask).toHaveBeenCalledWith('t1', { title: 'Wire the sub-meter' }),
        );
    });

    it('saves when the field loses focus', async () => {
        panel();
        const input = await field();

        fireEvent.change(input, { target: { value: 'Wire the riser' } });
        fireEvent.blur(input);

        await waitFor(() =>
            expect(updateProjectTask).toHaveBeenCalledWith('t1', { title: 'Wire the riser' }),
        );
    });

    it('discards the edit on Escape', async () => {
        panel();
        const input = await field();

        fireEvent.change(input, { target: { value: 'Something else' } });
        fireEvent.keyDown(input, { key: 'Escape' });

        expect(input).toHaveValue('Wire the meter');
        expect(updateProjectTask).not.toHaveBeenCalled();
    });

    // Quietly erasing the one thing that names the card is worse than ignoring
    // the edit, and the backend would refuse it anyway.
    it('refuses to blank the title', async () => {
        panel();
        const input = await field();

        fireEvent.change(input, { target: { value: '   ' } });
        fireEvent.blur(input);

        expect(updateProjectTask).not.toHaveBeenCalled();
    });

    it('saves nothing when the title is untouched', async () => {
        panel();
        fireEvent.blur(await field());

        expect(updateProjectTask).not.toHaveBeenCalled();
    });
});

describe('TaskDetailPanel description', () => {
    const withDescription = (description: string | null) => ({
        id: 't1',
        title: 'Wire the meter',
        description,
        checklistItems: [],
        timeEntries: [],
    });

    /**
     * Under the same rule as every other field on the card now: click it, type,
     * click away, it saves. It used to need a pencil to get into and a
     * Save/Cancel pair to get out of.
     */
    const edit = async () => {
        fireEvent.click(await screen.findByRole('button', { name: 'Description' }));
        return screen.getByLabelText('Description');
    };

    /**
     * The whole editor — toolbar, input and hint — rather than the
     * contenteditable alone. Blur is caught here because a toolbar button
     * steals focus from the input, and committing on the input's own blur
     * would save every time somebody reached for bold.
     */
    const editorShell = (editor: HTMLElement) =>
        editor.closest('[data-rich-text-editor]') as HTMLElement;

    /** Focus leaving the whole editor, which is what commits. */
    const leave = (editor: HTMLElement) =>
        fireEvent.blur(editorShell(editor), { relatedTarget: null });

    /**
     * A mouse press the way Safari makes one. A click never focuses a button
     * there, so unless the press is stopped at mousedown the editor loses focus
     * to nothing — which is exactly what leaving it looks like, and leaving it
     * saves — before the click itself lands.
     */
    const press = (button: HTMLElement, editor: HTMLElement) => {
        if (fireEvent.mouseDown(button)) leave(editor);
        fireEvent.mouseUp(button);
        fireEvent.click(button);
    };

    /** The description's own buttons — the hours form has a Save of its own. */
    const inSection = (editor: HTMLElement) => within(editor.closest('section') as HTMLElement);

    it('offers to add one when the task has none', async () => {
        getProjectTask.mockResolvedValue(withDescription(null));
        panel();

        expect(await screen.findByText('Add a description…')).toBeInTheDocument();
    });

    it('renders what is there as markdown rather than as source', async () => {
        getProjectTask.mockResolvedValue(withDescription('**Isolate** the board first'));
        panel();

        const bold = await screen.findByText('Isolate');
        expect(bold.tagName).toBe('STRONG');
        expect(screen.queryByText('**Isolate** the board first')).not.toBeInTheDocument();
    });

    // 4D made the text itself the way in, and it still is. The Edit button is a
    // shortcut for a reader who does not know that.
    it('opens from an Edit shortcut too', async () => {
        getProjectTask.mockResolvedValue(withDescription('Old detail'));
        panel();

        fireEvent.click(await screen.findByRole('button', { name: 'Edit description' }));

        expect(screen.getByLabelText('Description')).toHaveTextContent('Old detail');
    });

    /*
     * Focus leaving the editor still saves, but it was the only way out, and
     * nothing on screen said so. A tick and a cross say it (asked for
     * 2026-09-29) — a deliberate exception to 4D's "no Save/Cancel pairs".
     */
    it('saves through the tick', async () => {
        getProjectTask.mockResolvedValue(withDescription(null));
        panel();
        const editor = await edit();

        typeInEditor(editor, 'Two circuits, one meter');
        press(inSection(editor).getByRole('button', { name: 'Save' }), editor);

        await waitFor(() =>
            expect(updateProjectTask).toHaveBeenCalledWith('t1', {
                description: 'Two circuits, one meter',
            }),
        );
        expect(updateProjectTask).toHaveBeenCalledTimes(1);
    });

    it('discards the edit through the cross', async () => {
        getProjectTask.mockResolvedValue(withDescription('Old detail'));
        panel();
        const editor = await edit();

        typeInEditor(editor, 'Half a thought');
        press(inSection(editor).getByRole('button', { name: 'Cancel' }), editor);

        expect(await screen.findByText('Old detail')).toBeInTheDocument();
        expect(screen.queryByLabelText('Description', { selector: '[contenteditable]' })).not.toBeInTheDocument();
        expect(updateProjectTask).not.toHaveBeenCalled();
    });

    it('saves what was typed on Ctrl/⌘+Enter', async () => {
        getProjectTask.mockResolvedValue(withDescription('Old detail'));
        panel();
        const editor = await edit();

        typeInEditor(editor, 'New detail');
        fireEvent.keyDown(editor, { key: 'Enter', ctrlKey: true });

        await waitFor(() =>
            expect(updateProjectTask).toHaveBeenCalledWith('t1', { description: 'New detail' }),
        );
    });

    it('offers no Edit shortcut when there is nothing to edit yet', async () => {
        getProjectTask.mockResolvedValue(withDescription(null));
        panel();

        // The empty prompt is itself the button, and says what belongs there.
        expect(await screen.findByText(/how you'll know it's done/)).toBeInTheDocument();
        expect(screen.queryByRole('button', { name: 'Edit description' })).not.toBeInTheDocument();
    });

    it('saves what the editor holds when focus leaves it', async () => {
        getProjectTask.mockResolvedValue(withDescription(null));
        panel();
        const editor = await edit();

        typeInEditor(editor, '  Two circuits, one meter  ');
        leave(editor);

        await waitFor(() =>
            expect(updateProjectTask).toHaveBeenCalledWith('t1', {
                description: 'Two circuits, one meter',
            }),
        );
    });

    /**
     * A toolbar button steals focus from the textarea. Committing on the
     * textarea's own blur would save — and close the editor — every time
     * somebody reached for bold.
     */
    it('does not save when focus merely moves to the toolbar', async () => {
        getProjectTask.mockResolvedValue(withDescription(null));
        panel();
        const editor = await edit();

        typeInEditor(editor, 'isolate the board');
        fireEvent.blur(editorShell(editor), {
            relatedTarget: screen.getByRole('button', { name: 'Bold' }),
        });

        expect(updateProjectTask).not.toHaveBeenCalled();
    });

    /**
     * Grammarly's card is a custom element on the body, not inside the editor.
     * Treating that blur as "click away" closed the description before the
     * suggestion could land, so the correction never stuck.
     */
    it('stays open when focus moves to a Grammarly suggestion', async () => {
        getProjectTask.mockResolvedValue(withDescription(null));
        panel();
        const editor = await edit();
        typeInEditor(editor, 'Date wise view');

        const popup = document.createElement('grammarly-popups');
        document.body.appendChild(popup);
        fireEvent.blur(editorShell(editor), { relatedTarget: popup });

        expect(screen.getByLabelText('Description', { selector: '[contenteditable]' })).toBeInTheDocument();
        expect(updateProjectTask).not.toHaveBeenCalled();
        popup.remove();
    });

    /**
     * Grammarly's card lives in a closed shadow root, so the blur that follows
     * a click on a suggestion has no related target — the same shape as a
     * click on empty page. The pointerdown still names the host, and that is
     * what keeps the editor open long enough for the replacement to apply.
     */
    it('stays open when a Grammarly suggestion is clicked, and still saves on a real leave', async () => {
        getProjectTask.mockResolvedValue(withDescription(null));
        panel();
        const editor = await edit();
        typeInEditor(editor, 'Date wise view');

        const popup = document.createElement('grammarly-popups');
        document.body.appendChild(popup);
        fireEvent.pointerDown(popup);
        fireEvent.blur(editorShell(editor), { relatedTarget: null });

        expect(screen.getByLabelText('Description', { selector: '[contenteditable]' })).toBeInTheDocument();
        expect(updateProjectTask).not.toHaveBeenCalled();

        leave(editor);

        await waitFor(() =>
            expect(updateProjectTask).toHaveBeenCalledWith('t1', { description: 'Date wise view' }),
        );
        popup.remove();
    });

    /**
     * Switching to another tab or app blurs the editor on the way out, with no
     * related target, the same as a click on empty page. The difference is that
     * the editor stays `document.activeElement`, and the browser focuses it again
     * on the way back. Reading that as leaving closed a half-written description.
     */
    it('stays open when the window loses focus, and still saves on a real leave', async () => {
        getProjectTask.mockResolvedValue(withDescription(null));
        panel();
        const editor = await edit();

        typeInEditor(editor, 'Half a thought');
        act(() => editor.focus());
        // A blur that leaves focus where it was: the window went away, not the focus.
        fireEvent.blur(editor, { relatedTarget: null });

        expect(screen.getByLabelText('Description', { selector: '[contenteditable]' })).toBeInTheDocument();
        expect(updateProjectTask).not.toHaveBeenCalled();

        // Back on the tab, clicking away still saves.
        act(() => editor.blur());

        await waitFor(() =>
            expect(updateProjectTask).toHaveBeenCalledWith('t1', { description: 'Half a thought' }),
        );
    });

    it('clears the description when the text is emptied', async () => {
        getProjectTask.mockResolvedValue(withDescription('Old detail'));
        panel();
        const editor = await edit();

        selectAll(editor);
        fireEvent.keyDown(editor, { key: 'Backspace' });
        fireEvent.input(editor);
        leave(editor);

        await waitFor(() =>
            expect(updateProjectTask).toHaveBeenCalledWith('t1', { description: '' }),
        );
    });

    it('saves nothing when the text did not change', async () => {
        getProjectTask.mockResolvedValue(withDescription('Old detail'));
        panel();
        const editor = await edit();

        leave(editor);

        expect(updateProjectTask).not.toHaveBeenCalled();
    });

    it('wraps the selection when a formatting button is used', async () => {
        getProjectTask.mockResolvedValue(withDescription(null));
        panel();
        const editor = await edit();

        typeInEditor(editor, 'isolate');
        selectAll(editor);
        fireEvent.click(screen.getByRole('button', { name: 'Bold' }));

        await waitFor(() => expect(editor.querySelector('strong')).toHaveTextContent('isolate'));
    });

    /**
     * A screenshot is half of what anyone wants to say about a bug. It goes
     * through the attachment endpoint — a pasted image is an attachment that
     * happens to be referenced from the text — and lands in the markdown as a
     * link to wherever that put it.
     */
    it('opens an image full size, and does not start editing', async () => {
        getProjectTask.mockResolvedValue(
            withDescription(
                '![shot.png](https://res.cloudinary.com/demo/image/upload/w_320,c_limit/v1/shot.png?w=320)',
            ),
        );
        panel();

        fireEvent.click(await screen.findByRole('img', { name: 'shot.png' }));

        // The task card is itself a dialog, so the preview is the one with zoom.
        const dialog = screen.getByRole('button', { name: 'Zoom in' }).closest('[role="dialog"]') as HTMLElement;
        expect(within(dialog).getByRole('img', { name: 'shot.png' })).toHaveAttribute(
            'src',
            'https://res.cloudinary.com/demo/image/upload/v1/shot.png',
        );
        expect(within(dialog).getByRole('button', { name: 'Zoom out' })).toBeInTheDocument();
        expect(screen.queryByLabelText('Description', { selector: '[contenteditable]' })).not.toBeInTheDocument();
    });

    it('still opens the editor when the words around an image are clicked', async () => {
        getProjectTask.mockResolvedValue(
            withDescription('See this\n\n![shot.png](https://cdn/shot.png)'),
        );
        panel();

        fireEvent.click(await screen.findByText('See this'));

        expect(screen.getByLabelText('Description', { selector: '[contenteditable]' })).toBeInTheDocument();
    });

    it('attaches each screenshot pasted into the description, not the previous one', async () => {
        // The attachments tab is open, so its paste listener is live too. It
        // must not upload a second copy — Chrome's `files` list is still the
        // previous screenshot after the editor has read the clipboard.
        getProjectTask.mockResolvedValue(withDescription(null));
        addTaskAttachment.mockImplementation(async (_id: string, body: { fileBase64: string }) => {
            const bytes = Buffer.from(body.fileBase64.split(',')[1] ?? '', 'base64').toString();
            return { id: bytes, file_url: `https://cdn/${bytes}.png`, file_name: `${bytes}.png` };
        });
        panel();
        await openTab(/^Attachments/);
        const editor = await edit();
        const shotFile = (bytes: string) => new File([bytes], 'image.png', { type: 'image/png' });

        const pasteShot = async (current: string, previous: string | null) => {
            let stale = false;
            const choose = () => (stale && previous ? shotFile(previous) : shotFile(current));
            const clipboardData = {
                getData: () => {
                    stale = true;
                    return '';
                },
                types: ['Files'],
                get items() {
                    const file = choose();
                    return [{ kind: 'file', type: 'image/png', getAsFile: () => file }];
                },
                get files() {
                    return [choose()];
                },
            };
            const event = new Event('paste', { bubbles: true, cancelable: true });
            Object.defineProperty(event, 'clipboardData', { value: clipboardData });
            await act(async () => {
                editor.dispatchEvent(event);
            });
        };

        await pasteShot('one', null);
        await waitFor(() => expect(addTaskAttachment).toHaveBeenCalledTimes(1));
        await pasteShot('two', 'one');
        await waitFor(() => expect(addTaskAttachment).toHaveBeenCalledTimes(2));

        const decoded = (call: unknown[]) =>
            Buffer.from(String((call[1] as { fileBase64: string }).fileBase64).split(',')[1] ?? '', 'base64').toString();
        expect(decoded(addTaskAttachment.mock.calls[0])).toBe('one');
        expect(decoded(addTaskAttachment.mock.calls[1])).toBe('two');
    });

    it('attaches an image pasted into the description and links to it', async () => {
        getProjectTask.mockResolvedValue(withDescription(null));
        addTaskAttachment.mockResolvedValue({
            id: 'a1',
            file_url: 'https://cdn/shot.png',
            file_name: 'shot.png',
        });
        panel();
        const editor = await edit();

        typeInEditor(editor, 'See below');
        fireEvent.paste(editor, { clipboardData: { files: [screenshot()], getData: () => '', types: ['Files'] } });

        await waitFor(() =>
            expect(addTaskAttachment).toHaveBeenCalledWith(
                't1',
                expect.objectContaining({ mimeType: 'image/png', fileName: 'shot.png' }),
            ),
        );
        await waitFor(() =>
            expect(editor.querySelector('img')).toHaveAttribute('src', 'https://cdn/shot.png'),
        );
    });

    /**
     * The text holds a placeholder until the upload lands. Saving on blur in
     * between would store the placeholder and strand the image.
     */
    it('holds the save until a pasted image has landed', async () => {
        getProjectTask.mockResolvedValue(withDescription(null));
        let land: (value: unknown) => void = () => {};
        addTaskAttachment.mockImplementation(() => new Promise((resolve) => (land = resolve)));
        panel();
        const editor = await edit();

        typeInEditor(editor, 'See below');
        fireEvent.paste(editor, { clipboardData: { files: [screenshot()], getData: () => '', types: ['Files'] } });
        await waitFor(() => expect(addTaskAttachment).toHaveBeenCalled());

        leave(editor);
        expect(updateProjectTask).not.toHaveBeenCalled();

        await act(async () => {
            land({ id: 'a1', file_url: 'https://cdn/shot.png', file_name: 'shot.png' });
        });

        await waitFor(() =>
            expect(updateProjectTask).toHaveBeenCalledWith('t1', {
                description: 'See below\n\n![shot.png](https://cdn/shot.png)',
            }),
        );
    });

    it('removes the attachment when the image leaves the description', async () => {
        // The file was kept because the description showed it. Once the text
        // no longer does, and no comment does either, it leaves the list.
        getProjectTask.mockResolvedValue(withDescription('![shot.png](https://cdn/shot.png)'));
        updateProjectTask.mockImplementation(async (_id: string, body: { description: string }) => ({
            id: 't1',
            title: 'Wire the meter',
            description: body.description,
            checklistItems: [],
            timeEntries: [],
        }));
        getTaskAttachments.mockResolvedValue([
            {
                id: 'a1',
                file_url: 'https://cdn/shot.png',
                file_name: 'shot.png',
                mime_type: 'image/png',
                file_size: 1000,
                created_at: '2026-09-20T10:00:00Z',
            },
        ]);
        panel();
        const editor = await edit();

        typeInEditor(editor, 'Just words');
        leave(editor);

        await waitFor(() =>
            expect(updateProjectTask).toHaveBeenCalledWith('t1', { description: 'Just words' }),
        );
        await waitFor(() => expect(deleteTaskAttachment).toHaveBeenCalledWith('a1'));
    });

    it('keeps the attachment when a comment still shows the image', async () => {
        getProjectTask.mockResolvedValue(withDescription('![shot.png](https://cdn/shot.png)'));
        getTaskComments.mockResolvedValue([
            {
                id: 'c1',
                body: 'Still here ![shot.png](https://cdn/shot.png)',
                created_at: '2026-08-03T10:00:00Z',
                user: { id: 'user-me', name: 'Karim', email: 'k@x.com' },
            },
        ]);
        updateProjectTask.mockResolvedValue({
            id: 't1',
            title: 'Wire the meter',
            description: 'Just words',
            checklistItems: [],
            timeEntries: [],
        });
        panel();
        const editor = await edit();

        typeInEditor(editor, 'Just words');
        leave(editor);

        await waitFor(() => expect(updateProjectTask).toHaveBeenCalled());
        await waitFor(() => expect(getTaskComments).toHaveBeenCalledWith('t1'));
        expect(deleteTaskAttachment).not.toHaveBeenCalled();
    });

    it('drops a pasted image when the edit is cancelled', async () => {
        getProjectTask.mockResolvedValue(withDescription(null));
        addTaskAttachment.mockResolvedValue({
            id: 'a1',
            file_url: 'https://cdn/shot.png',
            file_name: 'shot.png',
        });
        panel();
        const editor = await edit();

        fireEvent.paste(editor, {
            clipboardData: { files: [screenshot()], getData: () => '', types: ['Files'] },
        });
        await waitFor(() =>
            expect(editor.querySelector('img')).toHaveAttribute('src', 'https://cdn/shot.png'),
        );

        fireEvent.keyDown(editor, { key: 'Escape' });

        await waitFor(() => expect(deleteTaskAttachment).toHaveBeenCalledWith('a1'));
        expect(updateProjectTask).not.toHaveBeenCalled();
    });

    it('leaves the card open when Escape cancels the edit', async () => {
        const onClose = jest.fn();
        getProjectTask.mockResolvedValue(withDescription(null));
        render(<TaskDetailPanel taskId="t1" onClose={onClose} />);
        const editor = await edit();

        fireEvent.keyDown(editor, { key: 'Escape' });

        expect(await screen.findByText('Add a description…')).toBeInTheDocument();
        expect(onClose).not.toHaveBeenCalled();
    });
});

describe('TaskDetailPanel assignee', () => {
    const karim = { id: 'user-2', name: 'Karim', email: 'karim@x.com' };
    const rahim = { id: 'emp-1', name: 'Rahim Uddin' };

    const roster = () =>
        getProject.mockResolvedValue({
            id: 'project-1',
            members: [
                { id: 'm1', user: karim },
                { id: 'm2', employee: rahim },
            ],
        });

    /** The chip, closed. It reads the holder from the task alone. */
    const chip = async () => screen.findByRole('button', { name: 'Assignee' });

    /**
     * The roster is fetched when the picker is first *opened* rather than on
     * mount, so every case here clicks the chip and then waits for an option.
     * The panel is portalled to document.body, so options are queried from
     * `screen` rather than from inside the chip.
     */
    const picker = async () => {
        fireEvent.click(await chip());
        await screen.findByRole('option', { name: 'Karim' });
    };

    /** Picking is a click on a row now, not a change event on a select. */
    const pick = async (name: string | RegExp) => {
        await picker();
        fireEvent.click(screen.getByRole('option', { name }));
    };

    it('offers the project roster, including the employees with no login', async () => {
        roster();
        panel();

        await picker();
        expect(screen.getByRole('option', { name: 'Karim' })).toBeInTheDocument();
        expect(screen.getByRole('option', { name: 'Rahim Uddin' })).toBeInTheDocument();
        expect(screen.getByRole('option', { name: 'Unassigned' })).toBeInTheDocument();
    });

    it('shows who holds the card before the roster has loaded at all', async () => {
        roster();
        getProjectTask.mockResolvedValue({ ...withChecklist([]), assignee: karim });
        panel();

        await waitFor(() => expect(screen.getByRole('button', { name: 'Assignee' })).toHaveTextContent('Karim'));
        // Nothing fetched: the field is correct from the task itself, and only
        // needs the list to offer somebody else.
        expect(getProject).not.toHaveBeenCalled();
    });

    // Sending only the column that gained a value would leave a card holding a
    // user and an employee at the same time.
    it('assigns a user and clears the employee column in the same PATCH', async () => {
        roster();
        panel();

        await pick('Karim');

        await waitFor(() =>
            expect(updateProjectTask).toHaveBeenCalledWith('t1', {
                assigneeId: 'user-2',
                assigneeEmployeeId: '',
            }),
        );
    });

    it('assigns an employee who has no login', async () => {
        roster();
        panel();

        await pick('Rahim Uddin');

        await waitFor(() =>
            expect(updateProjectTask).toHaveBeenCalledWith('t1', {
                assigneeId: '',
                assigneeEmployeeId: 'emp-1',
            }),
        );
    });

    // PATCH reads undefined as "leave alone", so only '' can mean nobody — and
    // the DTO has a ValidateIf so the empty string is not a 400.
    it('unassigns with empty strings, not undefined', async () => {
        roster();
        getProjectTask.mockResolvedValue({ ...withChecklist([]), assignee: karim });
        panel();

        fireEvent.click(await chip());
        fireEvent.click(await screen.findByRole('option', { name: 'Unassigned' }));

        await waitFor(() =>
            expect(updateProjectTask).toHaveBeenCalledWith('t1', {
                assigneeId: '',
                assigneeEmployeeId: '',
            }),
        );
    });

    // Otherwise the chip would name nobody and the card would read as
    // unassigned when it is not.
    it('still lists the holder after they have left the project', async () => {
        getProject.mockResolvedValue({ id: 'project-1', members: [] });
        getProjectTask.mockResolvedValue({ ...withChecklist([]), assignee: karim });
        panel();

        await waitFor(() => expect(screen.getByRole('button', { name: 'Assignee' })).toHaveTextContent('Karim'));
        fireEvent.click(screen.getByRole('button', { name: 'Assignee' }));
        expect(await screen.findByRole('option', { name: 'Karim' })).toBeInTheDocument();
    });

    it('opens with the picker usable when the roster cannot be read', async () => {
        getProject.mockRejectedValue(new Error('nope'));
        panel();

        expect(await chip()).toBeInTheDocument();
        expect(screen.getByText('Pull the cable')).toBeInTheDocument();
    });

    /**
     * The three ways this list comes up short used to look identical: a project
     * with nobody on it, a read that failed, and a roster that simply has people
     * in it. That is what "some users cannot change the assignee" turned out to
     * be — the picker never said which.
     */
    describe('when there is nobody to offer', () => {
        it('says the project has no team, and points at where to fix it', async () => {
            getProject.mockResolvedValue({ id: 'project-1', members: [] });
            panel();

            fireEvent.click(await chip());
            expect(
                await screen.findByText("No one is on this project's team yet."),
            ).toBeInTheDocument();
            expect(screen.getByRole('link', { name: 'Add team members' })).toHaveAttribute(
                'href',
                '/projects/project-1',
            );
        });

        it('distinguishes a roster that failed to read from one that is empty', async () => {
            getProject.mockRejectedValue(new Error('nope'));
            panel();

            fireEvent.click(await chip());
            expect(
                await screen.findByText("Could not read this project's team."),
            ).toBeInTheDocument();
            // Not "nobody is on this project" — that would send someone to a
            // team page that already lists the person they were looking for.
            expect(
                screen.queryByText("No one is on this project's team yet."),
            ).not.toBeInTheDocument();
        });

        it('says nothing at all once there is somebody to pick', async () => {
            roster();
            panel();

            await picker();
            expect(
                screen.queryByText("No one is on this project's team yet."),
            ).not.toBeInTheDocument();
            expect(
                screen.queryByText("Could not read this project's team."),
            ).not.toBeInTheDocument();
        });
    });
});

describe('TaskDetailPanel timer', () => {
    // The timer store is a module singleton, so a case that leaves a clock
    // running would hand it to the next one.
    beforeEach(() => {
        useProjectTimerStore.setState({ timer: null, loaded: false, busy: false });
    });

    /**
     * The clock belongs with the figures it moves. It used to sit in its own
     * right-aligned row above the description, which put a control over the
     * hours at the top of the reading column and spent a row of height doing it.
     */
    it('sits with the hours it affects, not above the description', async () => {
        panel();

        const timer = await screen.findByRole('button', { name: /start/i });

        // The card titled Hours holds the three figures and the clock that
        // moves them. Asserted through the heading and the estimate's label
        // rather than a class: the grouping is what is pinned, and those are
        // what a reader sees grouping them.
        const hours = screen.getByRole('heading', { name: 'Hours' }).closest('section') as HTMLElement;

        expect(hours).toContainElement(timer);
        expect(hours).toContainElement(screen.getByLabelText('Estimated'));
        expect(within(hours).getByText('Logged')).toBeInTheDocument();

        // And it is no longer the first thing in the description column.
        const description = screen.getByRole('button', { name: 'Description' });
        expect(description.parentElement).not.toContainElement(timer);
    });

    it('starts the timer for this task', async () => {
        panel();

        fireEvent.click(await screen.findByRole('button', { name: /start/i }));

        // tagIds comes from the shared start(), which the hour log's restart
        // button uses too — one shape for every caller.
        await waitFor(() =>
            expect(startProjectTimer).toHaveBeenCalledWith({ taskId: 't1', tagIds: [] }),
        );
    });

    it('offers to stop the clock it is already running', async () => {
        getProjectTimer.mockResolvedValue({ task: { id: 't1' } });
        panel();

        fireEvent.click(await screen.findByRole('button', { name: /stop/i }));

        await waitFor(() => expect(stopProjectTimer).toHaveBeenCalled());
    });

    /**
     * The button used to keep its own copy of what was running and never tell
     * the shared store, so the floating tracker — which renders only when the
     * store holds a timer — stayed invisible after starting from a task card.
     * Asserting the API call alone is what let that ship, so these assert the
     * store instead.
     */
    it('puts the started timer in the shared store, so the tracker can show it', async () => {
        useProjectTimerStore.setState({ timer: null, loaded: true });
        getProjectTimer.mockResolvedValue(null);
        panel();

        getProjectTimer.mockResolvedValue({ id: 'tm1', task: { id: 't1' }, elapsed_seconds: 0 });
        fireEvent.click(await screen.findByRole('button', { name: /start/i }));

        await waitFor(() =>
            expect(useProjectTimerStore.getState().timer?.task?.id).toBe('t1'),
        );
    });

    it('clears the shared store when the clock is stopped', async () => {
        useProjectTimerStore.setState({
            timer: { id: 'tm1', task: { id: 't1' }, elapsed_seconds: 12 } as never,
            loaded: true,
        });
        getProjectTimer.mockResolvedValue({ id: 'tm1', task: { id: 't1' }, elapsed_seconds: 12 });
        panel();

        getProjectTimer.mockResolvedValue(null);
        fireEvent.click(await screen.findByRole('button', { name: /stop/i }));

        await waitFor(() => expect(useProjectTimerStore.getState().timer).toBeNull());
    });

    it('reads what is running from the store rather than polling on its own', async () => {
        // A timer already running on this task, known only to the store.
        useProjectTimerStore.setState({
            timer: { id: 'tm1', task: { id: 't1' }, elapsed_seconds: 30 } as never,
            loaded: true,
        });
        panel();

        expect(await screen.findByRole('button', { name: /stop/i })).toBeInTheDocument();
    });
});

describe('TaskDetailPanel estimate', () => {
    const withEstimate = (estimate: string | null) => ({
        ...withChecklist([]),
        estimate_hours: estimate,
    });

    it('shows the estimate the task carries', async () => {
        getProjectTask.mockResolvedValue(withEstimate('6'));
        panel();

        expect(await screen.findByLabelText('Estimated')).toHaveValue(6);
    });

    it('saves a new estimate on Enter', async () => {
        getProjectTask.mockResolvedValue(withEstimate('6'));
        panel();

        const field = await screen.findByLabelText('Estimated');
        fireEvent.change(field, { target: { value: '8' } });
        fireEvent.keyDown(field, { key: 'Enter' });

        await waitFor(() =>
            expect(updateProjectTask).toHaveBeenCalledWith('t1', { estimateHours: 8 }),
        );
    });

    it('saves when the field loses focus', async () => {
        getProjectTask.mockResolvedValue(withEstimate('6'));
        panel();

        const field = await screen.findByLabelText('Estimated');
        fireEvent.change(field, { target: { value: '2.5' } });
        fireEvent.blur(field);

        await waitFor(() =>
            expect(updateProjectTask).toHaveBeenCalledWith('t1', { estimateHours: 2.5 }),
        );
    });

    it('does not save an estimate that changed nothing', async () => {
        getProjectTask.mockResolvedValue(withEstimate('6'));
        panel();

        fireEvent.blur(await screen.findByLabelText('Estimated'));

        expect(updateProjectTask).not.toHaveBeenCalled();
    });

    // Reading an emptied box as zero would throw the burndown off without
    // anyone having asked for it.
    it('puts the stored figure back when the box is emptied', async () => {
        getProjectTask.mockResolvedValue(withEstimate('6'));
        panel();

        const field = await screen.findByLabelText('Estimated');
        fireEvent.change(field, { target: { value: '' } });
        fireEvent.blur(field);

        expect(updateProjectTask).not.toHaveBeenCalled();
        await waitFor(() => expect(field).toHaveValue(6));
    });

    it('discards the edit on Escape', async () => {
        getProjectTask.mockResolvedValue(withEstimate('6'));
        panel();

        const field = await screen.findByLabelText('Estimated');
        fireEvent.change(field, { target: { value: '9' } });
        fireEvent.keyDown(field, { key: 'Escape' });

        await waitFor(() => expect(field).toHaveValue(6));
        expect(updateProjectTask).not.toHaveBeenCalled();
    });

    it('reports a failed save and restores what the server has', async () => {
        const { toast } = jest.requireMock('@/lib/toast');
        getProjectTask.mockResolvedValue(withEstimate('6'));
        updateProjectTask.mockRejectedValue(new Error('Nope'));
        panel();

        const field = await screen.findByLabelText('Estimated');
        fireEvent.change(field, { target: { value: '8' } });
        fireEvent.blur(field);

        await waitFor(() => expect(toast.error).toHaveBeenCalledWith('Nope'));
        await waitFor(() => expect(field).toHaveValue(6));
    });
});

// Hours and the revised remaining figure used to be two forms with two Save
// buttons; logging an afternoon and re-estimating it was two round trips.
describe('TaskDetailPanel logging work', () => {
    const workSection = (field: HTMLElement) => within(field.closest('section') as HTMLElement);

    // Wrapped in act: the click starts a request whose resolution clears the
    // form, and React warns about that state update landing outside a test.
    const save = async () => {
        const hours = await screen.findByLabelText('Hours');
        await act(async () => {
            fireEvent.click(workSection(hours).getByRole('button', { name: 'Save' }));
        });
    };

    it('logs hours with the remaining figure in one save', async () => {
        panel();

        fireEvent.change(await screen.findByLabelText('Hours'), { target: { value: '3' } });
        fireEvent.change(screen.getByLabelText('Remaining after this'), {
            target: { value: '4' },
        });
        fireEvent.change(screen.getByLabelText('Note'), { target: { value: '  Rewired  ' } });
        await save();

        await waitFor(() =>
            expect(logProjectTime).toHaveBeenCalledWith(
                expect.objectContaining({
                    taskId: 't1',
                    hours: 3,
                    remainingHours: 4,
                    note: 'Rewired',
                }),
            ),
        );
        expect(updateProjectTask).not.toHaveBeenCalled();
    });

    it('leaves the remaining figure to the server when the box is blank', async () => {
        panel();

        fireEvent.change(await screen.findByLabelText('Hours'), { target: { value: '3' } });
        await save();

        await waitFor(() =>
            expect(logProjectTime).toHaveBeenCalledWith(
                expect.objectContaining({ hours: 3, remainingHours: undefined }),
            ),
        );
    });

    // The same form, with no hours in it, is the re-estimate that used to have a
    // section of its own.
    it('re-estimates without logging time when only the remaining figure is given', async () => {
        panel();

        fireEvent.change(await screen.findByLabelText('Remaining after this'), {
            target: { value: '9' },
        });
        fireEvent.change(screen.getByLabelText('Note'), { target: { value: 'Two more rooms' } });
        await save();

        await waitFor(() =>
            expect(updateProjectTask).toHaveBeenCalledWith('t1', {
                remainingHours: 9,
                remainingNote: 'Two more rooms',
            }),
        );
        expect(logProjectTime).not.toHaveBeenCalled();
    });

    it('has nothing to save until one of the two is filled in', async () => {
        panel();
        const hours = await screen.findByLabelText('Hours');

        expect(workSection(hours).getByRole('button', { name: 'Save' })).toBeDisabled();

        fireEvent.change(hours, { target: { value: '2' } });
        expect(workSection(hours).getByRole('button', { name: 'Save' })).toBeEnabled();
    });

    it('clears the form after a save', async () => {
        panel();

        const hours = await screen.findByLabelText('Hours');
        fireEvent.change(hours, { target: { value: '3' } });
        fireEvent.change(screen.getByLabelText('Note'), { target: { value: 'Rewired' } });
        await save();

        await waitFor(() => expect(hours).toHaveValue(null));
        expect(screen.getByLabelText('Note')).toHaveValue('');
    });

    it('reports a failed log instead of clearing the form', async () => {
        const { toast } = jest.requireMock('@/lib/toast');
        logProjectTime.mockRejectedValue(new Error('Nope'));
        panel();

        const hours = await screen.findByLabelText('Hours');
        fireEvent.change(hours, { target: { value: '3' } });
        await save();

        await waitFor(() => expect(toast.error).toHaveBeenCalledWith('Nope'));
        expect(hours).toHaveValue(3);
    });
});

/**
 * `PATCH /project-tasks/:id` answers with the whole task, so a field that saved
 * through it has nothing left to fetch. These pin that — and pin the fallback,
 * because a response that is not a task must re-read the card rather than blank
 * it.
 */
describe('TaskDetailPanel saving without re-reading the card', () => {
    const saved = (over: Record<string, unknown> = {}) => ({
        ...withChecklist([]),
        title: 'Wire the meter',
        ...over,
    });

    // Declared inside the module mock rather than beside the others, so it is
    // not in the shared reset list.
    const remainingHistory = () =>
        jest.requireMock('@/lib/api').api.getTaskRemainingHistory as jest.Mock;

    beforeEach(() => remainingHistory().mockClear());

    it('takes the saved task from the response instead of fetching it again', async () => {
        getProjectTask.mockResolvedValue(saved());
        updateProjectTask.mockResolvedValue(saved({ title: 'Wire the sub-board' }));
        panel();

        const title = await screen.findByLabelText('Title');
        expect(getProjectTask).toHaveBeenCalledTimes(1);

        fireEvent.change(title, { target: { value: 'Wire the sub-board' } });
        fireEvent.blur(title);

        await waitFor(() => expect(updateProjectTask).toHaveBeenCalled());
        await waitFor(() => expect(screen.getByLabelText('Title')).toHaveValue('Wire the sub-board'));
        expect(getProjectTask).toHaveBeenCalledTimes(1);
        expect(remainingHistory()).toHaveBeenCalledTimes(1);
    });

    // The board's columns cannot change from this panel, so a saved field must
    // not go and re-read them.
    it('leaves the reference data alone when a field saves', async () => {
        getProjectTask.mockResolvedValue(saved());
        updateProjectTask.mockResolvedValue(saved({ estimate_hours: '9' }));
        panel();

        const estimate = await screen.findByLabelText('Estimated');
        expect(getProjectColumns).toHaveBeenCalledTimes(1);

        fireEvent.change(estimate, { target: { value: '9' } });
        fireEvent.blur(estimate);

        await waitFor(() => expect(updateProjectTask).toHaveBeenCalled());
        expect(getProjectColumns).toHaveBeenCalledTimes(1);
    });

    /**
     * Opening a card cost ten requests: the panel's four, the roster, the
     * attachments and the activity block's four. Six of them fed sections below
     * the fold. It is three now — the task, its remaining log, and the board's
     * columns, which back the status picker at the top of the card.
     */
    it('costs three requests to open, not ten', async () => {
        getProjectTask.mockResolvedValue(saved());
        panel();
        await screen.findByLabelText('Estimated');

        expect(getProjectTask).toHaveBeenCalledTimes(1);
        expect(remainingHistory()).toHaveBeenCalledTimes(1);
        expect(getProjectColumns).toHaveBeenCalledTimes(1);

        // The six that used to come with them.
        expect(getProjectLabels).not.toHaveBeenCalled();
        expect(getProject).not.toHaveBeenCalled();
        expect(getTaskAttachments).not.toHaveBeenCalled();
        expect(getTaskComments).not.toHaveBeenCalled();
        expect(getTaskActivity).not.toHaveBeenCalled();
        expect(getTaskWatchers).not.toHaveBeenCalled();
    });

    it('fetches the activity block only when the feed is opened', async () => {
        getProjectTask.mockResolvedValue(saved());
        panel();
        await screen.findByLabelText('Estimated');

        await openTab(/^Comments/);

        await waitFor(() => expect(getTaskComments).toHaveBeenCalledWith('t1'));
        expect(getTaskActivity).toHaveBeenCalledTimes(1);
    });

    it('fetches the label catalogue only when the labels are opened', async () => {
        getProjectTask.mockResolvedValue(saved());
        panel();
        await screen.findByLabelText('Estimated');

        await openSection(/^Labels/);

        await waitFor(() => expect(getProjectLabels).toHaveBeenCalledTimes(1));
    });

    // Crossing into or out of DONE writes a remaining-hours row alongside the
    // status, so the log is the one thing a status change still has to re-read.
    it('re-reads the remaining log after a status change, but not the card', async () => {
        getProjectColumns.mockResolvedValue([
            { id: 's1', name: 'Doing', category: 'IN_PROGRESS' },
            { id: 's2', name: 'Done', category: 'DONE' },
        ]);
        getProjectTask.mockResolvedValue(
            saved({ status: { id: 's1', name: 'Doing', category: 'IN_PROGRESS' } }),
        );
        updateProjectTask.mockResolvedValue(
            saved({ status: { id: 's2', name: 'Done', category: 'DONE' } }),
        );
        panel();

        fireEvent.click(await screen.findByRole('button', { name: 'Status' }));
        fireEvent.click(await screen.findByRole('option', { name: 'Done' }));

        await waitFor(() => expect(remainingHistory()).toHaveBeenCalledTimes(2));
        expect(getProjectTask).toHaveBeenCalledTimes(1);
    });

    it('re-reads the card when the response is not a task', async () => {
        getProjectTask.mockResolvedValue(saved());
        updateProjectTask.mockResolvedValue({});
        panel();

        const estimate = await screen.findByLabelText('Estimated');
        fireEvent.change(estimate, { target: { value: '9' } });
        fireEvent.blur(estimate);

        await waitFor(() => expect(getProjectTask).toHaveBeenCalledTimes(2));
    });
});

/**
 * The surface behind the modal is reloaded when the card is put down, not after
 * every field — on the board, `onChanged` per save meant re-fetching every
 * column because somebody fixed a typo.
 */
describe('TaskDetailPanel telling the list behind it', () => {
    const saved = () => ({ ...withChecklist([]), title: 'Wire the meter' });

    const editEstimate = async (value: string) => {
        const estimate = await screen.findByLabelText('Estimated');
        fireEvent.change(estimate, { target: { value } });
        fireEvent.blur(estimate);
        await waitFor(() => expect(updateProjectTask).toHaveBeenCalled());
    };

    // The header's X and the footer's button are both named Close; the footer is
    // the deliberate "done with this card" one.
    const closeCard = () => {
        const buttons = screen.getAllByRole('button', { name: 'Close' });
        fireEvent.click(buttons[buttons.length - 1]);
    };

    it('says nothing while edits are still being made', async () => {
        const onChanged = jest.fn();
        getProjectTask.mockResolvedValue(saved());
        updateProjectTask.mockResolvedValue(saved());
        render(<TaskDetailPanel taskId="t1" onClose={jest.fn()} onChanged={onChanged} />);

        await editEstimate('9');

        expect(onChanged).not.toHaveBeenCalled();
    });

    it('reloads it once when the card is closed', async () => {
        const onChanged = jest.fn();
        const onClose = jest.fn();
        getProjectTask.mockResolvedValue(saved());
        updateProjectTask.mockResolvedValue(saved());
        render(<TaskDetailPanel taskId="t1" onClose={onClose} onChanged={onChanged} />);

        await editEstimate('9');
        closeCard();

        expect(onChanged).toHaveBeenCalledTimes(1);
        expect(onClose).toHaveBeenCalledTimes(1);
    });

    it('does not reload it when the card was only read', async () => {
        const onChanged = jest.fn();
        getProjectTask.mockResolvedValue(saved());
        render(<TaskDetailPanel taskId="t1" onClose={jest.fn()} onChanged={onChanged} />);

        await screen.findByLabelText('Estimated');
        closeCard();

        expect(onChanged).not.toHaveBeenCalled();
    });

    /**
     * Clicking the backdrop blurs the focused field first, so the commit and the
     * close are the same gesture and the save lands after `close` has run.
     * Without the late path its change would never reach the list.
     */
    it('still reloads it for a save that lands after the card closed', async () => {
        const onChanged = jest.fn();
        let release: (value: unknown) => void = () => {};
        getProjectTask.mockResolvedValue(saved());
        updateProjectTask.mockReturnValue(
            new Promise((resolve) => {
                release = resolve;
            }),
        );
        render(<TaskDetailPanel taskId="t1" onClose={jest.fn()} onChanged={onChanged} />);

        const estimate = await screen.findByLabelText('Estimated');
        fireEvent.change(estimate, { target: { value: '9' } });
        fireEvent.blur(estimate);
        await waitFor(() => expect(updateProjectTask).toHaveBeenCalled());

        closeCard();
        expect(onChanged).not.toHaveBeenCalled();

        await act(async () => {
            release(saved());
        });

        expect(onChanged).toHaveBeenCalledTimes(1);
    });
});

describe('TaskDetailPanel board columns', () => {
    // Since Phase 3L the tenant template and a board's columns are different
    // sets. Offering the template here would let someone move a card into a
    // column its own board does not have.
    it('offers the task’s own board columns, not the tenant template', async () => {
        getProjectColumns.mockResolvedValue([{ id: 's1', name: 'Site visit', category: 'TODO' }]);
        panel();

        // The status chip names only what the card is set to, so the offered
        // columns are observable with the popover open — unlike the select this
        // replaced, which rendered every option into the DOM permanently.
        fireEvent.click(await screen.findByRole('button', { name: 'Status' }));
        expect(await screen.findByRole('option', { name: 'Site visit' })).toBeInTheDocument();
        await waitFor(() => expect(getProjectColumns).toHaveBeenCalledWith('project-1'));
        const { api } = jest.requireMock('@/lib/api');
        expect(api.getProjectTaskStatuses).not.toHaveBeenCalled();
    });
});

describe('TaskDetailPanel sprint', () => {
    const sprints = [
        { id: 'sp1', name: 'Sprint 7', status: 'ACTIVE' },
        { id: 'sp2', name: 'Sprint 8', status: 'PLANNED' },
    ];

    const chip = async () => screen.findByRole('button', { name: 'Sprint' });

    it('reads Backlog when the task is in no sprint', async () => {
        panel();
        expect(await chip()).toHaveTextContent('Backlog');
    });

    it('names the sprint the task is in, before any list is fetched', async () => {
        getProjectTask.mockResolvedValue({
            ...withChecklist([]),
            sprint: { id: 'sp1', name: 'Sprint 7', status: 'ACTIVE' },
        });
        panel();

        expect(await chip()).toHaveTextContent('Sprint 7');
        // The chip is correct from the task alone; the list is only needed to
        // offer a different sprint.
        expect(getSprints).not.toHaveBeenCalled();
    });

    /**
     * The subtle one. `Sprint` has no `project_id` — sprints are tenant-level
     * time-boxes — and `GET /sprints?projectId=` filters by *participation*,
     * i.e. sprints that already hold a task from that project. Passing the
     * project would hide exactly the newly-planned sprint somebody opens this
     * picker to move the task into.
     */
    it('asks for every sprint in the tenant, not the project’s', async () => {
        getSprints.mockResolvedValue(sprints);
        panel();
        fireEvent.click(await chip());

        await waitFor(() => expect(getSprints).toHaveBeenCalled());
        expect(getSprints).toHaveBeenCalledWith();
    });

    it('offers the sprints with their state as the subtitle', async () => {
        getSprints.mockResolvedValue(sprints);
        panel();
        fireEvent.click(await chip());

        expect(await screen.findByRole('option', { name: /Sprint 7/ })).toHaveTextContent('Active');
        expect(screen.getByRole('option', { name: /Sprint 8/ })).toHaveTextContent('Planned');
    });

    it('does not offer a completed sprint, which takes no new tasks', async () => {
        getSprints.mockResolvedValue([...sprints, { id: 'sp0', name: 'Sprint 6', status: 'COMPLETED' }]);
        panel();
        fireEvent.click(await chip());

        expect(await screen.findByRole('option', { name: /Sprint 8/ })).toBeInTheDocument();
        expect(screen.queryByRole('option', { name: /Sprint 6/ })).not.toBeInTheDocument();
    });

    it('still shows the completed sprint a task already sits in', async () => {
        getSprints.mockResolvedValue([...sprints, { id: 'sp0', name: 'Sprint 6', status: 'COMPLETED' }]);
        getProjectTask.mockResolvedValue({
            ...withChecklist([]),
            sprint: { id: 'sp0', name: 'Sprint 6', status: 'COMPLETED' },
        });
        panel();
        fireEvent.click(await chip());

        expect(await screen.findByRole('option', { name: /Sprint 6/ })).toHaveTextContent('Completed');
    });

    it('moves the task into a sprint', async () => {
        getSprints.mockResolvedValue(sprints);
        panel();
        fireEvent.click(await chip());
        fireEvent.click(await screen.findByRole('option', { name: /Sprint 8/ }));

        await waitFor(() =>
            expect(updateProjectTask).toHaveBeenCalledWith('t1', { sprintId: 'sp2' }),
        );
    });

    // '' is how the DTO expresses "no sprint" — and returning a task to the
    // backlog is the module's own name for that.
    it('returns the task to the backlog with an empty string', async () => {
        getSprints.mockResolvedValue(sprints);
        getProjectTask.mockResolvedValue({
            ...withChecklist([]),
            sprint: { id: 'sp1', name: 'Sprint 7', status: 'ACTIVE' },
        });
        panel();
        fireEvent.click(await chip());
        fireEvent.click(await screen.findByRole('option', { name: 'Backlog' }));

        await waitFor(() =>
            expect(updateProjectTask).toHaveBeenCalledWith('t1', { sprintId: '' }),
        );
    });
});

describe('TaskDetailPanel project', () => {
    const projects = {
        items: [
            { id: 'project-1', code: 'PRJ-0001', name: 'Fit-out' },
            { id: 'project-2', code: 'PRJ-0002', name: 'Warehouse' },
        ],
    };

    const chip = async () => screen.findByRole('button', { name: 'Project' });

    const pickWarehouse = async () => {
        fireEvent.click(await chip());
        fireEvent.click(await screen.findByRole('option', { name: /PRJ-0002/ }));
    };

    /** The confirmation, which opens over the card's own dialog. */
    const confirmation = async () => {
        await screen.findByText('Move to another project');
        return screen.getAllByRole('dialog').at(-1)!;
    };

    beforeEach(() => {
        getProjects.mockResolvedValue(projects);
        getProjectTask.mockResolvedValue({ ...withChecklist([]), reference: 12 });
    });

    it('names the project the task is in, before any list is fetched', async () => {
        panel();

        expect(await chip()).toHaveTextContent('PRJ-0001');
        expect(getProjects).not.toHaveBeenCalled();
    });

    it('asks before moving, naming the task and where it is going', async () => {
        panel();
        await pickWarehouse();

        const dialog = await confirmation();
        expect(dialog).toHaveTextContent('PRJ-0001-12');
        expect(dialog).toHaveTextContent('Warehouse');
        expect(updateProjectTask).not.toHaveBeenCalled();
    });

    it('moves the task once confirmed', async () => {
        panel();
        await pickWarehouse();
        fireEvent.click(within(await confirmation()).getByRole('button', { name: 'Move task' }));

        await waitFor(() =>
            expect(updateProjectTask).toHaveBeenCalledWith('t1', { projectId: 'project-2' }),
        );
    });

    it('leaves the task where it is when the move is cancelled', async () => {
        panel();
        await pickWarehouse();
        fireEvent.click(within(await confirmation()).getByRole('button', { name: 'Cancel' }));

        await waitFor(() =>
            expect(screen.queryByText('Move to another project')).not.toBeInTheDocument(),
        );
        expect(updateProjectTask).not.toHaveBeenCalled();
    });

    it('asks nothing when the project picked is the one it is already in', async () => {
        panel();
        fireEvent.click(await chip());
        fireEvent.click(await screen.findByRole('option', { name: /PRJ-0001/ }));

        expect(screen.queryByText('Move to another project')).not.toBeInTheDocument();
        expect(updateProjectTask).not.toHaveBeenCalled();
    });

    it('warns that the task leaves its user story and milestone behind', async () => {
        getProjectTask.mockResolvedValue({
            ...withChecklist([]),
            reference: 12,
            userStory: { id: 'us1', reference: 3, code: 'FIT-3', title: 'Metering' },
            milestone: { id: 'ms1', name: 'Handover' },
        });
        panel();
        await pickWarehouse();

        const dialog = await confirmation();
        expect(dialog).toHaveTextContent('FIT-3');
        expect(dialog).toHaveTextContent('Handover');
    });

    it('shows the task under its new key once moved', async () => {
        const { toast } = jest.requireMock('@/lib/toast');
        updateProjectTask.mockResolvedValue({
            ...withChecklist([]),
            reference: 5,
            project: { id: 'project-2', code: 'PRJ-0002', name: 'Warehouse' },
        });
        panel();
        await pickWarehouse();
        fireEvent.click(within(await confirmation()).getByRole('button', { name: 'Move task' }));

        expect(await screen.findByText('PRJ-0002-5 · Warehouse')).toBeInTheDocument();
        expect(toast.success).toHaveBeenCalledWith('Moved to Warehouse as PRJ-0002-5');
    });

    // The API refuses it: a subtask's key is composed from its parent's project.
    it('shows a subtask’s project without offering to move it on its own', async () => {
        getProjectTask.mockResolvedValue({ ...withChecklist([]), reference: 12, parent_task_id: 'parent-1' });
        panel();

        expect(await screen.findByText(/moves with its parent/i)).toBeInTheDocument();
        expect(screen.queryByRole('button', { name: 'Project' })).not.toBeInTheDocument();
    });
});

describe('TaskDetailPanel milestone', () => {
    // Read-only on purpose: milestones have create/update/delete endpoints and
    // no list, so there is nothing to populate a picker from.
    it('shows the milestone the task is under', async () => {
        getProjectTask.mockResolvedValue({
            ...withChecklist([]),
            milestone: { id: 'ms1', name: 'Payments live' },
        });
        panel();

        expect(await screen.findByText('Payments live')).toBeInTheDocument();
    });

    it('says nothing at all when the task has no milestone', async () => {
        panel();
        await screen.findByText('Pull the cable');

        expect(screen.queryByText('Milestone')).not.toBeInTheDocument();
    });

    it('is not offered as something to change', async () => {
        getProjectTask.mockResolvedValue({
            ...withChecklist([]),
            milestone: { id: 'ms1', name: 'Payments live' },
        });
        panel();
        await screen.findByText('Payments live');

        expect(screen.queryByRole('button', { name: 'Milestone' })).not.toBeInTheDocument();
    });
});

describe('TaskDetailPanel cover', () => {
    /**
     * The standalone cover picker is gone. Colour and labels were two controls
     * saying the same thing in two idioms — a label already carries a colour,
     * and the cover was a seventh chosen with no relation to them, so a card
     * could wear a red "Bug" chip above a purple stripe. The cover now follows
     * the task's first label and is written in the same PATCH.
     */
    beforeEach(() => {
        getProjectLabels.mockResolvedValue([blocked, waiting]);
    });

    it('offers no cover control of its own any more', async () => {
        getProjectTask.mockResolvedValue({ ...withChecklist([]), cover_color: 'BLUE' });
        panel();
        // The card's own "loaded" anchor: this fixture carries no checklist
        // items, so there is no item text to wait on.
        await screen.findByLabelText('Estimated');

        expect(screen.queryByRole('button', { name: 'No cover' })).not.toBeInTheDocument();
        expect(screen.queryByLabelText('Cover colour Blue')).not.toBeInTheDocument();
    });

    it('takes the cover from the first label when one is added', async () => {
        getProjectTask.mockResolvedValue({ ...withChecklist([]), labels: [] });
        panel();
        fireEvent.click(await screen.findByRole('button', { name: 'Labels' }));

        fireEvent.click(await screen.findByRole('option', { name: 'Blocked' }));

        await waitFor(() =>
            expect(updateProjectTask).toHaveBeenCalledWith('t1', {
                labelIds: ['l1'],
                coverColor: blocked.color,
            }),
        );
    });

    it('clears the cover with the last label, the PATCH-clearing convention', async () => {
        getProjectTask.mockResolvedValue({ ...withChecklist([]), labels: [{ label: blocked }] });
        panel();
        fireEvent.click(await screen.findByRole('button', { name: 'Labels' }));

        fireEvent.click(await screen.findByRole('option', { name: 'Blocked' }));

        await waitFor(() =>
            expect(updateProjectTask).toHaveBeenCalledWith('t1', { labelIds: [], coverColor: '' }),
        );
    });
});

describe('TaskDetailPanel attachments', () => {
    const file = (name: string, type: string, size = 1000) => {
        const f = new File(['x'], name, { type });
        Object.defineProperty(f, 'size', { value: size });
        return f;
    };

    /** The two kinds of attachment a tile draws differently. */
    const twoFiles = () =>
        getTaskAttachments.mockResolvedValue([
            {
                id: 'a1',
                file_url: 'https://cdn/one.png',
                file_name: 'one.png',
                mime_type: 'image/png',
                file_size: 2048,
                created_at: '2026-09-20T10:00:00Z',
            },
            {
                id: 'a2',
                file_url: 'https://cdn/two.pdf',
                file_name: 'two.pdf',
                mime_type: 'application/pdf',
                file_size: 4096,
                created_at: '2026-09-20T10:00:00Z',
            },
        ]);

    it('lists what is attached', async () => {
        getTaskAttachments.mockResolvedValue([
            {
                id: 'a1',
                file_url: 'https://cdn/plan.png',
                file_name: 'plan.png',
                mime_type: 'image/png',
                file_size: 2048,
                created_at: '2026-08-03T10:00:00Z',
            },
        ]);
        panel();
        await openTab(/^Attachments/);

        // A tile that opens the preview, rather than a link out to a tab.
        expect(await screen.findByLabelText('Preview plan.png')).toBeInTheDocument();
        expect(screen.queryByRole('link', { name: 'plan.png' })).not.toBeInTheDocument();
    });

    it('shows an image attachment as its own thumbnail', async () => {
        twoFiles();
        panel();
        await openTab(/^Attachments/);

        expect(await screen.findByRole('img', { name: 'one.png' })).toHaveAttribute(
            'src',
            expect.stringContaining('https://cdn/one.png'),
        );
    });

    it('shows a glyph rather than a thumbnail for a PDF', async () => {
        twoFiles();
        panel();
        await openTab(/^Attachments/);

        expect(await screen.findByText('two.pdf')).toBeInTheDocument();
        expect(screen.queryByRole('img', { name: 'two.pdf' })).not.toBeInTheDocument();
    });

    it('opens the preview modal instead of a new tab', async () => {
        twoFiles();
        panel();
        await openTab(/^Attachments/);

        fireEvent.click(await screen.findByLabelText('Preview one.png'));

        expect(await screen.findByLabelText('Zoom in')).toBeInTheDocument();
    });

    it('opens the preview at the tile that was clicked', async () => {
        twoFiles();
        panel();
        await openTab(/^Attachments/);

        fireEvent.click(await screen.findByLabelText('Preview two.pdf'));

        // The PDF, not the first attachment in the list.
        expect(await screen.findByTitle('two.pdf')).toBeInTheDocument();
    });

    it('still removes an attachment from a tile', async () => {
        twoFiles();
        deleteTaskAttachment.mockResolvedValue({});
        panel();
        await openTab(/^Attachments/);

        fireEvent.click(await screen.findByLabelText('Remove attachment one.png'));

        await waitFor(() => expect(deleteTaskAttachment).toHaveBeenCalledWith('a1'));
    });

    it('uploads a file', async () => {
        panel();
        await openTab(/^Attachments/);
        const input = await screen.findByLabelText('Attach a file');

        fireEvent.change(input, { target: { files: [file('plan.png', 'image/png')] } });

        await waitFor(() =>
            expect(addTaskAttachment).toHaveBeenCalledWith(
                't1',
                expect.objectContaining({ fileName: 'plan.png', mimeType: 'image/png' }),
            ),
        );
    });

    // Checked before reading: no point turning 20 MB into base64 to be told no.
    it('refuses an oversized file without uploading it', async () => {
        const { toast } = jest.requireMock('@/lib/toast');
        panel();
        await openTab(/^Attachments/);
        const input = await screen.findByLabelText('Attach a file');

        fireEvent.change(input, {
            target: { files: [file('huge.png', 'image/png', 9 * 1024 * 1024)] },
        });

        await waitFor(() => expect(toast.error).toHaveBeenCalledWith('That file is larger than 5 MB.'));
        expect(addTaskAttachment).not.toHaveBeenCalled();
    });

    it('refuses a type that is not allowed', async () => {
        const { toast } = jest.requireMock('@/lib/toast');
        panel();
        await openTab(/^Attachments/);
        const input = await screen.findByLabelText('Attach a file');

        fireEvent.change(input, {
            target: { files: [file('run.exe', 'application/x-msdownload')] },
        });

        await waitFor(() =>
            expect(toast.error).toHaveBeenCalledWith(
                'Use a JPEG, PNG, WebP, PDF or an audio recording.',
            ),
        );
        expect(addTaskAttachment).not.toHaveBeenCalled();
    });

    it('accepts a PDF', async () => {
        panel();
        await openTab(/^Attachments/);
        const input = await screen.findByLabelText('Attach a file');

        fireEvent.change(input, { target: { files: [file('spec.pdf', 'application/pdf')] } });

        await waitFor(() => expect(addTaskAttachment).toHaveBeenCalled());
    });

    it('plays a voice note inline with who recorded it, when, and how long', async () => {
        getTaskAttachments.mockResolvedValue([
            {
                id: 'voice-1',
                file_url: 'https://cdn.example/note.webm',
                file_name: 'voice-note.webm',
                mime_type: 'audio/webm',
                file_size: 12_000,
                duration_ms: 83_000,
                created_at: '2026-11-08T10:00:00Z',
                creator: { id: 'u1', name: 'Rafi', email: 'rafi@example.com' },
            },
        ]);
        panel();
        await openTab(/^Attachments/);

        expect(await screen.findByText('Voice note')).toBeInTheDocument();
        expect(screen.getByText(/Recorded by Rafi/)).toBeInTheDocument();
        expect(screen.getByText(/1:23/)).toBeInTheDocument();
        expect(document.querySelector('audio[src="https://cdn.example/note.webm"]')).toBeTruthy();
    });

    it('removes an attachment', async () => {
        getTaskAttachments.mockResolvedValue([
            {
                id: 'a1',
                file_url: 'https://cdn/plan.png',
                file_name: 'plan.png',
                created_at: '2026-08-03T10:00:00Z',
            },
        ]);
        panel();
        await openTab(/^Attachments/);

        fireEvent.click(await screen.findByLabelText('Remove attachment plan.png'));

        await waitFor(() => expect(deleteTaskAttachment).toHaveBeenCalledWith('a1'));
    });

    it('says when a file is the one shown in the description', async () => {
        getProjectTask.mockResolvedValue({
            ...withChecklist([]),
            description: '![plan.png](https://cdn/plan.png)',
        });
        getTaskAttachments.mockResolvedValue([
            {
                id: 'a1',
                file_url: 'https://cdn/plan.png',
                file_name: 'plan.png',
                mime_type: 'image/png',
                file_size: 2048,
                created_at: '2026-08-03T10:00:00Z',
            },
        ]);
        panel();
        await openTab(/^Attachments/);

        expect(await screen.findByText('In the description')).toBeInTheDocument();
    });

    it('asks before removing a file the description shows, then takes it out of both', async () => {
        getProjectTask.mockResolvedValue({
            ...withChecklist([]),
            description: '![plan.png](https://cdn/plan.png)',
        });
        updateProjectTask.mockResolvedValue({
            id: 't1',
            title: 'Wire the meter',
            description: '',
            checklistItems: [],
            timeEntries: [],
        });
        getTaskAttachments.mockResolvedValue([
            {
                id: 'a1',
                file_url: 'https://cdn/plan.png',
                file_name: 'plan.png',
                mime_type: 'image/png',
                file_size: 2048,
                created_at: '2026-08-03T10:00:00Z',
            },
        ]);
        panel();
        await openTab(/^Attachments/);

        fireEvent.click(await screen.findByLabelText('Remove attachment plan.png'));

        expect(deleteTaskAttachment).not.toHaveBeenCalled();
        expect(await screen.findByText('Remove this file?')).toBeInTheDocument();

        fireEvent.click(screen.getByRole('button', { name: 'Delete' }));

        await waitFor(() =>
            expect(updateProjectTask).toHaveBeenCalledWith('t1', { description: '' }),
        );
        await waitFor(() => expect(deleteTaskAttachment).toHaveBeenCalledWith('a1'));
    });

    it('reads the comments again before removing an image it could not place', async () => {
        // The first read fails, so the tile cannot say where the image is
        // shown. Removing it anyway would leave a comment with a broken image.
        let reads = 0;
        getTaskComments.mockImplementation(() => {
            reads += 1;
            if (reads === 1) return Promise.reject(new Error('down'));
            return Promise.resolve([
                {
                    id: 'c1',
                    body: 'See ![plan.png](https://cdn/plan.png)',
                },
            ]);
        });
        getTaskAttachments.mockResolvedValue([
            {
                id: 'a1',
                file_url: 'https://cdn/plan.png',
                file_name: 'plan.png',
                mime_type: 'image/png',
                file_size: 2048,
                created_at: '2026-08-03T10:00:00Z',
            },
        ]);
        panel();
        await openTab(/^Attachments/);

        fireEvent.click(await screen.findByLabelText('Remove attachment plan.png'));

        expect(await screen.findByText('Remove this file?')).toBeInTheDocument();
        expect(deleteTaskAttachment).not.toHaveBeenCalled();
    });

    it('leaves an image in place when it cannot tell whether a comment shows it', async () => {
        const { toast } = jest.requireMock('@/lib/toast');
        toast.error.mockClear();
        getTaskComments.mockRejectedValue(new Error('down'));
        getTaskAttachments.mockResolvedValue([
            {
                id: 'a1',
                file_url: 'https://cdn/plan.png',
                file_name: 'plan.png',
                mime_type: 'image/png',
                file_size: 2048,
                created_at: '2026-08-03T10:00:00Z',
            },
        ]);
        panel();
        await openTab(/^Attachments/);

        fireEvent.click(await screen.findByLabelText('Remove attachment plan.png'));

        await waitFor(() =>
            expect(toast.error).toHaveBeenCalledWith('Could not remove that file'),
        );
        expect(deleteTaskAttachment).not.toHaveBeenCalled();
    });

    it('still removes a PDF when the comments cannot be read', async () => {
        getTaskComments.mockRejectedValue(new Error('down'));
        getTaskAttachments.mockResolvedValue([
            {
                id: 'a2',
                file_url: 'https://cdn/two.pdf',
                file_name: 'two.pdf',
                mime_type: 'application/pdf',
                file_size: 4096,
                created_at: '2026-08-03T10:00:00Z',
            },
        ]);
        panel();
        await openTab(/^Attachments/);

        fireEvent.click(await screen.findByLabelText('Remove attachment two.pdf'));

        await waitFor(() => expect(deleteTaskAttachment).toHaveBeenCalledWith('a2'));
    });

    it('attaches an image pasted onto the tab', async () => {
        panel();
        await openTab(/^Attachments/);
        const zone = await screen.findByRole('region', { name: 'Drop files here, or paste an image.' });

        fireEvent.paste(zone, { clipboardData: { files: [file('shot.png', 'image/png')] } });

        await waitFor(() =>
            expect(addTaskAttachment).toHaveBeenCalledWith(
                't1',
                expect.objectContaining({ fileName: 'shot.png', mimeType: 'image/png' }),
            ),
        );
    });

    it('says the list failed rather than showing it as empty', async () => {
        getTaskAttachments.mockRejectedValue(new Error('nope'));
        panel();
        await openTab(/^Attachments/);

        expect(await screen.findByText('Could not load the attachments.')).toBeInTheDocument();
        expect(screen.queryByText('Nothing attached yet.')).not.toBeInTheDocument();
    });
});

/**
 * The card as the 2026-09-25 redesign left it: a key and a project under the
 * title, a property list for the details, a Time card holding everything about
 * hours, and states for a task that will not load.
 */
describe('TaskDetailPanel identity', () => {
    it('names the task by its key and its project', async () => {
        getProjectTask.mockResolvedValue({ ...withChecklist([]), reference: 14 });
        panel();

        expect(await screen.findByText('PRJ-0001-14 · Fit-out')).toBeInTheDocument();
    });

    it('falls back to the project code when the key cannot be composed', async () => {
        panel();

        expect(await screen.findByText('PRJ-0001 · Fit-out')).toBeInTheDocument();
    });

    it('says who created it and when it last moved', async () => {
        getProjectTask.mockResolvedValue({
            ...withChecklist([]),
            created_at: '2026-09-12T10:00:00Z',
            updated_at: new Date(Date.now() - 2 * 3600_000).toISOString(),
            creator: { id: 'u9', name: 'Tania Akter', email: 't@x.com' },
        });
        panel();

        expect(await screen.findByText(/^Created .* by Tania Akter$/)).toBeInTheDocument();
        expect(screen.getByText('Updated 2 hours ago')).toBeInTheDocument();
    });
});

describe('TaskDetailPanel when the task will not load', () => {
    // It used to say "Loading…" for ever: the read's failure was swallowed and
    // `!task` meant loading whatever the reason.
    it('says a deleted or hidden task is unavailable', async () => {
        getProjectTask.mockRejectedValue(Object.assign(new Error('Task not found'), { status: 404 }));
        panel();

        expect(await screen.findByText("This task isn't available")).toBeInTheDocument();
        expect(screen.queryByText('Loading...')).not.toBeInTheDocument();
    });

    it('offers another try when the read failed for any other reason', async () => {
        getProjectTask.mockRejectedValueOnce(Object.assign(new Error('Bad gateway'), { status: 502 }));
        panel();

        fireEvent.click(await screen.findByRole('button', { name: 'Refresh' }));

        expect(await screen.findByText('Pull the cable')).toBeInTheDocument();
        expect(getProjectTask).toHaveBeenCalledTimes(2);
    });
});

describe('TaskDetailPanel details', () => {
    it('shows the epic the story belongs to, and does not offer to change it', async () => {
        getProjectTask.mockResolvedValue({
            ...withChecklist([]),
            userStory: {
                id: 's1',
                reference: 3,
                code: 'FIT-3',
                title: 'Meter room',
                epic: { id: 'e1', code: 'FIT-E1', title: 'Electrics' },
            },
        });
        panel();

        expect(await screen.findByText('FIT-E1')).toBeInTheDocument();
        expect(screen.getByText('Electrics')).toBeInTheDocument();
        expect(screen.queryByRole('button', { name: 'Epic' })).not.toBeInTheDocument();
    });

    it('draws no epic row for a task with none', async () => {
        panel();
        await screen.findByText('Pull the cable');

        expect(screen.queryByText('Epic')).not.toBeInTheDocument();
    });

    it('says how far off the due date is', async () => {
        // An instant three days out, not UTC midnight of that calendar day:
        // midnight is earlier the same date and rounds to "in 2 days" after noon.
        const due = new Date(Date.now() + 3 * 86_400_000).toISOString();
        getProjectTask.mockResolvedValue({ ...withChecklist([]), due_date: due });
        panel();

        expect(await screen.findByText('in 3 days')).toBeInTheDocument();
    });

    it('clears the due date from its own button, with the empty string', async () => {
        getProjectTask.mockResolvedValue({
            ...withChecklist([]),
            due_date: '2026-08-10T00:00:00.000Z',
        });
        panel();

        fireEvent.click(await screen.findByRole('button', { name: 'Clear due date' }));

        await waitFor(() => expect(updateProjectTask).toHaveBeenCalledWith('t1', { dueDate: '' }));
    });

    it('reads as having no due date rather than as an empty date box', async () => {
        panel();

        expect(await screen.findByText('No due date')).toBeInTheDocument();
    });
});

describe('TaskDetailPanel time card', () => {
    it('folds the log form away once a log lands', async () => {
        panel();

        const toggle = await screen.findByRole('button', { name: 'Log time' });
        fireEvent.click(toggle);
        expect(toggle).toHaveAttribute('aria-expanded', 'true');

        fireEvent.change(screen.getByLabelText('Hours'), { target: { value: '2' } });
        await act(async () => {
            fireEvent.click(
                within(toggle.closest('section') as HTMLElement).getByRole('button', { name: 'Save' }),
            );
        });

        await waitFor(() => expect(logProjectTime).toHaveBeenCalled());
        await waitFor(() => expect(toggle).toHaveAttribute('aria-expanded', 'false'));
    });

    it('keeps the form open when the log fails, so nothing typed is lost', async () => {
        logProjectTime.mockRejectedValue(new Error('Nope'));
        panel();

        const toggle = await screen.findByRole('button', { name: 'Log time' });
        fireEvent.click(toggle);
        fireEvent.change(screen.getByLabelText('Hours'), { target: { value: '2' } });
        await act(async () => {
            fireEvent.click(
                within(toggle.closest('section') as HTMLElement).getByRole('button', { name: 'Save' }),
            );
        });

        await waitFor(() => expect(logProjectTime).toHaveBeenCalled());
        expect(toggle).toHaveAttribute('aria-expanded', 'true');
    });

    it('shows an unestimated task as a dash, not an empty box', async () => {
        panel();

        expect(await screen.findByLabelText('Estimated')).toHaveAttribute('placeholder', '—');
    });
});

describe('TaskDetailPanel hour log', () => {
    const entries = [
        { id: 'e1', work_date: '2026-09-20T00:00:00Z', hours: '3', note: 'Rewired', user: { id: 'u1', name: 'Rafiq Hasan' } },
        { id: 'e2', work_date: '2026-09-21T00:00:00Z', hours: '1.5', note: null, user: { id: 'u2', name: 'Jerom Rozario' } },
    ];

    it('names who logged each entry', async () => {
        getProjectTask.mockResolvedValue({ ...withChecklist([]), timeEntries: entries });
        panel();
        await openTab(/^Hour log/);

        expect(await screen.findByText('Rafiq Hasan')).toBeInTheDocument();
        expect(screen.getByText('Jerom Rozario')).toBeInTheDocument();
    });

    it('asks before deleting an entry', async () => {
        const { api } = jest.requireMock('@/lib/api');
        getProjectTask.mockResolvedValue({ ...withChecklist([]), timeEntries: entries });
        panel();
        await openTab(/^Hour log/);

        fireEvent.click((await screen.findAllByRole('button', { name: 'Delete' }))[0]);
        expect(api.deleteProjectTimeEntry).not.toHaveBeenCalled();

        const dialog = (await screen.findByText('Delete this time entry?')).closest(
            '[role="dialog"]',
        ) as HTMLElement;
        fireEvent.click(within(dialog).getByRole('button', { name: 'Delete' }));

        await waitFor(() => expect(api.deleteProjectTimeEntry).toHaveBeenCalledWith('e1'));
    });
});

describe('TaskDetailPanel subtasks', () => {
    it('lists the subtasks a task has, each linking to its own page', async () => {
        getProjectTask.mockResolvedValue({
            ...withChecklist([]),
            subtasks: [
                { id: 'st1', reference: 21, title: 'Buy the cable', status: { id: 's3', name: 'Done', category: 'DONE' } },
                { id: 'st2', reference: 22, title: 'Book the electrician', status: { id: 's1', name: 'To do', category: 'TODO' } },
            ],
        });
        panel();

        expect(await screen.findByText('1 of 2')).toBeInTheDocument();
        expect(screen.getByRole('link', { name: /Book the electrician/ })).toHaveAttribute(
            'href',
            '/projects/tasks/st2',
        );
        expect(screen.getByText('PRJ-0001-22')).toBeInTheDocument();
    });

    it('draws nothing at all for a task without subtasks', async () => {
        panel();
        await screen.findByText('Pull the cable');

        expect(screen.queryByText('Subtasks')).not.toBeInTheDocument();
    });
});

describe('TaskDetailPanel record tabs', () => {
    it('opens with no tab selected, so the modal stays a peek', async () => {
        panel();
        await screen.findByText('Pull the cable');

        for (const tab of screen.getAllByRole('tab')) {
            expect(tab).toHaveAttribute('aria-selected', 'false');
        }
        expect(screen.queryByRole('tabpanel')).not.toBeInTheDocument();
    });

    it('counts attachments from the task read, before the tab is opened', async () => {
        getProjectTask.mockResolvedValue({ ...withChecklist([]), _count: { attachments: 4 } });
        panel();

        expect(await screen.findByRole('tab', { name: /^Attachments/ })).toHaveTextContent('4');
        expect(getTaskAttachments).not.toHaveBeenCalled();
    });

    it('draws the comment feed without a heading of its own', async () => {
        panel();
        await openTab(/^Comments/);
        await screen.findByLabelText('Add a comment…');

        // The tab names it. The box it used to draw said "Activity" here.
        expect(screen.queryByRole('heading', { name: 'Activity' })).not.toBeInTheDocument();
    });
});
