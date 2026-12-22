/**
 * Hours as they appear on a board: two decimal places at most, trailing zeros
 * dropped, so a sum of tenths never prints as 329.22999999999996h.
 */
export function roundHours(value: number): number {
    return Math.round((value + Number.EPSILON) * 100) / 100;
}

export function formatHours(value: number): string {
    return String(roundHours(value));
}
