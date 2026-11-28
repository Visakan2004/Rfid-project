import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Activity,
  Building2,
  Camera,
  Eye,
  Info,
  Layers,
  Maximize2,
  Minimize2,
  Navigation,
  Radio,
  RefreshCw,
  RotateCw,
  ShieldAlert,
  Shirt,
  Tag,
  Wifi,
  WifiOff,
} from 'lucide-react';
import { apiRequest, buildQuery } from '../api/client.js';
import { useFilters } from '../context/FilterContext.jsx';
import { useWebSocket } from '../context/WebSocketContext.jsx';
import DigitalTwinScene3D from '../components/DigitalTwinScene3D.jsx';
import {
  Button,
  Card,
  EmptyState,
  ErrorState,
  LoadingState,
  PageHeader,
  SectionTabs,
  StatusBadge,
} from '../components/ui.jsx';

const SELECT_CLS =
  'h-8 max-w-full min-w-0 px-2.5 text-[12px] font-medium bg-white hover:bg-[#F8FAFC] border border-[#E2E8F0] rounded-lg text-[#172033] focus:outline-none focus:border-[#2563EB] transition-colors cursor-pointer';

export default function StoreDigitalTwinPage() {
  const { filters, updateFilter } = useFilters();
  const { status: wsStatus, subscribe } = useWebSocket();

  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [cameraPreset, setCameraPreset] = useState('overview');
  const [selectedEntity, setSelectedEntity] = useState(null);
  const [panelTab, setPanelTab] = useState('zones');
  const [fullscreen, setFullscreen] = useState(false);
  const [liveFeed, setLiveFeed] = useState([]);
  const [layers, setLayers] = useState({
    cones: true,
    arcs: true,
    tags: true,
    heatFloor: true,
    autoRotate: false,
  });

  const loadTwin = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    setError('');
    try {
      const res = await apiRequest(`/api/analytics/digital-twin${buildQuery(filters)}`);
      setData(res);
      setLiveFeed(res.recentEvents || []);
    } catch (err) {
      setError(err.message);
    } finally {
      if (!silent) setLoading(false);
    }
  }, [filters]);

  useEffect(() => {
    loadTwin(false);
  }, [loadTwin]);

  // Live WebSocket subscription updating live ticker and refreshing 3D twin state
  useEffect(() => {
    const unsubEvent = subscribe('rfid.event', (msg) => {
      const ev = msg?.payload || msg;
      if (ev) {
        setLiveFeed((prev) => [ev, ...prev].slice(0, 25));
      }
    });
    const unsubSim = subscribe('simulation.status', () => {
      loadTwin(true);
    });
    return () => {
      unsubEvent();
      unsubSim();
    };
  }, [subscribe, loadTwin]);

  const toggleLayer = (key) => setLayers((prev) => ({ ...prev, [key]: !prev[key] }));

  const flyToZone = (zone) => {
    setSelectedEntity({ type: 'zone', data: zone });
    const ZONE_COORDS = {
      Z01: [-8.2, -2.2],
      Z02: [8.2, -2.2],
      Z03: [-9.5, -8.2],
      Z04: [9.5, -8.2],
      Z05: [0, -1.5],
      Z06: [0, 6.8],
    };
    const [zx, zz] = ZONE_COORDS[String(zone.code).toUpperCase()] || [0, 0];
    setCameraPreset({ pos: [zx + 7, 8.8, zz + 8], target: [zx, 0.8, zz] });
  };

  const summary = data?.summary || {};
  const stores = data?.stores || [];
  const zones = data?.zones || [];
  const readers = data?.readers || [];
  const simRun = data?.simulationRun;

  return (
    <div className="space-y-4">
      <SectionTabs section="store_analytics" />

      <PageHeader
        title="3D Store Digital Twin"
        subtitle="Live 3D architectural visualization of store zones, overhead RFID readers, garment tag states, and inferred zone movement."
        badge={
          <StatusBadge
            status={filters.dataSource === 'live' ? 'online' : 'simulated'}
            label={filters.dataSource === 'live' ? 'PHYSICAL' : 'SIMULATED'}
          />
        }
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <select
              aria-label="Select store for 3D twin"
              value={filters.storeId || (data?.store?.id ? String(data.store.id) : '')}
              onChange={(e) => {
                setSelectedEntity(null);
                updateFilter({ storeId: e.target.value, zoneId: '', readerId: '' });
              }}
              className={SELECT_CLS}
            >
              {stores.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name} ({s.code})
                </option>
              ))}
            </select>

            <select
              aria-label="Date preset for 3D twin"
              value={filters.datePreset}
              onChange={(e) => updateFilter({ datePreset: e.target.value })}
              className={SELECT_CLS}
            >
              <option value="today">Today</option>
              <option value="7d">Last 7 Days</option>
              <option value="30d">Last 30 Days</option>
              <option value="90d">Last 90 Days</option>
            </select>

            <select
              aria-label="Data source for 3D twin"
              value={filters.dataSource}
              onChange={(e) => updateFilter({ dataSource: e.target.value })}
              className={SELECT_CLS}
            >
              <option value="all">Source: All</option>
              <option value="simulated">Simulated RFID</option>
              <option value="live">Physical Hardware</option>
            </select>

            <Button variant="secondary" size="sm" icon={RefreshCw} onClick={() => loadTwin(false)}>
              Refresh
            </Button>
          </div>
        }
      />

      {loading && !data && <LoadingState message="Building 3D store digital twin & loading RFID state..." />}
      {!loading && error && <ErrorState message={error} onRetry={() => loadTwin(false)} />}

      {data && (
        <div className="space-y-4">
          {/* Live Store Status Telemetry Strip */}
          <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-6 gap-3">
            <div className="bg-white border border-[#E2E8F0] rounded-xl p-3.5">
              <div className="flex items-center justify-between text-[11.5px] text-[#64748B]">
                <span>Store Status</span>
                {wsStatus === 'connected' ? (
                  <Wifi className="w-3.5 h-3.5 text-[#16A34A]" />
                ) : (
                  <WifiOff className="w-3.5 h-3.5 text-[#EF4444]" />
                )}
              </div>
              <div className="mt-1.5 flex items-center gap-1.5">
                <StatusBadge status={data.store?.is_active ? 'active' : 'inactive'} label={data.store?.is_active ? 'Operational' : 'Offline'} />
              </div>
              <div className="text-[11px] text-[#64748B] mt-1 truncate">{data.store?.city}, {data.store?.country}</div>
            </div>

            <div className="bg-white border border-[#E2E8F0] rounded-xl p-3.5">
              <div className="flex items-center justify-between text-[11.5px] text-[#64748B]">
                <span>Tagged Garments</span>
                <Tag className="w-3.5 h-3.5 text-[#2563EB]" />
              </div>
              <div className="mt-1 text-[22px] font-bold text-[#172033] tabular-nums leading-tight">{summary.taggedGarments ?? 0}</div>
              <div className="text-[11px] text-[#64748B] mt-0.5">{data.garmentNodes?.length || 0} shown in 3D</div>
            </div>

            <div className="bg-white border border-[#E2E8F0] rounded-xl p-3.5">
              <div className="flex items-center justify-between text-[11.5px] text-[#64748B]">
                <span>Qualified Sessions</span>
                <Activity className="w-3.5 h-3.5 text-[#2563EB]" />
              </div>
              <div className="mt-1 text-[22px] font-bold text-[#2563EB] tabular-nums leading-tight">{Number(summary.qualifiedSessions || 0).toLocaleString()}</div>
              <div className="text-[11px] text-[#64748B] mt-0.5">{zones.length} logical zones</div>
            </div>

            <div className="bg-white border border-[#E2E8F0] rounded-xl p-3.5">
              <div className="flex items-center justify-between text-[11.5px] text-[#64748B]">
                <span>Active Readers</span>
                <Radio className="w-3.5 h-3.5 text-[#2563EB]" />
              </div>
              <div className="mt-1 text-[22px] font-bold text-[#172033] tabular-nums leading-tight">
                {summary.activeReaders ?? 0} <span className="text-[13px] font-normal text-[#64748B]">/ {summary.totalReaders ?? 0}</span>
              </div>
              <div className="text-[11px] text-[#64748B] mt-0.5">Overhead RF coverage</div>
            </div>

            <div className="bg-white border border-[#E2E8F0] rounded-xl p-3.5">
              <div className="flex items-center justify-between text-[11.5px] text-[#64748B]">
                <span>Live Outcomes</span>
                <Shirt className="w-3.5 h-3.5 text-[#16A34A]" />
              </div>
              <div className="mt-1 text-[13px] font-semibold text-[#172033] tabular-nums">
                <span className="text-[#16A34A]">{summary.soldCount || 0} Sold</span> · <span className="text-[#2563EB]">{summary.triedCount || 0} Tried</span>
              </div>
              <div className="text-[11px] text-[#64748B] mt-1">{summary.returnedCount || 0} Returned · {summary.inferredTransitions || 0} Shifts</div>
            </div>

            <div className="bg-white border border-[#E2E8F0] rounded-xl p-3.5">
              <div className="flex items-center justify-between text-[11.5px] text-[#64748B]">
                <span>Signal Loss / Studio</span>
                <ShieldAlert className="w-3.5 h-3.5 text-[#F59E0B]" />
              </div>
              <div className="mt-1 text-[22px] font-bold text-[#172033] tabular-nums leading-tight">{summary.signalLossOpenCount ?? 0}</div>
              <div className="text-[11px] text-[#64748B] mt-0.5 truncate">
                {simRun ? `Studio: ${simRun.status}` : 'Open signal losses'}
              </div>
            </div>
          </div>

          {/* Main 3D Viewport + Live Inspector */}
          <div className={`grid grid-cols-1 ${fullscreen ? '' : 'xl:grid-cols-12'} gap-4`}>
            <div className={fullscreen ? 'col-span-1' : 'xl:col-span-8'}>
              <Card
                noPadding
                title={
                  <span className="inline-flex items-center gap-2">
                    <Building2 className="w-4 h-4 text-[#2563EB] shrink-0" />
                    <span>{data.store?.name} — 3D Store Twin</span>
                  </span>
                }
                subtitle="Drag to orbit · Scroll to zoom · Right-drag to pan · Click any zone, RFID reader, or garment tag"
                action={
                  <div className="flex items-center gap-1.5">
                    <Link
                      to="/rfid/simulation"
                      className="h-8 px-2.5 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] hover:bg-[#EFF6FF] hover:text-[#2563EB] text-[12px] font-medium text-[#334155] inline-flex items-center gap-1 transition-colors"
                    >
                      <span>Simulation Studio</span>
                    </Link>
                    <button
                      type="button"
                      onClick={() => setFullscreen((v) => !v)}
                      aria-label={fullscreen ? 'Exit expanded view' : 'Expand 3D viewport'}
                      className="w-8 h-8 rounded-lg border border-[#E2E8F0] bg-white hover:bg-[#EFF6FF] hover:text-[#2563EB] flex items-center justify-center text-[#64748B] cursor-pointer"
                    >
                      {fullscreen ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
                    </button>
                  </div>
                }
              >
                {/* Camera Presets & Layer Bar */}
                <div className="px-4 py-2.5 border-b border-[#F1F5F9] bg-[#F8FAFC] flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-[11px] font-semibold text-[#64748B] inline-flex items-center gap-1 mr-1">
                      <Camera className="w-3.5 h-3.5 text-[#2563EB]" /> Views:
                    </span>
                    {[
                      ['overview', 'Full Store'],
                      ['top', 'Floorplan'],
                      ['display', 'Displays'],
                      ['fitting', 'Fitting Suites'],
                      ['billing', 'Billing / POS'],
                    ].map(([id, lbl]) => (
                      <button
                        key={id}
                        type="button"
                        onClick={() => setCameraPreset(id)}
                        className={`px-2.5 py-1 rounded-md text-[11.5px] font-medium border transition-colors cursor-pointer ${
                          cameraPreset === id
                            ? 'bg-[#2563EB] text-white border-[#2563EB]'
                            : 'bg-white text-[#334155] border-[#E2E8F0] hover:border-[#BFDBFE] hover:text-[#2563EB]'
                        }`}
                      >
                        {lbl}
                      </button>
                    ))}
                  </div>

                  <div className="flex flex-wrap items-center gap-2 text-[11.5px]">
                    {[
                      ['cones', 'RF Cones'],
                      ['arcs', 'Movement Arcs'],
                      ['tags', 'Garment Tags'],
                      ['heatFloor', 'Zone Heat'],
                      ['autoRotate', 'Auto-Orbit'],
                    ].map(([k, lbl]) => (
                      <label key={k} className="inline-flex items-center gap-1 cursor-pointer text-[#475569] hover:text-[#172033]">
                        <input
                          type="checkbox"
                          checked={Boolean(layers[k])}
                          onChange={() => toggleLayer(k)}
                          className="rounded border-[#CBD5E1] text-[#2563EB]"
                        />
                        <span>{lbl}</span>
                      </label>
                    ))}
                  </div>
                </div>

                {/* 3D Canvas Container */}
                <div className={`w-full ${fullscreen ? 'h-[620px]' : 'h-[500px]'} p-2 bg-[#F8FAFC]`}>
                  <DigitalTwinScene3D
                    data={data}
                    selectedEntity={selectedEntity}
                    onSelectEntity={setSelectedEntity}
                    cameraPreset={cameraPreset}
                    layers={layers}
                  />
                </div>

                {/* Legend & Telemetry Disclaimer Footer */}
                <div className="px-4 py-2.5 border-t border-[#F1F5F9] bg-white flex flex-wrap items-center justify-between gap-2 text-[11.5px] text-[#64748B]">
                  <div className="flex flex-wrap items-center gap-3">
                    <span className="inline-flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-full bg-[#16A34A]" /> SOLD</span>
                    <span className="inline-flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-full bg-[#2563EB]" /> TRIED</span>
                    <span className="inline-flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-full bg-[#F59E0B]" /> RETURNED</span>
                    <span className="inline-flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-full bg-[#64748B]" /> UNCLASSIFIED</span>
                  </div>
                  <span className="inline-flex items-center gap-1 text-[11px]">
                    <Info className="w-3.5 h-3.5 text-[#2563EB]" />
                    Logical 3D layout visualizes garment EPCs &amp; inferred transitions (no shopper tracking).
                  </span>
                </div>
              </Card>
            </div>

            {/* Right Inspector & Live Store Status Panel */}
            {!fullscreen && (
              <div className="xl:col-span-4 space-y-4">
                {/* Active Selected 3D Entity Inspector */}
                <Card
                  title={
                    selectedEntity?.type === 'zone'
                      ? `${selectedEntity.data.code} · ${selectedEntity.data.name}`
                      : selectedEntity?.type === 'reader'
                        ? `Reader ${selectedEntity.data.reader_code}`
                        : selectedEntity?.type === 'garment'
                          ? selectedEntity.data.name
                          : '3D Inspector'
                  }
                  subtitle={
                    selectedEntity
                      ? 'Selected element from 3D store world'
                      : 'Click any zone pad, overhead RFID reader, or garment tag in 3D'
                  }
                  action={
                    selectedEntity && (
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedEntity(null);
                          setCameraPreset('overview');
                        }}
                        className="text-[11.5px] font-medium text-[#2563EB] hover:underline cursor-pointer"
                      >
                        Reset View
                      </button>
                    )
                  }
                >
                  {selectedEntity?.type === 'zone' && (
                    <div className="space-y-3 text-[12px]">
                      <div className="grid grid-cols-3 gap-2 text-center">
                        <div className="p-2 rounded-lg bg-[#F8FAFC] border border-[#E2E8F0]">
                          <div className="text-[16px] font-bold text-[#2563EB] tabular-nums">{selectedEntity.data.sessions}</div>
                          <div className="text-[11px] text-[#64748B]">Sessions</div>
                        </div>
                        <div className="p-2 rounded-lg bg-[#F8FAFC] border border-[#E2E8F0]">
                          <div className="text-[16px] font-bold text-[#172033] tabular-nums">{selectedEntity.data.avg_duration_sec}s</div>
                          <div className="text-[11px] text-[#64748B]">Avg Dwell</div>
                        </div>
                        <div className="p-2 rounded-lg bg-[#F8FAFC] border border-[#E2E8F0]">
                          <div className="text-[16px] font-bold text-[#172033] tabular-nums">{selectedEntity.data.engagementSharePct}%</div>
                          <div className="text-[11px] text-[#64748B]">Share</div>
                        </div>
                      </div>
                      <div className="text-[11.5px] text-[#475569] flex flex-wrap gap-2">
                        <span>Sold: <strong>{selectedEntity.data.sold_count || 0}</strong></span>
                        <span>Tried: <strong>{selectedEntity.data.tried_count || 0}</strong></span>
                        <span>Returned: <strong>{selectedEntity.data.returned_count || 0}</strong></span>
                      </div>
                      <div className="pt-2 border-t border-[#F1F5F9]">
                        <span className="text-[11px] font-semibold text-[#64748B] block mb-1.5">Covering Readers</span>
                        <div className="flex flex-wrap gap-1.5">
                          {(selectedEntity.data.readers || []).length > 0 ? (
                            selectedEntity.data.readers.map((r) => (
                              <StatusBadge key={r.id} status={r.status} label={r.reader_code} />
                            ))
                          ) : (
                            <span className="text-[#94A3B8]">No assigned readers</span>
                          )}
                        </div>
                      </div>
                    </div>
                  )}

                  {selectedEntity?.type === 'reader' && (
                    <div className="space-y-2.5 text-[12px]">
                      <div className="flex items-center justify-between">
                        <span className="text-[#64748B]">Status</span>
                        <StatusBadge status={selectedEntity.data.status} />
                      </div>
                      <div className="flex items-center justify-between">
                        <span className="text-[#64748B]">Pipeline Source</span>
                        <StatusBadge
                          status={selectedEntity.data.pipeline === 'physical' ? 'online' : 'simulated'}
                          label={selectedEntity.data.pipeline === 'physical' ? 'PHYSICAL' : 'SIMULATED'}
                        />
                      </div>
                      <div>
                        <span className="text-[#64748B] block mb-1">Assigned Logical Zones</span>
                        <span className="font-medium text-[#172033]">
                          {selectedEntity.data.assigned_zone_names || selectedEntity.data.assigned_zone_codes || 'Unassigned'}
                        </span>
                      </div>
                    </div>
                  )}

                  {selectedEntity?.type === 'garment' && (
                    <div className="space-y-2 text-[12px]">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono text-[#64748B]">{selectedEntity.data.sku}</span>
                        <StatusBadge
                          status={(selectedEntity.data.outcome || 'UNCLASSIFIED').toLowerCase()}
                          label={selectedEntity.data.outcome || 'UNCLASSIFIED'}
                        />
                      </div>
                      <div className="text-[#475569]">
                        {selectedEntity.data.department === 'men' ? "Men's" : "Women's"} · Size {selectedEntity.data.size || '-'} · {selectedEntity.data.color || '-'}
                      </div>
                      <div className="text-[#475569]">
                        Zone: <strong className="text-[#172033]">{selectedEntity.data.zone_code} · {selectedEntity.data.zone_name}</strong>
                      </div>
                      <div className="text-[#475569]">
                        Session: <span className="font-mono text-[#2563EB]">{selectedEntity.data.session_code}</span> ({selectedEntity.data.duration_sec}s, {selectedEntity.data.detection_count} reads)
                      </div>
                      <div className="text-[11px] font-mono text-[#64748B] truncate">EPC: {selectedEntity.data.epc}</div>
                    </div>
                  )}

                  {!selectedEntity && (
                    <div className="text-[12px] text-[#64748B] space-y-1.5">
                      <p>Inspect live boutique telemetry in 3D space:</p>
                      <ul className="list-disc pl-4 space-y-1 text-[11.5px]">
                        <li><strong>Floor Pads:</strong> Scaled by qualified zone interactions.</li>
                        <li><strong>Overhead Readers:</strong> Cones highlight assigned zones.</li>
                        <li><strong>Garment Spheres:</strong> Colored by evidence outcome.</li>
                      </ul>
                    </div>
                  )}
                </Card>

                {/* Tabbed Live Status Lists (Zones / Readers / Live Events) */}
                <Card noPadding>
                  <div className="px-4 py-2.5 border-b border-[#F1F5F9] flex items-center gap-1" role="tablist">
                    {[
                      ['zones', `Zones (${zones.length})`],
                      ['readers', `Readers (${readers.length})`],
                      ['events', `Live Feed (${liveFeed.length})`],
                    ].map(([id, lbl]) => (
                      <button
                        key={id}
                        type="button"
                        role="tab"
                        aria-selected={panelTab === id}
                        onClick={() => setPanelTab(id)}
                        className={`px-2.5 py-1 rounded-md text-[11.5px] font-medium transition-colors cursor-pointer ${
                          panelTab === id
                            ? 'bg-[#EFF6FF] text-[#1D4ED8] font-semibold'
                            : 'text-[#64748B] hover:text-[#172033]'
                        }`}
                      >
                        {lbl}
                      </button>
                    ))}
                  </div>

                  <div className="max-h-[320px] overflow-y-auto divide-y divide-[#F1F5F9]">
                    {panelTab === 'zones' &&
                      (zones.length === 0 ? (
                        <div className="p-4"><EmptyState compact title="No zones configured" /></div>
                      ) : (
                        zones.map((z) => (
                          <button
                            key={z.id}
                            type="button"
                            onClick={() => flyToZone(z)}
                            className={`w-full px-4 py-2.5 text-left hover:bg-[#F8FAFC] flex items-center justify-between gap-2 transition-colors cursor-pointer ${
                              selectedEntity?.type === 'zone' && selectedEntity.data?.id === z.id ? 'bg-[#EFF6FF]/70' : ''
                            }`}
                          >
                            <div className="min-w-0">
                              <div className="text-[12.5px] font-medium text-[#172033] truncate">
                                <span className="font-mono text-[11px] text-[#64748B] mr-1.5">{z.code}</span>
                                {z.name}
                              </div>
                              <div className="text-[11px] text-[#64748B]">
                                {z.avg_duration_sec}s avg · {z.engagementSharePct}% share
                              </div>
                            </div>
                            <span className="text-[13px] font-semibold text-[#2563EB] tabular-nums shrink-0">{z.sessions}</span>
                          </button>
                        ))
                      ))}

                    {panelTab === 'readers' &&
                      (readers.length === 0 ? (
                        <div className="p-4"><EmptyState compact title="No active readers" /></div>
                      ) : (
                        readers.map((r) => (
                          <button
                            key={r.id}
                            type="button"
                            onClick={() => setSelectedEntity({ type: 'reader', data: r })}
                            className="w-full px-4 py-2.5 text-left hover:bg-[#F8FAFC] flex items-center justify-between gap-2 transition-colors cursor-pointer"
                          >
                            <div className="min-w-0">
                              <div className="text-[12.5px] font-mono font-semibold text-[#172033]">{r.reader_code}</div>
                              <div className="text-[11px] text-[#64748B] truncate">Zones: {r.assigned_zone_codes || 'None'}</div>
                            </div>
                            <StatusBadge status={r.status} />
                          </button>
                        ))
                      ))}

                    {panelTab === 'events' &&
                      (liveFeed.length === 0 ? (
                        <div className="p-4"><EmptyState compact title="No recent RFID reads" /></div>
                      ) : (
                        liveFeed.map((ev, i) => (
                          <div key={ev.id || ev.event_uid || i} className="px-4 py-2 text-[11.5px] flex items-center justify-between gap-2">
                            <div className="min-w-0">
                              <div className="font-medium text-[#172033] truncate">{ev.product_name || ev.tag_epc}</div>
                              <div className="text-[#64748B] font-mono truncate">
                                {ev.zone_code || ev.zone_name || '-'} · {ev.reader_code || '-'}
                              </div>
                            </div>
                            <StatusBadge
                              status={ev.is_simulated ? 'simulated' : 'online'}
                              label={ev.is_simulated ? 'SIM' : 'PHYS'}
                            />
                          </div>
                        ))
                      ))}
                  </div>
                </Card>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
