import React, { useCallback, useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  Activity,
  ArrowRight,
  Clock,
  Download,
  FileSpreadsheet,
  Image as ImageIcon,
  Layers,
  Play,
  Radar,
  Radio,
  RefreshCw,
  RotateCcw,
  Settings2,
  ShieldAlert,
  Tag,
  Wifi,
  WifiOff,
  Zap,
} from 'lucide-react';
import { apiRequest, buildQuery } from '../api/client.js';
import { useAuth } from '../context/AuthContext.jsx';
import { useFilters } from '../context/FilterContext.jsx';
import { useToast } from '../context/ToastContext.jsx';
import {
  Button,
  Card,
  DataTable,
  ErrorState,
  KpiCard,
  Modal,
  PageHeader,
  SectionTabs,
  SkeletonDashboard,
  StatusBadge,
} from '../components/ui.jsx';
import {
  CHART_PALETTE,
  ChartCard,
  HorizontalBarChart,
  TrendLineChart,
} from '../components/Charts.jsx';

const PAGE_TABS = [
  { id: 'overview', label: 'Overview' },
  { id: 'events', label: 'Live Events' },
  { id: 'zones', label: 'Zone Analytics' },
  { id: 'config', label: 'Configuration' },
];

const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

const ZONE_TONE = (ratio) => {
  if (ratio >= 0.75) return 'bg-[#1E40AF] text-white border-[#1E40AF]';
  if (ratio >= 0.45) return 'bg-[#2563EB] text-white border-[#2563EB]';
  if (ratio >= 0.2) return 'bg-[#DBEAFE] text-[#172033] border-[#93C5FD]';
  return 'bg-[#F8FAFC] text-[#172033] border-[#E2E8F0]';
};

const KPI_ICONS = {
  total_detections: Radio,
  unique_tags: Tag,
  qualified_sessions: Layers,
  avg_interaction_duration: Clock,
};

function formatUtcTimestamp(ts) {
  return ts ? `${ts.slice(0, 19).replace('T', ' ')} UTC` : '—';
}

