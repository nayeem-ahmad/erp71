import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { useState } from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { TaskDescriptionPreview, TASK_DESCRIPTION_CLAMP_AT } from './task-description-preview';

const labels = { showMoreLabel: 'Show more', showLessLabel: 'Show less' };

/** A row that opens and selects itself on click — what the toggle must not do. */
function Row({ text }: { text: string }) {
    const [opened, setOpened] = useState(false);
    const [selected, setSelected] = useState(false);
    return (
        <div
            onClick={() => {
                setOpened(true);
                setSelected(true);
            }}
        >
            <input type="checkbox" aria-label="Select row" checked={selected} readOnly />
            {opened ? <div data-testid="row-opened" /> : null}
            <TaskDescriptionPreview text={text} {...labels} />
        </div>
    );
}

describe('TaskDescriptionPreview', () => {
    it('shows a short description in full, with no toggle', () => {
        render(<TaskDescriptionPreview text="Needs an idempotency key." {...labels} />);

        expect(screen.getByTestId('task-description-text')).toHaveTextContent('Needs an idempotency key.');
        expect(screen.getByTestId('task-description-text')).not.toHaveClass('line-clamp-3');
        expect(screen.queryByRole('button', { name: /show more|show less/i })).not.toBeInTheDocument();
    });

    it('clamps a long description, then expands and collapses it', () => {
        const text = `${'Replace the meter seal and photograph the board. '.repeat(6)}Done.`;
        expect(text.length).toBeGreaterThan(TASK_DESCRIPTION_CLAMP_AT);

        render(<Row text={text} />);

        const body = screen.getByTestId('task-description-text');
        expect(body).toHaveTextContent(text);
        expect(body).toHaveClass('line-clamp-3');
        expect(screen.getByRole('button', { name: 'Show more' })).toHaveAttribute('aria-expanded', 'false');

        fireEvent.click(screen.getByRole('button', { name: 'Show more' }));

        expect(screen.getByTestId('task-description-text')).not.toHaveClass('line-clamp-3');
        expect(screen.getByRole('button', { name: 'Show less' })).toHaveAttribute('aria-expanded', 'true');
        expect(screen.queryByTestId('row-opened')).not.toBeInTheDocument();
        expect(screen.getByRole('checkbox', { name: 'Select row' })).not.toBeChecked();

        fireEvent.click(screen.getByRole('button', { name: 'Show less' }));

        expect(screen.getByTestId('task-description-text')).toHaveClass('line-clamp-3');
        expect(screen.getByRole('button', { name: 'Show more' })).toHaveAttribute('aria-expanded', 'false');
        expect(screen.getByRole('checkbox', { name: 'Select row' })).not.toBeChecked();
    });

    it('wraps a long unbroken string inside the column instead of overflowing it', () => {
        const url = `https://files.example.com/jobs/${'a'.repeat(180)}`;
        expect(url.length).toBeGreaterThan(TASK_DESCRIPTION_CLAMP_AT);
        expect(url.includes(' ')).toBe(false);

        render(<TaskDescriptionPreview text={url} {...labels} />);

        const preview = screen.getByTestId('task-description');
        expect(preview).toHaveClass('task-description-preview');
        expect(preview).toHaveTextContent(url);
        expect(screen.getByTestId('task-description-text')).toHaveClass('line-clamp-3');

        // Compact rows set nowrap on the cell. This rule is what puts the token
        // back inside the column instead of letting it widen the table.
        const css = readFileSync(join(__dirname, '../../app/globals.css'), 'utf8');
        const rule = css.match(/\.task-description-preview\s*\{[^}]+\}/)?.[0] ?? '';
        expect(rule).toMatch(/overflow-wrap:\s*anywhere/);
        expect(rule).toMatch(/word-break:\s*break-word/);
        expect(rule).toMatch(/white-space:\s*normal/);
        expect(rule).toMatch(/max-width:\s*100%/);
    });
});
