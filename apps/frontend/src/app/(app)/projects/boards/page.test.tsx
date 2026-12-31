import { fireEvent, render, screen, waitFor } from '@testing-library/react';

// `@testing-library/user-event` is NOT installed in this repo — the house pattern
// is fireEvent from @testing-library/react. See ShortLinkManager.test.tsx.
import BoardsPage from './page';
import { api } from '@/lib/api';
import { BOARD_BACKGROUND_CLASS } from '@/components/projects/board-background';

jest.mock('next/link', () => {
    const MockLink = ({ children, href }: any) => <a href={href}>{children}</a>;
    MockLink.displayName = 'Link';
    return MockLink;
});

jest.mock('next/navigation', () => ({
    useRouter: () => ({ replace: jest.fn(), push: jest.fn() }),
    usePathname: () => '/projects/boards',
    useSearchParams: () => new URLSearchParams(),
}));

jest.mock('@/lib/api', () => ({
    api: {
        getBoards: jest.fn(),
        createBoard: jest.fn(),
        copyBoard: jest.fn(),
        deleteBoard: jest.fn(),
        getProjects: jest.fn().mockResolvedValue({ items: [] }),
        getMe: jest.fn().mockResolvedValue({ id: 'user-me' }),
    },
}));

// The global matchMedia mock always reports non-matching, so without this the
// `hideOnMobile` description column this suite asserts on never renders.
jest.mock('@/hooks/useMediaQuery', () => ({
    useMediaQuery: () => true,
    useIsMdUp: () => true,
}));

