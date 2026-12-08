import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { StorefrontModule } from '../storefront/storefront.module';
import { ShopperController } from './shopper.controller';

@Module({
    imports: [StorefrontModule, AuthModule],
    controllers: [ShopperController],
})
export class ShopperModule {}
