import { Transform, Type } from 'class-transformer';
import { IsDateString, IsIn, IsNumber, IsOptional, IsString } from 'class-validator';

export const SERVICE_PHOTO_STEPS = [
    'DIAGNOSIS',
    'OLD_SPARE',
    'NEW_SPARE',
    'DELIVERY',
    'DELIVERY_SIGN',
] as const;
export type ServicePhotoStep = (typeof SERVICE_PHOTO_STEPS)[number];

export class CreateServicePhotoDto {
    @IsIn(SERVICE_PHOTO_STEPS)
    step: ServicePhotoStep;

    @IsOptional()
    @IsIn(['CAMERA', 'UPLOAD'])
    captureSource?: 'CAMERA' | 'UPLOAD';

    @IsOptional()
    @Type(() => Number)
    @IsNumber()
    lat?: number;

    @IsOptional()
    @Type(() => Number)
    @IsNumber()
    lng?: number;

    @IsOptional()
    @IsDateString()
    capturedAt?: string;

    @IsOptional()
    @IsString()
    @Transform(({ value }) => (typeof value === 'string' ? value : undefined))
    fileName?: string;
}
