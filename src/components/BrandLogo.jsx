import React from 'react';

/**
 * Official RetailPulse Hanger + RFID Signal Wave Brand Lockup
 * Aligned with Design System Guide v1.0
 */
export function BrandMark({ size = 34, darkBadge = false, className = '' }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 40 40"
      fill="none"
      aria-hidden="true"
      className={`shrink-0 ${className}`}
    >
      <defs>
        <linearGradient id="rp-brand-grad" x1="0" y1="0" x2="40" y2="40" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor={darkBadge ? '#1E3A8A' : '#3B82F6'} />
          <stop offset="100%" stopColor={darkBadge ? '#2563EB' : '#1D4ED8'} />
        </linearGradient>
      </defs>
      <rect width="40" height="40" rx="11" fill="url(#rp-brand-grad)" />
      {/* RFID Broadcast Arcs */}
      <path
        d="M23 9.5C27.2 10.6 30.4 13.8 31.5 18"
        stroke="#FFFFFF"
        strokeOpacity="0.95"
        strokeWidth="2.1"
        strokeLinecap="round"
      />
      <path
        d="M22.2 13.5C24.8 14.2 26.8 16.2 27.5 18.8"
        stroke="#BFDBFE"
        strokeWidth="2.1"
        strokeLinecap="round"
      />
      {/* Stylized Coat Hanger + Garment Silhouette */}
      <path
        d="M17.5 14.2C17.5 12.6 18.8 11.4 20.3 11.5C21.6 11.6 22.5 12.6 22.5 13.8C22.5 15 21.5 15.8 20.3 16.4V18.2"
        stroke="#FFFFFF"
        strokeWidth="2.2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M20.3 18.2L9.5 25.4C8.9 25.8 9.2 26.8 10 26.8H30.5C31.3 26.8 31.6 25.8 31 25.4L20.3 18.2Z"
        stroke="#FFFFFF"
        strokeWidth="2.2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M14.5 26.8V30.5M26 26.8V30.5"
        stroke="#93C5FD"
        strokeWidth="2"
        strokeLinecap="round"
      />
    </svg>
  );
}

export function BrandLogo({ showSubtitle = true, size = 34, compact = false }) {
  return (
    <div className="inline-flex items-center gap-2.5 min-w-0">
      <BrandMark size={size} />
      {!compact && (
        <div className="min-w-0 leading-tight">
          <div className="text-[16px] font-bold tracking-[-0.02em] truncate">
            <span className="text-[#172033]">Retail</span>
            <span className="text-[#2563EB]">Pulse</span>
          </div>
          {showSubtitle && (
            <div className="text-[10px] font-semibold uppercase tracking-[0.06em] text-[#64748B] truncate">
              Customer Interaction Intelligence
            </div>
          )}
        </div>
      )}
    </div>
  );
}
