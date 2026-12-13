import { Module, forwardRef } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { ServiceHubController } from './service-hub.controller';
import { ServiceHubService } from './service-hub.service';
import { ComplaintsController } from './complaints.controller';
import { ComplaintsService } from './complaints.service';
import { WorkOrdersController } from './work-orders.controller';
import { WorkOrdersService } from './work-orders.service';
import { ObjectsController } from './objects.controller';
import { ObjectsService } from './objects.service';

@Module({
    imports: [forwardRef(() => AuthModule)],
    controllers: [
        ServiceHubController,
        ComplaintsController,
        WorkOrdersController,
        ObjectsController,
    ],
    providers: [ServiceHubService, ComplaintsService, WorkOrdersService, ObjectsService],
    exports: [ServiceHubService, ComplaintsService, WorkOrdersService, ObjectsService],
})
export class ServiceModule {}
