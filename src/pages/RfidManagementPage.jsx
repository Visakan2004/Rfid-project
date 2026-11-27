import React, { useCallback, useEffect, useState } from 'react';
import { useLocation } from 'react-router-dom';
import {
  Activity,
  AlertTriangle,
  Edit3,
  HeartPulse,
  Plus,
  Radio,
  RefreshCw,
  ShieldAlert,
  Trash2,
  Upload,
} from 'lucide-react';
import { apiRequest, buildQuery } from '../api/client.js';
import { useAuth } from '../context/AuthContext.jsx';
import { useFilters } from '../context/FilterContext.jsx';
import { useToast } from '../context/ToastContext.jsx';
import { useWebSocket } from '../context/WebSocketContext.jsx';
import SimulationStudioPanel from '../components/SimulationStudioPanel.jsx';
import {
  Button,
  Card,
  ConfirmDialog,
  DataTable,
  Drawer,
  ErrorState,
  FormField,
  INPUT_CLASS,
  LoadingState,
  Modal,
  PageHeader,
  SearchableSelect,
  SectionTabs,
  StatusBadge,
} from '../components/ui.jsx';

export default function RfidManagementPage({ mode = 'readers' }) {
  const location = useLocation();
  const { hasPermission } = useAuth();
  const { filters, catalog, refreshCatalog } = useFilters();
  const { status: wsStatus } = useWebSocket();
  const toast = useToast();
  const canManage = hasPermission('rfid.manage');
  const canIngest = hasPermission('rfid.ingest');

  const [readers, setReaders] = useState([]);
  const [tags, setTags] = useState({ items: [], total: 0, page: 1, totalPages: 1 });
  const [events, setEvents] = useState({ items: [], total: 0, page: 1, totalPages: 1 });
  const [signalLoss, setSignalLoss] = useState({ items: [], total: 0, page: 1, totalPages: 1 });
  const [physicalStatus, setPhysicalStatus] = useState(null);
  const [dresses, setDresses] = useState([]);
  const [evalBusy, setEvalBusy] = useState(false);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [page, setPage] = useState(1);

  const [readerModal, setReaderModal] = useState(false);
  const [editingReader, setEditingReader] = useState(null);
  const [savingReader, setSavingReader] = useState(false);
  const [readerForm, setReaderForm] = useState({
    reader_code: '',
    name: '',
    model: 'Impinj R700',
    store_id: '',
    store_zone_id: '',
    ip_address: '',
    integration_mode: 'http',
    is_live_hardware: false,
  });
  const [detailReader, setDetailReader] = useState(null);
  const [confirmDeactivate, setConfirmDeactivate] = useState(null);

  const [tagModal, setTagModal] = useState(false);
  const [editingTag, setEditingTag] = useState(null);
  const [savingTag, setSavingTag] = useState(false);
  const [tagForm, setTagForm] = useState({
    epc: '',
    product_id: '',
    store_id: '',
    status: 'assigned',
    notes: '',
  });

  const [detailEvent, setDetailEvent] = useState(null);
  const [csvModal, setCsvModal] = useState(false);
  const [csvBusy, setCsvBusy] = useState(false);
  const [csvText, setCsvText] = useState('tag_epc,reader_code,timestamp,rssi\nE2801170202600000001,VR-02,2026-11-25T10:15:00.000Z,-51');

  const loadData = useCallback(async () => {
    if (mode === 'simulation' || mode === 'virtual') {
      if (mode === 'virtual') {
        setLoading(true);
        try {
          const res = await apiRequest(`/api/rfid/readers${buildQuery({ search, status: statusFilter })}`);
          setReaders((res.items || []).filter((r) => r.pipeline === 'synthetic'));
        } catch (err) {
          setError(err.message);
        } finally {
          setLoading(false);
        }
      } else {
        setLoading(false);
      }
      return;
    }

    setLoading(true);
    setError('');
    try {
      if (['readers', 'health', 'config', 'status'].includes(mode)) {
        const res = await apiRequest(`/api/rfid/readers${buildQuery({ search, status: statusFilter })}`);
        setReaders(res.items || []);
      } else if (mode === 'tags') {
        const [tRes, pRes] = await Promise.all([
          apiRequest(`/api/rfid/tags${buildQuery({ search, status: statusFilter, page, pageSize: 20 })}`),
          apiRequest('/api/catalog/products?pageSize=200').catch(() => ({ items: [] })),
        ]);
        setTags(tRes);
        setDresses(pRes.items || []);
      } else if (mode === 'events') {
        const res = await apiRequest(
          `/api/rfid/events${buildQuery({
            search,
            status: statusFilter,
            sourceType: filters.dataSource === 'simulated' ? 'simulator' : '',
            page,
            pageSize: 25,
          })}`
        );
        setEvents(res);
      } else if (mode === 'signal-loss') {
        const res = await apiRequest(
          `/api/rfid/signal-loss${buildQuery({ search, status: statusFilter, dataSource: filters.dataSource, page, pageSize: 25 })}`
        );
        setSignalLoss(res);
      } else if (mode === 'physical') {
        const res = await apiRequest('/api/rfid/physical/status');
        setPhysicalStatus(res);
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [mode, search, statusFilter, page, filters.dataSource]);

  useEffect(() => {
    setPage(1);
  }, [mode, search, statusFilter]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  async function openReaderDetail(id) {
    try {
      const res = await apiRequest(`/api/rfid/readers/${id}`);
      setDetailReader(res);
    } catch (err) {
      toast.error('Failed to load reader', err.message);
    }
  }

  async function sendTestHeartbeat(readerCode) {
    try {
      await apiRequest('/api/rfid/readers/heartbeat', {
        method: 'POST',
        body: { readerCode, status: 'online', cpuTemp: 44.5, uptimeSec: 86400, isSimulated: true },
      });
      toast.success('Heartbeat recorded', `Reader ${readerCode} reported online.`);
      loadData();
    } catch (err) {
      toast.error('Heartbeat failed', err.message);
    }
  }

  async function saveReader(e) {
    e.preventDefault();
    setSavingReader(true);
    try {
      const payload = {
        ...readerForm,
        store_id: Number(readerForm.store_id || catalog.stores[0]?.id),
        store_zone_id: readerForm.store_zone_id ? Number(readerForm.store_zone_id) : null,
      };
      if (editingReader) {
        await apiRequest(`/api/rfid/readers/${editingReader.id}`, { method: 'PUT', body: payload });
        toast.success('Reader updated', `${readerForm.reader_code} configuration saved.`);
      } else {
        await apiRequest('/api/rfid/readers', { method: 'POST', body: payload });
        toast.success('Reader created', `${readerForm.reader_code} registered to fleet.`);
      }
      setReaderModal(false);
      refreshCatalog();
      loadData();
    } catch (err) {
      toast.error('Save failed', err.message);
    } finally {
      setSavingReader(false);
    }
  }

  async function confirmDeactivateReader() {
    if (!confirmDeactivate) return;
    try {
      await apiRequest(`/api/rfid/readers/${confirmDeactivate.id}`, { method: 'DELETE' });
      toast.success('Reader deactivated', `${confirmDeactivate.reader_code} removed from active fleet.`);
      setConfirmDeactivate(null);
      refreshCatalog();
      loadData();
    } catch (err) {
      toast.error('Deactivation failed', err.message);
    }
  }

  async function saveTag(e) {
    e.preventDefault();
    setSavingTag(true);
    try {
      const payload = {
        ...tagForm,
        product_id: tagForm.product_id ? Number(tagForm.product_id) : null,
        store_id: tagForm.store_id ? Number(tagForm.store_id) : null,
      };
      if (editingTag) {
        await apiRequest(`/api/rfid/tags/${editingTag.id}`, { method: 'PUT', body: payload });
        toast.success('Tag updated', `EPC ${tagForm.epc} dress mapping updated.`);
      } else {
        await apiRequest('/api/rfid/tags', { method: 'POST', body: payload });
        toast.success('Tag registered', `EPC ${tagForm.epc} added to inventory.`);
      }
      setTagModal(false);
      loadData();
    } catch (err) {
      toast.error('Save failed', err.message);
    } finally {
      setSavingTag(false);
    }
  }

  async function handleCsvImport(e) {
    e.preventDefault();
    setCsvBusy(true);
    try {
      const res = await apiRequest('/api/rfid/import-csv', {
        method: 'POST',
        body: { csvText, isSimulated: true },
      });
      toast.success(
        'CSV batch ingested',
        `Processed: ${res.processed}, Duplicates: ${res.duplicates}, Unmapped: ${res.unmapped}`
      );
      setCsvModal(false);
      loadData();
    } catch (err) {
      toast.error('CSV import failed', err.message);
    } finally {
      setCsvBusy(false);
    }
  }

  async function handleEvaluateSignalLoss() {
    setEvalBusy(true);
    try {
      const res = await apiRequest('/api/rfid/signal-loss/evaluate', { method: 'POST', body: {} });
      toast.success('Signal-loss check complete', `Evaluated ${res.evaluated} sessions, logged ${res.created} new signal-loss records.`);
      loadData();
    } catch (err) {
      toast.error('Evaluation failed', err.message);
    } finally {
      setEvalBusy(false);
    }
  }

  const pageMeta = {
    readers: { title: 'RFID Readers', subtitle: 'Monitor synthetic virtual readers and physical hardware readers across store zones.' },
    virtual: { title: 'Virtual Reader Configuration', subtitle: 'Four configurable virtual readers mapped many-to-many across logical zones Z01–Z06.' },
    health: { title: 'Device Health', subtitle: 'Monitor heartbeat freshness, telemetry, and offline thresholds.' },
    config: { title: 'Device Configuration', subtitle: 'Configure reader integration modes and hardware monitoring.' },
    status: { title: 'Reader Connection Status', subtitle: 'Live connection status across boutique fashion zones.' },
    tags: { title: 'RFID Tags & Product Mapping', subtitle: "Manage EPC RFID tags and map them to Men's & Women's fashion SKUs." },
    events: { title: 'Detection Events', subtitle: 'Inspect raw tag detections, source pipeline provenance, RSSI, and processing status.' },
    'signal-loss': { title: 'Signal-Loss Events', subtitle: 'Distinguishes last successful detection, inferred signal-loss start, and threshold confirmation.' },
    simulation: { title: 'Simulation Studio', subtitle: 'Deterministic 500-garment simulation engine, scenarios, baseline management, and live event feed.' },
    physical: { title: 'Physical RFID Adapter (Pipeline B)', subtitle: 'Future Skanixa ZX-OH hardware integration status — strictly isolated from synthetic telemetry.' },
  }[mode] || { title: 'RFID Monitoring', subtitle: '' };

  return (
    <div className="space-y-6">
      <SectionTabs section={location.pathname === '/products/rfid-mapping' ? 'product_management' : 'rfid'} />
      <PageHeader
        title={pageMeta.title}
        subtitle={pageMeta.subtitle}
        badge={
          <StatusBadge
            status={wsStatus === 'connected' ? 'online' : wsStatus === 'connecting' ? 'connecting' : 'disconnected'}
            label={`WebSocket: ${wsStatus}`}
          />
        }
        actions={
          <>
            {['readers', 'health', 'config', 'status'].includes(mode) && canManage && (
              <Button
                icon={Plus}
                onClick={() => {
                  setEditingReader(null);
                  setReaderForm({
                    reader_code: '',
                    name: '',
                    model: 'Impinj R700',
                    store_id: catalog.stores[0]?.id || '',
                    store_zone_id: '',
                    ip_address: '',
                    integration_mode: 'http',
                    is_live_hardware: false,
                  });
                  setReaderModal(true);
                }}
              >
                Add Reader
              </Button>
            )}
            {mode === 'tags' && canManage && (
              <Button
                icon={Plus}
                onClick={() => {
                  setEditingTag(null);
                  setTagForm({ epc: '', product_id: '', store_id: catalog.stores[0]?.id || '', status: 'assigned', notes: '' });
                  setTagModal(true);
                }}
              >
                Register Tag
              </Button>
            )}
            {mode === 'events' && canIngest && (
              <Button icon={Upload} onClick={() => setCsvModal(true)}>
                Import CSV Batch
              </Button>
            )}
            {mode === 'signal-loss' && canIngest && (
              <Button icon={RefreshCw} loading={evalBusy} onClick={handleEvaluateSignalLoss}>
                Evaluate Signal Loss
              </Button>
            )}
          </>
        }
      />

      {error && <ErrorState message={error} onRetry={loadData} />}

      {['readers', 'health', 'config', 'status'].includes(mode) && (
        <Card>
          {loading ? (
            <LoadingState message="Loading RFID readers..." />
          ) : (
            <DataTable
              searchValue={search}
              onSearchChange={setSearch}
              searchPlaceholder="Search reader code, name, or IP..."
              rows={readers}
              onRowClick={(r) => openReaderDetail(r.id)}
              toolbarExtra={
                <select
                  aria-label="Filter by reader status"
                  value={statusFilter}
                  onChange={(e) => setStatusFilter(e.target.value)}
                  className="h-9 px-3 text-[12px] font-medium bg-white border border-[#E2E8F0] rounded-lg text-[#172033] hover:border-[#2563EB] focus:outline-none focus:border-[#2563EB] transition-colors"
                >
                  <option value="">All Statuses</option>
                  <option value="online">Online</option>
                  <option value="simulated">Simulated</option>
                  <option value="offline">Offline</option>
                  <option value="disconnected">Disconnected</option>
                  <option value="unknown">Unknown</option>
                </select>
              }
              columns={[
                {
                  key: 'reader_code',
                  label: 'Reader ID',
                  sortable: true,
                  render: (r) => <span className="font-mono text-[12px] font-semibold text-[#2563EB]">{r.reader_code}</span>,
                },
                { key: 'name', label: 'Reader Name', sortable: true, render: (r) => <span className="font-medium text-[#172033]">{r.name}</span> },
                {
                  key: 'pipeline',
                  label: 'Pipeline',
                  render: (r) => (
                    <StatusBadge
                      status={r.pipeline === 'physical' ? 'online' : 'simulated'}
                      label={r.pipeline === 'physical' ? 'Physical' : 'Synthetic'}
                    />
                  ),
                },
                {
                  key: 'store_name',
                  label: 'Assigned Logical Zones',
                  render: (r) => (
                    <div className="flex flex-wrap gap-1">
                      {(r.assignedZones && r.assignedZones.length > 0) ? (
                        r.assignedZones.slice(0, 3).map((az) => (
                          <span key={`${r.id}-${az.zone_id}`} className="px-1.5 py-0.5 rounded bg-[#F1F5F9] text-[11px] font-mono text-[#334155]">
                            {az.zone_code}
                          </span>
                        ))
                      ) : (
                        <span className="text-[12px] text-[#64748B]">{r.zone_name || 'Unassigned'}</span>
                      )}
                      {r.assignedZones?.length > 3 && (
                        <span className="text-[11px] text-[#64748B]">+{r.assignedZones.length - 3}</span>
                      )}
                    </div>
                  ),
                },
                { key: 'ip_address', label: 'IP Address', defaultHidden: true, render: (r) => <span className="font-mono text-[12px]">{r.ip_address || '-'}</span> },
                { key: 'status', label: 'Status', sortable: true, render: (r) => <StatusBadge status={r.status} /> },
                { key: 'total_events', label: 'Events', align: 'right', sortable: true, render: (r) => r.total_events.toLocaleString() },
                {
                  key: 'last_heartbeat_at',
                  label: 'Last Heartbeat',
                  render: (r) => <span className="text-[12px] text-[#64748B]">{r.last_heartbeat_at ? r.last_heartbeat_at.slice(0, 19).replace('T', ' ') : 'Never'}</span>,
                },
                {
                  key: 'actions',
                  label: 'Actions',
                  render: (r) => (
                    <div className="flex items-center gap-1" onClick={(e) => e.stopPropagation()}>
                      <Button variant="ghost" size="icon" onClick={() => openReaderDetail(r.id)} aria-label="View reader details">
                        <Activity className="w-4 h-4" />
                      </Button>
                      {canManage && (
                        <>
                          <Button variant="ghost" size="icon" onClick={() => sendTestHeartbeat(r.reader_code)} aria-label="Send test heartbeat">
                            <HeartPulse className="w-4 h-4 text-[#16A34A]" />
                          </Button>
                          <Button
                            variant="ghost"
                            size="icon"
                            aria-label="Edit reader"
                            onClick={() => {
                              setEditingReader(r);
                              setReaderForm({
                                reader_code: r.reader_code,
                                name: r.name,
                                model: r.model,
                                store_id: r.store_id || '',
                                store_zone_id: r.store_zone_id || '',
                                ip_address: r.ip_address || '',
                                integration_mode: r.integration_mode,
                                is_live_hardware: Boolean(r.is_live_hardware),
                              });
                              setReaderModal(true);
                            }}
                          >
                            <Edit3 className="w-4 h-4" />
                          </Button>
                          <Button
                            variant="ghost"
                            size="icon"
                            aria-label="Deactivate reader"
                            onClick={() => setConfirmDeactivate(r)}
                          >
                            <Trash2 className="w-4 h-4 text-[#DC2626]" />
                          </Button>
                        </>
                      )}
                    </div>
                  ),
                },
              ]}
            />
          )}
        </Card>
      )}

      {mode === 'tags' && (
        <Card>
          {loading ? (
            <LoadingState message="Loading RFID tag inventory..." />
          ) : (
            <DataTable
              searchValue={search}
              onSearchChange={setSearch}
              searchPlaceholder="Search EPC, product name, or SKU..."
              rows={tags.items}
              pagination={tags}
              onPageChange={setPage}
              toolbarExtra={
                <select
                  aria-label="Filter by tag status"
                  value={statusFilter}
                  onChange={(e) => setStatusFilter(e.target.value)}
                  className="h-9 px-3 text-[12px] font-medium bg-white border border-[#E2E8F0] rounded-lg text-[#172033] hover:border-[#2563EB] focus:outline-none focus:border-[#2563EB] transition-colors"
                >
                  <option value="">All Tag Statuses</option>
                  <option value="assigned">Assigned</option>
                  <option value="unassigned">Unassigned</option>
                  <option value="retired">Retired</option>
                  <option value="lost">Lost</option>
                </select>
              }
              columns={[
                { key: 'epc', label: 'Tag EPC', sortable: true, render: (t) => <span className="font-mono text-[12px] font-semibold text-[#172033]">{t.epc}</span> },
                {
                  key: 'product_name',
                  label: 'Mapped Product',
                  sortable: true,
                  render: (t) => t.product_name ? (
                    <div>
                      <span className="font-medium text-[#172033] block">{t.product_name}</span>
                      <span className="text-[11px] text-[#64748B] font-mono">
                        {t.product_sku} {t.department ? `• ${t.department === 'men' ? "Men's" : "Women's"}` : ''}
                      </span>
                    </div>
                  ) : <span className="text-[#94A3B8]">Unassigned</span>,
                },
                { key: 'store_name', label: 'Boutique', sortable: true },
                { key: 'status', label: 'Status', sortable: true, render: (t) => <StatusBadge status={t.status} /> },
                { key: 'last_seen_at', label: 'Last Detected', render: (t) => <span className="text-[12px] text-[#64748B]">{t.last_seen_at ? t.last_seen_at.slice(0, 19).replace('T', ' ') : 'Never'}</span> },
                {
                  key: 'actions',
                  label: 'Actions',
                  render: (t) =>
                    canManage && (
                      <Button
                        variant="ghost"
                        size="icon"
                        aria-label="Edit tag mapping"
                        onClick={() => {
                          setEditingTag(t);
                          setTagForm({
                            epc: t.epc,
                            product_id: t.product_id || '',
                            store_id: t.store_id || '',
                            status: t.status,
                            notes: t.notes || '',
                          });
                          setTagModal(true);
                        }}
                      >
                        <Edit3 className="w-4 h-4" />
                      </Button>
                    ),
                },
              ]}
            />
          )}
        </Card>
      )}

      {mode === 'events' && (
        <Card>
          {loading ? (
            <LoadingState message="Loading RFID event telemetry..." />
          ) : (
            <DataTable
              searchValue={search}
              onSearchChange={setSearch}
              searchPlaceholder="Search Event ID, EPC, reader, or product..."
              rows={events.items}
              pagination={events}
              onPageChange={setPage}
              onRowClick={(ev) => setDetailEvent(ev)}
              toolbarExtra={
                <select
                  aria-label="Filter by event status"
                  value={statusFilter}
                  onChange={(e) => setStatusFilter(e.target.value)}
                  className="h-9 px-3 text-[12px] font-medium bg-white border border-[#E2E8F0] rounded-lg text-[#172033] hover:border-[#2563EB] focus:outline-none focus:border-[#2563EB] transition-colors"
                >
                  <option value="">All Event Statuses</option>
                  <option value="processed">Processed</option>
                  <option value="duplicate">Duplicate Suppressed</option>
                  <option value="unmapped_tag">Unmapped Tag</option>
                  <option value="unmapped_reader">Unmapped Reader</option>
                  <option value="rejected">Rejected</option>
                </select>
              }
              columns={[
                { key: 'event_uid', label: 'Event ID', render: (e) => <span className="font-mono text-[12px] font-semibold text-[#2563EB]">{e.event_uid}</span> },
                { key: 'product_name', label: 'Product', render: (e) => e.product_name || <span className="text-[#94A3B8]">Unmapped</span> },
                { key: 'tag_epc', label: 'Tag EPC', defaultHidden: true, render: (e) => <span className="font-mono text-[12px]">{e.tag_epc}</span> },
                { key: 'reader_code', label: 'Reader', render: (e) => <span className="font-mono text-[12px]">{e.reader_code}</span> },
                { key: 'zone_name', label: 'Zone' },
                { key: 'rssi', label: 'RSSI', align: 'right', render: (e) => (e.rssi !== null ? `${e.rssi} dBm` : '-') },
                { key: 'status', label: 'Status', render: (e) => <StatusBadge status={e.status} /> },
                {
                  key: 'data_source_label',
                  label: 'Source',
                  render: (e) => (
                    <StatusBadge
                      status={e.pipeline === 'physical' ? 'online' : 'simulated'}
                      label={e.data_source_label || (e.is_simulated ? 'SIMULATED' : 'PHYSICAL_SKANIXA')}
                    />
                  ),
                },
                { key: 'event_timestamp', label: 'Timestamp (UTC)', render: (e) => <span className="text-[12px] text-[#64748B]">{e.event_timestamp?.slice(0, 19).replace('T', ' ')}</span> },
              ]}
            />
          )}
        </Card>
      )}

      {(mode === 'simulation' || mode === 'virtual') && <SimulationStudioPanel />}

      {mode === 'signal-loss' && (
        <Card
          title="Signal-Loss Lifecycle Records"
          subtitle="Note: Inferred signal-loss start reflects missing-read cadence and does not claim exact physical disappearance time."
        >
          {loading ? (
            <LoadingState message="Loading signal-loss records..." />
          ) : (
            <DataTable
              searchValue={search}
              onSearchChange={setSearch}
              searchPlaceholder="Search EPC, product, or reader..."
              rows={signalLoss.items}
              pagination={signalLoss}
              onPageChange={setPage}
              toolbarExtra={
                <select
                  aria-label="Filter by signal-loss status"
                  value={statusFilter}
                  onChange={(e) => setStatusFilter(e.target.value)}
                  className="h-9 px-3 text-[12px] font-medium bg-white border border-[#E2E8F0] rounded-lg text-[#172033]"
                >
                  <option value="">All Signal-Loss States</option>
                  <option value="inferred">Inferred</option>
                  <option value="confirmed">Confirmed</option>
                  <option value="recovered">Recovered</option>
                </select>
              }
              columns={[
                {
                  key: 'product_name',
                  label: 'Garment / EPC',
                  render: (r) => (
                    <div>
                      <div className="font-medium text-[#172033]">{r.product_name || r.tag_epc}</div>
                      <div className="text-[11px] font-mono text-[#64748B]">{r.tag_epc}</div>
                    </div>
                  ),
                },
                { key: 'zone_name', label: 'Zone', render: (r) => <span>{r.zone_code ? `${r.zone_code} — ${r.zone_name}` : r.zone_name || '—'}</span> },
                { key: 'reader_code', label: 'Reader', render: (r) => <span className="font-mono text-[12px]">{r.reader_code || '—'}</span> },
                {
                  key: 'last_successful_detection_at',
                  label: 'Last Successful Read',
                  render: (r) => <span className="font-mono text-[11px] text-[#475569]">{r.last_successful_detection_at?.slice(0, 19).replace('T', ' ')}</span>,
                },
                {
                  key: 'inferred_signal_loss_start_at',
                  label: 'Inferred Loss Start',
                  render: (r) => <span className="font-mono text-[11px] text-[#B45309]">{r.inferred_signal_loss_start_at?.slice(0, 19).replace('T', ' ')}</span>,
                },
                {
                  key: 'signal_loss_confirmed_at',
                  label: 'Confirmed At',
                  render: (r) => <span className="font-mono text-[11px] text-[#DC2626]">{r.signal_loss_confirmed_at ? r.signal_loss_confirmed_at.slice(0, 19).replace('T', ' ') : 'Pending'}</span>,
                },
                {
                  key: 'missing_duration_sec',
                  label: 'Missing / Threshold',
                  align: 'right',
                  render: (r) => <span className="tabular-nums text-[12px]">{r.missing_duration_sec}s / {r.threshold_sec}s</span>,
                },
                { key: 'status', label: 'State', render: (r) => <StatusBadge status={r.status} label={r.status} /> },
              ]}
            />
          )}
        </Card>
      )}

      {mode === 'physical' && (
        loading ? (
          <LoadingState message="Inspecting Pipeline B physical adapter..." />
        ) : physicalStatus && (
          <div className="space-y-5">
            <Card
              title={physicalStatus.adapterName}
              subtitle="Pipeline B — Physical Hardware Ingestion Adapter"
              action={<StatusBadge status="pending" label={`Status: ${String(physicalStatus.status).toUpperCase()}`} />}
            >
              <div className="p-4 rounded-xl bg-amber-50 border border-amber-200 flex items-start gap-3 text-[13px] text-[#92400E]">
                <AlertTriangle className="w-5 h-5 shrink-0 mt-0.5 text-[#D97706]" />
                <div>
                  <p className="font-semibold">Hardware Integration Pending Official Skanixa ZX-OH Documentation</p>
                  <p className="mt-1 text-[12.5px]">{physicalStatus.pendingNotice}</p>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 mt-5">
                <div className="p-4 rounded-xl bg-[#F8FAFC] border border-[#E2E8F0]">
                  <span className="text-[11px] text-[#64748B] block">Physical Events Ingested</span>
                  <span className="text-[22px] font-bold text-[#172033] tabular-nums">{physicalStatus.stats.totalEvents}</span>
                </div>
                <div className="p-4 rounded-xl bg-[#F8FAFC] border border-[#E2E8F0]">
                  <span className="text-[11px] text-[#64748B] block">Physical Sessions Built</span>
                  <span className="text-[22px] font-bold text-[#172033] tabular-nums">{physicalStatus.stats.totalSessions}</span>
                </div>
                <div className="p-4 rounded-xl bg-[#F8FAFC] border border-[#E2E8F0]">
                  <span className="text-[11px] text-[#64748B] block">Ingestion Endpoint</span>
                  <span className="text-[12.5px] font-mono font-semibold text-[#2563EB]">{physicalStatus.supportedIngestionEndpoint}</span>
                  <span className="text-[11px] text-[#64748B] block mt-1">{physicalStatus.authRequirement}</span>
                </div>
              </div>
            </Card>
          </div>
        )
      )}

      <Drawer
        open={Boolean(detailReader)}
        onClose={() => setDetailReader(null)}
        title={detailReader?.reader?.name || 'Reader Details'}
        subtitle={detailReader?.reader ? `${detailReader.reader.reader_code} • ${detailReader.reader.model}` : ''}
      >
        {detailReader && (
          <div className="space-y-6">
            <div className="grid grid-cols-2 gap-3">
              <div className="p-3.5 rounded-xl bg-[#F8FAFC] border border-[#E2E8F0]">
                <span className="text-[11px] text-[#64748B] block">Connection Status</span>
                <div className="mt-1"><StatusBadge status={detailReader.reader.status} /></div>
              </div>
              <div className="p-3.5 rounded-xl bg-[#F8FAFC] border border-[#E2E8F0]">
                <span className="text-[11px] text-[#64748B] block">Total Events</span>
                <span className="text-[18px] font-semibold text-[#172033]">{detailReader.reader.total_events.toLocaleString()}</span>
              </div>
              <div className="p-3.5 rounded-xl bg-[#F8FAFC] border border-[#E2E8F0]">
                <span className="text-[11px] text-[#64748B] block">Boutique &amp; Zone</span>
                <span className="text-[13px] font-medium text-[#172033]">{detailReader.reader.store_name} / {detailReader.reader.zone_name || 'Unassigned'}</span>
              </div>
              <div className="p-3.5 rounded-xl bg-[#F8FAFC] border border-[#E2E8F0]">
                <span className="text-[11px] text-[#64748B] block">IP Address</span>
                <span className="text-[13px] font-mono text-[#172033]">{detailReader.reader.ip_address || 'Not configured'}</span>
              </div>
            </div>

            <div>
              <h4 className="text-[13px] font-semibold text-[#172033] mb-3">Recent Detection Telemetry</h4>
              <div className="border border-[#E2E8F0] rounded-xl divide-y divide-[#F1F5F9]">
                {detailReader.recentEvents.length === 0 ? (
                  <p className="p-6 text-center text-[12px] text-[#64748B]">No events logged for this reader.</p>
                ) : (
                  detailReader.recentEvents.map((ev) => (
                    <div key={ev.id} className="px-3.5 py-2.5 flex items-center justify-between text-[12px]">
                      <div>
                        <span className="font-mono font-semibold text-[#172033]">{ev.tag_epc}</span>
                        <span className="ml-2 text-[#64748B]">{ev.product_name || 'Unmapped'}</span>
                      </div>
                      <div className="flex items-center gap-2">
                        <StatusBadge status={ev.status} />
                        <span className="text-[#94A3B8]">{ev.event_timestamp?.slice(11, 19)}</span>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        )}
      </Drawer>

      <Drawer
        open={Boolean(detailEvent)}
        onClose={() => setDetailEvent(null)}
        title={`Event ${detailEvent?.event_uid || ''}`}
        subtitle="Full RFID tag detection telemetry"
      >
        {detailEvent && (
          <div className="space-y-4 text-[13px]">
            <div className="grid grid-cols-2 gap-3">
              {[
                ['Tag EPC', detailEvent.tag_epc],
                ['Reader Code', detailEvent.reader_code],
                ['Product', detailEvent.product_name || 'Unmapped'],
                ['Boutique / Zone', `${detailEvent.store_name || '-'} / ${detailEvent.zone_name || '-'}`],
                ['RSSI Signal', detailEvent.rssi !== null ? `${detailEvent.rssi} dBm` : '-'],
                ['Antenna Port', detailEvent.antenna_port || 1],
                ['Source Type', `${detailEvent.source_type}${detailEvent.is_simulated ? ' (Simulated)' : ''}`],
                ['Event Timestamp', detailEvent.event_timestamp],
              ].map(([k, v]) => (
                <div key={k} className="p-3 rounded-xl bg-[#F8FAFC] border border-[#E2E8F0]">
                  <span className="text-[11px] text-[#64748B] block">{k}</span>
                  <span className="font-medium text-[#172033] break-all">{v}</span>
                </div>
              ))}
            </div>
            <div>
              <span className="text-[12px] font-medium text-[#172033] block mb-1.5">Raw Ingestion Payload</span>
              <pre className="p-3 rounded-xl bg-[#172033] text-[#F8FAFC] text-[11px] overflow-x-auto">
                {detailEvent.raw_payload || '{}'}
              </pre>
            </div>
          </div>
        )}
      </Drawer>

      <Modal
        open={readerModal}
        onClose={() => setReaderModal(false)}
        title={editingReader ? 'Edit RFID Reader' : 'Register RFID Reader'}
        subtitle="Assign reader hardware identity, boutique location, and telemetry mode."
      >
        <form onSubmit={saveReader} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <FormField label="Reader Code" htmlFor="rdr-code" required>
              <input id="rdr-code" required disabled={Boolean(editingReader)} value={readerForm.reader_code} onChange={(e) => setReaderForm({ ...readerForm, reader_code: e.target.value })} placeholder="RDR-DRS-07" className={`${INPUT_CLASS} font-mono`} />
            </FormField>
            <FormField label="Hardware Model" htmlFor="rdr-model" required>
              <input id="rdr-model" required value={readerForm.model} onChange={(e) => setReaderForm({ ...readerForm, model: e.target.value })} className={INPUT_CLASS} />
            </FormField>
          </div>

          <FormField label="Reader Name" htmlFor="rdr-name" required>
            <input id="rdr-name" required value={readerForm.name} onChange={(e) => setReaderForm({ ...readerForm, name: e.target.value })} placeholder="e.g., Bridal Fitting Portal" className={INPUT_CLASS} />
          </FormField>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <FormField label="Boutique" htmlFor="rdr-store" required>
              <select id="rdr-store" required value={readerForm.store_id} onChange={(e) => setReaderForm({ ...readerForm, store_id: e.target.value, store_zone_id: '' })} className={INPUT_CLASS}>
                <option value="">Select boutique...</option>
                {catalog.stores.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
              </select>
            </FormField>
            <FormField label="Store Zone" htmlFor="rdr-zone">
              <select id="rdr-zone" value={readerForm.store_zone_id} onChange={(e) => setReaderForm({ ...readerForm, store_zone_id: e.target.value })} className={INPUT_CLASS}>
                <option value="">Unassigned</option>
                {catalog.zones
                  .filter((z) => !readerForm.store_id || String(z.store_id) === String(readerForm.store_id))
                  .map((z) => <option key={z.id} value={z.id}>{z.name}</option>)}
              </select>
            </FormField>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <FormField label="IP Address" htmlFor="rdr-ip">
              <input id="rdr-ip" value={readerForm.ip_address} onChange={(e) => setReaderForm({ ...readerForm, ip_address: e.target.value })} placeholder="10.18.1.25" className={`${INPUT_CLASS} font-mono`} />
            </FormField>
            <FormField label="Ingestion Protocol" htmlFor="rdr-mode">
              <select id="rdr-mode" value={readerForm.integration_mode} onChange={(e) => setReaderForm({ ...readerForm, integration_mode: e.target.value })} className={INPUT_CLASS}>
                <option value="http">HTTP Ingestion</option>
                <option value="mqtt">MQTT Broker</option>
                <option value="simulator">Simulator</option>
              </select>
            </FormField>
          </div>

          <label className="flex items-center gap-2.5 p-3 rounded-lg bg-[#F8FAFC] border border-[#E2E8F0] text-[12px] text-[#172033] cursor-pointer">
            <input type="checkbox" checked={readerForm.is_live_hardware} onChange={(e) => setReaderForm({ ...readerForm, is_live_hardware: e.target.checked })} className="rounded border-[#E2E8F0] text-[#2563EB] focus:ring-[#2563EB]" />
            <span>Mark as live physical hardware (triggers offline alerts if heartbeat stops)</span>
          </label>

          <div className="flex justify-end gap-2 pt-3 border-t border-[#F1F5F9]">
            <Button variant="secondary" onClick={() => setReaderModal(false)}>Cancel</Button>
            <Button type="submit" loading={savingReader}>Save Reader</Button>
          </div>
        </form>
      </Modal>

      <Modal
        open={tagModal}
        onClose={() => setTagModal(false)}
        title={editingTag ? 'Edit Fashion Tag Assignment' : 'Register RFID Tag'}
        subtitle="Link an EPC tag identifier to a Men's or Women's fashion SKU."
      >
        <form onSubmit={saveTag} className="space-y-4">
          <FormField label="Tag EPC / UID" htmlFor="tag-epc" required>
            <input id="tag-epc" required disabled={Boolean(editingTag)} value={tagForm.epc} onChange={(e) => setTagForm({ ...tagForm, epc: e.target.value })} placeholder="E280689400005099F1" className={`${INPUT_CLASS} font-mono`} />
          </FormField>

          <FormField label="Assigned Product" hint="Search by product name, SKU, department, or category">
            <SearchableSelect
              options={dresses.map((p) => ({ value: p.id, label: p.name, subLabel: `${p.sku} • ${p.department === 'men' ? "Men's" : "Women's"} • ${p.category_name || ''} • ${p.size || p.dress_size || ''}` }))}
              value={tagForm.product_id}
              onChange={(val) => setTagForm({ ...tagForm, product_id: val })}
              placeholder="Search products..."
              emptyLabel="Unassigned"
            />
          </FormField>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <FormField label="Boutique" htmlFor="tag-store">
              <select id="tag-store" value={tagForm.store_id} onChange={(e) => setTagForm({ ...tagForm, store_id: e.target.value })} className={INPUT_CLASS}>
                <option value="">Global / Unassigned</option>
                {catalog.stores.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
              </select>
            </FormField>
            <FormField label="Tag Status" htmlFor="tag-status">
              <select id="tag-status" value={tagForm.status} onChange={(e) => setTagForm({ ...tagForm, status: e.target.value })} className={INPUT_CLASS}>
                <option value="assigned">Assigned</option>
                <option value="unassigned">Unassigned</option>
                <option value="retired">Retired</option>
                <option value="lost">Lost</option>
              </select>
            </FormField>
          </div>

          <div className="flex justify-end gap-2 pt-3 border-t border-[#F1F5F9]">
            <Button variant="secondary" onClick={() => setTagModal(false)}>Cancel</Button>
            <Button type="submit" loading={savingTag}>Save Tag</Button>
          </div>
        </form>
      </Modal>

      <Modal
        open={csvModal}
        onClose={() => setCsvModal(false)}
        title="Import Fashion RFID Events via CSV"
        subtitle="Batch ingest detection logs through validation, deduplication, and sessionization."
        maxWidth="max-w-xl"
      >
        <form onSubmit={handleCsvImport} className="space-y-4">
          <FormField label="CSV Payload" htmlFor="csv-payload" hint="Required columns: tag_epc, reader_code, timestamp, rssi">
            <textarea id="csv-payload" rows={7} value={csvText} onChange={(e) => setCsvText(e.target.value)} className="w-full p-3 text-[12px] font-mono bg-[#F8FAFC] border border-[#E2E8F0] rounded-lg focus:outline-none focus:border-[#2563EB] focus:ring-2 focus:ring-[#2563EB]/20" />
          </FormField>
          <div className="flex justify-end gap-2 pt-2 border-t border-[#F1F5F9]">
            <Button variant="secondary" onClick={() => setCsvModal(false)}>Cancel</Button>
            <Button type="submit" icon={Radio} loading={csvBusy}>Ingest CSV Batch</Button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(confirmDeactivate)}
        onClose={() => setConfirmDeactivate(null)}
        onConfirm={confirmDeactivateReader}
        title="Deactivate RFID Reader"
        description={`Are you sure you want to deactivate ${confirmDeactivate?.reader_code} (${confirmDeactivate?.name})?`}
        confirmLabel="Deactivate Reader"
        destructive
      />
    </div>
  );
}
