import { Module, forwardRef } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { AssetsModule } from '../assets/assets.module';
import { ServiceHubController } from './service-hub.controller';
import { ServiceHubService } from './service-hub.service';
import { ComplaintsController } from './complaints.controller';
import { ComplaintsService } from './complaints.service';
import { WorkOrdersController } from './work-orders.controller';
import { WorkOrdersService } from './work-orders.service';
import { ObjectsController } from './objects.controller';
import { ObjectsService } from './objects.service';
import { PhotosController } from './photos.controller';
import { PhotosService } from './photos.service';
import { SparesController } from './spares.controller';
import { SparesService } from './spares.service';
import { BillsController } from './bills.controller';
import { BillsService } from './bills.service';
import { SetupController } from './setup.controller';
import { SetupService } from './setup.service';

@Module({
    imports: [forwardRef(() => AuthModule), AssetsModule],
    controllers: [
        ServiceHubController,
        ComplaintsController,
        WorkOrdersController,
        ObjectsController,
        PhotosController,
        SparesController,
        BillsController,
        SetupController,
    ],
    providers: [ServiceHubService, ComplaintsService, WorkOrdersService, ObjectsService, PhotosService, SparesService, BillsService, SetupService],
    exports: [ServiceHubService, ComplaintsService, WorkOrdersService, ObjectsService, PhotosService, SparesService, BillsService, SetupService],
})
export class ServiceModule {}
