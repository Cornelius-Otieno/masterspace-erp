import { useEffect, useMemo, useRef, useState } from 'react';
import { Download, FileSpreadsheet, Plus, Printer, Settings2, Wallet } from 'lucide-react';
import { Card, Field, GhostButton, PrimaryButton, Select, TextInput } from '@/components/ui/Form';
import { PageHeader } from '@/components/ui/PageHeader';
import { api } from '@/lib/api';

type PayComponent = { label: string; amount: number };
type PayrollLine = {
  id: string;
  employeeId: string;
  employeeName: string;
  employeeNumber: string;
  basicPay: number;
  allowancesJson: string;
  overtimeBonus: number;
  unpaidLeaveDays: number;
  grossPay: number;
  taxablePay: number;
  nssf: number;
  sha: number;
  housingLevy: number;
  paye: number;
  otherDeductionsJson: string;
  otherDeductions: number;
  netPay: number;
  employerNssf: number;
  employerHousingLevy: number;
  employee: {
    email?: string;
    kraPin?: string;
    nssfNumber?: string;
    shaNumber?: string;
    paymentMethod: string;
    bankName?: string;
    bankAccount?: string;
    mpesaNumber?: string;
  };
};
type PayrollRun = {
  id: string;
  period: string;
  workingDays: number;
  cutOffDate?: string;
  status: string;
  employeeCount: number;
  grossTotal: number;
  deductionsTotal: number;
  netTotal: number;
  statutoryTotal: number;
  lines?: PayrollLine[];
  _count?: { lines: number };
  journalEntry?: { debitTotal: number; creditTotal: number; postedAt: string };
};
type TaxRules = {
  nssf: { tier1Rate: number; tier2Rate: number; tier1EmployerRate: number; tier2EmployerRate: number; tier1Limit: number; tier2Limit: number };
  shaRate: number;
  housingEmployeeRate: number;
  housingEmployerRate: number;
  personalRelief: number;
  allowableDeductions: number;
  payeBands: { upTo: number | null; rate: number }[];
};
type Tab = 'dashboard' | 'worksheet' | 'disbursement' | 'reports';
const tabs: { key: Tab; label: string }[] = [
  { key: 'dashboard', label: 'Dashboard & Runs' },
  { key: 'worksheet', label: 'Run Worksheet' },
  { key: 'disbursement', label: 'Payslips & Disbursement' },
  { key: 'reports', label: 'Statutory & Tax Reports' },
];
const emptyRules = (): TaxRules => ({
  nssf: { tier1Rate: 0, tier2Rate: 0, tier1EmployerRate: 0, tier2EmployerRate: 0, tier1Limit: 0, tier2Limit: 0 },
  shaRate: 0, housingEmployeeRate: 0, housingEmployerRate: 0,
  personalRelief: 0, allowableDeductions: 0, payeBands: [{ upTo: null, rate: 0 }],
});
const localPeriod = () => {
  const date = new Date();
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
};
const parseComponents = (value: string): PayComponent[] => JSON.parse(value || '[]') as PayComponent[];
const kes = (value: number) => `KES ${value.toLocaleString('en-KE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const periodLabel = (period: string) => new Date(`${period}-01T00:00:00`).toLocaleDateString('en-KE', { month: 'long', year: 'numeric' });

function downloadCsv(filename: string, rows: (string | number)[][]) {
  const contents = rows.map((row) => row.map((cell) => `"${String(cell).replace(/"/g, '""')}"`).join(',')).join('\r\n');
  const url = URL.createObjectURL(new Blob([contents], { type: 'text/csv;charset=utf-8' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}

export default function PayrollPage() {
  const [runs, setRuns] = useState<PayrollRun[]>([]);
  const [activeRun, setActiveRun] = useState<PayrollRun | null>(null);
  const [tab, setTab] = useState<Tab>('dashboard');
  const [period, setPeriod] = useState(localPeriod);
  const [workingDays, setWorkingDays] = useState(22);
  const [cutOffDate, setCutOffDate] = useState('');
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [selectedLine, setSelectedLine] = useState<PayrollLine | null>(null);
  const [lineDraft, setLineDraft] = useState({ overtimeBonus: 0, unpaidLeaveDays: 0, allowances: [] as PayComponent[], deductions: [] as PayComponent[] });
  const [rules, setRules] = useState<TaxRules>(emptyRules());
  const [effectiveFrom, setEffectiveFrom] = useState(localPeriod);
  const [savingRules, setSavingRules] = useState(false);
  const [pdfRequest, setPdfRequest] = useState<{ lineIds: string[]; id: number } | null>(null);
  const [generatingPdf, setGeneratingPdf] = useState(false);
  const pdfContainerRef = useRef<HTMLDivElement>(null);
  const pdfRequestId = useRef(0);
  const [selectedReportPeriod, setSelectedReportPeriod] = useState('');

  const loadRuns = async () => {
    try {
      const response = await api.get<PayrollRun[]>('/payroll/runs');
      setRuns(response.data);
      setError('');
    } catch {
      setError('Unable to load payroll runs.');
    }
  };
  const loadRules = async () => {
    try {
      const response = await api.get<{ effectiveFrom: string; rules: TaxRules }[]>('/payroll/rules');
      if (response.data.length) {
        setRules(response.data[0].rules);
        setEffectiveFrom(response.data[0].effectiveFrom.slice(0, 7));
      }
    } catch {
      setError('Unable to load statutory tax rules.');
    }
  };
  useEffect(() => { void loadRuns(); void loadRules(); }, []);
  useEffect(() => {
    if (!pdfRequest || !activeRun || !pdfContainerRef.current) return;
    const element = pdfContainerRef.current;
    const generate = async () => {
      setGeneratingPdf(true);
      setError('');
      try {
        const html2pdf = (await import('html2pdf.js')).default;
        await html2pdf().set({
          margin: 10,
          filename: `payslips-${activeRun.period}.pdf`,
          image: { type: 'jpeg', quality: 0.98 },
          html2canvas: { scale: 2, useCORS: true },
          jsPDF: { unit: 'mm', format: 'a4', orientation: 'portrait' },
        }).from(element).save();
      } catch {
        setError('Unable to generate payslip PDF. Please try again.');
      } finally {
        setGeneratingPdf(false);
        setPdfRequest(null);
      }
    };
    void generate();
  }, [pdfRequest, activeRun]);

  const openRun = async (id: string, targetTab: Tab = 'worksheet') => {
    setError('');
    try {
      const response = await api.get<PayrollRun>(`/payroll/runs/${id}`);
      setActiveRun(response.data);
      setTab(targetTab);
    } catch {
      setError('Unable to open the selected payroll run.');
    }
  };

  const createRun = async (event: React.FormEvent) => {
    event.preventDefault();
    setError('');
    setBusy(true);
    try {
      const response = await api.post<PayrollRun>('/payroll/runs', {
        period, workingDays: Number(workingDays), cutOffDate: cutOffDate || undefined,
      });
      setActiveRun(response.data);
      setCreating(false);
      setTab('worksheet');
      await loadRuns();
    } catch (requestError: any) {
      setError(requestError?.response?.data?.message || 'Unable to create payroll run.');
    } finally {
      setBusy(false);
    }
  };

  const reloadActive = async () => {
    if (!activeRun) return;
    const response = await api.get<PayrollRun>(`/payroll/runs/${activeRun.id}`);
    setActiveRun(response.data);
    await loadRuns();
  };

  const saveDraft = async () => {
    setBusy(true);
    setError('');
    try {
      await reloadActive();
      setError('Draft saved.');
    } catch {
      setError('Unable to save draft.');
    } finally {
      setBusy(false);
    }
  };

  const transition = async (action: 'submit' | 'approve' | 'lock' | 'paid') => {
    if (!activeRun) return;
    setBusy(true);
    setError('');
    try {
      await api.post(`/payroll/runs/${activeRun.id}/${action}`);
      await reloadActive();
    } catch (requestError: any) {
      setError(requestError?.response?.data?.message || `Unable to ${action} payroll run.`);
    } finally {
      setBusy(false);
    }
  };

  const openLine = (line: PayrollLine) => {
    setSelectedLine(line);
    setLineDraft({
      overtimeBonus: line.overtimeBonus,
      unpaidLeaveDays: line.unpaidLeaveDays,
      allowances: parseComponents(line.allowancesJson),
      deductions: parseComponents(line.otherDeductionsJson),
    });
  };
  const saveLine = async () => {
    if (!activeRun || !selectedLine) return;
    setBusy(true);
    setError('');
    try {
      await api.patch(`/payroll/runs/${activeRun.id}/lines/${selectedLine.id}`, lineDraft);
      setSelectedLine(null);
      await reloadActive();
    } catch (requestError: any) {
      setError(requestError?.response?.data?.message || 'Unable to update payroll adjustments.');
    } finally {
      setBusy(false);
    }
  };

  const saveRules = async (event: React.FormEvent) => {
    event.preventDefault();
    setSavingRules(true);
    setError('');
    try {
      await api.post('/payroll/rules', { effectiveFrom, rules });
      setError('Statutory rules saved.');
    } catch (requestError: any) {
      setError(requestError?.response?.data?.message || 'Unable to save statutory rules.');
    } finally {
      setSavingRules(false);
    }
  };

  const selectedLines = activeRun?.lines ?? [];
  const currentPeriod = localPeriod();
  const currentRun = runs.find((run) => run.period === currentPeriod);
  const selectedReportRun = runs.find((run) => run.period === (selectedReportPeriod || activeRun?.period || runs[0]?.period));
  const deductionsInSelectedRun = useMemo(() => selectedLines.reduce((sum, line) => sum + line.nssf + line.sha + line.housingLevy + line.paye, 0), [selectedLines]);

  const exportBank = (run: PayrollRun) => {
    const lines = run.lines ?? [];
    downloadCsv(`payroll-bank-${run.period}.csv`, [
      ['Employee Number', 'Employee Name', 'Payment Method', 'Bank Name', 'Account / M-Pesa Number', 'Net Amount (KES)'],
      ...lines.map((line) => [line.employeeNumber, line.employeeName, line.employee.paymentMethod, line.employee.bankName ?? '', line.employee.paymentMethod === 'MPESA' ? line.employee.mpesaNumber ?? '' : line.employee.bankAccount ?? '', line.netPay]),
    ]);
  };
  const exportReport = (run: PayrollRun, report: string) => {
    const lines = run.lines ?? [];
    let headers: (string | number)[];
    let rows: (string | number)[][];
    if (report.startsWith('KRA')) {
      headers = ['Employee Number', 'Employee Name', 'KRA PIN', 'Gross Pay (KES)', 'Taxable Pay (KES)', 'PAYE (KES)'];
      rows = lines.map((line) => [line.employeeNumber, line.employeeName, line.employee.kraPin ?? '', line.grossPay, line.taxablePay, line.paye]);
    } else if (report.startsWith('NSSF')) {
      headers = ['Employee Number', 'Employee Name', 'NSSF Number', 'Pensionable Pay (KES)', 'Employee NSSF (KES)', 'Employer NSSF (KES)'];
      rows = lines.map((line) => [line.employeeNumber, line.employeeName, line.employee.nssfNumber ?? '', line.grossPay, line.nssf, line.employerNssf]);
    } else if (report.startsWith('SHA')) {
      headers = ['Employee Number', 'Employee Name', 'SHA Number', 'Gross Pay (KES)', 'SHA Contribution (KES)'];
      rows = lines.map((line) => [line.employeeNumber, line.employeeName, line.employee.shaNumber ?? '', line.grossPay, line.sha]);
    } else {
      headers = ['Employee Number', 'Employee Name', 'KRA PIN', 'Gross Pay (KES)', 'Employee Levy (KES)', 'Employer Levy (KES)'];
      rows = lines.map((line) => [line.employeeNumber, line.employeeName, line.employee.kraPin ?? '', line.grossPay, line.housingLevy, line.employerHousingLevy]);
    }
    downloadCsv(`${report.toLowerCase().replace(/ /g, '-')}-${run.period}.csv`, [headers, ...rows]);
  };
  const downloadPayslips = (lineIds: string[]) => {
    if (!lineIds.length) {
      setError('There are no payslips to download for this run.');
      return;
    }
    setPdfRequest({ lineIds, id: ++pdfRequestId.current });
  };
  const openEmailDraft = (lines: PayrollLine[]) => {
    const addresses = lines.map((line) => line.employee.email).filter((email): email is string => Boolean(email));
    if (!addresses.length) {
      setError('No employee email addresses are available for this payroll run.');
      return;
    }
    window.location.href = `mailto:?bcc=${encodeURIComponent(addresses.join(','))}&subject=${encodeURIComponent(`Payslips - ${activeRun ? periodLabel(activeRun.period) : ''}`)}&body=${encodeURIComponent('Please find your monthly payslip. This draft does not include attachments; attach payslip PDFs before sending.')}`;
  };

  const updateRule = (key: keyof Omit<TaxRules, 'nssf' | 'payeBands'>, value: number) => setRules((current) => ({ ...current, [key]: value }));
  const updateNssf = (key: keyof TaxRules['nssf'], value: number) => setRules((current) => ({ ...current, nssf: { ...current.nssf, [key]: value } }));
  const updateBand = (index: number, key: 'upTo' | 'rate', value: number | null) => setRules((current) => ({
    ...current,
    payeBands: current.payeBands.map((band, bandIndex) => bandIndex === index ? { ...band, [key]: value } : band),
  }));
  const addBand = () => setRules((current) => {
    const bands = [...current.payeBands];
    if (bands.length) bands[bands.length - 1] = { ...bands[bands.length - 1], upTo: 0 };
    bands.push({ upTo: null, rate: 0 });
    return { ...current, payeBands: bands };
  });
  const removeBand = (index: number) => setRules((current) => {
    const bands = current.payeBands.filter((_, bandIndex) => bandIndex !== index);
    if (bands.length) bands[bands.length - 1] = { ...bands[bands.length - 1], upTo: null };
    return { ...current, payeBands: bands };
  });

  const componentEditor = (title: string, key: 'allowances' | 'deductions') => (
    <div className="mt-4">
      <div className="mb-2 flex items-center justify-between"><p className="text-sm font-semibold text-navy">{title}</p><GhostButton onClick={() => setLineDraft((current) => ({ ...current, [key]: [...current[key], { label: '', amount: 0 }] }))}><Plus size={14} /> Add</GhostButton></div>
      {lineDraft[key].map((component, index) => (
        <div key={`${key}-${index}`} className="mb-2 grid grid-cols-[1fr_110px_auto] gap-2">
          <TextInput value={component.label} placeholder="Description" onChange={(event) => setLineDraft((current) => ({ ...current, [key]: current[key].map((item, i) => i === index ? { ...item, label: event.target.value } : item) }))} />
          <TextInput type="number" min="0" step="0.01" value={component.amount} onChange={(event) => setLineDraft((current) => ({ ...current, [key]: current[key].map((item, i) => i === index ? { ...item, amount: Number(event.target.value) } : item) }))} />
          <GhostButton onClick={() => setLineDraft((current) => ({ ...current, [key]: current[key].filter((_, i) => i !== index) }))}>×</GhostButton>
        </div>
      ))}
      {!lineDraft[key].length && <p className="text-xs text-slate-400">No {title.toLowerCase()}.</p>}
    </div>
  );

  return (
    <div>
      <PageHeader title="Payroll" subtitle="Process payroll, manage payslips, and prepare statutory returns" actions={<PrimaryButton onClick={() => setCreating(true)}><Plus size={16} /> Run New Payroll</PrimaryButton>} />
      {error && <div className={`mb-4 rounded-lg px-4 py-3 text-sm ${error.includes('saved.') ? 'bg-emerald-50 text-emerald-700' : 'bg-red-50 text-red-700'}`}>{error}</div>}
      <div className="mb-5 flex flex-wrap gap-1 border-b border-slate-200">
        {tabs.map((item) => <button key={item.key} onClick={() => setTab(item.key)} className={`border-b-2 px-4 py-3 text-sm font-medium ${tab === item.key ? 'border-primary text-navy' : 'border-transparent text-slate-500 hover:text-navy'}`}>{item.label}</button>)}
      </div>

      {creating && <Card className="mb-5">
        <form onSubmit={createRun}>
          <h2 className="mb-4 font-semibold text-navy">Create payroll run</h2>
          <div className="grid gap-4 sm:grid-cols-3">
            <Field label="Pay period"><TextInput type="month" required value={period} onChange={(event) => setPeriod(event.target.value)} /></Field>
            <Field label="Working days"><TextInput type="number" min="1" max="31" required value={workingDays} onChange={(event) => setWorkingDays(Number(event.target.value))} /></Field>
            <Field label="Cut-off date"><TextInput type="date" value={cutOffDate} onChange={(event) => setCutOffDate(event.target.value)} /></Field>
          </div>
          <p className="mt-3 text-xs text-slate-500">The run uses active employee compensation and statutory rules effective from the selected month.</p>
          <div className="mt-4 flex justify-end gap-2"><GhostButton type="button" onClick={() => setCreating(false)}>Cancel</GhostButton><PrimaryButton disabled={busy}>{busy ? 'Calculating...' : 'Calculate Payroll'}</PrimaryButton></div>
        </form>
      </Card>}

      {tab === 'dashboard' && <>
        <div className="mb-5 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {[
            { label: 'Total Gross Pay', value: currentRun?.grossTotal ?? 0, detail: periodLabel(currentPeriod), icon: Wallet },
            { label: 'Net Pay to Disburse', value: currentRun?.netTotal ?? 0, detail: currentRun?.status ?? 'No current run', icon: Download },
            { label: 'Statutory Liabilities', value: currentRun?.statutoryTotal ?? 0, detail: 'Employee + employer contributions', icon: LandmarkIcon },
          ].map((item) => {
            const Icon = item.icon;
            return <Card key={item.label}><div className="flex items-start justify-between"><div><p className="text-sm text-slate-500">{item.label}</p><p className="mt-2 text-xl font-bold text-navy">{kes(item.value)}</p><p className="mt-1 text-xs text-slate-400">{item.detail}</p></div><span className="rounded-lg bg-teal-light p-2 text-navy"><Icon size={18} /></span></div></Card>;
          })}
          <Card><p className="text-sm text-slate-500">Payroll Status</p><p className="mt-2 text-xl font-bold text-navy">{currentRun?.status ?? 'Not run'}</p><p className="mt-1 text-xs text-slate-400">{currentRun ? `${currentRun.employeeCount} employees · ${periodLabel(currentPeriod)}` : 'Create a run for this period'}</p></Card>
        </div>
        <Card className="overflow-x-auto p-0">
          <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4"><div><h2 className="font-semibold text-navy">Payroll history</h2><p className="mt-1 text-xs text-slate-500">Review previous payroll runs and their approval state.</p></div><GhostButton onClick={() => setCreating(true)}><Plus size={15} /> New run</GhostButton></div>
          <table className="w-full min-w-[780px] text-left text-sm">
            <thead className="border-b border-slate-200 bg-slate-50 text-xs uppercase text-slate-500"><tr><th className="px-4 py-3">Pay period</th><th className="px-4 py-3">Employees</th><th className="px-4 py-3">Gross total</th><th className="px-4 py-3">Deductions</th><th className="px-4 py-3">Net total</th><th className="px-4 py-3">Status</th><th className="px-4 py-3 text-right">Actions</th></tr></thead>
            <tbody>{runs.map((run) => <tr key={run.id} className="border-b border-slate-100 last:border-0"><td className="px-4 py-3 font-medium text-navy">{periodLabel(run.period)}</td><td className="px-4 py-3">{run.employeeCount}</td><td className="px-4 py-3">{kes(run.grossTotal)}</td><td className="px-4 py-3">{kes(run.deductionsTotal)}</td><td className="px-4 py-3 font-medium">{kes(run.netTotal)}</td><td className="px-4 py-3"><StatusBadge status={run.status} /></td><td className="px-4 py-3 text-right"><GhostButton onClick={() => void openRun(run.id)}>View / Report</GhostButton></td></tr>)}
            {!runs.length && <tr><td colSpan={7} className="px-4 py-10 text-center text-slate-500">No payroll runs yet. Configure statutory rules, add employees, then create your first run.</td></tr>}</tbody>
          </table>
        </Card>
      </>}

      {tab === 'worksheet' && <Card className="overflow-hidden p-0">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-5 py-4">
          <div><h2 className="font-semibold text-navy">{activeRun ? periodLabel(activeRun.period) : 'Payroll worksheet'}</h2><p className="mt-1 text-xs text-slate-500">{activeRun ? `${activeRun.employeeCount} employees · ${activeRun.workingDays} working days · Cut-off ${activeRun.cutOffDate?.slice(0, 10) ?? 'not set'}` : 'Choose a payroll run from Dashboard & Runs.'}</p></div>
          <div className="flex items-center gap-2">{activeRun && <StatusBadge status={activeRun.status} />}{activeRun?.status === 'DRAFT' && <><GhostButton disabled={busy} onClick={() => void saveDraft()}>Save Draft</GhostButton><PrimaryButton disabled={busy} onClick={() => void transition('submit')}>Submit for Approval</PrimaryButton></>}{activeRun?.status === 'PENDING_APPROVAL' && <PrimaryButton disabled={busy} onClick={() => void transition('approve')}>Approve Run</PrimaryButton>}{activeRun?.status === 'APPROVED' && <PrimaryButton disabled={busy} onClick={() => void transition('lock')}>Lock Run</PrimaryButton>}{activeRun?.status === 'LOCKED' && <PrimaryButton disabled={busy} onClick={() => void transition('paid')}>Mark Paid</PrimaryButton>}</div>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[1250px] text-left text-xs">
            <thead className="border-b border-slate-200 bg-slate-50 text-[10px] uppercase tracking-wide text-slate-500"><tr>{['Employee', 'Basic Pay', 'Allowances', 'Overtime / Bonus', 'Gross Pay', 'NSSF', 'SHA', 'Housing Levy', 'PAYE', 'Other Deductions', 'Net Pay'].map((column) => <th className="whitespace-nowrap px-3 py-3" key={column}>{column}</th>)}</tr></thead>
            <tbody>{selectedLines.map((line) => <tr key={line.id} onClick={() => activeRun?.status === 'DRAFT' && openLine(line)} className={`border-b border-slate-100 ${activeRun?.status === 'DRAFT' ? 'cursor-pointer hover:bg-slate-50' : ''}`}>
              <td className="whitespace-nowrap px-3 py-3"><p className="font-medium text-navy">{line.employeeName}</p><p className="text-[10px] text-slate-400">{line.employeeNumber}</p></td>
              <td className="px-3 py-3">{kes(line.basicPay)}</td><td className="px-3 py-3">{kes(parseComponents(line.allowancesJson).reduce((sum, item) => sum + item.amount, 0))}</td><td className="px-3 py-3">{kes(line.overtimeBonus)}</td><td className="px-3 py-3 font-semibold">{kes(line.grossPay)}</td><td className="px-3 py-3">{kes(line.nssf)}</td><td className="px-3 py-3">{kes(line.sha)}</td><td className="px-3 py-3">{kes(line.housingLevy)}</td><td className="px-3 py-3">{kes(line.paye)}</td><td className="px-3 py-3">{kes(line.otherDeductions)}</td><td className="px-3 py-3 font-semibold text-navy">{kes(line.netPay)}</td>
            </tr>)}
            {!selectedLines.length && <tr><td colSpan={11} className="px-4 py-10 text-center text-slate-500">Select a run from Dashboard & Runs to view its worksheet.</td></tr>}</tbody>
            {selectedLines.length > 0 && <tfoot className="sticky bottom-0 border-t-2 border-slate-300 bg-slate-100 font-semibold text-navy"><tr><td className="px-3 py-3">TOTALS</td><td className="px-3 py-3">{kes(selectedLines.reduce((sum, line) => sum + line.basicPay, 0))}</td><td className="px-3 py-3">{kes(selectedLines.reduce((sum, line) => sum + parseComponents(line.allowancesJson).reduce((s, item) => s + item.amount, 0), 0))}</td><td className="px-3 py-3">{kes(selectedLines.reduce((sum, line) => sum + line.overtimeBonus, 0))}</td><td className="px-3 py-3">{kes(activeRun?.grossTotal ?? 0)}</td><td className="px-3 py-3">{kes(selectedLines.reduce((sum, line) => sum + line.nssf, 0))}</td><td className="px-3 py-3">{kes(selectedLines.reduce((sum, line) => sum + line.sha, 0))}</td><td className="px-3 py-3">{kes(selectedLines.reduce((sum, line) => sum + line.housingLevy, 0))}</td><td className="px-3 py-3">{kes(selectedLines.reduce((sum, line) => sum + line.paye, 0))}</td><td className="px-3 py-3">{kes(selectedLines.reduce((sum, line) => sum + line.otherDeductions, 0))}</td><td className="px-3 py-3">{kes(activeRun?.netTotal ?? 0)}</td></tr></tfoot>}
          </table>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 bg-slate-50 px-5 py-3 text-xs text-slate-500">{activeRun ? <span>Statutory deductions total: {kes(deductionsInSelectedRun)} · {activeRun.journalEntry ? `Finance journal posted (${kes(activeRun.journalEntry.debitTotal)} Dr / ${kes(activeRun.journalEntry.creditTotal)} Cr)` : 'Finance journal posts on approval'} · Locked runs cannot be edited.</span> : <span>Draft run edits recalculate totals immediately.</span>}<div className="flex gap-2">{activeRun && <GhostButton onClick={() => void openRun(activeRun.id, 'disbursement')}><Printer size={15} /> Payslips</GhostButton>}</div></div>
      </Card>}

      {tab === 'disbursement' && <div className="space-y-4">
        <Card><div className="flex flex-wrap items-center justify-between gap-3"><div><h2 className="font-semibold text-navy">Payslips & disbursement</h2><p className="mt-1 text-sm text-slate-500">{activeRun ? `Payment information for ${periodLabel(activeRun.period)}.` : 'Select a payroll run to view payment details.'}</p></div>{activeRun && <div className="flex flex-wrap gap-2"><GhostButton onClick={() => openEmailDraft(selectedLines)}>Email All Payslips</GhostButton><GhostButton disabled={generatingPdf} onClick={() => downloadPayslips(selectedLines.map((line) => line.id))}><Download size={15} /> {generatingPdf ? 'Generating PDF...' : 'Download All Payslips'}</GhostButton><PrimaryButton onClick={() => exportBank(activeRun)}><Download size={15} /> Export Bank / M-Pesa CSV</PrimaryButton></div>}</div><p className="mt-3 text-xs text-slate-400">All payslips download together as a multi-page PDF. Email opens a draft in your configured mail app; attach the downloaded payslip PDF before sending.</p></Card>
        <Card className="overflow-x-auto p-0"><div className="border-b border-slate-200 px-5 py-4"><div className="flex items-center justify-between gap-3"><h2 className="font-semibold text-navy">Employee disbursement list</h2><Select className="max-w-64" value={activeRun?.id ?? ''} onChange={(event) => void openRun(event.target.value, 'disbursement')}><option value="">Select payroll run</option>{runs.map((run) => <option value={run.id} key={run.id}>{periodLabel(run.period)} · {run.status}</option>)}</Select></div></div>
          <table className="w-full min-w-[700px] text-left text-sm"><thead className="border-b border-slate-200 bg-slate-50 text-xs uppercase text-slate-500"><tr><th className="px-4 py-3">Employee</th><th className="px-4 py-3">Payment account / number</th><th className="px-4 py-3">Net amount</th><th className="px-4 py-3 text-right">Actions</th></tr></thead><tbody>{selectedLines.map((line) => <tr key={line.id} className="border-b border-slate-100"><td className="px-4 py-3 font-medium text-navy">{line.employeeName}</td><td className="px-4 py-3">{line.employee.paymentMethod === 'MPESA' ? `M-Pesa · ${line.employee.mpesaNumber ?? 'Not set'}` : `${line.employee.bankName ?? 'Bank'} · ${line.employee.bankAccount ?? 'Not set'}`}</td><td className="px-4 py-3 font-semibold">{kes(line.netPay)}</td><td className="px-4 py-3 text-right"><div className="flex justify-end gap-2"><GhostButton disabled={generatingPdf} onClick={() => downloadPayslips([line.id])}><Download size={14} /> View PDF</GhostButton><GhostButton onClick={() => openEmailDraft([line])}>Email</GhostButton></div></td></tr>)}{!selectedLines.length && <tr><td colSpan={4} className="px-4 py-10 text-center text-slate-500">No employees in the selected payroll run.</td></tr>}</tbody></table>
        </Card>
      </div>}

      {tab === 'reports' && <div className="space-y-4">
        <Card>
          <div className="flex flex-wrap items-end justify-between gap-4"><div><h2 className="font-semibold text-navy">Statutory & tax schedules</h2><p className="mt-1 text-sm text-slate-500">Prepare CSV schedules from the selected payroll run.</p></div><Field label="Pay period"><Select value={selectedReportRun?.id ?? ''} onChange={(event) => { const run = runs.find((item) => item.id === event.target.value); setSelectedReportPeriod(run?.period ?? ''); if (run) void openRun(run.id, 'reports'); }}>{runs.map((run) => <option key={run.id} value={run.id}>{periodLabel(run.period)}</option>)}</Select></Field></div>
          <div className="mt-5 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">{['KRA P10 Monthly Return', 'NSSF Return Schedule', 'SHA Return Schedule', 'Housing Levy Schedule'].map((report) => <div key={report} className="rounded-lg border border-slate-200 p-4"><FileSpreadsheet className="mb-3 text-primary" size={19} /><p className="text-sm font-semibold text-navy">{report}</p><p className="mt-1 text-xs text-slate-500">CSV schedule · {selectedReportRun ? periodLabel(selectedReportRun.period) : 'Select a payroll run'}</p><GhostButton className="mt-4" disabled={!selectedReportRun} onClick={() => selectedReportRun && exportReport(selectedReportRun, report)}><Download size={14} /> Download CSV</GhostButton></div>)}</div>
          <p className="mt-4 text-xs text-amber-700">Schedules are generated from configured payroll data; verify the output format with the relevant authority before submission.</p>
        </Card>
        <Card>
          <div className="mb-4 flex items-start gap-3"><span className="rounded-lg bg-teal-light p-2 text-navy"><Settings2 size={18} /></span><div><h2 className="font-semibold text-navy">Statutory rules & PAYE bands</h2><p className="mt-1 text-sm text-slate-500">Rules are effective-dated and must be configured by Finance. Rates are percentages; PAYE limits and deductions are monthly KES.</p></div></div>
          <form onSubmit={saveRules}>
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <Field label="Effective month"><TextInput type="month" required value={effectiveFrom} onChange={(event) => setEffectiveFrom(event.target.value)} /></Field>
              <Field label="NSSF Tier I rate (%)"><TextInput type="number" min="0" max="100" step="0.01" value={rules.nssf.tier1Rate} onChange={(event) => updateNssf('tier1Rate', Number(event.target.value))} /></Field>
              <Field label="NSSF Tier I limit (KES)"><TextInput type="number" min="0" step="0.01" value={rules.nssf.tier1Limit} onChange={(event) => updateNssf('tier1Limit', Number(event.target.value))} /></Field>
              <Field label="NSSF Tier II rate (%)"><TextInput type="number" min="0" max="100" step="0.01" value={rules.nssf.tier2Rate} onChange={(event) => updateNssf('tier2Rate', Number(event.target.value))} /></Field>
              <Field label="NSSF Tier II ceiling (KES)"><TextInput type="number" min="0" step="0.01" value={rules.nssf.tier2Limit} onChange={(event) => updateNssf('tier2Limit', Number(event.target.value))} /></Field>
              <Field label="Employer NSSF Tier I (%)"><TextInput type="number" min="0" max="100" step="0.01" value={rules.nssf.tier1EmployerRate} onChange={(event) => updateNssf('tier1EmployerRate', Number(event.target.value))} /></Field>
              <Field label="Employer NSSF Tier II (%)"><TextInput type="number" min="0" max="100" step="0.01" value={rules.nssf.tier2EmployerRate} onChange={(event) => updateNssf('tier2EmployerRate', Number(event.target.value))} /></Field>
              <Field label="SHA / SHIF rate (%)"><TextInput type="number" min="0" max="100" step="0.01" value={rules.shaRate} onChange={(event) => updateRule('shaRate', Number(event.target.value))} /></Field>
              <Field label="Employee housing levy (%)"><TextInput type="number" min="0" max="100" step="0.01" value={rules.housingEmployeeRate} onChange={(event) => updateRule('housingEmployeeRate', Number(event.target.value))} /></Field>
              <Field label="Employer housing levy (%)"><TextInput type="number" min="0" max="100" step="0.01" value={rules.housingEmployerRate} onChange={(event) => updateRule('housingEmployerRate', Number(event.target.value))} /></Field>
              <Field label="Monthly personal relief (KES)"><TextInput type="number" min="0" step="0.01" value={rules.personalRelief} onChange={(event) => updateRule('personalRelief', Number(event.target.value))} /></Field>
              <Field label="Monthly allowable deductions (KES)"><TextInput type="number" min="0" step="0.01" value={rules.allowableDeductions} onChange={(event) => updateRule('allowableDeductions', Number(event.target.value))} /></Field>
            </div>
            <div className="mt-5">
              <div className="mb-2 flex items-center justify-between"><h3 className="text-sm font-semibold text-navy">Progressive PAYE bands</h3><GhostButton type="button" onClick={addBand}><Plus size={14} /> Add band</GhostButton></div>
              <div className="space-y-2">{rules.payeBands.map((band, index) => <div key={`band-${index}`} className="grid max-w-xl grid-cols-[1fr_1fr_auto] items-end gap-2"><Field label={index === rules.payeBands.length - 1 ? 'Upper limit (leave blank for final band)' : 'Upper limit (KES)'}><TextInput type="number" min="0" step="0.01" value={band.upTo ?? ''} onChange={(event) => updateBand(index, 'upTo', event.target.value ? Number(event.target.value) : null)} placeholder="Unlimited" /></Field><Field label="Tax rate (%)"><TextInput type="number" min="0" max="100" step="0.01" value={band.rate} onChange={(event) => updateBand(index, 'rate', Number(event.target.value))} /></Field>{rules.payeBands.length > 1 && <GhostButton type="button" onClick={() => removeBand(index)}>Remove</GhostButton>}</div>)}</div>
            </div>
            <div className="mt-5 flex justify-end"><PrimaryButton disabled={savingRules}>{savingRules ? 'Saving...' : 'Save Effective Rules'}</PrimaryButton></div>
          </form>
        </Card>
      </div>}

      {selectedLine && <div className="fixed inset-0 z-50 flex justify-end bg-slate-900/40" onClick={() => setSelectedLine(null)}>
        <aside className="h-full w-full max-w-xl overflow-y-auto bg-white p-6 shadow-xl" onClick={(event) => event.stopPropagation()}>
          <div className="mb-5 flex items-start justify-between"><div><p className="text-xs uppercase tracking-wide text-slate-500">Payroll adjustment</p><h2 className="mt-1 text-xl font-bold text-navy">{selectedLine.employeeName}</h2><p className="text-sm text-slate-500">{selectedLine.employeeNumber} · {activeRun ? periodLabel(activeRun.period) : ''}</p></div><GhostButton onClick={() => setSelectedLine(null)}>Close</GhostButton></div>
          <div className="grid grid-cols-2 gap-3 rounded-lg bg-slate-50 p-4 text-sm"><p className="text-slate-500">Basic pay</p><p className="text-right font-medium">{kes(selectedLine.basicPay)}</p><p className="text-slate-500">Current gross</p><p className="text-right font-medium">{kes(selectedLine.grossPay)}</p><p className="text-slate-500">Current net</p><p className="text-right font-semibold text-navy">{kes(selectedLine.netPay)}</p></div>
          <div className="mt-5 grid grid-cols-2 gap-3"><Field label="Overtime / bonus (KES)"><TextInput type="number" min="0" step="0.01" value={lineDraft.overtimeBonus} onChange={(event) => setLineDraft((current) => ({ ...current, overtimeBonus: Number(event.target.value) }))} /></Field><Field label="Unpaid leave days"><TextInput type="number" min="0" max={activeRun?.workingDays} step="0.5" value={lineDraft.unpaidLeaveDays} onChange={(event) => setLineDraft((current) => ({ ...current, unpaidLeaveDays: Number(event.target.value) }))} /></Field></div>
          {componentEditor('One-off allowances', 'allowances')}
          {componentEditor('Other deductions / advances', 'deductions')}
          <div className="mt-6 flex justify-end gap-2 border-t border-slate-200 pt-4"><GhostButton onClick={() => setSelectedLine(null)}>Cancel</GhostButton><PrimaryButton disabled={busy} onClick={() => void saveLine()}>{busy ? 'Saving...' : 'Save & Recalculate'}</PrimaryButton></div>
        </aside>
      </div>}

      {pdfRequest && activeRun && <div ref={pdfContainerRef} className="payroll-pdf-source">{selectedLines.filter((line) => pdfRequest.lineIds.includes(line.id)).map((line) => <article key={line.id} className="payroll-slip">
        <img src="/brand/mss_logo_hi_res.png" alt="Masterspace Solutions" className="mb-4 h-14 w-auto object-contain object-left" /><h2>Employee Payslip</h2><p>{periodLabel(activeRun.period)} · {line.employeeName} · {line.employeeNumber}</p><hr />
        <h3>Earnings</h3><p>Basic pay <span>{kes(line.basicPay)}</span></p>{parseComponents(line.allowancesJson).map((component, index) => <p key={`a-${index}`}>{component.label}<span>{kes(component.amount)}</span></p>)}{line.overtimeBonus > 0 && <p>Overtime / bonus<span>{kes(line.overtimeBonus)}</span></p>}<p className="strong">Gross pay<span>{kes(line.grossPay)}</span></p>
        <h3>Deductions</h3><p>NSSF<span>{kes(line.nssf)}</span></p><p>SHA / SHIF<span>{kes(line.sha)}</span></p><p>Housing levy<span>{kes(line.housingLevy)}</span></p><p>PAYE<span>{kes(line.paye)}</span></p>{parseComponents(line.otherDeductionsJson).map((component, index) => <p key={`d-${index}`}>{component.label}<span>{kes(component.amount)}</span></p>)}<p className="strong">Net pay<span>{kes(line.netPay)}</span></p>
      </article>)}</div>}
    </div>
  );
}

function StatusBadge({ status }: { status: string }) {
  const classes: Record<string, string> = {
    DRAFT: 'bg-slate-100 text-slate-700',
    PENDING_APPROVAL: 'bg-amber-100 text-amber-800',
    APPROVED: 'bg-blue-100 text-blue-800',
    LOCKED: 'bg-violet-100 text-violet-800',
    PAID: 'bg-emerald-100 text-emerald-800',
  };
  return <span className={`rounded-full px-2.5 py-1 text-xs font-medium ${classes[status] ?? 'bg-slate-100 text-slate-700'}`}>{status.replace(/_/g, ' ')}</span>;
}

function LandmarkIcon({ size }: { size: number }) {
  return <FileSpreadsheet size={size} />;
}
