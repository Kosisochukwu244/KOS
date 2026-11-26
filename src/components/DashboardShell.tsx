import { useState, type ReactNode } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import {
  Activity,
  AlertTriangle,
  BarChart3,
  CheckSquare,
  Compass,
  Grid,
  Images,
  LogOut,
  Menu,
  Monitor,
  Shield,
  X,
} from 'lucide-react';
import type { SessionUser } from '../lib/types';
import { api } from '../lib/api';

interface DashboardShellProps {
  user: SessionUser;
  title: string;
  subtitle?: string;
  headerRight?: ReactNode;
  children: ReactNode;
}

export function DashboardShell({
  user,
  title,
  subtitle,
  headerRight,
  children,
}: DashboardShellProps) {
  const location = useLocation();
  const navigate = useNavigate();
  const [mobileOpen, setMobileOpen] = useState(false);

  const navItems = [
    { to: '/dashboard', label: 'Overview', icon: Compass, exact: true },
    { to: '/dashboard/live', label: 'Kdroid Live', icon: Activity },
    { to: '/dashboard/needs-attention', label: 'Needs Attention', icon: AlertTriangle },
    { to: '/dashboard/field-map', label: 'Field Map', icon: Grid },
    { to: '/dashboard/gallery', label: 'Gallery', icon: Images },
    { to: '/dashboard/insights', label: 'AI Insights', icon: BarChart3 },
  ];

  const adminItems = user.isAdmin
    ? [
        { to: '/dashboard/admin', label: 'Admin Console', icon: Shield },
        { to: '/dashboard/preflight', label: 'Preflight', icon: CheckSquare },
        { to: '/dashboard/stage', label: 'Stage View', icon: Monitor },
      ]
    : [];

  const isActive = (to: string, exact?: boolean) =>
    exact ? location.pathname === to : location.pathname.startsWith(to);

  async function handleLogout() {
    await api.logout().catch(() => undefined);
    navigate('/login');
  }

  const sidebarContent = (
    <div className="flex flex-col h-full bg-white border-r border-[#DCE8E0]">
      <div className="px-5 py-5 border-b border-[#DCE8E0] flex items-center justify-between">
        <Link
          to="/"
          className="font-display text-xl font-bold tracking-tight text-[#0B5D33] whitespace-nowrap"
        >
          Kdroid
        </Link>
        <button
          type="button"
          onClick={() => setMobileOpen(false)}
          className="lg:hidden min-h-[44px] min-w-[44px] flex items-center justify-center rounded-lg text-[#55665B] hover:bg-[#F4FAF6]"
          aria-label="Close navigation menu"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      <nav className="flex-1 px-3 py-4 space-y-1 overflow-y-auto" aria-label="Dashboard Navigation">
        {navItems.map((item) => {
          const Icon = item.icon;
          const active = isActive(item.to, item.exact);
          return (
            <Link
              key={item.to}
              to={item.to}
              onClick={() => setMobileOpen(false)}
              className={`flex items-center gap-3 px-3.5 min-h-[44px] rounded-xl text-sm font-medium transition-colors whitespace-nowrap ${
                active
                  ? 'bg-[#16A34A] text-white'
                  : 'text-[#0B1A10] hover:bg-[#F4FAF6] hover:text-[#0B5D33]'
              }`}
            >
              <Icon className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>{item.label}</span>
            </Link>
          );
        })}

        {adminItems.length > 0 && (
          <div className="pt-4 mt-4 border-t border-[#DCE8E0] space-y-1">
            <p className="px-3.5 pb-1 font-mono text-[11px] uppercase tracking-wider text-[#55665B]">
              Presenter Admin
            </p>
            {adminItems.map((item) => {
              const Icon = item.icon;
              const active = isActive(item.to);
              return (
                <Link
                  key={item.to}
                  to={item.to}
                  onClick={() => setMobileOpen(false)}
                  className={`flex items-center gap-3 px-3.5 min-h-[44px] rounded-xl text-sm font-medium transition-colors whitespace-nowrap ${
                    active
                      ? 'bg-[#0B5D33] text-white'
                      : 'text-[#0B1A10] hover:bg-[#F4FAF6] hover:text-[#0B5D33]'
                  }`}
                >
                  <Icon className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span>{item.label}</span>
                </Link>
              );
            })}
          </div>
        )}
      </nav>

      <div className="p-4 border-t border-[#DCE8E0] bg-[#F4FAF6]">
        <div className="mb-3">
          <p className="text-sm font-semibold text-[#0B1A10] truncate">{user.displayName}</p>
          <p className="text-xs text-[#55665B] truncate">{user.email}</p>
        </div>
        <button
          type="button"
          onClick={handleLogout}
          className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 rounded-xl border border-[#DCE8E0] bg-white px-3 text-sm font-medium text-[#0B1A10] hover:bg-[#F4FAF6] transition-colors"
        >
          <LogOut className="w-4 h-4" aria-hidden="true" />
          Sign out
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen flex bg-[#FFFFFF] text-[#0B1A10]">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:block w-64 shrink-0 sticky top-0 h-screen no-print">
        {sidebarContent}
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex no-print">
          <div
            className="fixed inset-0 bg-[#0B1A10]/40"
            onClick={() => setMobileOpen(false)}
            aria-hidden="true"
          />
          <div className="relative w-72 max-w-[85vw] h-full z-10">{sidebarContent}</div>
        </div>
      )}

      {/* Main Column */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="sticky top-0 z-30 bg-white/95 backdrop-blur border-b border-[#DCE8E0] px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-4 no-print">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              className="lg:hidden min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl border border-[#DCE8E0] text-[#0B1A10]"
              aria-label="Open navigation menu"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="min-w-0">
              <h1 className="text-lg sm:text-xl font-bold text-[#0B5D33] truncate">{title}</h1>
              {subtitle && <p className="text-xs text-[#55665B] truncate hidden sm:block">{subtitle}</p>}
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">{headerRight}</div>
        </header>

        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-7xl w-full mx-auto">{children}</main>
      </div>
    </div>
  );
}
