import { Injectable, UnauthorizedException } from '@nestjs/common';
import { PassportStrategy } from '@nestjs/passport';
import { ExtractJwt, Strategy } from 'passport-jwt';
import { DatabaseService } from '../database/database.service';
import { AuthCacheService } from '../database/auth-cache.service';
import {
    AUTH_SCOPE_APPLICANT,
    AUTH_SCOPE_SHOPPER,
    AUTH_SCOPE_STOREFRONT,
    resolveAuthScope,
} from './token-scope';

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy) {
    constructor(
        private db: DatabaseService,
        private authCache: AuthCacheService,
    ) {
        super({
            jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
            ignoreExpiration: false,
            secretOrKey: process.env.JWT_SECRET || 'fallback-secret-for-dev-only',
            passReqToCallback: false,
        });
    }

    async validate(payload: any) {
        // Every authenticated request on every surface starts here, so the row
        // is kept in `AuthCacheService` rather than read each time. Every column
        // below is one a write must invalidate on — the three token versions
        // (sign-out, password change), the email, the platform-admin flag and role and
        // the admin-set-password hold — and those writes call `invalidateUser`,
        // which is what makes a sign-out or a demotion take effect on the very
        // next request rather than after the TTL.
        const user = await this.authCache.user(payload.sub, () =>
            this.db.user.findUnique({
                where: { id: payload.sub },
                select: {
                    id: true,
                    email: true,
                    token_version: true,
                    storefront_token_version: true,
                    applicant_token_version: true,
                    is_platform_admin: true,
                    platform_role: true,
                    must_change_password: true,
                },
            }),
        );

        if (!user) throw new UnauthorizedException('User not found');

        const scope = resolveAuthScope(payload.scope);

        // Reject tokens issued before a password change or logout. The three
        // version counters revoke independently: `tv` tracks the ERP app, `stv`
        // the storefront customer portal and the Shop app, `atv` the careers
        // portal. Shopper tokens share `stv` with storefront so a shop logout
        // ends both, and they carry no tenant claim.
        if (scope === AUTH_SCOPE_STOREFRONT || scope === AUTH_SCOPE_SHOPPER) {
            if (payload.stv !== undefined && payload.stv !== user.storefront_token_version) {
                throw new UnauthorizedException('Session invalidated');
            }
        } else if (scope === AUTH_SCOPE_APPLICANT) {
            if (payload.atv !== undefined && payload.atv !== user.applicant_token_version) {
                throw new UnauthorizedException('Session invalidated');
            }
        } else if (payload.tv !== undefined && payload.tv !== user.token_version) {
            throw new UnauthorizedException('Session invalidated');
        }

        return {
            userId: user.id,
            email: user.email,
            isPlatformAdmin: user.is_platform_admin,
            // A console seat below admin (support engineer); `PlatformAdminGuard`
            // decides what it opens.
            platformRole: user.platform_role,
            // An admin-set password the holder has not replaced yet. `JwtAuthGuard`
            // reduces such a session to the handful of endpoints that let them
            // replace it; read here because the row is already loaded.
            mustChangePassword: user.must_change_password,
            scope,
            // Storefront tokens are bound to the tenant they were issued for, so
            // a session at one shop cannot read a profile at another.
            storefrontTenantId: scope === AUTH_SCOPE_STOREFRONT ? (payload.tid ?? null) : null,
        };
    }
}
