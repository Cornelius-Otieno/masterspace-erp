import { useEffect, useState } from 'react';
import { NavLink, useLocation } from 'react-router-dom';
import {
  LayoutDashboard,
  FileText,
  ShoppingCart,
  FileSpreadsheet,
  Truck,
  Receipt,
  Wrench,
  Users,
  Building2,
  Settings,
  ChevronDown,
  Wallet,
  UserRound,
} from 'lucide-react';
import { Logo } from '@/components/ui/Logo';
import { useAuth } from '@/hooks/useAuth';

const NAV = [
  { to: '/', label: 'Dashboard', icon: LayoutDashboard, end: true },
];

const GROUPS = [
  {
    label: 'Sales',
    items: [
      { to: '/quotations', label: 'Quotations', icon: FileSpreadsheet },
      { to: '/delivery-notes', label: 'Delivery Notes', icon: Truck },
      { to: '/clients', label: 'Clients', icon: Users },
    ],
  },
  {
    label: 'Procurement',
    items: [
      { to: '/purchase-orders', label: 'Purchase Orders', icon: ShoppingCart },
      { to: '/suppliers', label: 'Suppliers', icon: Building2 },
    ],
  },
  {
    label: 'Operations',
    items: [{ to: '/work-orders', label: 'Work Orders', icon: Wrench }],
  },
  {
    label: 'Finance',
    items: [
      { to: '/invoices', label: 'Invoices', icon: FileText },
      { to: '/receipts', label: 'Receipts', icon: Receipt },
    ],
  },
  {
    label: 'HR & Payroll',
    items: [
      { to: '/employees', label: 'Employees', icon: UserRound },
      { to: '/payroll', label: 'Payroll', icon: Wallet },
    ],
  },
  {
    label: 'Administration',
    items: [
      { to: '/users', label: 'User Management', icon: Users, adminOnly: true },
      { to: '/settings', label: 'Settings', icon: Settings },
    ],
  },
];

export function Sidebar({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { user } = useAuth();
  const location = useLocation();
  const activeGroup = GROUPS.find((group) => group.items.some((item) => location.pathname.startsWith(item.to)));
  const [expandedGroup, setExpandedGroup] = useState<string | null>(activeGroup?.label ?? null);

  useEffect(() => {
    if (activeGroup) setExpandedGroup(activeGroup.label);
  }, [activeGroup?.label]);

  return (
    <>
      {open && (
        <div className="fixed inset-0 z-30 bg-black/40 lg:hidden" onClick={onClose} />
      )}
      <aside
        className={`fixed inset-y-0 left-0 z-40 flex w-64 transform flex-col bg-navy text-white transition-transform duration-200 lg:static lg:translate-x-0 ${
          open ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="flex h-16 items-center border-b border-white/10 px-5">
          <Logo dark />
        </div>
        <nav className="flex-1 overflow-y-auto p-3">
          {NAV.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.end}
                onClick={onClose}
                className={({ isActive }) =>
                  `mb-1 flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors ${
                    isActive
                      ? 'bg-primary text-white'
                      : 'text-slate-300 hover:bg-white/10 hover:text-white'
                  }`
                }
              >
                <Icon size={18} />
                {item.label}
              </NavLink>
            );
          })}
          {GROUPS.map((group) => {
            if (group.label === 'HR & Payroll' && !['ADMIN', 'FINANCE', 'HR'].includes(user?.role ?? '')) return null;
            const items = group.items.filter((item) => !item.adminOnly || user?.role === 'ADMIN');
            if (!items.length) return null;
            const expanded = expandedGroup === group.label;
            return (
              <section key={group.label} className="mt-1">
                <button
                  type="button"
                  aria-expanded={expanded}
                  onClick={() => setExpandedGroup(expanded ? null : group.label)}
                  className="flex w-full items-center justify-between rounded-lg px-3 py-2.5 text-left text-xs font-semibold uppercase tracking-wide text-slate-400 transition-colors hover:bg-white/10 hover:text-white"
                >
                  {group.label}
                  <ChevronDown size={15} className={`transition-transform ${expanded ? 'rotate-180' : ''}`} />
                </button>
                {expanded && (
                  <div className="space-y-1 pb-1">
                    {items.map((item) => {
                      const ItemIcon = item.icon;
                      return (
                        <NavLink
                          key={item.to}
                          to={item.to}
                          onClick={onClose}
                          className={({ isActive }) =>
                            `ml-2 flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors ${
                              isActive
                                ? 'bg-primary text-white'
                                : 'text-slate-300 hover:bg-white/10 hover:text-white'
                            }`
                          }
                        >
                          <ItemIcon size={18} />
                          {item.label}
                        </NavLink>
                      );
                    })}
                  </div>
                )}
              </section>
            );
          })}
        </nav>
        <div className="border-t border-white/10 p-4 text-[11px] text-slate-400">
          Masterspace ERP v1.0
        </div>
      </aside>
    </>
  );
}
