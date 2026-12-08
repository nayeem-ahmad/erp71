import { Injectable, UnauthorizedException } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { isShopperScope } from './token-scope';

/**
 * Bearer auth for the ERP71 Shop customer app.
 *
 * The mirror of `JwtAuthGuard`: only tokens minted by shopper login pass, so
 * an owner's app session or a per-shop storefront session cannot be used as a
 * shopper identity.
 */
@Injectable()
export class ShopperGuard extends AuthGuard('jwt') {
    handleRequest<TUser = any>(err: any, user: any, info: any, context: any, status?: any): TUser {
        const resolved = super.handleRequest<TUser>(err, user, info, context, status);

        if (!isShopperScope((resolved as any)?.scope)) {
            throw new UnauthorizedException('Sign in to continue');
        }

        return resolved;
    }
}
