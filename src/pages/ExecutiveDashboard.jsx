import React, { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  Clock,
  Download,
  ExternalLink,
  HelpCircle,
  Info,
  Layers,
  RadioTower,
  RefreshCw,
  RotateCcw,
  Shirt,
  ShoppingBag,
  Sparkles,
  Tag,
  WifiOff,
} from 'lucide-react';
import { apiRequest, buildQuery } from '../api/client.js';
import { useAuth } from '../context/AuthContext.jsx';
import { useFilters } from '../context/FilterContext.jsx';
import { useToast } from '../context/ToastContext.jsx';
import { useWebSocket } from '../context/WebSocketContext.jsx';
import DressDetailDrawer from '../components/DressDetailDrawer.jsx';
import {
  Button,
  Card,
  EmptyState,
  ErrorState,
  FilterBar,
  KpiCard,
  PageHeader,
  SectionTabs,
  SkeletonDashboard,
  StatusBadge,
} from '../components/ui.jsx';
import {
  ChartCard,
  DonutChart,
  HOUR_DAYPART_COLOR,
  HorizontalBarChart,
  TrendLineChart,
  VerticalBarChart,
} from '../components/Charts.jsx';

const PRIMARY_KPI_IDS = ['total_tagged_garments', 'unique_dresses', 'total_sessions', 'avg_duration'];

const KPI_META = {
  total_tagged_garments: { icon: Tag, label: 'Total Tagged Garments', path: '/admin/products' },
  unique_dresses: { icon: Shirt, label: 'Unique Products Detected', path: '/analytics/preferences' },
  total_sessions: { icon: Layers, label: 'Qualified Product Interactions', path: '/analytics/overview' },
  avg_duration: { icon: Clock, label: 'Average Interaction Duration', path: '/analytics/duration' },
};

const OUTCOME_META = {
  sold_items: { icon: ShoppingBag, path: '/analytics/sessions?outcome=SOLD', dot: 'online' },
  tried_items: { icon: Sparkles, path: '/analytics/sessions?outcome=TRIED', dot: null },
  returned_items: { icon: RotateCcw, path: '/analytics/sessions?outcome=RETURNED', dot: 'warning' },
  unclassified_items: { icon: HelpCircle, path: '/analytics/sessions?outcome=UNCLASSIFIED', dot: null },
};

function capDonutSegments(items = [], maxSegments = 5) {
  if (items.length <= maxSegments) return items;
  const top = items.slice(0, maxSegments);
  const restSessions = items.slice(maxSegments).reduce((sum, item) => sum + (item.sessions || 0), 0);
  if (restSessions > 0) {
    top.push({ label: 'Other', sessions: restSessions });
  }
  return top;
}

