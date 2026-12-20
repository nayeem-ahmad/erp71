import { BadRequestException, ConflictException, ForbiddenException, NotFoundException } from '@nestjs/common';

export function educationBadRequest(
    code: string,
    message: string,
    extra: Record<string, unknown> = {},
): never {
    throw new BadRequestException({ code, message, ...extra });
}

export function educationConflict(
    code: string,
    message: string,
    extra: Record<string, unknown> = {},
): never {
    throw new ConflictException({ code, message, ...extra });
}

export function educationForbidden(
    code: string,
    message: string,
    extra: Record<string, unknown> = {},
): never {
    throw new ForbiddenException({ code, message, ...extra });
}

export function educationNotFound(code: string, message: string): never {
    throw new NotFoundException({ code, message });
}
