'use client';

import { useState, type MouseEvent, type PointerEvent } from 'react';

/**
 * Past this, the tasks list clamps the description. The column starts at the
 * table's default width, where this is a few lines; a sentence stays whole,
 * so it does not grow a toggle.
 */
export const TASK_DESCRIPTION_CLAMP_AT = 160;

/** A row click opens or selects the task. The toggle is its own control. */
function keepInCell(event: MouseEvent | PointerEvent) {
    event.stopPropagation();
}

/**
 * The description cell on the tasks list. Long text is held to three lines
 * until "Show more"; an unbroken URL wraps inside the column instead of
 * stretching the row. The wrap itself lives on `.task-description-preview`
 * in `globals.css`, so compact density's nowrap does not undo it.
 */
export function TaskDescriptionPreview({
    text,
    showMoreLabel,
    showLessLabel,
}: {
    text: string;
    showMoreLabel: string;
    showLessLabel: string;
}) {
    const [expanded, setExpanded] = useState(false);
    const long = text.length > TASK_DESCRIPTION_CLAMP_AT;
    const clamped = long && !expanded;

    return (
        <span data-testid="task-description" className="task-description-preview">
            <span
                data-testid="task-description-text"
                title={text}
                className={clamped ? 'line-clamp-3' : undefined}
            >
                {text}
            </span>
            {long ? (
                <button
                    type="button"
                    className="task-description-toggle mt-0.5 text-start text-xs font-medium text-blue-600 hover:underline"
                    aria-expanded={expanded}
                    onPointerDown={keepInCell}
                    onMouseDown={keepInCell}
                    onClick={(event) => {
                        keepInCell(event);
                        event.preventDefault();
                        setExpanded((open) => !open);
                    }}
                >
                    {expanded ? showLessLabel : showMoreLabel}
                </button>
            ) : null}
        </span>
    );
}
