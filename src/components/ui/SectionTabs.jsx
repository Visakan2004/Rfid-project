import React from 'react';
import { NavLink } from 'react-router-dom';
import { SECTION_TABS } from '../../config/navigation.js';
import { useAuth } from '../../context/AuthContext.jsx';

/**
 * Design System Guide v1.0 workspace tab tray:
 * Solid #2563EB active pill inside a clean white border tray.
 */
export function SectionTabs({ section }) {
  const { hasPermission } = useAuth();
  const rawTabs = SECTION_TABS[section] || [];
  const tabs = rawTabs.filter((t) => !t.perm || hasPermission(t.perm));
  if (tabs.length <= 1) return null;

  return (
    <nav
      aria-label={`${section} section navigation`}
      className="flex flex-wrap items-center gap-1 bg-white border border-[#E2E8F0] rounded-xl p-1 shadow-[0_1px_2px_rgba(15,23,42,0.03)] mb-5"
    >
      {tabs.map((tab) => (
        <NavLink
          key={tab.path}
          to={tab.path}
          className={({ isActive }) =>
            `px-3.5 py-1.5 rounded-lg text-[12.5px] font-medium transition-colors whitespace-nowrap ${
              isActive
                ? 'bg-[#2563EB] text-white font-semibold shadow-xs'
                : 'text-[#64748B] hover:bg-[#EFF6FF] hover:text-[#2563EB]'
            }`
          }
        >
          {tab.label}
        </NavLink>
      ))}
    </nav>
  );
}
