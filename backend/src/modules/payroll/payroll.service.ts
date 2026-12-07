import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../common/prisma/prisma.service';

type PayComponent = { label: string; amount: number };
type TaxRules = {
  nssf: { tier1Rate: number; tier2Rate: number; tier1EmployerRate: number; tier2EmployerRate: number; tier1Limit: number; tier2Limit: number };
  shaRate: number;
  housingEmployeeRate: number;
  housingEmployerRate: number;
  personalRelief: number;
  allowableDeductions: number;
  payeBands: { upTo: number | null; rate: number }[];
};

const employeeFields = [
  'employeeNumber', 'firstName', 'lastName', 'email', 'phone', 'address', 'employmentType',
  'kraPin', 'nssfNumber', 'shaNumber', 'paymentMethod', 'bankName', 'bankAccount',
  'mpesaNumber', 'basicPay', 'active',
] as const;

function components(value: unknown): PayComponent[] {
  if (!Array.isArray(value)) throw new BadRequestException('Pay components must be a list.');
  return value.map((item) => {
    if (!item || typeof item !== 'object') throw new BadRequestException('Invalid pay component.');
    const component = item as Record<string, unknown>;
    const label = typeof component.label === 'string' ? component.label.trim() : '';
    const amount = Number(component.amount);
    if (!label || !Number.isFinite(amount) || amount < 0) {
      throw new BadRequestException('Each pay component needs a name and a non-negative amount.');
    }
    return { label, amount: money(amount) };
  });
}

