import { Injectable } from '@nestjs/common';
import { DatabaseService } from '../database/database.service';
import { TenantContext } from '../database/tenant.decorator';
import { zonedTodayWindow } from '../common/tenant-time.util';
import { loadAssignmentScope } from './education-access';
import { dateOnly, OPEN_CHARGE_STATUSES } from './education.util';

@Injectable()
export class EducationHubService {
    constructor(private readonly db: DatabaseService) {}

    async summary(ctx: TenantContext, storeId?: string) {
        const scope = await loadAssignmentScope(this.db, ctx);
        const current = await this.db.academicYear.findFirst({
            where: { tenant_id: ctx.tenantId, is_current: true },
        });
        const sectionFilter = scope.scoped
            ? { section_id: { in: scope.sectionIds.length ? scope.sectionIds : ['__none__'] } }
            : storeId
                ? { section: { store_id: storeId, tenant_id: ctx.tenantId } }
                : {};

        const today = zonedTodayWindow(ctx.timezone);
        const todayDate = dateOnly(today.gte.toISOString().slice(0, 10));

        const [enrolled, duesOutstanding, absencesToday, openExamTerm] = await Promise.all([
            this.db.educationEnrollment.count({
                where: {
                    tenant_id: ctx.tenantId,
                    status: 'ENROLLED',
                    ...(current ? { academic_year_id: current.id } : {}),
                    ...sectionFilter,
                },
            }),
            scope.scoped
                ? Promise.resolve(0)
                : this.db.educationFeeCharge.count({
                    where: {
                        tenant_id: ctx.tenantId,
                        status: { in: [...OPEN_CHARGE_STATUSES] },
                        ...(storeId ? { store_id: storeId } : {}),
                    },
                }),
            this.db.educationAttendance.count({
                where: {
                    tenant_id: ctx.tenantId,
                    date: todayDate,
                    status: 'ABSENT',
                    enrollment: {
                        tenant_id: ctx.tenantId,
                        status: 'ENROLLED',
                        ...sectionFilter,
                    },
                },
            }),
            this.db.educationExamTerm.findFirst({
                where: {
                    tenant_id: ctx.tenantId,
                    status: 'OPEN',
                    ...(current ? { academic_year_id: current.id } : {}),
                },
                select: { id: true, name: true },
                orderBy: { starts_on: 'asc' },
            }),
        ]);

        return {
            studentsThisYear: enrolled,
            feesDue: duesOutstanding,
            absencesToday,
            openExamTerm,
            currentYear: current ? { id: current.id, name: current.name } : null,
        };
    }
}
