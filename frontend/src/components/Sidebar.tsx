import React from 'react';
import { NavLink } from 'react-router-dom';
import {
  Home,
  MessageCircleHeart,
  Briefcase,
  Users,
  FileSearch,
  CalendarDays,
  CheckCircle2,
  LineChart,
  LogOut,
  Bot,
  Building2,
  Compass,
  X
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { formatLabel } from '../utils/formatters';
import { Avatar } from './Avatar';

const navItems = [
  { name: 'Home', path: '/', icon: Home },
  { name: 'Ask HirePilot', path: '/assistant', icon: MessageCircleHeart, badge: 'AI' },
  { name: 'Jobs', path: '/jobs', icon: Briefcase },
  { name: 'Candidates', path: '/candidates', icon: Users },
  { name: 'Screen a resume', path: '/screening', icon: FileSearch },
  { name: 'Interviews', path: '/calendar', icon: CalendarDays },
  { name: 'Approvals', path: '/approvals', icon: CheckCircle2 },
  { name: 'AI team activity', path: '/activity', icon: Bot },
  { name: 'Insights', path: '/analytics', icon: LineChart },
  { name: 'Company & team', path: '/settings', icon: Building2 },
];

interface SidebarProps {
  open: boolean;
  onClose: () => void;
}

export const Sidebar: React.FC<SidebarProps> = ({ open, onClose }) => {
  const { user, logout } = useAuth();

  return (
    <aside
      id="app-sidebar"
      className={`w-64 bg-brand-900 flex flex-col justify-between h-[100dvh] fixed left-0 top-0 text-brand-100 z-50
        transition-transform duration-200 lg:translate-x-0 ${open ? 'translate-x-0' : '-translate-x-full'}`}
      aria-label="Main navigation"
    >
      <div className="min-h-0 overflow-y-auto">
        {/* Brand */}
        <div className="h-16 flex items-center justify-between px-5">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-accent-400 flex items-center justify-center shadow-sm">
              <Compass className="w-5 h-5 text-white" />
            </div>
            <div>
              <p className="text-base font-extrabold text-white tracking-tight leading-none">HirePilot</p>
              <p className="text-[11px] text-brand-300 mt-1">Your hiring co-pilot</p>
            </div>
          </div>
          <button onClick={onClose} className="lg:hidden p-1 text-brand-200 hover:text-white" aria-label="Close menu">
            <X className="w-5 h-5" />
          </button>
        </div>

        <nav className="px-3 py-4 space-y-0.5">
          {navItems.map((item) => (
            <NavLink
              key={item.path}
              to={item.path}
              end={item.path === '/'}
              onClick={onClose}
              className={({ isActive }) =>
                `group flex items-center justify-between px-3 py-2.5 rounded-xl text-sm font-medium transition-colors ${
                  isActive
                    ? 'bg-white text-brand-900 shadow-sm'
                    : 'text-brand-100/90 hover:text-white hover:bg-white/10'
                }`
              }
            >
              {({ isActive }) => (
                <>
                  <span className="flex items-center gap-3">
                    <item.icon className={`w-[18px] h-[18px] ${isActive ? 'text-brand-600' : 'text-brand-300 group-hover:text-white'}`} />
                    {item.name}
                  </span>
                  {item.badge && (
                    <span className="text-[10px] font-bold px-1.5 py-0.5 rounded-md bg-accent-400 text-white">
                      {item.badge}
                    </span>
                  )}
                </>
              )}
            </NavLink>
          ))}
        </nav>
      </div>

      {/* Signed-in person */}
      <div className="p-3 m-3 rounded-2xl bg-white/5">
        <div className="flex items-center gap-3 px-1 mb-3">
          <Avatar name={user?.full_name} size="sm" />
          <div className="min-w-0">
            <p className="text-sm font-semibold text-white truncate">{user?.full_name || 'Recruiter'}</p>
            <p className="text-xs text-brand-300">{formatLabel(user?.role) || 'Recruiter'}</p>
          </div>
        </div>
        <button
          onClick={logout}
          className="w-full flex items-center justify-center gap-2 px-3 py-2 text-xs font-semibold text-brand-100 hover:text-white hover:bg-white/10 rounded-lg transition-colors"
        >
          <LogOut className="w-3.5 h-3.5" />
          Sign out
        </button>
      </div>
    </aside>
  );
};
