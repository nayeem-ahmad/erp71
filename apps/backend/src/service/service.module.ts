import { Module, forwardRef } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { ServiceHubController } from './service-hub.controller';
import { ServiceHubService } from './service-hub.service';

@Module({
    imports: [forwardRef(() => AuthModule)],
    controllers: [ServiceHubController],
    providers: [ServiceHubService],
    exports: [ServiceHubService],
})
export class ServiceModule {}