function money(value: number) {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

function amount(value: unknown, label: string, minimum = 0) {
  const parsed = Number(value);
  if (!Number.isFinite(parsed) || parsed < minimum) {
    throw new BadRequestException(`${label} must be a valid amount.`);
  }
  return parsed;
}

function validateRules(value: unknown): TaxRules {
  if (!value || typeof value !== 'object') throw new BadRequestException('Statutory rules are required.');
  const rules = value as Record<string, unknown>;
  const nssf = rules.nssf as Record<string, unknown> | undefined;
  const bands = rules.payeBands;
  if (!nssf || !Array.isArray(bands) || bands.length === 0) {
    throw new BadRequestException('Configure NSSF values and at least one PAYE tax band.');
  }
  const rate = (n: unknown, name: string) => {
    const parsed = amount(n, name);
    if (parsed > 100) throw new BadRequestException(`${name} cannot exceed 100%.`);
    return parsed;
  };
  const payeBands = bands.map((item: unknown) => {
    if (!item || typeof item !== 'object') throw new BadRequestException('Each PAYE band must be an object.');
    const band = item as Record<string, unknown>;
    const upTo = band.upTo === null || band.upTo === '' ? null : amount(band.upTo, 'PAYE band limit');
    return { upTo, rate: rate(band.rate, 'PAYE tax rate') };
  });
  if (payeBands.slice(0, -1).some((band: TaxRules['payeBands'][number]) => band.upTo === null)
    || payeBands[payeBands.length - 1].upTo !== null) {
    throw new BadRequestException('PAYE bands must have increasing limits and an unlimited final band.');
  }
  if (payeBands.some((band: TaxRules['payeBands'][number], index: number) =>
    index > 0 && band.upTo !== null && payeBands[index - 1].upTo !== null
      && band.upTo! <= payeBands[index - 1].upTo!)) {
    throw new BadRequestException('PAYE band limits must be strictly increasing.');
  }
  if (Number(nssf.tier2Limit) < Number(nssf.tier1Limit)) {
    throw new BadRequestException('The NSSF Tier II ceiling must be at least the Tier I limit.');
  }
  const configuredRates = [
    nssf.tier1Rate, nssf.tier2Rate, nssf.tier1EmployerRate, nssf.tier2EmployerRate,
    rules.shaRate, rules.housingEmployeeRate, rules.housingEmployerRate,
    ...payeBands.map((band: TaxRules['payeBands'][number]) => band.rate),
  ].map(Number);
  if (Number(nssf.tier1Limit) <= 0 || configuredRates.every((configuredRate) => configuredRate === 0)) {
    throw new BadRequestException('Configure a positive NSSF ceiling and at least one statutory or PAYE rate.');
  }
  return {
    nssf: {
      tier1Rate: rate(nssf.tier1Rate, 'NSSF Tier I rate'),
      tier2Rate: rate(nssf.tier2Rate, 'NSSF Tier II rate'),
      tier1EmployerRate: rate(nssf.tier1EmployerRate, 'Employer NSSF Tier I rate'),
      tier2EmployerRate: rate(nssf.tier2EmployerRate, 'Employer NSSF Tier II rate'),
      tier1Limit: amount(nssf.tier1Limit, 'NSSF Tier I limit'),
      tier2Limit: amount(nssf.tier2Limit, 'NSSF Tier II limit'),
    },
    shaRate: rate(rules.shaRate, 'SHA rate'),
    housingEmployeeRate: rate(rules.housingEmployeeRate, 'Employee housing levy rate'),
    housingEmployerRate: rate(rules.housingEmployerRate, 'Employer housing levy rate'),
    personalRelief: amount(rules.personalRelief, 'Personal relief'),
    allowableDeductions: amount(rules.allowableDeductions, 'Allowable deductions'),
    payeBands,
  };
}

function progressiveTax(taxablePay: number, bands: TaxRules['payeBands']) {
  let tax = 0;
  let lower = 0;
  for (const band of bands) {
    const upper = band.upTo ?? Number.POSITIVE_INFINITY;
    const taxableInBand = Math.max(0, Math.min(taxablePay, upper) - lower);
    tax += taxableInBand * band.rate / 100;
    if (taxablePay <= upper) break;
    lower = upper;
  }
  return tax;
}

@Injectable()
export class PayrollService {
  constructor(private readonly prisma: PrismaService) {}

  employees() {
    return this.prisma.employee.findMany({ orderBy: [{ active: 'desc' }, { lastName: 'asc' }, { firstName: 'asc' }] });
  }

  async createEmployee(body: Record<string, unknown>) {
    const data = this.employeeData(body, true);
    return this.prisma.employee.create({ data: data as Prisma.EmployeeUncheckedCreateInput });
  }

  async updateEmployee(id: string, body: Record<string, unknown>) {
    await this.employee(id);
    const data = this.employeeData(body, false);
    return this.prisma.employee.update({ where: { id }, data });
  }

  async rules() {
    const records = await this.prisma.payrollTaxConfig.findMany({ orderBy: { effectiveFrom: 'desc' } });
    return records.map((record) => ({ ...record, rules: JSON.parse(record.rulesJson) as TaxRules }));
  }

  async saveRules(body: { effectiveFrom: string; rules: unknown }) {
    const effectiveFrom = new Date(body.effectiveFrom);
    if (!body.effectiveFrom || Number.isNaN(effectiveFrom.getTime())) {
      throw new BadRequestException('A valid effective date is required.');
    }
    const rules = validateRules(body.rules);
    const date = new Date(Date.UTC(effectiveFrom.getUTCFullYear(), effectiveFrom.getUTCMonth(), 1));
    const record = await this.prisma.payrollTaxConfig.upsert({
      where: { effectiveFrom: date },
      create: { effectiveFrom: date, rulesJson: JSON.stringify(rules) },
      update: { rulesJson: JSON.stringify(rules) },
    });
    return { ...record, rules };
  }

  runs() {
    return this.prisma.payrollRun.findMany({
      include: { _count: { select: { lines: true } } },
      orderBy: { period: 'desc' },
    });
  }

  async createRun(body: { period: string; workingDays: number; cutOffDate?: string }) {
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(body.period)) {
      throw new BadRequestException('Pay period must use YYYY-MM format.');
    }
    const workingDays = Number(body.workingDays);
    if (!Number.isInteger(workingDays) || workingDays < 1 || workingDays > 31) {
      throw new BadRequestException('Working days must be between 1 and 31.');
    }
    if (await this.prisma.payrollRun.findUnique({ where: { period: body.period } })) {
      throw new BadRequestException('A payroll run already exists for this period.');
    }
    const cutOffDate = body.cutOffDate ? new Date(body.cutOffDate) : null;
    if (cutOffDate && Number.isNaN(cutOffDate.getTime())) {
      throw new BadRequestException('Cut-off date must be valid.');
    }
    const effectiveFrom = new Date(`${body.period}-01T00:00:00.000Z`);
    const config = await this.prisma.payrollTaxConfig.findFirst({
      where: { effectiveFrom: { lte: effectiveFrom } },
      orderBy: { effectiveFrom: 'desc' },
    });
    if (!config) throw new BadRequestException('Configure statutory and PAYE rules effective for this period before running payroll.');
    const rules = validateRules(JSON.parse(config.rulesJson));
    const staff = await this.prisma.employee.findMany({ where: { active: true } });
    if (!staff.length) throw new BadRequestException('Add at least one active employee before running payroll.');
    const calculated = staff.map((employee) => this.calculate({
      employeeId: employee.id,
      employeeName: `${employee.firstName} ${employee.lastName}`,
      employeeNumber: employee.employeeNumber,
      basicPay: employee.basicPay,
      allowancesJson: employee.allowancesJson,
      otherDeductionsJson: employee.deductionsJson,
      overtimeBonus: 0,
      unpaidLeaveDays: 0,
    }, rules, workingDays));
    const summary = this.summarize(calculated);
    return this.prisma.payrollRun.create({
      data: {
        period: body.period,
        workingDays,
        cutOffDate,
        ...summary,
        lines: { create: calculated },
      },
      include: { lines: { include: { employee: true } } },
    });
  }

  async run(id: string) {
    const result = await this.prisma.payrollRun.findUnique({
      where: { id },
      include: { lines: { include: { employee: true } }, journalEntry: true },
    });
    if (!result) throw new NotFoundException('Payroll run not found.');
    return result;
  }

  async updateLine(
    runId: string,
    lineId: string,
    body: { overtimeBonus?: number; unpaidLeaveDays?: number; allowances?: unknown; deductions?: unknown },
    actorId: string,
  ) {
    const run = await this.run(runId);
    if (run.status !== 'DRAFT') throw new BadRequestException('Only draft payroll runs can be edited.');
    const line = run.lines.find((item) => item.id === lineId);
    if (!line) throw new NotFoundException('Payroll line not found.');
    const config = await this.prisma.payrollTaxConfig.findFirst({
      where: { effectiveFrom: { lte: new Date(`${run.period}-01T00:00:00.000Z`) } },
      orderBy: { effectiveFrom: 'desc' },
    });
    if (!config) throw new BadRequestException('The effective statutory rules for this period are missing.');
    const rules = validateRules(JSON.parse(config.rulesJson));
    const changes: Record<string, unknown> = {};
    if (body.overtimeBonus !== undefined) changes.overtimeBonus = amount(body.overtimeBonus, 'Overtime / bonus');
    if (body.unpaidLeaveDays !== undefined) {
      changes.unpaidLeaveDays = amount(body.unpaidLeaveDays, 'Unpaid leave days');
      if (Number(changes.unpaidLeaveDays) > run.workingDays) throw new BadRequestException('Unpaid leave days cannot exceed working days.');
    }
    if (body.allowances !== undefined) changes.allowancesJson = JSON.stringify(components(body.allowances));
    if (body.deductions !== undefined) changes.otherDeductionsJson = JSON.stringify(components(body.deductions));
    const calculated = this.calculate({ ...line, ...changes }, rules, run.workingDays);
    return this.prisma.$transaction(async (transaction) => {
      const updatedLine = await transaction.payrollLine.update({ where: { id: lineId }, data: calculated });
      await transaction.payrollAdjustmentLog.create({
        data: { payrollRunId: runId, lineId, changesJson: JSON.stringify(changes), actorId },
      });
      const lines = await transaction.payrollLine.findMany({ where: { payrollRunId: runId } });
      const summary = this.summarize(lines);
      await transaction.payrollRun.update({ where: { id: runId }, data: summary });
      return updatedLine;
    });
  }

  async transition(id: string, from: string, to: string) {
    const run = await this.run(id);
    if (run.status !== from) throw new BadRequestException(`Payroll run must be ${from} before it can become ${to}.`);
    if (to !== 'APPROVED') {
      return this.prisma.payrollRun.update({ where: { id }, data: { status: to } });
    }
    const lines = run.lines;
    const sum = (pick: (line: (typeof lines)[number]) => number) => money(lines.reduce((total, line) => total + pick(line), 0));
    const wagesExpense = run.grossTotal;
    const employerContributions = sum((line) => line.employerNssf + line.employerHousingLevy);
    const netPayable = run.netTotal;
    const payePayable = sum((line) => line.paye);
    const nssfPayable = sum((line) => line.nssf + line.employerNssf);
    const shaPayable = sum((line) => line.sha);
    const housingLevyPayable = sum((line) => line.housingLevy + line.employerHousingLevy);
    const otherDeductionsPayable = sum((line) => line.otherDeductions);
    const debitTotal = money(wagesExpense + employerContributions);
    const creditTotal = money(netPayable + payePayable + nssfPayable + shaPayable + housingLevyPayable + otherDeductionsPayable);
    if (Math.abs(debitTotal - creditTotal) > 0.01) {
      throw new BadRequestException('The payroll journal does not balance; review payroll calculations before approval.');
    }
    return this.prisma.$transaction(async (transaction) => {
      await transaction.payrollJournalEntry.create({
        data: {
          payrollRunId: id,
          period: run.period,
          wagesExpense,
          employerContributions,
          netPayable,
          payePayable,
          nssfPayable,
          shaPayable,
          housingLevyPayable,
          otherDeductionsPayable,
          debitTotal,
          creditTotal,
        },
      });
      return transaction.payrollRun.update({ where: { id }, data: { status: to } });
    });
  }

  private async employee(id: string) {
    const employee = await this.prisma.employee.findUnique({ where: { id } });
    if (!employee) throw new NotFoundException('Employee not found.');
    return employee;
  }

  private employeeData(body: Record<string, unknown>, creating: boolean) {
    const data: Record<string, unknown> = {};
    for (const field of employeeFields) {
      if (body[field] === undefined) continue;
      if (field === 'active') {
        if (typeof body[field] !== 'boolean') throw new BadRequestException('Employee status must be active or inactive.');
      } else if (field !== 'basicPay' && typeof body[field] !== 'string') {
        throw new BadRequestException(`${field} must be text.`);
      }
      data[field] = body[field];
    }
    if (body.allowances !== undefined) data.allowancesJson = JSON.stringify(components(body.allowances));
    if (body.deductions !== undefined) data.deductionsJson = JSON.stringify(components(body.deductions));
    for (const dateField of ['hireDate', 'dateOfBirth']) {
      if (body[dateField] !== undefined) {
        const date = body[dateField] ? new Date(String(body[dateField])) : null;
        if (date && Number.isNaN(date.getTime())) throw new BadRequestException(`${dateField} must be valid.`);
        data[dateField] = date;
      }
    }
    if (creating) {
      const required = ['employeeNumber', 'firstName', 'lastName', 'employmentType', 'paymentMethod'];
      if (required.some((field) => typeof body[field] !== 'string' || !(body[field] as string).trim())) {
        throw new BadRequestException('Employee number, name, employment type, and payment method are required.');
      }
      if (body.basicPay === undefined) data.basicPay = 0;
      if (body.allowances === undefined) data.allowancesJson = '[]';
      if (body.deductions === undefined) data.deductionsJson = '[]';
    }
    if (body.basicPay !== undefined) data.basicPay = amount(body.basicPay, 'Basic pay');
    if (body.employmentType !== undefined && !['PERMANENT', 'CONTRACT', 'CASUAL'].includes(String(body.employmentType))) {
      throw new BadRequestException('Employment type must be permanent, contract, or casual.');
    }
    if (body.paymentMethod !== undefined && !['BANK_TRANSFER', 'MPESA'].includes(String(body.paymentMethod))) {
      throw new BadRequestException('Payment method must be bank transfer or M-Pesa.');
    }
    return data;
  }

  private calculate(
    line: Record<string, any>,
    rules: TaxRules,
    workingDays: number,
  ) {
    const allowances = components(JSON.parse(line.allowancesJson));
    const deductions = components(JSON.parse(line.otherDeductionsJson));
    const leaveDeduction = workingDays > 0 ? Number(line.basicPay) / workingDays * Number(line.unpaidLeaveDays) : 0;
    const grossPay = money(Math.max(0, Number(line.basicPay) + allowances.reduce((sum, item) => sum + item.amount, 0)
      + Number(line.overtimeBonus) - leaveDeduction));
    const tierOne = Math.min(grossPay, rules.nssf.tier1Limit) * rules.nssf.tier1Rate / 100;
    const tierTwo = Math.max(0, Math.min(grossPay, rules.nssf.tier2Limit) - rules.nssf.tier1Limit)
      * rules.nssf.tier2Rate / 100;
    const nssf = money(tierOne + tierTwo);
    const sha = money(grossPay * rules.shaRate / 100);
    const housingLevy = money(grossPay * rules.housingEmployeeRate / 100);
    const employerNssf = money(
      Math.min(grossPay, rules.nssf.tier1Limit) * rules.nssf.tier1EmployerRate / 100
      + Math.max(0, Math.min(grossPay, rules.nssf.tier2Limit) - rules.nssf.tier1Limit)
        * rules.nssf.tier2EmployerRate / 100,
    );
    const employerHousingLevy = money(grossPay * rules.housingEmployerRate / 100);
    const taxablePay = Math.max(0, grossPay - nssf - rules.allowableDeductions);
    const paye = money(Math.max(0, progressiveTax(taxablePay, rules.payeBands) - rules.personalRelief));
    const otherDeductions = money(deductions.reduce((sum, item) => sum + item.amount, 0));
    const totalDeductions = nssf + sha + housingLevy + paye + otherDeductions;
    if (totalDeductions > grossPay + 0.01) {
      throw new BadRequestException(`Total deductions exceed gross pay for ${line.employeeName}.`);
    }
    const netPay = money(grossPay - totalDeductions);
    return {
      employeeId: line.employeeId,
      employeeName: line.employeeName,
      employeeNumber: line.employeeNumber,
      basicPay: Number(line.basicPay),
      allowancesJson: JSON.stringify(allowances),
      overtimeBonus: Number(line.overtimeBonus),
      unpaidLeaveDays: Number(line.unpaidLeaveDays),
      grossPay,
      taxablePay: money(taxablePay),
      nssf,
      sha,
      housingLevy,
      paye,
      otherDeductionsJson: JSON.stringify(deductions),
      otherDeductions,
      netPay,
      employerNssf,
      employerHousingLevy,
    };
  }

  private summarize(lines: Array<Record<string, any>>) {
    const sum = (pick: (line: Record<string, any>) => number) => money(lines.reduce((total, line) => total + pick(line), 0));
    const grossTotal = sum((line) => line.grossPay);
    const statutoryDeductions = sum((line) => line.nssf + line.sha + line.housingLevy + line.paye);
    const otherDeductions = sum((line) => line.otherDeductions);
    return {
      employeeCount: lines.length,
      grossTotal,
      deductionsTotal: money(statutoryDeductions + otherDeductions),
      netTotal: sum((line) => line.netPay),
      statutoryTotal: money(statutoryDeductions + sum((line) => line.employerNssf + line.employerHousingLevy)),
    };
  }
}
