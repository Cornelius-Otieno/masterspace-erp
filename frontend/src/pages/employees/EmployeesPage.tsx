import { useEffect, useState } from 'react';
import { Pencil, Plus, UserRound } from 'lucide-react';
import { Card, Field, GhostButton, PrimaryButton, Select, TextInput } from '@/components/ui/Form';
import { PageHeader } from '@/components/ui/PageHeader';
import { api } from '@/lib/api';

type PayComponent = { label: string; amount: number };
type Employee = {
  id: string;
  employeeNumber: string;
  firstName: string;
  lastName: string;
  email?: string;
  phone?: string;
  address?: string;
  dateOfBirth?: string;
  employmentType: string;
  kraPin?: string;
  nssfNumber?: string;
  shaNumber?: string;
  paymentMethod: 'BANK_TRANSFER' | 'MPESA';
  bankName?: string;
  bankAccount?: string;
  mpesaNumber?: string;
  basicPay: number;
  allowancesJson: string;
  deductionsJson: string;
  active: boolean;
  hireDate?: string;
};

type EmployeeForm = Omit<Employee, 'id' | 'allowancesJson' | 'deductionsJson'> & {
  allowances: PayComponent[];
  deductions: PayComponent[];
};

const blank = (): EmployeeForm => ({
  employeeNumber: '', firstName: '', lastName: '', email: '', phone: '', address: '', dateOfBirth: '',
  employmentType: 'PERMANENT', kraPin: '', nssfNumber: '', shaNumber: '',
  paymentMethod: 'BANK_TRANSFER', bankName: '', bankAccount: '', mpesaNumber: '',
  basicPay: 0, allowances: [], deductions: [], active: true, hireDate: '',
});
const parseComponents = (value: string): PayComponent[] => JSON.parse(value || '[]') as PayComponent[];
const kes = (value: number) => `KES ${value.toLocaleString('en-KE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

export default function EmployeesPage() {
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [form, setForm] = useState<EmployeeForm>(blank());
  const [editingId, setEditingId] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const load = async () => {
    try {
      const response = await api.get<Employee[]>('/employees');
      setEmployees(response.data);
      setError('');
    } catch {
      setError('Unable to load employee records.');
    }
  };
  useEffect(() => { void load(); }, []);

  const startEdit = (employee?: Employee) => {
    setEditingId(employee?.id ?? 'new');
    setForm(employee ? {
      employeeNumber: employee.employeeNumber,
      firstName: employee.firstName,
      lastName: employee.lastName,
      email: employee.email ?? '',
      phone: employee.phone ?? '',
      address: employee.address ?? '',
      dateOfBirth: employee.dateOfBirth?.slice(0, 10) ?? '',
      employmentType: employee.employmentType,
      kraPin: employee.kraPin ?? '',
      nssfNumber: employee.nssfNumber ?? '',
      shaNumber: employee.shaNumber ?? '',
      paymentMethod: employee.paymentMethod,
      bankName: employee.bankName ?? '',
      bankAccount: employee.bankAccount ?? '',
      mpesaNumber: employee.mpesaNumber ?? '',
      basicPay: employee.basicPay,
      allowances: parseComponents(employee.allowancesJson),
      deductions: parseComponents(employee.deductionsJson),
      active: employee.active,
      hireDate: employee.hireDate?.slice(0, 10) ?? '',
    } : blank());
    setError('');
  };

  const update = <K extends keyof EmployeeForm>(key: K, value: EmployeeForm[K]) => {
    setForm((current) => ({ ...current, [key]: value }));
  };
  const updateComponent = (key: 'allowances' | 'deductions', index: number, patch: Partial<PayComponent>) => {
    update(key, form[key].map((item, itemIndex) => itemIndex === index ? { ...item, ...patch } : item));
  };
  const addComponent = (key: 'allowances' | 'deductions') => {
    update(key, [...form[key], { label: '', amount: 0 }]);
  };

  const save = async (event: React.FormEvent) => {
    event.preventDefault();
    setError('');
    setLoading(true);
    try {
      const payload = { ...form, basicPay: Number(form.basicPay) };
      if (editingId === 'new') await api.post('/employees', payload);
      else if (editingId) await api.patch(`/employees/${editingId}`, payload);
      setEditingId(null);
      await load();
    } catch (requestError: any) {
      setError(requestError?.response?.data?.message || 'Unable to save employee.');
    } finally {
      setLoading(false);
    }
  };

  const componentFields = (title: string, key: 'allowances' | 'deductions') => (
    <div>
      <div className="mb-2 flex items-center justify-between">
        <h3 className="text-sm font-semibold text-navy">{title}</h3>
        <GhostButton type="button" onClick={() => addComponent(key)}><Plus size={14} /> Add</GhostButton>
      </div>
      <div className="space-y-2">
        {form[key].map((component, index) => (
          <div className="grid grid-cols-[1fr_140px_auto] gap-2" key={`${key}-${index}`}>
            <TextInput value={component.label} placeholder="Component name" onChange={(event) => updateComponent(key, index, { label: event.target.value })} />
            <TextInput type="number" min="0" step="0.01" value={component.amount} onChange={(event) => updateComponent(key, index, { amount: Number(event.target.value) })} />
            <GhostButton type="button" title={`Remove ${title.toLowerCase()}`} onClick={() => update(key, form[key].filter((_, itemIndex) => itemIndex !== index))}>Remove</GhostButton>
          </div>
        ))}
        {!form[key].length && <p className="text-sm text-slate-400">No {title.toLowerCase()} configured.</p>}
      </div>
    </div>
  );

  return (
    <div>
      <PageHeader
        title="Employees"
        subtitle="Manage employee profiles, compensation, and payment details"
        actions={!editingId && <PrimaryButton onClick={() => startEdit()}><Plus size={16} /> Add Employee</PrimaryButton>}
      />
      {error && <p className="mb-4 rounded-lg bg-red-50 px-4 py-3 text-sm text-red-700">{error}</p>}
      {editingId && (
        <Card className="mb-5">
          <form onSubmit={save}>
            <div className="mb-4 flex items-center justify-between">
              <h2 className="font-semibold text-navy">{editingId === 'new' ? 'New Employee' : 'Edit Employee'}</h2>
              <span className="text-xs text-slate-500">Compensation values are monthly, in KES.</span>
            </div>
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              <Field label="Employee number"><TextInput required value={form.employeeNumber} onChange={(event) => update('employeeNumber', event.target.value)} /></Field>
              <Field label="First name"><TextInput required value={form.firstName} onChange={(event) => update('firstName', event.target.value)} /></Field>
              <Field label="Last name"><TextInput required value={form.lastName} onChange={(event) => update('lastName', event.target.value)} /></Field>
              <Field label="Email"><TextInput type="email" value={form.email} onChange={(event) => update('email', event.target.value)} /></Field>
              <Field label="Phone"><TextInput value={form.phone} onChange={(event) => update('phone', event.target.value)} /></Field>
              <Field label="Address"><TextInput value={form.address} onChange={(event) => update('address', event.target.value)} /></Field>
              <Field label="Date of birth"><TextInput type="date" value={form.dateOfBirth} onChange={(event) => update('dateOfBirth', event.target.value)} /></Field>
              <Field label="Employment type"><Select value={form.employmentType} onChange={(event) => update('employmentType', event.target.value)}><option value="PERMANENT">Permanent</option><option value="CONTRACT">Contract</option><option value="CASUAL">Casual</option></Select></Field>
              <Field label="KRA PIN"><TextInput value={form.kraPin} onChange={(event) => update('kraPin', event.target.value)} /></Field>
              <Field label="NSSF number"><TextInput value={form.nssfNumber} onChange={(event) => update('nssfNumber', event.target.value)} /></Field>
              <Field label="SHA number"><TextInput value={form.shaNumber} onChange={(event) => update('shaNumber', event.target.value)} /></Field>
              <Field label="Hire date"><TextInput type="date" value={form.hireDate} onChange={(event) => update('hireDate', event.target.value)} /></Field>
              <Field label="Basic monthly pay (KES)"><TextInput type="number" min="0" step="0.01" required value={form.basicPay} onChange={(event) => update('basicPay', Number(event.target.value))} /></Field>
              <Field label="Payment method"><Select value={form.paymentMethod} onChange={(event) => update('paymentMethod', event.target.value as EmployeeForm['paymentMethod'])}><option value="BANK_TRANSFER">Bank transfer</option><option value="MPESA">M-Pesa</option></Select></Field>
              {form.paymentMethod === 'BANK_TRANSFER' ? <>
                <Field label="Bank name"><TextInput value={form.bankName} onChange={(event) => update('bankName', event.target.value)} /></Field>
                <Field label="Bank account"><TextInput value={form.bankAccount} onChange={(event) => update('bankAccount', event.target.value)} /></Field>
              </> : <Field label="M-Pesa number"><TextInput value={form.mpesaNumber} onChange={(event) => update('mpesaNumber', event.target.value)} /></Field>}
              <Field label="Employee status"><Select value={String(form.active)} onChange={(event) => update('active', event.target.value === 'true')}><option value="true">Active</option><option value="false">Inactive</option></Select></Field>
            </div>
            <div className="mt-6 grid gap-6 lg:grid-cols-2">
              {componentFields('Recurring allowances', 'allowances')}
              {componentFields('Recurring deductions', 'deductions')}
            </div>
            <div className="mt-5 flex justify-end gap-2">
              <GhostButton type="button" onClick={() => setEditingId(null)}>Cancel</GhostButton>
              <PrimaryButton type="submit" disabled={loading}>{loading ? 'Saving...' : 'Save Employee'}</PrimaryButton>
            </div>
          </form>
        </Card>
      )}
      <Card className="overflow-x-auto p-0">
        <table className="w-full min-w-[780px] text-left text-sm">
          <thead className="border-b border-slate-200 bg-slate-50 text-xs uppercase text-slate-500">
            <tr><th className="px-4 py-3">Employee</th><th className="px-4 py-3">Type</th><th className="px-4 py-3">Basic pay</th><th className="px-4 py-3">Payment method</th><th className="px-4 py-3">Status</th><th className="px-4 py-3 text-right">Actions</th></tr>
          </thead>
          <tbody>
            {employees.map((employee) => (
              <tr key={employee.id} className="border-b border-slate-100 last:border-0">
                <td className="px-4 py-3"><p className="font-medium text-navy">{employee.firstName} {employee.lastName}</p><p className="text-xs text-slate-500">{employee.employeeNumber} · {employee.email || 'No email'}</p></td>
                <td className="px-4 py-3">{employee.employmentType.toLowerCase()}</td>
                <td className="px-4 py-3">{kes(employee.basicPay)}</td>
                <td className="px-4 py-3">{employee.paymentMethod === 'MPESA' ? `M-Pesa · ${employee.mpesaNumber || 'Not set'}` : `Bank · ${employee.bankName || 'Not set'}`}</td>
                <td className="px-4 py-3"><span className={employee.active ? 'text-emerald-700' : 'text-slate-400'}>{employee.active ? 'Active' : 'Inactive'}</span></td>
                <td className="px-4 py-3 text-right"><GhostButton title="Edit employee" onClick={() => startEdit(employee)}><Pencil size={15} /> Edit</GhostButton></td>
              </tr>
            ))}
            {!employees.length && <tr><td colSpan={6} className="px-4 py-12 text-center text-slate-500"><UserRound className="mx-auto mb-2" size={22} />No employee profiles yet. Add employees before creating a payroll run.</td></tr>}
          </tbody>
        </table>
      </Card>
    </div>
  );
}
