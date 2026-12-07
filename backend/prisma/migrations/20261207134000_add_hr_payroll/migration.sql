CREATE TABLE "Employee" (
    "id" TEXT NOT NULL,
    "employeeNumber" TEXT NOT NULL,
    "firstName" TEXT NOT NULL,
    "lastName" TEXT NOT NULL,
    "email" TEXT,
    "phone" TEXT,
    "address" TEXT,
    "dateOfBirth" TIMESTAMP(3),
    "employmentType" TEXT NOT NULL,
    "kraPin" TEXT,
    "nssfNumber" TEXT,
    "shaNumber" TEXT,
    "paymentMethod" TEXT NOT NULL,
    "bankName" TEXT,
    "bankAccount" TEXT,
    "mpesaNumber" TEXT,
    "basicPay" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "allowancesJson" TEXT NOT NULL DEFAULT '[]',
    "deductionsJson" TEXT NOT NULL DEFAULT '[]',
    "active" BOOLEAN NOT NULL DEFAULT true,
    "hireDate" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "Employee_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "PayrollTaxConfig" (
    "id" TEXT NOT NULL,
    "effectiveFrom" TIMESTAMP(3) NOT NULL,
    "rulesJson" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "PayrollTaxConfig_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "PayrollRun" (
    "id" TEXT NOT NULL,
    "period" TEXT NOT NULL,
    "workingDays" INTEGER NOT NULL,
    "cutOffDate" TIMESTAMP(3),
    "status" TEXT NOT NULL DEFAULT 'DRAFT',
    "employeeCount" INTEGER NOT NULL DEFAULT 0,
    "grossTotal" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "deductionsTotal" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "netTotal" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "statutoryTotal" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "PayrollRun_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "PayrollLine" (
    "id" TEXT NOT NULL,
    "payrollRunId" TEXT NOT NULL,
    "employeeId" TEXT NOT NULL,
    "employeeName" TEXT NOT NULL,
    "employeeNumber" TEXT NOT NULL,
    "basicPay" DOUBLE PRECISION NOT NULL,
    "allowancesJson" TEXT NOT NULL DEFAULT '[]',
    "overtimeBonus" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "unpaidLeaveDays" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "grossPay" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "taxablePay" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "nssf" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "sha" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "housingLevy" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "paye" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "otherDeductionsJson" TEXT NOT NULL DEFAULT '[]',
    "otherDeductions" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "netPay" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "employerNssf" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "employerHousingLevy" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "PayrollLine_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "PayrollAdjustmentLog" (
    "id" TEXT NOT NULL,
    "payrollRunId" TEXT NOT NULL,
    "lineId" TEXT NOT NULL,
    "changesJson" TEXT NOT NULL,
    "actorId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "PayrollAdjustmentLog_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "PayrollJournalEntry" (
    "id" TEXT NOT NULL,
    "payrollRunId" TEXT NOT NULL,
    "period" TEXT NOT NULL,
    "wagesExpense" DOUBLE PRECISION NOT NULL,
    "employerContributions" DOUBLE PRECISION NOT NULL,
    "netPayable" DOUBLE PRECISION NOT NULL,
    "payePayable" DOUBLE PRECISION NOT NULL,
    "nssfPayable" DOUBLE PRECISION NOT NULL,
    "shaPayable" DOUBLE PRECISION NOT NULL,
    "housingLevyPayable" DOUBLE PRECISION NOT NULL,
    "otherDeductionsPayable" DOUBLE PRECISION NOT NULL,
    "debitTotal" DOUBLE PRECISION NOT NULL,
    "creditTotal" DOUBLE PRECISION NOT NULL,
    "postedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "PayrollJournalEntry_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "Employee_employeeNumber_key" ON "Employee"("employeeNumber");
CREATE INDEX "Employee_active_idx" ON "Employee"("active");
CREATE INDEX "Employee_lastName_firstName_idx" ON "Employee"("lastName", "firstName");
CREATE UNIQUE INDEX "PayrollTaxConfig_effectiveFrom_key" ON "PayrollTaxConfig"("effectiveFrom");
CREATE UNIQUE INDEX "PayrollRun_period_key" ON "PayrollRun"("period");
CREATE UNIQUE INDEX "PayrollLine_payrollRunId_employeeId_key" ON "PayrollLine"("payrollRunId", "employeeId");
CREATE INDEX "PayrollAdjustmentLog_payrollRunId_createdAt_idx" ON "PayrollAdjustmentLog"("payrollRunId", "createdAt");
CREATE INDEX "PayrollAdjustmentLog_lineId_idx" ON "PayrollAdjustmentLog"("lineId");
CREATE UNIQUE INDEX "PayrollJournalEntry_payrollRunId_key" ON "PayrollJournalEntry"("payrollRunId");

ALTER TABLE "PayrollLine" ADD CONSTRAINT "PayrollLine_payrollRunId_fkey"
FOREIGN KEY ("payrollRunId") REFERENCES "PayrollRun"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "PayrollLine" ADD CONSTRAINT "PayrollLine_employeeId_fkey"
FOREIGN KEY ("employeeId") REFERENCES "Employee"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "PayrollJournalEntry" ADD CONSTRAINT "PayrollJournalEntry_payrollRunId_fkey"
FOREIGN KEY ("payrollRunId") REFERENCES "PayrollRun"("id") ON DELETE CASCADE ON UPDATE CASCADE;
