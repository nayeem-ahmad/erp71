export const WEEKDAYS = ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'] as const;
export type Weekday = (typeof WEEKDAYS)[number];
export const DEFAULT_WEEKDAYS: Weekday[] = ['SUN', 'MON', 'TUE', 'WED', 'THU'];

export function asList<T>(rows: unknown): T[] {
    if (Array.isArray(rows)) return rows as T[];
    if (rows && typeof rows === 'object' && Array.isArray((rows as { items?: T[] }).items)) {
        return (rows as { items: T[] }).items;
    }
    return [];
}

export function todayISO(): string {
    const d = new Date();
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
}

export function pick<T>(obj: Record<string, unknown> | null | undefined, ...keys: string[]): T | undefined {
    if (!obj) return undefined;
    for (const key of keys) {
        const value = obj[key];
        if (value !== undefined && value !== null) return value as T;
    }
    return undefined;
}

export function educationErrorMessage(
    error: unknown,
    errors: Record<string, string>,
    fallback: string,
): string {
    const code = error && typeof error === 'object' && 'code' in error
        ? String((error as { code?: string }).code ?? '')
        : '';
    if (code && errors[code]) return errors[code];
    if (error instanceof Error && error.message) return error.message;
    return fallback;
}

export function currentMonth(): string {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}
