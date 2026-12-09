import { Body, Controller, Get, Param, Post, Query, Req, UseGuards } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { ShopperGuard } from '../auth/shopper.guard';
import {
    CustomerGoogleSignInDto,
    CustomerMobileSignInDto,
    CustomerTwoFactorLoginDto,
} from '../storefront/storefront.dto';
import { StorefrontService } from '../storefront/storefront.service';

@Controller('shopper')
export class ShopperController {
    constructor(private readonly storefrontService: StorefrontService) {}

    /**
     * Public: sign in — or sign up — with Google, without a shop.
     *
     * Creates the User when the Google account is new. Does not create a
     * Customer or TenantUser; entering a shop later claims that record.
     * Answers `requires_2fa` like the website path when the account carries
     * a second factor.
     */
    @Throttle({ default: { ttl: 60_000, limit: 10 } })
    @Post('auth/google')
    shopperGoogleSignIn(@Body() dto: CustomerGoogleSignInDto) {
        return this.storefrontService.shopperGoogleSignIn(dto);
    }

    /**
     * Public: sign in — or sign up — with a mobile number, once the client has
     * verified it by SMS through Firebase.
     *
     * Answers `{ requires_signup, mobile }` when the number belongs to nobody
     * yet: an account needs an email address, which the caller then collects
     * and posts back with the same token.
     */
    @Throttle({ default: { ttl: 60_000, limit: 10 } })
    @Post('auth/mobile')
    shopperMobileSignIn(@Body() dto: CustomerMobileSignInDto) {
        return this.storefrontService.shopperMobileSignIn(dto);
    }

    /** Public: second leg of a 2FA shopper sign-in */
    @Throttle({ default: { ttl: 60_000, limit: 20 } })
    @Post('auth/2fa/verify')
    completeShopperTwoFactorLogin(@Body() dto: CustomerTwoFactorLoginDto) {
        return this.storefrontService.completeShopperTwoFactorLogin(dto.userId, dto.code);
    }

    /** Protected: revoke this shopper's shop-app and website storefront sessions */
    @Post('auth/logout')
    @UseGuards(ShopperGuard)
    shopperLogout(@Req() req: any) {
        return this.storefrontService.customerLogout(req.user.userId);
    }

    /** Protected: the signed-in shopper's identity, before they enter a shop */
    @Get('me')
    @UseGuards(ShopperGuard)
    getShopperMe(@Req() req: any) {
        return this.storefrontService.getShopperMe(req.user.userId);
    }

    /** Protected: enabled storefronts this shopper already has a Customer row at */
    @Get('me/shops')
    @UseGuards(ShopperGuard)
    listMyShops(@Req() req: any) {
        return this.storefrontService.listMyShops(req.user.userId);
    }

    /** Protected: opt-in Discover directory. Optional `q` filters name or shop code. */
    @Get('directory')
    @UseGuards(ShopperGuard)
    listDirectory(@Query('q') q?: string) {
        return this.storefrontService.listDirectory(q);
    }

    /**
     * Protected: enter an enabled storefront (listed or not) and mint a
     * storefront token bound to that shop.
     */
    @Post('shops/:slug/enter')
    @UseGuards(ShopperGuard)
    enterShop(@Param('slug') slug: string, @Req() req: any) {
        return this.storefrontService.enterShop(slug, req.user.userId);
    }
}
