import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import CopyBoardModal from './CopyBoardModal';
import { api } from '@/lib/api';
import { toast } from '@/lib/toast';

jest.mock('@/lib/api', () => ({
    api: { copyBoard: jest.fn() },
}));

jest.mock('@/lib/toast', () => ({
    toast: { success: jest.fn(), error: jest.fn() },
}));

const board = {
    id: 'b1',
    name: 'Support queue',
    description: 'Triage',
    background_color: 'BLUE',
    background_image_url: null,
};

describe('CopyBoardModal', () => {
    beforeEach(() => {
        (api.copyBoard as jest.Mock).mockReset().mockResolvedValue({ id: 'b2' });
        (toast.success as jest.Mock).mockReset();
        (toast.error as jest.Mock).mockReset();
    });

    it('prefills Copy of the board name and resets status to To Do', async () => {
        const onCopied = jest.fn();
        render(<CopyBoardModal board={board} onClose={jest.fn()} onCopied={onCopied} />);

        expect(screen.getByDisplayValue('Copy of Support queue')).toBeInTheDocument();
        fireEvent.click(screen.getByRole('button', { name: /create copy/i }));

        await waitFor(() =>
            expect(api.copyBoard).toHaveBeenCalledWith(
                'b1',
                expect.objectContaining({
                    name: 'Copy of Support queue',
                    description: 'Triage',
                    cards: 'all',
                    createProject: false,
                    resetStatus: true,
                    copyBackgroundColor: true,
                    copyBackgroundImage: false,
                }),
            ),
        );
        expect(onCopied).toHaveBeenCalledWith({ id: 'b2' });
        expect(toast.success).toHaveBeenCalled();
    });

    it('sends a new project name when that option is chosen', async () => {
        render(<CopyBoardModal board={board} onClose={jest.fn()} onCopied={jest.fn()} />);

        fireEvent.click(screen.getByLabelText(/create a new project/i));
        fireEvent.change(screen.getByLabelText(/project name/i), { target: { value: 'New job' } });
        fireEvent.click(screen.getByLabelText(/open cards/i));
        fireEvent.click(screen.getByRole('button', { name: /create copy/i }));

        await waitFor(() =>
            expect(api.copyBoard).toHaveBeenCalledWith(
                'b1',
                expect.objectContaining({
                    cards: 'open',
                    createProject: true,
                    projectName: 'New job',
                    resetStatus: true,
                }),
            ),
        );
    });
});
