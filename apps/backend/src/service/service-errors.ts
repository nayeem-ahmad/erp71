import { BadRequestException, ConflictException, ForbiddenException, NotFoundException } from '@nestjs/common';

export function serviceBadRequest(
    code: string,
    message: string,
    extra: Record<string, unknown> = {},
): never {
    throw new BadRequestException({ code, message, ...extra });
}

export function serviceConflict(
    code: string,
    message: string,
    extra: Record<string, unknown> = {},
): never {
    throw new ConflictException({ code, message, ...extra });
}

export function serviceForbidden(
    code: string,
    message: string,
    extra: Record<string, unknown> = {},
): never {
    throw new ForbiddenException({ code, message, ...extra });
}

export function serviceNotFound(code: string, message: string): never {
    throw new NotFoundException({ code, message });
}