export default function OverheadRfidIntelligencePage() {
  const { hasPermission } = useAuth();
  const { filters: globalFilters, updateFilter: updateGlobalFilter, resetFilters: resetGlobalFilters } = useFilters();
  const toast = useToast();
  const [searchParams, setSearchParams] = useSearchParams();

  const rawTab = searchParams.get('tab');
  const activeTab = PAGE_TABS.some((t) => t.id === rawTab) ? rawTab : 'overview';

  function setActiveTab(tabId) {
    const next = new URLSearchParams(searchParams);
    if (tabId === 'overview') next.delete('tab');
    else next.set('tab', tabId);
    setSearchParams(next, { replace: true });
  }

  const [localFilters, setLocalFilters] = useState({
    zoneId: '',
    readerId: '',
    movementType: '',
  });

  const filters = {
    datePreset: globalFilters.datePreset || '30d',
    startDate: globalFilters.startDate || '',
    endDate: globalFilters.endDate || '',
    storeId: globalFilters.storeId || '',
    department: globalFilters.department || '',
    categoryId: globalFilters.categoryId || '',
    dataSource: globalFilters.dataSource || 'all',
    ...localFilters,
  };

  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');
  const [selectedReaderId, setSelectedReaderId] = useState('');

  // Hardware installation photo (.png -> .jpg -> honest waiting placeholder)
  const [imgSrc, setImgSrc] = useState('/images/overhead/skanixa-zx-oh.png');
  const [imgMissing, setImgMissing] = useState(false);

  // Simulation Modal
  const [simModalOpen, setSimModalOpen] = useState(false);
  const [simBusy, setSimBusy] = useState(false);
  const [simDept, setSimDept] = useState('');
  const [simScenario, setSimScenario] = useState('mixed');
  const [simCount, setSimCount] = useState(12);
  const [lastSimRun, setLastSimRun] = useState(null);

  const [exportReportType, setExportReportType] = useState('overhead_zone_activity');
  const [exporting, setExporting] = useState('');

  const loadData = useCallback(
    async (isRefresh = false) => {
      if (isRefresh) setRefreshing(true);
      else setLoading(true);
      setError('');
      try {
        const res = await apiRequest(`/api/analytics/overhead${buildQuery(filters)}`);
        setData(res);
      } catch (err) {
        setError(err.message);
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [
      filters.datePreset,
      filters.startDate,
      filters.endDate,
      filters.storeId,
      filters.department,
      filters.categoryId,
      filters.dataSource,
      filters.zoneId,
      filters.readerId,
      filters.movementType,
    ]
  );

  useEffect(() => {
    loadData(false);
  }, [loadData]);

  function updateFilter(patch) {
    const sharedKeys = ['datePreset', 'startDate', 'endDate', 'storeId', 'department', 'categoryId', 'dataSource'];
    const sharedPatch = {};
    const localPatch = {};
    for (const [k, v] of Object.entries(patch)) {
      if (sharedKeys.includes(k)) sharedPatch[k] = v;
      else localPatch[k] = v;
    }
    if (Object.keys(sharedPatch).length > 0) updateGlobalFilter(sharedPatch);
    setLocalFilters((prev) => {
      const next = { ...prev, ...localPatch };
      if (patch.storeId !== undefined && patch.storeId !== globalFilters.storeId) {
        next.zoneId = '';
        next.readerId = '';
      }
      return next;
    });
  }

  function resetFilters() {
    resetGlobalFilters();
    setLocalFilters({ zoneId: '', readerId: '', movementType: '' });
  }

  async function handleSimulationAction(actionPayload) {
    setSimBusy(true);
    try {
      const res = await apiRequest('/api/analytics/overhead/simulation', {
        method: 'POST',
        body: actionPayload,
      });
      if (res.enabled === false) {
        setLastSimRun(null);
        toast.info('Overhead simulation disabled', 'Simulated Skanixa ZX-OH detections cleared.');
      } else if (res.emitted) {
        setLastSimRun(res);
        toast.success('Demo telemetry generated', `Added ${res.emitted} simulated Skanixa ZX-OH detection events.`);
      } else if (res.reseeded) {
        toast.success('Demo telemetry reseeded', 'Refreshed 42-day simulated Skanixa ZX-OH history.');
      } else {
        toast.success('Simulation enabled', 'Demo Skanixa ZX-OH telemetry is active.');
      }
      await loadData(true);
    } catch (err) {
      toast.error('Simulation failed', err.message);
    } finally {
      setSimBusy(false);
    }
  }

  async function handleExport(format) {
    setExporting(format);
    try {
      const res = await apiRequest('/api/reports/export', {
        method: 'POST',
        body: { reportType: exportReportType, format, filters },
        rawResponse: true,
      });
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${exportReportType}.${format}`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      toast.success('Overhead report exported', `${exportReportType}.${format} downloaded.`);
    } catch (err) {
      toast.error('Export failed', err.message);
    } finally {
      setExporting('');
    }
  }

  const simActive = Boolean(data?.dataNotice?.containsSimulatedData);
  const simEnabled = Boolean(data?.dataNotice?.simulationEnabled);
  const liveCount = data?.dataNotice?.liveDetectionsCount || 0;
  const zonesList = data?.filtersMeta?.zones || [];
  const readersList = data?.filtersMeta?.readers || [];
  const readerPerformance = data?.zonePerformance?.readerPerformance || [];
  const selectedReader =
    readerPerformance.find((r) => String(r.id) === String(selectedReaderId)) || readerPerformance[0] || null;
  const recentDetections = data?.recentDetections || [];
  const overviewKpis = data?.overviewKpis || data?.kpis || [];
  const zoneComparison = data?.zonePerformance?.comparison || [];
  const movementTrend = data?.movement?.trend || [];

  const onlineReadersCount = readerPerformance.filter((r) => r.status === 'online').length;
  const warningReadersCount = readerPerformance.filter((r) => r.status === 'warning').length;
  const offlineReadersCount = readerPerformance.filter((r) => r.status === 'offline').length;

  const isReaderLive = Boolean(selectedReader && selectedReader.is_simulated === 0 && liveCount > 0);
  const connectionStatusLabel = isReaderLive
    ? selectedReader.status
    : 'Not Connected (Simulation)';
  const operatingModeLabel = isReaderLive
    ? 'Live Hardware Stream'
    : simEnabled
      ? 'Simulation (DEMO DATA)'
      : 'Standby (Unconnected)';

  const hasActiveFilter = Boolean(
    filters.department ||
      filters.zoneId ||
      filters.storeId ||
      filters.readerId ||
      filters.movementType ||
      filters.dataSource !== 'all' ||
      filters.datePreset !== '30d'
  );

  const selectCls =
    'h-8 px-2.5 text-[12px] font-medium bg-[#F8FAFC] hover:bg-[#EFF6FF] border border-[#E2E8F0] hover:border-[#2563EB] rounded-lg text-[#172033] focus:outline-none focus:border-[#2563EB] transition-colors cursor-pointer';

  const matrixMap = new Map();
  let maxHeatCell = 1;
  (data?.zonePerformance?.timeMatrix || []).forEach((c) => {
    matrixMap.set(`${c.dow}-${c.hour}`, c.detections);
    if (c.detections > maxHeatCell) maxHeatCell = c.detections;
  });

  const fittingSummary = data?.fittingRoom?.summary || {};
  const fittingTrend = data?.fittingRoom?.trend || [];
  const deptActivity = data?.movement?.departmentActivity || [];
  const catActivity = data?.movement?.categoryActivity || [];
  const transitionMatrix = data?.movement?.transitionMatrix || [];
  const topMovedProducts = data?.movement?.topProducts || [];

  return (
    <div className="space-y-4">
      <SectionTabs section="rfid" />

      {/* Minimal Header */}
      <PageHeader
        title="Overhead RFID Intelligence"
        subtitle="Skanixa ZX-OH zone telemetry and device monitoring"
        badge={
          <div className="flex items-center gap-2">
            <StatusBadge status="info" label="Skanixa ZX-OH" />
            {simActive && <StatusBadge status="warning" label="DEMO DATA" />}
          </div>
        }
        actions={
          <div className="flex items-center gap-2">
            {hasPermission('rfid.ingest') && (
              <Button variant="primary" size="md" icon={Play} onClick={() => setSimModalOpen(true)}>
                Launch RFID Simulation
              </Button>
            )}
            <Button variant="secondary" size="md" icon={RefreshCw} loading={refreshing} onClick={() => loadData(true)}>
              Refresh
            </Button>
          </div>
        }
      />

      {/* Four Page-Level Tabs & Single Compact Filter Strip */}
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
        <div
          role="tablist"
          aria-label="Overhead RFID sections"
          className="inline-flex flex-wrap items-center gap-1 bg-white border border-[#E2E8F0] rounded-xl p-1 shadow-[0_1px_2px_rgba(15,23,42,0.03)] self-start"
        >
          {PAGE_TABS.map((tab) => {
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                role="tab"
                type="button"
                aria-selected={active}
                onClick={() => setActiveTab(tab.id)}
                className={`px-3.5 py-1.5 rounded-lg text-[12.5px] font-medium transition-colors cursor-pointer whitespace-nowrap ${
                  active
                    ? 'bg-[#2563EB] text-white font-semibold shadow-xs'
                    : 'text-[#64748B] hover:bg-[#EFF6FF] hover:text-[#2563EB]'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center gap-2 bg-white border border-[#E2E8F0] rounded-xl px-3 py-1.5 shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
          <select
            aria-label="Date range filter"
            value={filters.datePreset}
            onChange={(e) => updateFilter({ datePreset: e.target.value })}
            className={selectCls}
          >
            <option value="today">Today</option>
            <option value="yesterday">Yesterday</option>
            <option value="7d">Last 7 Days</option>
            <option value="30d">Last 30 Days</option>
            <option value="90d">Last 90 Days</option>
            <option value="this_month">This Month</option>
            <option value="custom">Custom Range</option>
          </select>

          {filters.datePreset === 'custom' && (
            <div className="flex items-center gap-1.5">
              <input
                type="date"
                aria-label="Start date"
                value={filters.startDate}
                onChange={(e) => updateFilter({ startDate: e.target.value })}
                className="h-8 px-2 text-[12px] border border-[#E2E8F0] rounded-lg bg-[#F8FAFC]"
              />
              <span className="text-[11px] text-[#94A3B8]">to</span>
              <input
                type="date"
                aria-label="End date"
                value={filters.endDate}
                onChange={(e) => updateFilter({ endDate: e.target.value })}
                className="h-8 px-2 text-[12px] border border-[#E2E8F0] rounded-lg bg-[#F8FAFC]"
              />
            </div>
          )}

          <select
            aria-label="Store filter"
            value={filters.storeId}
            onChange={(e) => updateFilter({ storeId: e.target.value })}
            className={selectCls}
          >
            <option value="">All Boutiques</option>
            {(data?.filtersMeta?.stores || []).map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>

          <select
            aria-label="Zone filter"
            value={filters.zoneId}
            onChange={(e) => updateFilter({ zoneId: e.target.value })}
            className={selectCls}
          >
            <option value="">All Zones</option>
            {zonesList.map((z) => (
              <option key={z.id} value={z.id}>
                {z.store_name ? `${z.name} (${z.store_name.split(' ')[0]})` : z.name}
              </option>
            ))}
          </select>

          <select
            aria-label="Collection filter"
            value={filters.department}
            onChange={(e) => updateFilter({ department: e.target.value })}
            className={selectCls}
          >
            <option value="">All Collections</option>
            <option value="men">Men&apos;s Wear</option>
            <option value="women">Women&apos;s Wear</option>
          </select>

          {hasActiveFilter && (
            <Button variant="ghost" size="sm" icon={RotateCcw} onClick={resetFilters}>
              Reset
            </Button>
          )}
        </div>
      </div>

      {loading && <SkeletonDashboard />}
      {!loading && error && <ErrorState message={error} onRetry={() => loadData(false)} />}

      {/* ================= TAB 1: OVERVIEW (STRICTLY 8 ELEMENTS) ================= */}
      {!loading && !error && data && activeTab === 'overview' && (
        <div className="space-y-4">
          {/* Sections 1, 2, 3 & 5: Compact Device Header + Installation Image + Device Identification/Status + Compact Reader Health */}
          <Card>
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-center">
              {/* 2. Main Device Installation Image */}
              <div className="lg:col-span-4">
                {!imgMissing ? (
                  <div className="rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-2 overflow-hidden flex items-center justify-center">
                    <img
                      src={imgSrc}
                      alt="Skanixa ZX-OH Overhead RFID installation"
                      onError={() => {
                        if (imgSrc.endsWith('.png')) setImgSrc('/images/overhead/skanixa-zx-oh.jpg');
                        else setImgMissing(true);
                      }}
                      className="w-full h-auto max-h-[190px] object-contain rounded-lg"
                    />
                  </div>
                ) : (
                  <div className="rounded-xl border border-dashed border-[#BFDBFE] bg-[#F8FAFC] p-4 text-center flex flex-col items-center justify-center min-h-[170px]">
                    <div className="w-10 h-10 rounded-xl bg-[#EFF6FF] text-[#2563EB] flex items-center justify-center mb-2">
                      <ImageIcon className="w-5 h-5" aria-hidden="true" />
                    </div>
                    <p className="text-[13px] font-semibold text-[#172033]">Skanixa ZX-OH Hardware View</p>
                    <p className="text-[11px] text-[#64748B] mt-1 max-w-xs">
                      Place device photo at <code className="font-mono text-[#2563EB]">/images/overhead/skanixa-zx-oh.png</code>
                    </p>
                  </div>
                )}
              </div>

              {/* 1, 3 & 5: Device Header, Identification, Connection Status, and Compact Reader Health */}
              <div className="lg:col-span-8 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[#F1F5F9]">
                  <div className="flex items-center gap-2 min-w-0">
                    <Radar className="w-4 h-4 text-[#2563EB] shrink-0" aria-hidden="true" />
                    <h2 className="text-[15px] font-semibold text-[#172033] truncate">
                      Overhead RFID Intelligence · Skanixa ZX-OH
                    </h2>
                  </div>

                  <div className="flex items-center gap-2">
                    {readerPerformance.length > 0 && (
                      <select
                        aria-label="Select overhead RFID device"
                        value={selectedReader?.id || ''}
                        onChange={(e) => setSelectedReaderId(e.target.value)}
                        className={selectCls}
                      >
                        {readerPerformance.map((r) => (
                          <option key={r.id} value={r.id}>
                            {r.reader_code} — {r.primary_zone_name || r.name}
                          </option>
                        ))}
                      </select>
                    )}
                    <StatusBadge
                      status={isReaderLive ? 'online' : 'warning'}
                      label={isReaderLive ? 'Connected' : 'Demo Mode'}
                    />
                  </div>
                </div>

                {/* 3. Device Identification and Connection Status */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-[12px]">
                  <div className="p-2.5 rounded-lg bg-[#F8FAFC] border border-[#E2E8F0]">
                    <span className="text-[11px] text-[#64748B] block">Device ID</span>
                    <span className="font-mono font-semibold text-[#172033] mt-0.5 block truncate">
                      {selectedReader?.reader_code || 'Unassigned'}
                    </span>
                  </div>
                  <div className="p-2.5 rounded-lg bg-[#F8FAFC] border border-[#E2E8F0]">
                    <span className="text-[11px] text-[#64748B] block">Device Location</span>
                    <span className="font-semibold text-[#172033] mt-0.5 block truncate">
                      {selectedReader ? `${selectedReader.store_name} · ${selectedReader.primary_zone_name || 'Zone'}` : 'Unassigned'}
                    </span>
                  </div>
                  <div className="p-2.5 rounded-lg bg-[#F8FAFC] border border-[#E2E8F0]">
                    <span className="text-[11px] text-[#64748B] block">Connection Status</span>
                    <span className="font-semibold text-[#172033] mt-0.5 block truncate">
                      {connectionStatusLabel}
                    </span>
                  </div>
                  <div className="p-2.5 rounded-lg bg-[#F8FAFC] border border-[#E2E8F0]">
                    <span className="text-[11px] text-[#64748B] block">Operating Mode</span>
                    <span className="font-semibold text-[#2563EB] mt-0.5 block truncate">
                      {operatingModeLabel}
                    </span>
                  </div>
                </div>

                {/* 5. Compact RFID Reader Health (Single compact bar, never repeated on Overview) */}
                <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-lg bg-[#F8FAFC] border border-[#E2E8F0] text-[12px]">
                  <div className="flex items-center gap-2 text-[#172033] font-medium">
                    {isReaderLive ? (
                      <Wifi className="w-3.5 h-3.5 text-[#16A34A]" aria-hidden="true" />
                    ) : (
                      <WifiOff className="w-3.5 h-3.5 text-[#F59E0B]" aria-hidden="true" />
                    )}
                    <span>RFID Reader Health</span>
                    <span className="text-[11px] text-[#64748B] font-normal">
                      ({liveCount > 0 ? 'Live Fleet' : 'Simulated Fleet'})
                    </span>
                  </div>
                  <div className="flex items-center gap-3 tabular-nums">
                    <StatusBadge status="online" label={`Online: ${onlineReadersCount}`} />
                    <StatusBadge status="warning" label={`Warning: ${warningReadersCount}`} />
                    <StatusBadge status="offline" label={`Offline: ${offlineReadersCount}`} />
                  </div>
                </div>
              </div>
            </div>
          </Card>

          {/* 4. Four Primary KPI Cards */}
          <section aria-label="Overhead RFID Overview KPIs" className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {overviewKpis.map((kpi) => {
              const Icon = KPI_ICONS[kpi.id] || Activity;
              return (
                <KpiCard
                  key={kpi.id}
                  title={kpi.title}
                  value={kpi.value}
                  changePct={kpi.changePct}
                  unit={kpi.unit}
                  tooltip={kpi.definition}
                  icon={Icon}
                />
              );
            })}
          </section>

          {/* 6. Exactly Two Charts: RFID Detection Activity & Zone Performance */}
          <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
            <ChartCard
              className="xl:col-span-7"
              title="RFID Detection Activity"
              subtitle="Daily overhead RFID tag reads across selected date range"
              exportLabels={movementTrend.map((m) => m.date)}
              exportDatasets={[{ label: 'RFID Detections', data: movementTrend.map((m) => m.detections) }]}
              action={
                <select
                  aria-label="Chart date range"
                  value={filters.datePreset}
                  onChange={(e) => updateFilter({ datePreset: e.target.value })}
                  className={selectCls}
                >
                  <option value="today">Today</option>
                  <option value="7d">7 Days</option>
                  <option value="30d">30 Days</option>
                  <option value="90d">90 Days</option>
                </select>
              }
            >
              <TrendLineChart
                labels={movementTrend.map((m) => m.date)}
                yLabel="RFID Detections (reads)"
                height={240}
                datasets={[
                  {
                    label: 'RFID Detections',
                    data: movementTrend.map((m) => m.detections),
                    color: '#2563EB',
                    fill: false,
                  },
                ]}
              />
            </ChartCard>

            <ChartCard
              className="xl:col-span-5"
              title="Zone Performance"
              subtitle="Total RFID detections across configured retail zones"
              exportLabels={zoneComparison.map((z) => z.name)}
              exportDatasets={[{ label: 'RFID Detections', data: zoneComparison.map((z) => z.detection_count) }]}
            >
              <HorizontalBarChart
                labels={zoneComparison.map((z) => z.name)}
                values={zoneComparison.map((z) => z.detection_count)}
                label="RFID Detections (reads)"
                color="#2563EB"
                height={240}
              />
            </ChartCard>
          </div>

          {/* 7. One Compact Recent RFID Events Table (Latest 8 events + View All link) */}
          <Card
            title="Recent RFID Events"
            subtitle="Latest overhead RFID reads (maximum 8 shown)"
            action={
              <button
                type="button"
                onClick={() => setActiveTab('events')}
                className="inline-flex items-center gap-1.5 text-[12.5px] font-semibold text-[#2563EB] hover:text-[#1D4ED8] transition-colors cursor-pointer"
              >
                <span>View All Events</span>
                <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            }
          >
            <DataTable
              enableColumnToggle={false}
              rows={recentDetections.slice(0, 8)}
              emptyTitle="No overhead RFID events recorded"
              emptyDescription="Adjust date/zone filters or launch simulation to verify detection events."
              columns={[
                {
                  key: 'event_timestamp',
                  label: 'Timestamp',
                  render: (r) => <span className="text-[12px] text-[#64748B] whitespace-nowrap">{formatUtcTimestamp(r.event_timestamp)}</span>,
                },
                {
                  key: 'epc',
                  label: 'RFID Tag ID',
                  render: (r) => <span className="font-mono text-[12px] text-[#172033]">{r.epc}</span>,
                },
                {
                  key: 'product_name',
                  label: 'Product',
                  render: (r) => (
                    <span className="font-medium text-[#172033] block truncate max-w-[210px]">{r.product_name}</span>
                  ),
                },
                {
                  key: 'zone_name',
                  label: 'Zone',
                  render: (r) => <span className="text-[12.5px] text-[#172033]">{r.zone_name}</span>,
                },
                {
                  key: 'reader_code',
                  label: 'Reader',
                  render: (r) => <span className="font-mono text-[12px] text-[#2563EB]">{r.reader_code}</span>,
                },
                {
                  key: 'movement_type',
                  label: 'Status',
                  render: (r) => (
                    <StatusBadge
                      status={r.is_simulated ? 'warning' : 'online'}
                      label={`${r.movement_type.replaceAll('_', ' ')}${r.is_simulated ? ' · DEMO' : ''}`}
                    />
                  ),
                },
              ]}
            />
          </Card>
        </div>
      )}

      {/* ================= TAB 2: LIVE EVENTS ================= */}
      {!loading && !error && data && activeTab === 'events' && (
        <div className="space-y-4">
          <div className="bg-white border border-[#E2E8F0] rounded-xl px-4 py-3 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <select
                aria-label="Filter events by reader"
                value={filters.readerId}
                onChange={(e) => updateFilter({ readerId: e.target.value })}
                className={selectCls}
              >
                <option value="">All Skanixa ZX-OH Readers</option>
                {readersList.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.reader_code} — {r.primary_zone_name || r.name}
                  </option>
                ))}
              </select>
              <select
                aria-label="Filter events by movement type"
                value={filters.movementType}
                onChange={(e) => updateFilter({ movementType: e.target.value })}
                className={selectCls}
              >
                <option value="">All Event Types</option>
                <option value="presence">Zone Presence</option>
                <option value="entry">Fitting Room Entry</option>
                <option value="exit">Zone Exit</option>
                <option value="return_to_display">Return to Display</option>
                <option value="transfer">Cross-Zone Transfer</option>
              </select>
              <select
                aria-label="Filter events by data source"
                value={filters.dataSource}
                onChange={(e) => updateFilter({ dataSource: e.target.value })}
                className={selectCls}
              >
                <option value="all">Source: All Telemetry</option>
                <option value="simulated">DEMO DATA Only</option>
                <option value="live">Live Hardware Only</option>
              </select>
            </div>

            {hasPermission('reports.export') && (
              <div className="flex flex-wrap items-center gap-2">
                <select
                  aria-label="Overhead export dataset"
                  value={exportReportType}
                  onChange={(e) => setExportReportType(e.target.value)}
                  className={selectCls}
                >
                  <option value="overhead_detection_summary">Export: Detection Summary</option>
                  <option value="overhead_product_movement">Export: Product Movement</option>
                  <option value="overhead_zone_activity">Export: Zone Activity</option>
                  <option value="overhead_fitting_room">Export: Fitting Room</option>
                </select>
                <Button variant="tertiary" size="sm" icon={FileSpreadsheet} loading={exporting === 'xlsx'} onClick={() => handleExport('xlsx')}>
                  Excel
                </Button>
                <Button variant="tertiary" size="sm" icon={Download} loading={exporting === 'csv'} onClick={() => handleExport('csv')}>
                  CSV
                </Button>
              </div>
            )}
          </div>

          <Card
            title="Live & Recent Overhead RFID Events"
            subtitle={`Showing latest ${recentDetections.length} events matching active filters (${data.dataNotice.liveDetectionsCount} live hardware reads, ${data.dataNotice.simulatedDetectionsCount} demo reads)`}
            action={
              simActive ? <StatusBadge status="warning" label="DEMO DATA" /> : <StatusBadge status="online" label="Live Hardware" />
            }
          >
            <DataTable
              enableColumnToggle={false}
              rows={recentDetections}
              emptyTitle="No overhead detection events recorded"
              emptyDescription="Launch RFID Simulation or POST live reader events to /api/analytics/overhead/ingest."
              columns={[
                {
                  key: 'event_timestamp',
                  label: 'Timestamp',
                  render: (r) => <span className="text-[12px] text-[#64748B] whitespace-nowrap">{formatUtcTimestamp(r.event_timestamp)}</span>,
                },
                { key: 'epc', label: 'RFID Tag ID', render: (r) => <span className="font-mono text-[12px]">{r.epc}</span> },
                {
                  key: 'product_name',
                  label: 'Product',
                  render: (r) => (
                    <div>
                      <span className="font-medium text-[#172033] block">{r.product_name}</span>
                      <span className="text-[11px] font-mono text-[#64748B]">{r.sku}</span>
                    </div>
                  ),
                },
                {
                  key: 'department',
                  label: 'Collection',
                  render: (r) => (
                    <StatusBadge
                      status={r.department === 'men' ? 'info' : 'success'}
                      label={r.department === 'men' ? "Men's Wear" : "Women's Wear"}
                    />
                  ),
                },
                { key: 'zone_name', label: 'Zone', render: (r) => <span className="font-medium text-[#172033]">{r.zone_name}</span> },
                { key: 'reader_code', label: 'Reader', render: (r) => <span className="font-mono text-[12px] text-[#2563EB]">{r.reader_code}</span> },
                { key: 'movement_type', label: 'Status', render: (r) => <span className="capitalize text-[12px]">{r.movement_type.replaceAll('_', ' ')}</span> },
                { key: 'dwell_sec', label: 'Dwell', align: 'right', render: (r) => `${r.dwell_sec}s` },
                {
                  key: 'is_simulated',
                  label: 'Source',
                  render: (r) => (
                    <StatusBadge status={r.is_simulated ? 'warning' : 'online'} label={r.is_simulated ? 'DEMO DATA' : 'Live'} />
                  ),
                },
              ]}
            />
          </Card>
        </div>
      )}

      {/* ================= TAB 3: ZONE ANALYTICS ================= */}
      {!loading && !error && data && activeTab === 'zones' && (
        <div className="space-y-4">
          <Card
            title="Retail Zone Floor Plan"
            subtitle="Click any zone tile to filter metrics. Ceiling telemetry measures zone presence and cross-zone transitions."
          >
            <div className="space-y-4">
              {Array.from(new Set(zonesList.map((z) => z.store_name))).map((storeName) => {
                const storeZones = zonesList.filter((z) => z.store_name === storeName);
                return (
                  <div key={storeName} className="p-4 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC]">
                    <div className="flex items-center justify-between mb-3">
                      <span className="text-[13px] font-semibold text-[#172033]">{storeName}</span>
                      <span className="text-[11px] text-[#64748B]">{storeZones.length} overhead zones</span>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                      {storeZones.map((z) => {
                        const isSelected = String(filters.zoneId) === String(z.id);
                        return (
                          <button
                            key={z.id}
                            type="button"
                            onClick={() => updateFilter({ zoneId: isSelected ? '' : String(z.id) })}
                            className={`p-3 rounded-xl border text-left transition-all cursor-pointer flex flex-col justify-between gap-2 ${ZONE_TONE(z.intensity_ratio)} ${
                              isSelected ? 'ring-2 ring-[#2563EB] ring-offset-2 shadow-sm' : 'hover:border-[#2563EB]/70'
                            }`}
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-[10px] font-mono uppercase opacity-75">{z.code}</span>
                              <StatusBadge status={z.reader_status} label={z.reader_status} />
                            </div>
                            <div>
                              <div className="text-[13px] font-semibold leading-snug">{z.name}</div>
                              <div className="text-[11px] opacity-80 capitalize">{z.zone_type.replace('_', ' ')}</div>
                            </div>
                            <div className="pt-2 border-t border-current/15 grid grid-cols-3 gap-1 text-[11px]">
                              <div>
                                <span className="opacity-75 block">Reads</span>
                                <strong className="tabular-nums">{z.detection_count}</strong>
                              </div>
                              <div>
                                <span className="opacity-75 block">SKUs</span>
                                <strong className="tabular-nums">{z.unique_products}</strong>
                              </div>
                              <div>
                                <span className="opacity-75 block">Dwell</span>
                                <strong className="tabular-nums">{z.avg_dwell_sec}s</strong>
                              </div>
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>
          </Card>

          <Card title="Fitting Room Zone Activity" subtitle={data.fittingRoom.note}>
            <div className="space-y-4">
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
                {[
                  ['Fitting Entries', fittingSummary.entries, 'text-[#2563EB]'],
                  ['Fitting Exits', fittingSummary.exits, 'text-[#172033]'],
                  ['Returned to Display', fittingSummary.returnedToDisplay, 'text-[#0D9488]'],
                  ['Avg Dwell Time', `${fittingSummary.avgDwellSec || 0}s`, 'text-[#172033]'],
                  ["Women's Activity", `${fittingSummary.womenEntries || 0} (${fittingSummary.womenAvgDwellSec || 0}s)`, 'text-[#1D4ED8]'],
                  ["Men's Activity", `${fittingSummary.menEntries || 0} (${fittingSummary.menAvgDwellSec || 0}s)`, 'text-[#0D9488]'],
                ].map(([lbl, val, cls]) => (
                  <div key={lbl} className="p-3 rounded-xl bg-[#F8FAFC] border border-[#E2E8F0]">
                    <span className="text-[11px] text-[#64748B] block">{lbl}</span>
                    <span className={`text-[16px] font-semibold tabular-nums mt-0.5 block ${cls}`}>{val}</span>
                  </div>
                ))}
              </div>

              <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
                <ChartCard
                  className="xl:col-span-7"
                  title="Fitting Room Activity Trend"
                  subtitle="Product entries, exits, and returns to display"
                  exportLabels={fittingTrend.map((d) => d.date)}
                  exportDatasets={[
                    { label: 'Entries', data: fittingTrend.map((d) => d.entries) },
                    { label: 'Exits', data: fittingTrend.map((d) => d.exits) },
                    { label: 'Returned to Display', data: fittingTrend.map((d) => d.returns) },
                  ]}
                >
                  <TrendLineChart
                    labels={fittingTrend.map((d) => d.date)}
                    yLabel="Events"
                    height={230}
                    datasets={[
                      { label: 'Entries', data: fittingTrend.map((d) => d.entries), color: '#2563EB', fill: false },
                      { label: 'Exits', data: fittingTrend.map((d) => d.exits), color: '#0D9488', fill: false },
                      { label: 'Returned to Display', data: fittingTrend.map((d) => d.returns), color: '#F59E0B', fill: false },
                    ]}
                  />
                </ChartCard>

                <div className="xl:col-span-5">
                  <DataTable
                    enableColumnToggle={false}
                    rows={data.fittingRoom.topItems}
                    emptyTitle="No fitting-room activity"
                    emptyDescription="Adjust filters or launch simulation to view fitting-room frequency."
                    columns={[
                      {
                        key: 'name',
                        label: 'Frequently Detected Item',
                        render: (r) => (
                          <div>
                            <span className="font-medium text-[#172033] block truncate max-w-[180px]">{r.name}</span>
                            <span className="text-[11px] text-[#64748B]">{r.sku}</span>
                          </div>
                        ),
                      },
                      { key: 'trial_events', label: 'Entries', align: 'right', render: (r) => <strong className="text-[#2563EB]">{r.trial_events}</strong> },
                      { key: 'avg_dwell_sec', label: 'Dwell', align: 'right', render: (r) => `${r.avg_dwell_sec}s` },
                    ]}
                  />
                </div>
              </div>
            </div>
          </Card>

          <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
            <ChartCard
              className="xl:col-span-6"
              title="Category Movement Breakdown"
              subtitle="Engagement across Men's Wear & Women's Wear categories"
              exportLabels={catActivity.slice(0, 8).map((c) => `${c.department === 'men' ? "Men's" : "Women's"} ${c.category_name}`)}
              exportDatasets={[{ label: 'Detections', data: catActivity.slice(0, 8).map((c) => c.detections) }]}
            >
              <div className="space-y-3">
                <div className="grid grid-cols-2 gap-2">
                  {deptActivity.map((d) => (
                    <div key={d.department} className="p-2.5 rounded-lg bg-[#F8FAFC] border border-[#E2E8F0] text-[12px]">
                      <span className="font-semibold text-[#172033] block">{d.label}</span>
                      <span className="text-[#2563EB] font-bold tabular-nums">{d.detections} reads</span>
                      <span className="text-[#64748B] ml-1.5">({d.movements} moves)</span>
                    </div>
                  ))}
                </div>
                <HorizontalBarChart
                  labels={catActivity.slice(0, 8).map((c) => `${c.department === 'men' ? "Men's" : "Women's"} ${c.category_name}`)}
                  values={catActivity.slice(0, 8).map((c) => c.detections)}
                  label="Detections"
                  colors={CHART_PALETTE}
                  multiColor
                  height={210}
                />
              </div>
            </ChartCard>

            <Card className="xl:col-span-6" title="Hourly Activity Heatmap (UTC)" subtitle="Day of week x Hour — zone read density">
              <div className="overflow-x-auto">
                <table className="w-full text-[11px] border-collapse">
                  <thead>
                    <tr>
                      <th className="p-1.5 text-left text-[#64748B] font-medium">Day</th>
                      {Array.from({ length: 24 }, (_, h) => (
                        <th key={h} className="p-0.5 text-center text-[#94A3B8] font-mono font-normal">
                          {String(h).padStart(2, '0')}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {DAYS.map((dayName, dow) => (
                      <tr key={dayName}>
                        <td className="p-1.5 font-medium text-[#172033]">{dayName}</td>
                        {Array.from({ length: 24 }, (_, hr) => {
                          const val = matrixMap.get(`${dow}-${hr}`) || 0;
                          const alpha = val === 0 ? 0.04 : 0.14 + (val / maxHeatCell) * 0.86;
                          return (
                            <td
                              key={hr}
                              title={`${dayName} ${String(hr).padStart(2, '0')}:00 UTC — ${val} detections`}
                              className="p-1 text-center font-mono border border-white rounded"
                              style={{
                                backgroundColor: `rgba(37, 99, 235, ${alpha.toFixed(2)})`,
                                color: alpha > 0.52 ? '#FFFFFF' : '#172033',
                              }}
                            >
                              {val > 0 ? val : ''}
                            </td>
                          );
                        })}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Card>
          </div>

          <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
            <Card title="Zone-to-Zone Movement Matrix" subtitle="Cross-zone product transitions">
              <DataTable
                enableColumnToggle={false}
                rows={transitionMatrix}
                columns={[
                  { key: 'from_zone', label: 'Origin Zone', render: (m) => <span className="font-medium text-[#172033]">{m.from_zone}</span> },
                  { key: 'to_zone', label: 'Destination Zone', render: (m) => <span className="font-semibold text-[#2563EB]">{m.to_zone}</span> },
                  { key: 'transitions', label: 'Moves', align: 'right', render: (m) => <strong className="tabular-nums">{m.transitions}</strong> },
                  { key: 'avg_dwell_sec', label: 'Avg Dwell', align: 'right', render: (m) => `${m.avg_dwell_sec}s` },
                ]}
              />
            </Card>

            <Card title="Top Interacted Products" subtitle="Tagged garments ranked by cross-zone movement">
              <DataTable
                enableColumnToggle={false}
                rows={topMovedProducts}
                columns={[
                  {
                    key: 'name',
                    label: 'Product',
                    render: (p) => (
                      <div>
                        <span className="font-medium text-[#172033] block truncate max-w-[180px]">{p.name}</span>
                        <span className="text-[11px] text-[#64748B]">{p.sku}</span>
                      </div>
                    ),
                  },
                  {
                    key: 'department',
                    label: 'Collection',
                    render: (p) => <StatusBadge status={p.department === 'men' ? 'info' : 'success'} label={p.department === 'men' ? "Men's" : "Women's"} />,
                  },
                  { key: 'movements', label: 'Moves', align: 'right', render: (p) => <strong className="text-[#2563EB]">{p.movements}</strong> },
                  { key: 'returns', label: 'Returns', align: 'right' },
                ]}
              />
            </Card>
          </div>
        </div>
      )}

      {/* ================= TAB 4: CONFIGURATION ================= */}
      {!loading && !error && data && activeTab === 'config' && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
            <Card
              className="xl:col-span-6"
              title="Device Hardware & Endpoint Configuration"
              subtitle="Selected Skanixa ZX-OH ceiling profile and ingest integration"
            >
              <div className="space-y-3 text-[12.5px]">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {[
                    ['Device Name', selectedReader?.name || 'Skanixa ZX-OH Ceiling Unit'],
                    ['Model', selectedReader?.model || 'Skanixa ZX-OH – Overhead RFID System'],
                    ['Coverage Zones', selectedReader?.coverage_zone_codes || 'Z-OH-*'],
                    ['Antenna Beams / Mount', selectedReader ? `${selectedReader.antenna_beams} beams @ ${selectedReader.mount_height_m}m` : '4 beams / 3.2m'],
                    ['Live Ingest Endpoint', 'POST /api/analytics/overhead/ingest'],
                    ['Last Detection Time', formatUtcTimestamp(selectedReader?.last_detected_at)],
                  ].map(([k, v]) => (
                    <div key={k} className="p-3 rounded-lg bg-[#F8FAFC] border border-[#E2E8F0]">
                      <span className="text-[11px] text-[#64748B] block">{k}</span>
                      <span className="font-semibold text-[#172033] mt-0.5 block break-words">{v}</span>
                    </div>
                  ))}
                </div>
              </div>
            </Card>

            <Card
              className="xl:col-span-6"
              title="Telemetry & Simulation Controls"
              subtitle="Simulated demo data remains isolated from live hardware detections"
            >
              <div className="space-y-3 text-[12.5px]">
                <div className="p-3 rounded-lg bg-[#F8FAFC] border border-[#E2E8F0] flex items-center justify-between gap-3">
                  <div>
                    <span className="font-semibold text-[#172033] block">Demo Simulation State</span>
                    <span className="text-[11.5px] text-[#64748B]">
                      {data.dataNotice.simulatedDetectionsCount.toLocaleString()} simulated reads vs {data.dataNotice.liveDetectionsCount.toLocaleString()} live reads
                    </span>
                  </div>
                  <StatusBadge status={simEnabled ? 'warning' : 'offline'} label={simEnabled ? 'Enabled (DEMO DATA)' : 'Disabled'} />
                </div>

                {hasPermission('rfid.ingest') && (
                  <div className="flex flex-wrap items-center gap-2">
                    <Button variant="primary" size="sm" icon={Play} onClick={() => setSimModalOpen(true)}>
                      Launch RFID Simulation
                    </Button>
                    <Button
                      variant="secondary"
                      size="sm"
                      loading={simBusy}
                      onClick={() => handleSimulationAction({ enabled: !simEnabled })}
                    >
                      {simEnabled ? 'Disable Demo Data' : 'Enable Demo Data'}
                    </Button>
                    <Button
                      variant="tertiary"
                      size="sm"
                      icon={Settings2}
                      loading={simBusy}
                      onClick={() => handleSimulationAction({ enabled: true, action: 'reseed' })}
                    >
                      Reseed 42-Day History
                    </Button>
                  </div>
                )}

                <div className="space-y-2 pt-1">
                  {(data.definitions || []).slice(0, 3).map((d) => (
                    <div key={d.term} className="p-2.5 rounded-lg bg-[#F8FAFC] border border-[#E2E8F0]">
                      <span className="font-semibold text-[#172033] text-[12px]">{d.term}: </span>
                      <span className="text-[#64748B] text-[11.5px]">{d.definition}</span>
                    </div>
                  ))}
                </div>
              </div>
            </Card>
          </div>

          <Card
            title="Configured Skanixa ZX-OH Readers"
            subtitle="Click a reader row to inspect it in Overview and Configuration"
          >
            <DataTable
              enableColumnToggle={false}
              rows={readerPerformance}
              onRowClick={(r) => setSelectedReaderId(r.id)}
              columns={[
                { key: 'reader_code', label: 'Device ID', render: (r) => <span className="font-mono text-[12px] font-semibold text-[#2563EB]">{r.reader_code}</span> },
                { key: 'name', label: 'Device Name' },
                { key: 'store_name', label: 'Boutique' },
                { key: 'primary_zone_name', label: 'Primary Zone', render: (r) => r.primary_zone_name || '—' },
                { key: 'antenna_beams', label: 'Beams', align: 'right' },
                { key: 'status', label: 'Status', render: (r) => <StatusBadge status={r.status} /> },
                { key: 'detections', label: 'Detections', align: 'right', render: (r) => <strong className="tabular-nums">{r.detections}</strong> },
                { key: 'avg_dwell_sec', label: 'Avg Dwell', align: 'right', render: (r) => `${r.avg_dwell_sec}s` },
              ]}
            />
          </Card>
        </div>
      )}

      {/* RFID Simulation Modal */}
      <Modal
        open={simModalOpen}
        onClose={() => setSimModalOpen(false)}
        title="Skanixa ZX-OH — Overhead RFID Simulation"
        subtitle="Generate demo detections for Men's & Women's Wear across retail zones"
        maxWidth="max-w-3xl"
      >
        <div className="space-y-4">
          <div className="rounded-xl bg-amber-50 border border-amber-200 px-4 py-3 flex items-start gap-2.5 text-[12px] text-[#172033]">
            <ShieldAlert className="w-4 h-4 text-[#F59E0B] shrink-0 mt-0.5" aria-hidden="true" />
            <div>
              <strong className="font-semibold text-[#B45309]">DEMO DATA NOTICE:</strong>{' '}
              Simulated events are tagged <code className="font-mono">is_simulated = 1</code> and remain strictly isolated from live hardware telemetry.
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-[12.5px]">
            <div>
              <label htmlFor="sim-dept" className="block text-[11.5px] font-medium text-[#64748B] mb-1">
                Clothing Collection
              </label>
              <select
                id="sim-dept"
                value={simDept}
                onChange={(e) => setSimDept(e.target.value)}
                className="w-full h-9 px-3 bg-white border border-[#E2E8F0] rounded-lg text-[#172033]"
              >
                <option value="">All (Men&apos;s &amp; Women&apos;s Wear)</option>
                <option value="men">Men&apos;s Wear Only</option>
                <option value="women">Women&apos;s Wear Only</option>
              </select>
            </div>

            <div>
              <label htmlFor="sim-scenario" className="block text-[11.5px] font-medium text-[#64748B] mb-1">
                Movement Scenario
              </label>
              <select
                id="sim-scenario"
                value={simScenario}
                onChange={(e) => setSimScenario(e.target.value)}
                className="w-full h-9 px-3 bg-white border border-[#E2E8F0] rounded-lg text-[#172033]"
              >
                <option value="mixed">Mixed Store Zone Activity</option>
                <option value="fitting_room">Fitting Room 1 &amp; 2 Entries</option>
                <option value="transfer">Cross-Zone Transfers</option>
                <option value="presence">Display Zone Presence</option>
              </select>
            </div>

            <div>
              <label htmlFor="sim-count" className="block text-[11.5px] font-medium text-[#64748B] mb-1">
                Sample Detections
              </label>
              <select
                id="sim-count"
                value={simCount}
                onChange={(e) => setSimCount(Number(e.target.value))}
                className="w-full h-9 px-3 bg-white border border-[#E2E8F0] rounded-lg text-[#172033]"
              >
                <option value={12}>12 detections</option>
                <option value={24}>24 detections</option>
                <option value={48}>48 detections</option>
              </select>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            <div className="flex items-center gap-2">
              <Button
                variant="primary"
                icon={Zap}
                loading={simBusy}
                onClick={() =>
                  handleSimulationAction({
                    enabled: true,
                    action: 'emit',
                    count: simCount,
                    department: simDept,
                    scenario: simScenario,
                  })
                }
              >
                Generate Sample Detections
              </Button>
              <Button
                variant="secondary"
                loading={simBusy}
                onClick={() => handleSimulationAction({ enabled: !simEnabled })}
              >
                {simEnabled ? 'Disable Demo Data' : 'Enable Demo Data'}
              </Button>
            </div>
            <span className="text-[11.5px] text-[#64748B]">
              Qualified Sessions in View: <strong className="text-[#2563EB]">{data?.dataNotice?.qualifiedZoneSessions || 0}</strong>
            </span>
          </div>

          {lastSimRun?.sampleEvents?.length > 0 && (
            <div className="space-y-2 pt-2 border-t border-[#E2E8F0]">
              <div className="flex items-center justify-between">
                <span className="text-[12.5px] font-semibold text-[#172033]">
                  Latest Generated Detections ({lastSimRun.sampleEvents.length})
                </span>
                <StatusBadge status="warning" label="DEMO DATA" />
              </div>
              <div className="max-h-56 overflow-y-auto border border-[#E2E8F0] rounded-xl divide-y divide-[#F1F5F9]">
                {lastSimRun.sampleEvents.map((ev) => (
                  <div key={ev.detectionUid} className="px-3.5 py-2 flex items-center justify-between gap-3 text-[12px] bg-white">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="font-semibold text-[#172033] truncate">{ev.name}</span>
                        <StatusBadge
                          status={ev.department === 'men' ? 'info' : 'success'}
                          label={ev.department === 'men' ? "Men's Wear" : "Women's Wear"}
                        />
                      </div>
                      <div className="text-[11px] font-mono text-[#64748B] truncate mt-0.5">
                        {ev.epc} • {ev.readerCode} • {ev.zoneName} ({ev.movementType.replaceAll('_', ' ')})
                      </div>
                    </div>
                    <span className="font-semibold text-[#2563EB] tabular-nums shrink-0">{ev.dwellSec}s</span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </Modal>
    </div>
  );
}
