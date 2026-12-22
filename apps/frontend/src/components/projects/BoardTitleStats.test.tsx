import { render, screen } from '@testing-library/react';
import BoardTitleStats from './BoardTitleStats';

describe('BoardTitleStats', () => {
    it('shows cards and hours as two items when the board is unfiltered', () => {
        render(
            <BoardTitleStats
                shownCards={2}
                totalCards={2}
                shownHours={0.3}
                totalHours={0.3}
                filtered={false}
            />,
        );
        const stats = screen.getByTestId('board-title-stats');
        expect(stats).toHaveTextContent('2 cards');
        expect(stats).toHaveTextContent('0.3h left');
        expect(stats).not.toHaveTextContent('visible');
    });

    it('shows visible and total for cards and hours when a filter is on', () => {
        render(
            <BoardTitleStats
                shownCards={1}
                totalCards={2}
                shownHours={0.1}
                totalHours={0.3}
                filtered
            />,
        );
        const stats = screen.getByTestId('board-title-stats');
        expect(stats).toHaveTextContent('1 visible');
        expect(stats).toHaveTextContent('2 cards');
        expect(stats).toHaveTextContent('0.1h visible');
        expect(stats).toHaveTextContent('0.3h left');
    });

    it('rounds a float leftover so the hours stay short', () => {
        render(
            <BoardTitleStats
                shownCards={4}
                totalCards={4}
                shownHours={329.22999999999996}
                totalHours={329.22999999999996}
                filtered={false}
            />,
        );
        expect(screen.getByTestId('board-title-stats')).toHaveTextContent('329.23h left');
        expect(screen.queryByText(/329\.229999/)).not.toBeInTheDocument();
    });
});
