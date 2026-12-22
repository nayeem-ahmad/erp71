'use client';

import { Fragment } from 'react';
import { useI18n } from '@/lib/i18n';
import { formatHours } from './format-hours';

export default function BoardTitleStats({
    shownCards,
    totalCards,
    shownHours,
    totalHours,
    filtered,
}: {
    shownCards: number;
    totalCards: number;
    shownHours: number;
    totalHours: number;
    filtered: boolean;
}) {
    const { t, fmt } = useI18n();
    const copy = t.projects.board.titleStats;
    const items = filtered
        ? [
              fmt(copy.visible, { count: shownCards }),
              fmt(copy.cards, { count: totalCards }),
              fmt(copy.hoursVisible, { hours: formatHours(shownHours) }),
              fmt(copy.hoursLeft, { hours: formatHours(totalHours) }),
          ]
        : [
              fmt(copy.cards, { count: totalCards }),
              fmt(copy.hoursLeft, { hours: formatHours(totalHours) }),
          ];

    return (
        <div
            className="flex flex-wrap items-baseline gap-x-1.5 text-xs text-gray-500"
            data-testid="board-title-stats"
        >
            {items.map((item, index) => (
                <Fragment key={item}>
                    {index > 0 ? (
                        <span aria-hidden className="select-none text-gray-300">
                            ·
                        </span>
                    ) : null}
                    <span className="tabular-nums text-gray-600">{item}</span>
                </Fragment>
            ))}
        </div>
    );
}
