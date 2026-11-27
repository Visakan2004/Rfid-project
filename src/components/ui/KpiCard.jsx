import React, { useEffect, useId, useState } from 'react';
import { ArrowDownRight, ArrowRight, ArrowUpRight, Info, Minus } from 'lucide-react';
import { InfoTooltip } from './Primitives.jsx';

function useAnimatedNumber(target) {
  const isNum = typeof target === 'number' && Number.isFinite(target);
  const [display, setDisplay] = useState(target);

  useEffect(() => {
    if (!isNum) {
      setDisplay(target);
      return;
    }
    const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (reduced) {
      setDisplay(target);
      return;
    }
    let rafId;
    const duration = 360;
    const startVal = 0;
    const startTs = performance.now();
    const decimals = Number.isInteger(target) ? 0 : 1;

    const tick = (now) => {
      const elapsed = Math.min(1, (now - startTs) / duration);
      const eased = 1 - Math.pow(1 - elapsed, 3);
      const current = startVal + (target - startVal) * eased;
      setDisplay(decimals === 0 ? Math.round(current) : Number(current.toFixed(decimals)));
      if (elapsed < 1) rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [target, isNum]);

  return display;
}

export function KpiCard({
  title,
  value,
  subValue,
  changePct,
  unit,
  tooltip,
  icon: Icon,
  sparkline = [],
  statusDot = null,
  comparisonUnavailableText = 'Comparison unavailable',
  onClick = null,
}) {
  const isMissing = value === null || value === undefined || value === '';
  const hasChange = !isMissing && changePct !== null && changePct !== undefined;
  const isPositive = hasChange && changePct > 0;
  const isNegative = hasChange && changePct < 0;
  const animatedValue = useAnimatedNumber(isMissing ? 'N/A' : value);

  const Wrapper = onClick ? 'button' : 'div';
  const dotColor =
    statusDot === 'online'
      ? 'bg-[#16A34A]'
      : statusDot === 'warning'
        ? 'bg-[#F59E0B]'
        : statusDot === 'offline'
          ? 'bg-[#EF4444]'
          : null;

  return (
    <Wrapper
      type={onClick ? 'button' : undefined}
      onClick={onClick || undefined}
      className={`group h-full w-full bg-white rounded-xl border border-[#E2E8F0] shadow-[0_1px_3px_rgba(15,23,42,0.04)] p-4 sm:p-5 text-left flex flex-col justify-between transition-all duration-150 hover:border-[#3B82F6]/65 hover:shadow-sm ${
        onClick ? 'cursor-pointer focus:outline-none focus:ring-2 focus:ring-[#2563EB]/25' : ''
      }`}
    >
      {/* Design System Guide Top Row: Icon Badge + Metric Title */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2.5 min-w-0">
          {Icon && (
            <div className="w-8 h-8 rounded-lg bg-[#EFF6FF] group-hover:bg-[#DBEAFE] text-[#2563EB] flex items-center justify-center shrink-0 transition-colors">
              <Icon className="w-4 h-4" aria-hidden="true" />
            </div>
          )}
          <div className="flex items-center gap-1.5 min-w-0">
            {dotColor && <span className={`w-2 h-2 rounded-full ${dotColor} shrink-0`} aria-hidden="true" />}
            <span className="text-[12.5px] font-medium text-[#64748B] group-hover:text-[#172033] leading-snug transition-colors truncate">
              {title}
            </span>
            {tooltip && <InfoTooltip text={tooltip} />}
          </div>
        </div>
        {onClick && (
          <ArrowRight className="w-3.5 h-3.5 text-[#2563EB] opacity-0 -translate-x-1 group-hover:opacity-100 group-hover:translate-x-0 transition-all shrink-0" aria-hidden="true" />
        )}
      </div>

      {/* Middle Row: Large Bold Figure + Soft Blue Area Sparkline */}
      <div className="mt-3.5 flex items-end justify-between gap-3">
        <div className="min-w-0">
          <div className="flex items-baseline gap-1.5 flex-wrap">
            <span
              className={`text-[30px] font-bold tracking-[-0.025em] leading-none tabular-nums ${
                isMissing ? 'text-[#94A3B8]' : 'text-[#172033]'
              }`}
            >
              {isMissing ? 'N/A' : typeof animatedValue === 'number' ? animatedValue.toLocaleString() : animatedValue}
            </span>
            {!isMissing && unit && typeof value === 'number' && (
              <span className="text-[12px] font-medium text-[#64748B]">{unit}</span>
            )}
          </div>
          {subValue && (
            <p className="text-[11.5px] text-[#64748B] mt-1.5 truncate" title={subValue}>{subValue}</p>
          )}
        </div>

        {sparkline.length > 1 && <MiniAreaSparkline data={sparkline} />}
      </div>

      {/* Bottom Row: Compact Delta Trend Pill + Period Label */}
      <div className="mt-3.5 pt-2.5 border-t border-[#F1F5F9] flex items-center gap-2">
        {hasChange ? (
          <>
            <span
              className={`inline-flex items-center gap-0.5 px-2 py-0.5 rounded-full text-[11px] font-semibold tabular-nums ${
                isPositive
                  ? 'bg-emerald-50 text-[#16A34A]'
                  : isNegative
                    ? 'bg-red-50 text-[#EF4444]'
                    : 'bg-[#F8FAFC] text-[#64748B]'
              }`}
            >
              {isPositive ? (
                <ArrowUpRight className="w-3 h-3" aria-hidden="true" />
              ) : isNegative ? (
                <ArrowDownRight className="w-3 h-3" aria-hidden="true" />
              ) : (
                <Minus className="w-3 h-3" aria-hidden="true" />
              )}
              <span>{isPositive ? `+${changePct}%` : `${changePct}%`}</span>
            </span>
            <span className="text-[11px] text-[#64748B] truncate">vs. previous period</span>
          </>
        ) : (
          <span className="inline-flex items-center gap-1 text-[11px] text-[#94A3B8]">
            <Info className="w-3 h-3" aria-hidden="true" />
            <span>{comparisonUnavailableText}</span>
          </span>
        )}
      </div>
    </Wrapper>
  );
}

function MiniAreaSparkline({ data }) {
  const gradId = useId();
  const max = Math.max(1, ...data);
  const min = Math.min(...data);
  const span = Math.max(1, max - min);
  const w = 72;
  const h = 28;
  const coords = data.map((v, i) => {
    const x = (i / (data.length - 1)) * w;
    const y = h - ((v - min) / span) * (h - 6) - 3;
    return [Number(x.toFixed(1)), Number(y.toFixed(1))];
  });
  const linePts = coords.map(([x, y]) => `${x},${y}`).join(' ');
  const areaPts = `0,${h} ${linePts} ${w},${h}`;

  return (
    <svg width={w} height={h} className="overflow-visible shrink-0" aria-hidden="true">
      <defs>
        <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#2563EB" stopOpacity="0.22" />
          <stop offset="100%" stopColor="#2563EB" stopOpacity="0.01" />
        </linearGradient>
      </defs>
      <polygon fill={`url(#${gradId})`} points={areaPts} />
      <polyline fill="none" stroke="#2563EB" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" points={linePts} />
    </svg>
  );
}