describe('BoardsPage', () => {
    beforeEach(() => {
        sessionStorage.clear();
        // The mocked `api` module is shared across every test in this file, so its
        // call counts must be reset here — otherwise `toHaveBeenCalledTimes`
        // assertions accumulate calls from earlier tests in the suite.
        (api.getBoards as jest.Mock).mockReset().mockResolvedValue([
            { id: 'b1', name: 'Release 4', description: 'Cross-team', card_count: 7 },
        ]);
        (api.createBoard as jest.Mock).mockReset().mockResolvedValue({ id: 'b2' });
        (api.copyBoard as jest.Mock).mockReset().mockResolvedValue({ id: 'b2' });
        (api.deleteBoard as jest.Mock).mockReset().mockResolvedValue({});
    });

    it('lists boards with their card counts', async () => {
        render(<BoardsPage />);
        expect(await screen.findByText('Release 4')).toBeInTheDocument();
        const strip = screen.getByRole('region', { name: 'Boards summary' });
        expect(strip).toHaveTextContent('7');
        expect(screen.getByRole('cell', { name: '7' })).toBeInTheDocument();
    });

    it('keeps the table, its search box and its filters when there are no boards', async () => {
        // An empty workspace used to get one line of grey text and nothing else —
        // no search, no filters, no sign of what a board list holds.
        (api.getBoards as jest.Mock).mockResolvedValue([]);
        render(<BoardsPage />);

        expect(await screen.findByText(/no boards yet/i)).toBeInTheDocument();
        expect(screen.getByPlaceholderText(/search board name or description/i)).toBeInTheDocument();
        expect(screen.getByLabelText('Cards')).toBeInTheDocument();
        expect(screen.getByRole('region', { name: 'Boards summary' })).toBeInTheDocument();
        expect(screen.getByRole('button', { name: /new board/i })).toBeInTheDocument();
    });

    it('narrows the list by search text, matching name or description', async () => {
        (api.getBoards as jest.Mock).mockResolvedValue([
            { id: 'b1', name: 'Release 4', description: 'Cross-team', card_count: 7 },
            { id: 'b2', name: 'Support queue', description: 'Triage', card_count: 0 },
        ]);
        render(<BoardsPage />);
        await screen.findByText('Release 4');

        fireEvent.change(screen.getByPlaceholderText(/search board name or description/i), {
            target: { value: 'triage' },
        });

        expect(screen.getByText('Support queue')).toBeInTheDocument();
        expect(screen.queryByText('Release 4')).not.toBeInTheDocument();
        // Filtering is local: the endpoint hands back the whole list in one go.
        expect(api.getBoards).toHaveBeenCalledTimes(1);
    });

    it('splits boards that hold cards from the empty ones', async () => {
        (api.getBoards as jest.Mock).mockResolvedValue([
            { id: 'b1', name: 'Release 4', description: 'Cross-team', card_count: 7 },
            { id: 'b2', name: 'Support queue', description: 'Triage', card_count: 0 },
        ]);
        render(<BoardsPage />);
        await screen.findByText('Release 4');

        fireEvent.change(screen.getByLabelText('Cards'), { target: { value: 'empty' } });

        expect(screen.getByText('Support queue')).toBeInTheDocument();
        expect(screen.queryByText('Release 4')).not.toBeInTheDocument();
    });

    it('creates a board from the modal and reloads the list', async () => {
        render(<BoardsPage />);
        await screen.findByText('Release 4');

        fireEvent.click(screen.getByRole('button', { name: /new board/i }));
        fireEvent.change(screen.getByLabelText(/name/i), { target: { value: 'Support queue' } });
        fireEvent.click(screen.getByRole('button', { name: /^create$/i }));

        await waitFor(() =>
            expect(api.createBoard).toHaveBeenCalledWith({ name: 'Support queue' }),
        );
        expect(api.getBoards).toHaveBeenCalledTimes(2);
    });

    /**
     * Opening a board and coming back should land on the slice it was opened
     * from; the filters are held for the tab, so a fresh tab still starts wide.
     */
    it('comes back to the search and card filter the last visit left set', async () => {
        (api.getBoards as jest.Mock).mockResolvedValue([
            { id: 'b1', name: 'Release 4', description: 'Cross-team', card_count: 7 },
            { id: 'b2', name: 'Support queue', description: 'Triage', card_count: 0 },
        ]);
        const first = render(<BoardsPage />);
        await screen.findByText('Release 4');

        fireEvent.change(screen.getByPlaceholderText(/search board name or description/i), {
            target: { value: 'queue' },
        });
        fireEvent.change(screen.getByLabelText('Cards'), { target: { value: 'empty' } });
        first.unmount();

        render(<BoardsPage />);

        expect(await screen.findByText('Support queue')).toBeInTheDocument();
        expect(screen.queryByText('Release 4')).not.toBeInTheDocument();
        expect((screen.getByLabelText('Cards') as HTMLSelectElement).value).toBe('empty');
        expect(
            (screen.getByPlaceholderText(/search board name or description/i) as HTMLInputElement).value,
        ).toBe('queue');
    });

    it('marks each board with the background it wears, so a colour is recognisable off the list', async () => {
        (api.getBoards as jest.Mock).mockResolvedValue([
            { id: 'b1', name: 'Release 4', card_count: 1, background_color: 'BLUE' },
            { id: 'b2', name: 'Support queue', card_count: 0, background_image_url: 'https://cdn/x.jpg' },
            { id: 'b3', name: 'Plain', card_count: 0 },
        ]);

        render(<BoardsPage />);
        await screen.findByText('Release 4');

        const [blue, picture, plain] = screen.getAllByTestId('board-swatch');
        expect(blue.className).toContain(BOARD_BACKGROUND_CLASS.BLUE);
        expect(picture).toHaveStyle({ backgroundImage: 'url("https://cdn/x.jpg")' });
        // A plain board still gets a swatch, or the names stop lining up.
        expect(plain.className).toContain('bg-gray-200');
    });

    it('includes a trimmed description when one is given', async () => {
        render(<BoardsPage />);
        await screen.findByText('Release 4');

        fireEvent.click(screen.getByRole('button', { name: /new board/i }));
        fireEvent.change(screen.getByLabelText(/name/i), { target: { value: 'Support queue' } });
        fireEvent.change(screen.getByLabelText(/description/i), {
            target: { value: '  Cross-team triage  ' },
        });
        fireEvent.click(screen.getByRole('button', { name: /^create$/i }));

        await waitFor(() =>
            expect(api.createBoard).toHaveBeenCalledWith({
                name: 'Support queue',
                description: 'Cross-team triage',
            }),
        );
    });

    it('opens Copy board from the row and submits the clone', async () => {
        render(<BoardsPage />);
        await screen.findByText('Release 4');

        fireEvent.click(screen.getByRole('button', { name: /copy board/i }));
        expect(screen.getByDisplayValue('Copy of Release 4')).toBeInTheDocument();
        fireEvent.click(screen.getByRole('button', { name: /create copy/i }));

        await waitFor(() =>
            expect(api.copyBoard).toHaveBeenCalledWith(
                'b1',
                expect.objectContaining({ name: 'Copy of Release 4', resetStatus: true }),
            ),
        );
    });
});
