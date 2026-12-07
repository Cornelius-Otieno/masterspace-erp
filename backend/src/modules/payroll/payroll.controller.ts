import { Body, Controller, Get, Param, Patch, Post, UseGuards } from '@nestjs/common';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { Role } from '../../common/enums';
import { PayrollService } from './payroll.service';

@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(Role.ADMIN, Role.FINANCE, Role.HR)
@Controller()
export class PayrollController {
  constructor(private readonly service: PayrollService) {}

  @Get('employees')
  employees() {
    return this.service.employees();
  }

  @Post('employees')
  createEmployee(@Body() body: Record<string, unknown>) {
    return this.service.createEmployee(body);
  }

  @Patch('employees/:id')
  updateEmployee(@Param('id') id: string, @Body() body: Record<string, unknown>) {
    return this.service.updateEmployee(id, body);
  }

  @Get('payroll/rules')
  rules() {
    return this.service.rules();
  }

  @Post('payroll/rules')
  saveRules(@Body() body: { effectiveFrom: string; rules: unknown }) {
    return this.service.saveRules(body);
  }

  @Get('payroll/runs')
  runs() {
    return this.service.runs();
  }

  @Post('payroll/runs')
  createRun(@Body() body: { period: string; workingDays: number; cutOffDate?: string }) {
    return this.service.createRun(body);
  }

  @Get('payroll/runs/:id')
  run(@Param('id') id: string) {
    return this.service.run(id);
  }

  @Patch('payroll/runs/:id/lines/:lineId')
  updateLine(
    @Param('id') id: string,
    @Param('lineId') lineId: string,
    @Body() body: { overtimeBonus?: number; unpaidLeaveDays?: number; allowances?: unknown; deductions?: unknown },
    @CurrentUser('sub') actorId: string,
  ) {
    return this.service.updateLine(id, lineId, body, actorId);
  }

  @Post('payroll/runs/:id/submit')
  submit(@Param('id') id: string) {
    return this.service.transition(id, 'DRAFT', 'PENDING_APPROVAL');
  }

  @Post('payroll/runs/:id/approve')
  approve(@Param('id') id: string) {
    return this.service.transition(id, 'PENDING_APPROVAL', 'APPROVED');
  }

  @Post('payroll/runs/:id/lock')
  lock(@Param('id') id: string) {
    return this.service.transition(id, 'APPROVED', 'LOCKED');
  }

  @Post('payroll/runs/:id/paid')
  paid(@Param('id') id: string) {
    return this.service.transition(id, 'LOCKED', 'PAID');
  }
}
