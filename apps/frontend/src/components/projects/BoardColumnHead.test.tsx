import { render, screen } from '@testing-library/react';
import BoardColumnHead from './BoardColumnHead';
import { DEFAULT_BOARD_VIEW } from './board-view';

const noop = () => undefined;

const head = (remaining: number) => (
    <BoardColumnHead
        columnId="c1"
        name="To Do"
        category="TODO"
        view={DEFAULT_BOARD_VIEW}
        held={4}
        shown={4}
        overWip={false}
        remaining={remaining}
        remainingLabel="h left"
        dragging={false}
        busy={false}
        onRename={noop}
        onSort={noop}
        targets={[]}
        onMoveAllCards={noop}
        onSelectAll={noop}
        onPointerDownHead={noop}
        onPointerDownHandle={noop}
        onPointerMove={noop}
        onPointerUp={noop}
        onPointerCancel={noop}
    />
);

describe('BoardColumnHead remaining hours', () => {
    it('rounds a float leftover so the header stays short', () => {
        render(head(329.22999999999996));
        expect(screen.getByText('329.23h left')).toBeInTheDocument();
        expect(screen.queryByText(/329\.229999/)).not.toBeInTheDocument();
    });

    it('keeps a clean tenth and a whole hour as they are', () => {
        const { rerender } = render(head(3.5));
        expect(screen.getByText('3.5h left')).toBeInTheDocument();
        rerender(head(100));
        expect(screen.getByText('100h left')).toBeInTheDocument();
    });

    it('hides the figure when remaining rounds to zero', () => {
        render(head(0.001));
        expect(screen.queryByText(/h left/)).not.toBeInTheDocument();
    });
});