export default function ExecutiveDashboard() {
  const navigate = useNavigate();
  const { hasPermission } = useAuth();
  const { filters, updateFilter, resetFilters, catalog } = useFilters();
  const { status: wsStatus, subscribe } = useWebSocket();
  const toast = useToast();

  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [error, setError] = useState('');

  const [trendMode, setTrendMode] = useState('daily');
  const [trendView, setTrendView] = useState('overall');
  const [donutMode, setDonutMode] = useState('engagement');
  const [selectedDressId, setSelectedDressId] = useState(null);

  const loadDashboard = useCallback(async (isRefresh = false) => {
    if (isRefresh) setRefreshing(true);
    else setLoading(true);
    setError('');
    try {
      const qs = buildQuery(filters);
      const execRes = await apiRequest(`/api/analytics/executive${qs}`);
      setData(execRes);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [filters]);

  useEffect(() => {
    loadDashboard(false);
  }, [loadDashboard]);

  useEffect(() => {
    const unsub1 = subscribe('rfid:reader_status', () => loadDashboard(true));
    const unsub2 = subscribe('simulation:state', () => loadDashboard(true));
    return () => {
      unsub1();
      unsub2();
    };
  }, [subscribe, loadDashboard]);

  async function handleQuickExport() {
    setExporting(true);
    try {
      const res = await apiRequest('/api/reports/export', {
        method: 'POST',
        body: { reportType: 'executive_summary', format: 'csv', filters },
        rawResponse: true,
      });
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `retailpulse_executive_overview_${new Date().toISOString().slice(0, 10)}.csv`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      toast.success('Report exported', 'Executive overview summary CSV downloaded.');
    } catch (err) {
      toast.error('Export failed', err.message);
    } finally {
      setExporting(false);
    }
  }

  const primaryKpis = PRIMARY_KPI_IDS
    .map((id) => (data?.kpis || []).find((k) => k.id === id))
    .filter(Boolean);
  const outcomeKpis = data?.outcomeKpis || [];
  const recentEvents = data?.recentEvents || [];
  const sparklineData = (data?.charts?.interactionTrend?.daily || []).slice(-10).map((d) => d.sessions);
  const totalSessions = data?.dataNotice?.totalSessionsCount ?? 0;
  const avail = data?.dataNotice?.dataAvailability || {};

  const trendSeries = data?.charts?.interactionTrend?.[trendMode] || [];
  const trendLabels = trendSeries.map((p) => p.bucket);
  const trendValues = trendSeries.map((p) => p.sessions);
  const hasPreviousComparison = trendMode === 'daily' && Boolean(data?.charts?.interactionTrend?.hasPreviousData);
  const prevDailyRaw = data?.charts?.interactionTrend?.previousDaily || [];
  const prevDailyValues = hasPreviousComparison ? trendLabels.map((_, i) => prevDailyRaw[i]?.sessions ?? null) : [];
  const prevDailyLabels = hasPreviousComparison ? trendLabels.map((_, i) => prevDailyRaw[i]?.bucket || '') : [];

  const deptDailySeries = data?.departmentComparison?.dailySeries || [];
  const topFiveProducts = (data?.charts?.productRanking || []).slice(0, 5);
  const maxTopProductSessions = Math.max(1, ...topFiveProducts.map((p) => p.sessions || 0));
  const topFiveZones = (data?.charts?.zonePerformance || []).slice(0, 5);
  const peakHours = data?.charts?.peakHours || [];
  const peakHourEntry = [...peakHours].sort((a, b) => b.sessions - a.sessions)[0];
  const tzLabel = data?.timezone?.label || 'Boutique Local Time';

  const durationDonut = (data?.charts?.durationDistribution || []).map((d) => ({
    label: d.label.split(' (')[0],
    sessions: d.count || 0,
  }));
  const deptDonut = data?.charts?.departmentDistribution || [];
  const catDonut = capDonutSegments(data?.charts?.categoryDistribution || [], 5);

  const donutItems =
    donutMode === 'engagement'
      ? durationDonut
      : donutMode === 'departments'
        ? deptDonut
        : catDonut;

  const donutColors =
    donutMode === 'departments'
      ? ['#2563EB', '#0D9488']
      : donutMode === 'engagement'
        ? ['#60A5FA', '#2563EB', '#1D4ED8']
        : ['#2563EB', '#0D9488', '#3B82F6', '#F59E0B', '#0284C7', '#94A3B8'];

  const readerStatusCounts = data?.charts?.readerStatus || { online: 0, simulated: 0, warning: 0, offline: 0, disconnected: 0, unknown: 0 };
  const totalConfiguredReaders = Object.values(readerStatusCounts).reduce((a, b) => a + b, 0);

  function renderDiagnosticAction() {
    if (avail.reasonCode === 'invalid_date_range') {
      return (
        <Button variant="secondary" size="sm" icon={RotateCcw} onClick={() => updateFilter({ datePreset: '30d', startDate: '', endDate: '' })}>
          Restore 30-Day Window
        </Button>
      );
    }
    if (avail.reasonCode === 'live_only_no_hardware') {
      return (
        <Button variant="secondary" size="sm" onClick={() => updateFilter({ dataSource: 'all' })}>
          Include Simulated Telemetry
        </Button>
      );
    }
    if (avail.reasonCode === 'no_activity_in_window' && avail.latestSessionAt) {
      return (
        <Button variant="secondary" size="sm" onClick={() => updateFilter({ datePreset: '30d', startDate: '', endDate: '' })}>
          Switch to Last 30 Days
        </Button>
      );
    }
    if (avail.reasonCode === 'filter_no_match') {
      return (
        <Button variant="secondary" size="sm" icon={RotateCcw} onClick={resetFilters}>
          Reset Active Filters
        </Button>
      );
    }
    return (
      <Button variant="secondary" size="sm" onClick={() => navigate('/rfid/events')}>
        Inspect Event Ingestion
      </Button>
    );
  }

  return (
    <div className="space-y-5">
      <SectionTabs section="overview" />

      {/* 1. Compact Page Header and Global Filters */}
      <PageHeader
        title="Executive Overview"
        subtitle="Garment interaction telemetry, zone activity, evidence-based outcomes, and reader health."
        badge={
          <span
            className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-medium border ${
              wsStatus === 'connected'
                ? 'bg-emerald-50 text-[#15803D] border-emerald-200'
                : wsStatus === 'connecting'
                  ? 'bg-amber-50 text-[#B45309] border-amber-200'
                  : 'bg-red-50 text-[#DC2626] border-red-200'
            }`}
          >
            <span
              className={`w-1.5 h-1.5 rounded-full ${
                wsStatus === 'connected'
                  ? 'bg-[#16A34A]'
                  : wsStatus === 'connecting'
                    ? 'bg-[#F59E0B]'
                    : 'bg-[#EF4444]'
              }`}
            />
            {wsStatus === 'connected' ? 'Live Stream Connected' : wsStatus === 'connecting' ? 'Connecting' : 'Disconnected'}
          </span>
        }
        actions={
          <>
            <div className="inline-flex h-9 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-0.5 text-[12px]" role="group" aria-label="Collection filter">
              {[
                { val: '', label: 'All' },
                { val: 'men', label: "Men's Wear" },
                { val: 'women', label: "Women's Wear" },
              ].map((opt) => (
                <button
                  key={opt.val || 'all'}
                  type="button"
                  onClick={() => updateFilter({ department: opt.val })}
                  className={`px-2.5 rounded-md font-medium whitespace-nowrap transition-colors cursor-pointer ${
                    (filters.department || '') === opt.val
                      ? 'bg-[#2563EB] text-white font-semibold shadow-xs'
                      : 'text-[#64748B] hover:text-[#2563EB] hover:bg-[#EFF6FF]'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            <select
              aria-label="Dashboard date range"
              value={filters.datePreset}
              onChange={(e) => updateFilter({ datePreset: e.target.value })}
              className="h-9 px-3 text-[13px] font-medium bg-white hover:bg-[#EFF6FF] hover:border-[#2563EB] border border-[#E2E8F0] rounded-lg text-[#172033] focus:outline-none focus:border-[#2563EB] transition-colors cursor-pointer"
            >
              <option value="today">Today</option>
              <option value="yesterday">Yesterday</option>
              <option value="7d">Last 7 Days</option>
              <option value="30d">Last 30 Days</option>
              <option value="90d">Last 90 Days</option>
              <option value="this_month">This Month</option>
              <option value="previous_month">Previous Month</option>
              <option value="custom">Custom Range</option>
            </select>

            <select
              aria-label="Filter by boutique"
              value={filters.storeId}
              onChange={(e) => updateFilter({ storeId: e.target.value })}
              className="h-9 px-3 text-[13px] font-medium bg-white hover:bg-[#EFF6FF] hover:border-[#2563EB] border border-[#E2E8F0] rounded-lg text-[#172033] focus:outline-none focus:border-[#2563EB] transition-colors cursor-pointer"
            >
              <option value="">All Boutiques</option>
              {catalog.stores.map((s) => (
                <option key={s.id} value={s.id}>{s.name}</option>
              ))}
            </select>

            <Button variant="secondary" icon={RefreshCw} loading={refreshing} onClick={() => loadDashboard(true)}>
              Refresh
            </Button>

            {hasPermission('reports.export') && (
              <Button variant="primary" icon={Download} loading={exporting} onClick={handleQuickExport}>
                Export
              </Button>
            )}
          </>
        }
      />

      <FilterBar showPrimaryDateStore={false} collapsibleAdvanced compact />

      {loading && <SkeletonDashboard />}
      {!loading && error && <ErrorState message={error} onRetry={() => loadDashboard(false)} />}

      {!loading && !error && data && (
        <div className="space-y-5">
          {/* Compact Honest Data Provenance Bar */}
          <div className="bg-white border border-[#E2E8F0] rounded-xl px-4 py-2 flex flex-wrap items-center justify-between gap-2 text-[12px] text-[#64748B]">
            <div className="flex items-center gap-2 min-w-0">
              <Info className="w-4 h-4 text-[#2563EB] shrink-0" aria-hidden="true" />
              <span className="truncate">
                {data.dataNotice.containsSimulatedData
                  ? `Includes ${data.dataNotice.simulatedSessionsCount.toLocaleString()} simulated sessions`
                  : totalSessions > 0
                    ? 'Live RFID hardware telemetry'
                    : 'No qualifying sessions in active window'}
                {' • '}
                <span className="font-mono text-[#2563EB]">{data.range.startIso.slice(0, 10)} to {data.range.endIso.slice(0, 10)}</span>
                {' • Garment handling telemetry only (no shopper identity or unverified POS checkout).'}
              </span>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              {data.dataNotice.containsSimulatedData && (
                <StatusBadge status="warning" label="Simulated Data" />
              )}
              <Button variant="ghost" size="sm" onClick={() => navigate('/kpis')}>
                Formulas <ExternalLink className="w-3 h-3" />
              </Button>
            </div>
          </div>

          {/* 2. Four Primary KPI Cards & Four Outcome KPI Cards */}
          <section aria-label="Primary Key Performance Indicators" className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4 items-stretch">
              {primaryKpis.map((kpi) => {
                const meta = KPI_META[kpi.id] || { icon: Activity, label: kpi.title, path: '/analytics/overview' };
                return (
                  <KpiCard
                    key={kpi.id}
                    title={meta.label}
                    value={kpi.value}
                    subValue={kpi.subValue}
                    changePct={kpi.changePct}
                    unit={kpi.unit}
                    tooltip={kpi.definition}
                    icon={meta.icon}
                    comparisonUnavailableText={totalSessions === 0 ? 'No prior data in range' : 'Comparison unavailable'}
                    sparkline={kpi.id === 'total_sessions' ? sparklineData : []}
                    onClick={() => navigate(meta.path)}
                  />
                );
              })}
            </div>

            {outcomeKpis.length > 0 && (
              <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4 items-stretch" aria-label="Interaction Outcomes">
                {outcomeKpis.map((kpi) => {
                  const meta = OUTCOME_META[kpi.id] || { icon: CheckCircle2, path: '/analytics/sessions', dot: null };
                  return (
                    <KpiCard
                      key={kpi.id}
                      title={kpi.title}
                      value={kpi.value}
                      subValue={kpi.definition}
                      changePct={kpi.changePct}
                      unit={kpi.unit}
                      tooltip={kpi.definition}
                      icon={meta.icon}
                      statusDot={meta.dot}
                      comparisonUnavailableText={totalSessions === 0 ? 'No prior data in range' : 'Comparison unavailable'}
                      onClick={() => navigate(meta.path)}
                    />
                  );
                })}
              </div>
            )}
          </section>

          {/* Compact Empty State when zero qualifying sessions (avoids 5 oversized blank charts) */}
          {totalSessions === 0 ? (
            <EmptyState
              compact
              icon={avail.offlineReaders > 0 && avail.totalReaders === avail.offlineReaders ? WifiOff : AlertTriangle}
              title={
                avail.reasonCode === 'invalid_date_range'
                  ? 'Invalid Custom Date Range'
                  : avail.reasonCode === 'live_only_no_hardware'
                    ? 'No Live Hardware Detections Recorded'
                    : avail.reasonCode === 'filter_no_match'
                      ? 'No Sessions Match Active Attribute Filters'
                      : 'No Qualifying Interaction Activity in Selected Window'
              }
              description={
                avail.reasonMessage ||
                'No valid RFID detections grouped into interaction sessions for the active filter criteria.'
              }
              action={renderDiagnosticAction()}
            />
          ) : (
            <>
              {/* 3. Product Engagement Trend */}
              <ChartCard
                title="Product Engagement Trend"
                subtitle={
                  trendView === 'departments'
                    ? "Daily qualified sessions split across Women's Wear and Men's Wear"
                    : hasPreviousComparison
                      ? `Qualified ${trendMode} sessions vs prior equivalent window (${data.range.prevStartIso.slice(0, 10)} to ${data.range.prevEndIso.slice(0, 10)})`
                      : `Qualified ${trendMode} product interaction sessions`
                }
                exportLabels={trendView === 'departments' ? deptDailySeries.map((d) => d.bucket) : trendLabels}
                exportDatasets={
                  trendView === 'departments'
                    ? [
                        { label: "Women's Wear", data: deptDailySeries.map((d) => d.women) },
                        { label: "Men's Wear", data: deptDailySeries.map((d) => d.men) },
                      ]
                    : [{ label: `${trendMode} Sessions`, data: trendValues }]
                }
                onViewDetails={() => navigate('/analytics/overview')}
                action={
                  <div className="flex items-center gap-2">
                    <div className="inline-flex rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-0.5 text-[11px]">
                      <button
                        type="button"
                        onClick={() => setTrendView('overall')}
                        className={`px-2 py-1 rounded-md font-medium transition-colors cursor-pointer ${
                          trendView === 'overall' ? 'bg-white text-[#2563EB] shadow-xs font-semibold' : 'text-[#64748B] hover:text-[#2563EB]'
                        }`}
                      >
                        Total
                      </button>
                      <button
                        type="button"
                        onClick={() => setTrendView('departments')}
                        className={`px-2 py-1 rounded-md font-medium transition-colors cursor-pointer ${
                          trendView === 'departments' ? 'bg-white text-[#2563EB] shadow-xs font-semibold' : 'text-[#64748B] hover:text-[#2563EB]'
                        }`}
                      >
                        By Collection
                      </button>
                    </div>
                    {trendView === 'overall' && (
                      <div className="inline-flex rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-0.5 text-[11px]">
                        {['daily', 'weekly', 'monthly'].map((m) => (
                          <button
                            key={m}
                            type="button"
                            onClick={() => setTrendMode(m)}
                            className={`px-2 py-1 rounded-md font-medium capitalize transition-colors cursor-pointer ${
                              trendMode === m ? 'bg-white text-[#2563EB] shadow-xs font-semibold' : 'text-[#64748B] hover:text-[#2563EB]'
                            }`}
                          >
                            {m}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                }
              >
                {trendView === 'departments' ? (
                  <TrendLineChart
                    labels={deptDailySeries.map((d) => d.bucket)}
                    yLabel="Qualified Sessions"
                    height={235}
                    onPointClick={() => navigate('/analytics/overview')}
                    datasets={[
                      { label: "Women's Wear", data: deptDailySeries.map((d) => d.women), color: '#2563EB', fill: false },
                      { label: "Men's Wear", data: deptDailySeries.map((d) => d.men), color: '#0D9488', fill: false },
                    ]}
                  />
                ) : trendMode === 'daily' ? (
                  <TrendLineChart
                    labels={trendLabels}
                    yLabel="Qualified Sessions"
                    height={235}
                    priorLabels={prevDailyLabels}
                    onPointClick={() => navigate('/analytics/sessions')}
                    datasets={[
                      { label: 'Current Period', data: trendValues, color: '#2563EB', fill: true },
                      ...(hasPreviousComparison
                        ? [{ label: 'Prior Period', data: prevDailyValues, color: '#94A3B8', dashed: true }]
                        : []),
                    ]}
                  />
                ) : (
                  <VerticalBarChart
                    labels={trendLabels}
                    yLabel="Qualified Sessions"
                    height={235}
                    onBarClick={() => navigate('/analytics/sessions')}
                    datasets={[{ label: `${trendMode} Sessions`, data: trendValues, color: '#2563EB' }]}
                  />
                )}
              </ChartCard>

              {/* 4. Top Five Product Ranking & 5. Engagement Distribution */}
              <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-stretch">
                <Card
                  className="xl:col-span-7 flex flex-col"
                  title="Top Five Product Ranking"
                  subtitle="Leading interacted SKUs with collection, session volume, and average duration"
                  action={
                    <Button variant="ghost" size="sm" onClick={() => navigate('/analytics/preferences')}>
                      All Products <ExternalLink className="w-3.5 h-3.5" />
                    </Button>
                  }
                >
                  {topFiveProducts.length === 0 ? (
                    <EmptyState compact title="No ranked products" description="No product interactions matched this scope." />
                  ) : (
                    <div className="divide-y divide-[#F1F5F9]">
                      {topFiveProducts.map((p) => {
                        const pct = Math.round(((p.sessions || 0) / maxTopProductSessions) * 100);
                        return (
                          <button
                            key={p.id}
                            type="button"
                            onClick={() => setSelectedDressId(p.id)}
                            className="w-full py-2.5 px-2 -mx-2 rounded-lg hover:bg-[#EFF6FF]/65 transition-colors flex items-center justify-between gap-3 text-left cursor-pointer"
                          >
                            <div className="flex items-center gap-3 min-w-0 flex-1">
                              <span className="text-[12px] font-mono font-semibold text-[#64748B] w-5 shrink-0">#{p.rank}</span>
                              {p.image_url ? (
                                <img
                                  src={p.image_url}
                                  alt={p.name}
                                  loading="lazy"
                                  className="w-10 h-10 rounded-lg object-contain border border-[#E2E8F0] bg-white p-0.5 shrink-0"
                                />
                              ) : (
                                <div className="w-10 h-10 rounded-lg bg-[#EFF6FF] text-[#2563EB] flex items-center justify-center shrink-0">
                                  <Shirt className="w-4 h-4" />
                                </div>
                              )}
                              <div className="min-w-0 flex-1">
                                <div className="flex items-center gap-2 min-w-0">
                                  <span className="text-[13px] font-semibold text-[#172033] truncate">{p.name}</span>
                                  <StatusBadge
                                    status={p.department === 'men' ? 'info' : 'success'}
                                    label={p.department === 'men' ? "Men's" : "Women's"}
                                  />
                                </div>
                                <div className="mt-1.5 flex items-center gap-2">
                                  <div className="h-1.5 flex-1 rounded-full bg-[#F1F5F9] overflow-hidden">
                                    <div className="h-full rounded-full bg-[#2563EB]" style={{ width: `${pct}%` }} />
                                  </div>
                                  <span className="text-[11px] font-mono text-[#94A3B8] shrink-0">{p.sku}</span>
                                </div>
                              </div>
                            </div>
                            <div className="text-right shrink-0 pl-2">
                              <div className="text-[13px] font-semibold text-[#2563EB] tabular-nums">{p.sessions} sessions</div>
                              <div className="text-[11px] text-[#64748B] tabular-nums">{p.avg_duration_sec ?? 0}s avg</div>
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </Card>

                <ChartCard
                  className="xl:col-span-5"
                  title="Engagement Distribution"
                  subtitle={
                    donutMode === 'engagement'
                      ? `Short (0–${data.rules.shortMaxSec}s), Medium (${data.rules.shortMaxSec + 1}–${data.rules.mediumMaxSec}s), Long (>${data.rules.mediumMaxSec}s)`
                      : donutMode === 'departments'
                        ? "Session share between Men's Wear and Women's Wear"
                        : 'Session share across leading fashion categories'
                  }
                  exportLabels={donutItems.map((d) => d.label)}
                  exportDatasets={[{ label: 'Sessions', data: donutItems.map((d) => d.sessions) }]}
                  onViewDetails={() => navigate('/analytics/product-engagement')}
                  action={
                    <div className="inline-flex rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-0.5 text-[11px]">
                      {[
                        { key: 'engagement', label: 'Depth' },
                        { key: 'departments', label: 'Collection' },
                        { key: 'categories', label: 'Category' },
                      ].map((opt) => (
                        <button
                          key={opt.key}
                          type="button"
                          onClick={() => setDonutMode(opt.key)}
                          className={`px-2 py-1 rounded-md font-medium transition-colors cursor-pointer ${
                            donutMode === opt.key ? 'bg-white text-[#2563EB] shadow-xs font-semibold' : 'text-[#64748B] hover:text-[#2563EB]'
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  }
                >
                  <DonutChart
                    labels={donutItems.map((d) => d.label)}
                    values={donutItems.map((d) => d.sessions)}
                    colors={donutColors}
                    height={235}
                    onSliceClick={(idx) => {
                      const item = donutItems[idx];
                      if (donutMode === 'departments' && item?.department) {
                        updateFilter({ department: filters.department === item.department ? '' : item.department });
                      } else if (donutMode === 'categories' && item?.category_id) {
                        const cid = String(item.category_id);
                        updateFilter({ categoryId: filters.categoryId === cid ? '' : cid });
                      } else if (donutMode === 'engagement') {
                        navigate('/analytics/product-engagement');
                      }
                    }}
                  />
                </ChartCard>
              </div>

              {/* 6. Store Zone Performance & 7. Peak Interaction Hours */}
              <div className="grid grid-cols-1 xl:grid-cols-2 gap-5 items-stretch">
                <ChartCard
                  title="Store Zone Performance"
                  subtitle="Top 5 zones measured in Qualified Interaction Sessions — click a bar to inspect"
                  exportLabels={topFiveZones.map((z) => z.name)}
                  exportDatasets={[{ label: 'Qualified Interaction Sessions', data: topFiveZones.map((z) => z.sessions) }]}
                  onViewDetails={() => navigate('/stores/zone-performance')}
                >
                  <HorizontalBarChart
                    labels={topFiveZones.map((z) => z.name)}
                    values={topFiveZones.map((z) => z.sessions)}
                    label="Qualified Interaction Sessions"
                    colors={['#1D4ED8', '#2563EB', '#3B82F6', '#60A5FA', '#93C5FD']}
                    height={240}
                    onBarClick={(idx) => {
                      const z = topFiveZones[idx];
                      if (z) {
                        updateFilter({ zoneId: String(z.id) });
                        navigate('/stores/zone-performance');
                      }
                    }}
                  />
                </ChartCard>

                <ChartCard
                  title={`Peak Interaction Hours (${tzLabel})`}
                  subtitle={
                    peakHourEntry?.sessions > 0
                      ? `Busiest hour at ${peakHourEntry.label} local time (${peakHourEntry.sessions} sessions)`
                      : `Hourly activity in boutique configured timezone (${tzLabel})`
                  }
                  exportLabels={peakHours.map((h) => h.label)}
                  exportDatasets={[{ label: 'Qualified Sessions', data: peakHours.map((h) => h.sessions) }]}
                  onViewDetails={() => navigate('/bi/peak-hours')}
                >
                  <div className="space-y-3">
                    <VerticalBarChart
                      labels={peakHours.map((h) => h.label)}
                      yLabel="Qualified Sessions"
                      height={180}
                      datasets={[
                        {
                          label: 'Hourly Sessions',
                          data: peakHours.map((h) => h.sessions),
                          colors: peakHours.map((h) => HOUR_DAYPART_COLOR(h.hour)),
                        },
                      ]}
                    />
                    <div className="grid grid-cols-3 gap-2.5 pt-1 border-t border-[#F1F5F9]">
                      {(data.charts.dayparts || []).map((dp) => (
                        <div key={dp.label} className="px-2.5 py-1.5 rounded-lg bg-[#F8FAFC] border border-[#E2E8F0]">
                          <span className="text-[11px] text-[#64748B] block truncate">{dp.label}</span>
                          <span className="text-[13px] font-semibold text-[#172033] tabular-nums">{dp.sessions}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                </ChartCard>
              </div>
            </>
          )}

          {/* 8. Recent RFID Events & Reader Health */}
          <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-stretch">
            <Card
              className="xl:col-span-7"
              title="Recent RFID Events"
              subtitle="Latest valid detections with pipeline provenance (Simulated vs Physical)"
              action={
                <Button variant="ghost" size="sm" onClick={() => navigate('/rfid/events')}>
                  Full Event Log <ExternalLink className="w-3.5 h-3.5" />
                </Button>
              }
            >
              {recentEvents.length === 0 ? (
                <EmptyState compact title="No recent RFID events" description="No valid RFID detections recorded in this filter scope." />
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-[12px]">
                    <thead>
                      <tr className="border-b border-[#E2E8F0] text-[#64748B]">
                        <th className="py-2 pr-3 font-semibold">Timestamp</th>
                        <th className="py-2 pr-3 font-semibold">Garment / EPC</th>
                        <th className="py-2 pr-3 font-semibold">Zone</th>
                        <th className="py-2 pr-3 font-semibold">Reader</th>
                        <th className="py-2 font-semibold text-right">Source</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#F1F5F9]">
                      {recentEvents.slice(0, 8).map((ev) => (
                        <tr key={ev.id} className="hover:bg-[#F8FAFC]">
                          <td className="py-2 pr-3 font-mono text-[11px] text-[#64748B] whitespace-nowrap">
                            {ev.event_timestamp?.slice(0, 19).replace('T', ' ')}
                          </td>
                          <td className="py-2 pr-3 min-w-0">
                            <div className="font-medium text-[#172033] truncate max-w-[200px]">{ev.product_name || ev.tag_epc}</div>
                            <div className="text-[11px] font-mono text-[#94A3B8]">{ev.tag_epc}</div>
                          </td>
                          <td className="py-2 pr-3 text-[#475569] whitespace-nowrap">
                            {ev.zone_code ? `${ev.zone_code} — ${ev.zone_name}` : ev.zone_name || '—'}
                          </td>
                          <td className="py-2 pr-3 font-mono text-[11px] text-[#475569] whitespace-nowrap">{ev.reader_code}</td>
                          <td className="py-2 text-right whitespace-nowrap">
                            <StatusBadge
                              status={ev.pipeline === 'physical' ? 'online' : 'simulated'}
                              label={ev.data_source_label || (ev.is_simulated ? 'SIMULATED' : 'PHYSICAL')}
                            />
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </Card>

            <Card
              className="xl:col-span-5"
              title="RFID Reader Health"
              subtitle={`${totalConfiguredReaders} configured readers across synthetic & physical pipelines`}
              action={
                <Button variant="secondary" size="sm" onClick={() => navigate('/rfid/readers')}>
                  Inspect Fleet <ExternalLink className="w-3.5 h-3.5" />
                </Button>
              }
            >
              <div className="flex flex-wrap items-center gap-2 mb-4">
                <StatusBadge status="online" label={`${readerStatusCounts.online || 0} Online`} />
                <StatusBadge status="simulated" label={`${readerStatusCounts.simulated || 0} Simulated`} />
                <StatusBadge status="offline" label={`${readerStatusCounts.offline || 0} Offline`} />
                <StatusBadge status="disconnected" label={`${readerStatusCounts.disconnected || 0} Disconnected`} />
                <StatusBadge status="unknown" label={`${readerStatusCounts.unknown || 0} Unknown`} />
              </div>

              <div className="divide-y divide-[#F1F5F9]">
                {(data.charts.readers || []).slice(0, 6).map((r) => (
                  <div key={r.id} className="py-2.5 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <div className="text-[12.5px] font-semibold text-[#172033] truncate">{r.name}</div>
                      <div className="text-[11px] text-[#64748B] truncate">
                        <span className="font-mono">{r.reader_code}</span> • {r.zone_code ? `${r.zone_code} ${r.zone_name}` : r.zone_name || 'Multi-zone'}
                      </div>
                    </div>
                    <StatusBadge status={r.status} label={r.status} />
                  </div>
                ))}
              </div>
            </Card>
          </div>
        </div>
      )}

      <DressDetailDrawer productId={selectedDressId} onClose={() => setSelectedDressId(null)} />
    </div>
  );
}
