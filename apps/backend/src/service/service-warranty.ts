export function computeWarrantyMode(input: {
    soldAt?: Date | string | null;
    warrantyEnabled?: boolean | null;
    warrantyDurationDays?: number | null;
    physicalDamage: boolean;
    now?: Date;
}): 'WARRANTY' | 'NON_WARRANTY' {
    if (input.physicalDamage) return 'NON_WARRANTY';
    if (!input.soldAt) return 'NON_WARRANTY';
    if (!input.warrantyEnabled) return 'NON_WARRANTY';
    const days = Number(input.warrantyDurationDays ?? 0);
    if (!(days > 0)) return 'NON_WARRANTY';
    const sold = new Date(input.soldAt).getTime();
    if (Number.isNaN(sold)) return 'NON_WARRANTY';
    const expires = sold + days * 86_400_000;
    if ((input.now ?? new Date()).getTime() >= expires) return 'NON_WARRANTY';
    return 'WARRANTY';
}
