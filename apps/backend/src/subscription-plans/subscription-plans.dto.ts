import { Type } from 'class-transformer';
import {
    ArrayMaxSize,
    IsArray,
    IsBoolean,
    IsNumber,
    IsObject,
    IsOptional,
    IsString,
    Max,
    MaxLength,
    Min,
    ValidateNested,
} from 'class-validator';
export class PlanFeaturesDto {
    @IsNumber()
    @Min(1)
    @Max(100)
    maxStores!: number;

    @IsNumber()
    @Min(1)
    @Max(500)
    maxUsers!: number;

    @IsNumber()
    @Min(-1)
    @Max(1_000_000)
    maxSkus!: number;

    @IsBoolean()
    premiumAccounting!: boolean;

    @IsBoolean()
    premiumInventoryReports!: boolean;

    @IsBoolean()
    premiumCrm!: boolean;

    @IsBoolean()
    teamChat!: boolean;

    @IsBoolean()
    multiStore!: boolean;

    @IsBoolean()
    apiAccess!: boolean;

    @IsBoolean()
    urlShortener!: boolean;

    @IsBoolean()
    accountingOnly!: boolean;

    @IsBoolean()
    accountingDashboard!: boolean;

    @IsBoolean()
    crmDashboard!: boolean;

    @IsBoolean()
    premiumAccountingAdvanced!: boolean;

    @IsBoolean()
    premiumManufacturing!: boolean;

    @IsBoolean()
    premiumService!: boolean;

    @IsBoolean()
    premiumEducation!: boolean;

    @IsBoolean()
    premiumStorefront!: boolean;

    @IsBoolean()
    premiumBookPublishing!: boolean;

    @IsBoolean()
    premiumAi!: boolean;

    @IsBoolean()
    premiumAiAnomaly!: boolean;

    @IsBoolean()
    premiumVoice!: boolean;

    @IsNumber()
    @Min(0)
    @Max(3)
    planRank!: number;

    @IsNumber()
    @Min(0)
    @Max(100_000)
    aiCreditsMonthly!: number;
}

export class UpdateSubscriptionPlanDto {
    @IsString()
    @MaxLength(80)
    name!: string;

    @IsOptional()
    @IsString()
    @MaxLength(500)
    description?: string | null;

    @IsNumber()
    @Min(0)
    @Max(1_000_000)
    monthly_price!: number;

    @IsOptional()
    @IsNumber()
    @Min(0)
    @Max(10_000_000)
    yearly_price?: number | null;

    /**
     * One-time onboarding fee. Optional so an older client that omits it leaves
     * the stored value alone rather than silently zeroing a fee an admin set.
     */
    @IsOptional()
    @IsNumber()
    @Min(0)
    @Max(1_000_000)
    setup_fee?: number;

    @IsBoolean()
    is_active!: boolean;

    @IsObject()
    @ValidateNested()
    @Type(() => PlanFeaturesDto)
    features!: PlanFeaturesDto;

    @IsOptional()
    @IsArray()
    @ArrayMaxSize(20)
    @IsString({ each: true })
    @MaxLength(200, { each: true })
    marketing_features?: string[];
}

