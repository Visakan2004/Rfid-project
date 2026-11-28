import { getSessionizationRules } from './sessionizationService.js';

const FORMATTER_CACHE = new Map();
const WEEKDAY_MAP = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };

function getSafeTimezone(tz) {
  const candidate = String(tz || '').trim() || 'UTC';
  if (FORMATTER_CACHE.has(candidate)) return candidate;
  try {
    const fmt = new Intl.DateTimeFormat('en-US', {
      timeZone: candidate,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      weekday: 'short',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hourCycle: 'h23',
    });
    FORMATTER_CACHE.set(candidate, fmt);
    return candidate;
  } catch {
    if (!FORMATTER_CACHE.has('UTC')) {
      FORMATTER_CACHE.set('UTC', new Intl.DateTimeFormat('en-US', {
        timeZone: 'UTC',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
        weekday: 'short',
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
        hourCycle: 'h23',
      }));
    }
    return 'UTC';
  }
}

export function getZonedParts(dateInput, timeZone = 'UTC') {
  const safeTz = getSafeTimezone(timeZone);
  const dt = dateInput instanceof Date ? dateInput : new Date(dateInput);
  if (Number.isNaN(dt.getTime())) {
    return { year: 1970, month: 1, day: 1, dateStr: '1970-01-01', dow: 0, hour: 0, timeZone: safeTz };
  }
  const parts = FORMATTER_CACHE.get(safeTz).formatToParts(dt);
  const map = {};
  for (const p of parts) {
    if (p.type !== 'literal') map[p.type] = p.value;
  }
  const year = Number(map.year);
  const month = Number(map.month);
  const day = Number(map.day);
  const hour = Number(map.hour) % 24;
  return {
    year,
    month,
    day,
    dateStr: `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`,
    dow: WEEKDAY_MAP[map.weekday] ?? dt.getUTCDay(),
    hour,
    timeZone: safeTz,
  };
}

function getTimezoneOffsetMs(utcDate, timeZone) {
  const safeTz = getSafeTimezone(timeZone);
  const parts = FORMATTER_CACHE.get(safeTz).formatToParts(utcDate);
  const map = {};
  for (const p of parts) {
    if (p.type !== 'literal') map[p.type] = p.value;
  }
  const asUtc = Date.UTC(
    Number(map.year),
    Number(map.month) - 1,
    Number(map.day),
    Number(map.hour) % 24,
    Number(map.minute),
    Number(map.second)
  );
  return asUtc - utcDate.getTime();
}

function zonedWallTimeToUtc(year, month, day, h, m, s, ms, timeZone) {
  const guess = new Date(Date.UTC(year, month - 1, day, h, m, s, ms));
  const offset1 = getTimezoneOffsetMs(guess, timeZone);
  const corrected = new Date(guess.getTime() - offset1);
  const offset2 = getTimezoneOffsetMs(corrected, timeZone);
  return offset2 !== offset1 ? new Date(guess.getTime() - offset2) : corrected;
}

export function resolveDateRange({ datePreset = '30d', startDate, endDate } = {}, timeZone = 'UTC') {
  const safeTz = getSafeTimezone(timeZone);
  const now = new Date();
  const nowLocal = getZonedParts(now, safeTz);
  let start;
  let end = new Date(now);
  let invalidRange = false;

  switch (datePreset) {
    case 'today': {
      start = zonedWallTimeToUtc(nowLocal.year, nowLocal.month, nowLocal.day, 0, 0, 0, 0, safeTz);
      end = zonedWallTimeToUtc(nowLocal.year, nowLocal.month, nowLocal.day, 23, 59, 59, 999, safeTz);
      break;
    }
    case 'yesterday': {
      const yAnchor = new Date(Date.UTC(nowLocal.year, nowLocal.month - 1, nowLocal.day) - 24 * 60 * 60 * 1000);
      const yY = yAnchor.getUTCFullYear();
      const yM = yAnchor.getUTCMonth() + 1;
      const yD = yAnchor.getUTCDate();
      start = zonedWallTimeToUtc(yY, yM, yD, 0, 0, 0, 0, safeTz);
      end = zonedWallTimeToUtc(yY, yM, yD, 23, 59, 59, 999, safeTz);
      break;
    }
    case '7d': {
      start = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
      break;
    }
    case '90d': {
      start = new Date(now.getTime() - 90 * 24 * 60 * 60 * 1000);
      break;
    }
    case 'this_month': {
      start = zonedWallTimeToUtc(nowLocal.year, nowLocal.month, 1, 0, 0, 0, 0, safeTz);
      break;
    }
    case 'previous_month': {
      const prevLast = new Date(Date.UTC(nowLocal.year, nowLocal.month - 1, 0));
      const pY = prevLast.getUTCFullYear();
      const pM = prevLast.getUTCMonth() + 1;
      const pD = prevLast.getUTCDate();
      start = zonedWallTimeToUtc(pY, pM, 1, 0, 0, 0, 0, safeTz);
      end = zonedWallTimeToUtc(pY, pM, pD, 23, 59, 59, 999, safeTz);
      break;
    }
    case 'custom': {
      const parseDateInput = (val, isEnd) => {
        if (!val) return null;
        const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(val).trim());
        if (m) {
          return isEnd
            ? zonedWallTimeToUtc(Number(m[1]), Number(m[2]), Number(m[3]), 23, 59, 59, 999, safeTz)
            : zonedWallTimeToUtc(Number(m[1]), Number(m[2]), Number(m[3]), 0, 0, 0, 0, safeTz);
        }
        const dt = new Date(val);
        return Number.isNaN(dt.getTime()) ? null : dt;
      };
      start = parseDateInput(startDate, false) || new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);
      end = parseDateInput(endDate, true) || now;
      if (start.getTime() > end.getTime()) {
        invalidRange = true;
      }
      break;
    }
    case '30d':
    default: {
      start = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);
      break;
    }
  }

  const spanMs = Math.max(60 * 1000, Math.abs(end.getTime() - start.getTime()));
  const prevEnd = new Date(start.getTime() - 1);
  const prevStart = new Date(prevEnd.getTime() - spanMs);

  return {
    preset: datePreset,
    timeZone: safeTz,
    invalidRange,
    startIso: start.toISOString(),
    endIso: end.toISOString(),
    prevStartIso: prevStart.toISOString(),
    prevEndIso: prevEnd.toISOString(),
    spanDays: Math.max(1, Math.round(spanMs / (24 * 60 * 60 * 1000))),
  };
}

export function calcGrowthPct(current, previous) {
  if (previous === null || previous === undefined || previous === 0) {
    return current === 0 ? 0 : null;
  }
  return Number((((current - previous) / previous) * 100).toFixed(1));
}

// SQL filter clause for active Men's & Women's fashion products
const ACTIVE_FASHION_EXISTS = (alias) => `
  EXISTS (
    SELECT 1
    FROM products pr
    WHERE pr.id = ${alias}.product_id
      AND pr.deleted_at IS NULL
  )
`;

export function createAnalyticsService(db) {
  function applyUserStoreScope(queryFilters, authUser) {
    const isScopedRole =
      authUser &&
      !authUser.roleSlugs.includes('super_admin') &&
      !authUser.roleSlugs.includes('analyst') &&
      authUser.assigned_store_id;

    const deptRaw = queryFilters.department ? String(queryFilters.department).trim().toLowerCase() : '';
    const department = deptRaw === 'men' || deptRaw === 'women' ? deptRaw : '';

    return {
      ...queryFilters,
      storeId: isScopedRole ? authUser.assigned_store_id : (queryFilters.storeId ? Number(queryFilters.storeId) : null),
      zoneId: queryFilters.zoneId ? Number(queryFilters.zoneId) : null,
      readerId: queryFilters.readerId ? Number(queryFilters.readerId) : null,
      productId: queryFilters.productId ? Number(queryFilters.productId) : null,
      department,
      categoryId: queryFilters.categoryId ? Number(queryFilters.categoryId) : null,
      subcategory: String(queryFilters.subcategory || queryFilters.dressType || '').trim(),
      dressType: String(queryFilters.dressType || queryFilters.subcategory || '').trim(),
      size: String(queryFilters.size || queryFilters.dressSize || '').trim(),
      dressSize: String(queryFilters.dressSize || queryFilters.size || '').trim(),
      color: String(queryFilters.color || queryFilters.dressColor || '').trim(),
      dressColor: String(queryFilters.dressColor || queryFilters.color || '').trim(),
      dataSource: queryFilters.dataSource || 'all',
    };
  }

  function appendProductAttributeFilters(clauses, params, filters, alias) {
    clauses.push(ACTIVE_FASHION_EXISTS(alias));

    if (filters.department) {
      clauses.push(`EXISTS (SELECT 1 FROM products pr WHERE pr.id = ${alias}.product_id AND pr.department = ?)`);
      params.push(filters.department);
    }
    if (filters.categoryId) {
      clauses.push(`EXISTS (SELECT 1 FROM products pr WHERE pr.id = ${alias}.product_id AND pr.category_id = ?)`);
      params.push(filters.categoryId);
    }
    if (filters.subcategory) {
      clauses.push(`EXISTS (SELECT 1 FROM products pr WHERE pr.id = ${alias}.product_id AND COALESCE(NULLIF(pr.subcategory, ''), pr.dress_type) = ?)`);
      params.push(filters.subcategory);
    }
    if (filters.size) {
      clauses.push(`EXISTS (SELECT 1 FROM products pr WHERE pr.id = ${alias}.product_id AND COALESCE(pr.size, pr.dress_size) = ?)`);
      params.push(filters.size);
    }
    if (filters.color) {
      clauses.push(`EXISTS (SELECT 1 FROM products pr WHERE pr.id = ${alias}.product_id AND COALESCE(pr.color, pr.dress_color) = ?)`);
      params.push(filters.color);
    }
  }

  function buildEventWhere(filters, startIso, endIso, alias = 'e') {
    const clauses = [`${alias}.status = 'processed'`, `${alias}.event_timestamp >= ?`, `${alias}.event_timestamp <= ?`];
    const params = [startIso, endIso];

    appendProductAttributeFilters(clauses, params, filters, alias);

    if (filters.storeId) {
      clauses.push(`${alias}.store_id = ?`);
      params.push(filters.storeId);
    }
    if (filters.zoneId) {
      clauses.push(`${alias}.store_zone_id = ?`);
      params.push(filters.zoneId);
    }
    if (filters.readerId) {
      clauses.push(`${alias}.rfid_reader_id = ?`);
      params.push(filters.readerId);
    }
    if (filters.productId) {
      clauses.push(`${alias}.product_id = ?`);
      params.push(filters.productId);
    }
    if (filters.dataSource === 'live') {
      clauses.push(`${alias}.is_simulated = 0`);
    } else if (filters.dataSource === 'simulated') {
      clauses.push(`${alias}.is_simulated = 1`);
    }

    return { where: clauses.join(' AND '), params };
  }

  function buildSessionWhere(filters, startIso, endIso, alias = 's') {
    const clauses = [`${alias}.first_detected_at >= ?`, `${alias}.first_detected_at <= ?`];
    const params = [startIso, endIso];

    appendProductAttributeFilters(clauses, params, filters, alias);

    if (filters.storeId) {
      clauses.push(`${alias}.store_id = ?`);
      params.push(filters.storeId);
    }
    if (filters.zoneId) {
      clauses.push(`${alias}.store_zone_id = ?`);
      params.push(filters.zoneId);
    }
    if (filters.readerId) {
      clauses.push(`${alias}.rfid_reader_id = ?`);
      params.push(filters.readerId);
    }
    if (filters.productId) {
      clauses.push(`${alias}.product_id = ?`);
      params.push(filters.productId);
    }
    if (filters.dataSource === 'live') {
      clauses.push(`${alias}.is_simulated = 0`);
    } else if (filters.dataSource === 'simulated') {
      clauses.push(`${alias}.is_simulated = 1`);
    }

    return { where: clauses.join(' AND '), params };
  }

  function computePeriodMetrics(filters, startIso, endIso) {
    const evW = buildEventWhere(filters, startIso, endIso, 'e');
    const evAgg = db.prepare(`
      SELECT COUNT(*) AS cnt, COUNT(DISTINCT e.tag_epc) AS unique_epcs
      FROM rfid_events e
      WHERE ${evW.where}
    `).get(...evW.params);
    const totalDetections = evAgg?.cnt || 0;
    const uniqueEpcsDetected = evAgg?.unique_epcs || 0;

    const sessW = buildSessionWhere(filters, startIso, endIso, 's');
    const sessAgg = db.prepare(`
      SELECT
        COUNT(*) AS total_sessions,
        SUM(CASE WHEN COALESCE(s.is_qualified, 1) = 1 THEN 1 ELSE 0 END) AS qualified_sessions,
        COUNT(DISTINCT s.product_id) AS unique_products,
        COUNT(DISTINCT s.rfid_tag_id) AS unique_tags,
        COALESCE(SUM(s.duration_sec), 0) AS total_duration_sec,
        COALESCE(AVG(s.duration_sec), 0) AS avg_duration_sec,
        COALESCE(MAX(s.duration_sec), 0) AS max_duration_sec,
        SUM(CASE WHEN s.classification = 'short' THEN 1 ELSE 0 END) AS short_count,
        SUM(CASE WHEN s.classification = 'medium' THEN 1 ELSE 0 END) AS medium_count,
        SUM(CASE WHEN s.classification = 'long' THEN 1 ELSE 0 END) AS long_count,
        SUM(CASE WHEN s.outcome = 'SOLD' THEN 1 ELSE 0 END) AS sold_count,
        SUM(CASE WHEN s.outcome = 'TRIED' THEN 1 ELSE 0 END) AS tried_count,
        SUM(CASE WHEN s.outcome = 'RETURNED' THEN 1 ELSE 0 END) AS returned_count,
        SUM(CASE WHEN COALESCE(s.outcome, 'UNCLASSIFIED') = 'UNCLASSIFIED' THEN 1 ELSE 0 END) AS unclassified_count
      FROM interaction_sessions s
      WHERE ${sessW.where}
    `).get(...sessW.params);

    const repeatStats = db.prepare(`
      SELECT
        COUNT(*) AS active_products,
        SUM(CASE WHEN sess_cnt > 1 THEN 1 ELSE 0 END) AS repeat_products
      FROM (
        SELECT s.rfid_tag_id, COUNT(*) AS sess_cnt
        FROM interaction_sessions s
        WHERE ${sessW.where} AND COALESCE(s.is_qualified, 1) = 1
        GROUP BY s.rfid_tag_id
      )
    `).get(...sessW.params);

    const repeatRate =
      repeatStats.active_products > 0
        ? Number(((repeatStats.repeat_products / repeatStats.active_products) * 100).toFixed(1))
        : null;

    const durations = db.prepare(`
      SELECT s.duration_sec
      FROM interaction_sessions s
      WHERE ${sessW.where}
      ORDER BY s.duration_sec ASC
    `).all(...sessW.params).map((r) => r.duration_sec);

    let medianDurationSec = null;
    if (durations.length > 0) {
      const mid = Math.floor(durations.length / 2);
      medianDurationSec =
        durations.length % 2 === 0
          ? Number(((durations[mid - 1] + durations[mid]) / 2).toFixed(1))
          : Number(durations[mid].toFixed(1));
    }

    const totalSessions = sessAgg.total_sessions || 0;
    const qualifiedSessions = sessAgg.qualified_sessions || 0;
    const avgDurationSec = totalSessions > 0 ? Number((sessAgg.avg_duration_sec || 0).toFixed(1)) : null;

    const catClauses = ['p.deleted_at IS NULL', 'p.is_active = 1'];
    const catParams = [];
    if (filters.storeId) {
      catClauses.push('p.store_id = ?');
      catParams.push(filters.storeId);
    }
    if (filters.department) {
      catClauses.push('p.department = ?');
      catParams.push(filters.department);
    }
    if (filters.categoryId) {
      catClauses.push('p.category_id = ?');
      catParams.push(filters.categoryId);
    }

    const totalCatalogProducts = db.prepare(`
      SELECT COUNT(*) AS cnt
      FROM products p
      WHERE ${catClauses.join(' AND ')}
    `).get(...catParams).cnt;

    const totalTaggedGarments = db.prepare(`
      SELECT COUNT(DISTINCT t.id) AS cnt
      FROM rfid_tags t
      JOIN products p ON p.id = t.product_id
      WHERE ${catClauses.join(' AND ')} AND t.status = 'assigned'
    `).get(...catParams).cnt;

    const topProduct = db.prepare(`
      SELECT p.id, p.name, p.sku, p.department, c.name AS category_name,
             COALESCE(NULLIF(p.garment_type, ''), NULLIF(p.subcategory, ''), p.dress_type) AS subcategory,
             COALESCE(p.size, p.dress_size) AS size,
             COALESCE(p.color, p.dress_color) AS color,
             p.dress_type, p.dress_size, p.dress_color, p.image_url, COUNT(*) AS sessions
      FROM interaction_sessions s
      JOIN products p ON p.id = s.product_id
      JOIN product_categories c ON c.id = p.category_id
      WHERE ${sessW.where}
      GROUP BY p.id
      ORDER BY sessions DESC, p.name ASC
      LIMIT 1
    `).get(...sessW.params);

    return {
      totalDetections,
      totalSessions,
      qualifiedSessions,
      uniqueProducts: sessAgg.unique_products || 0,
      uniqueEpcsDetected: Math.max(uniqueEpcsDetected, sessAgg.unique_tags || 0),
      uniqueDresses: sessAgg.unique_products || 0,
      totalCatalogProducts,
      totalTaggedGarments,
      totalCatalogDresses: totalCatalogProducts,
      totalDurationSec: Number((sessAgg.total_duration_sec || 0).toFixed(1)),
      avgDurationSec,
      medianDurationSec,
      maxDurationSec: totalSessions > 0 ? Number((sessAgg.max_duration_sec || 0).toFixed(1)) : null,
      shortCount: sessAgg.short_count || 0,
      mediumCount: sessAgg.medium_count || 0,
      longCount: sessAgg.long_count || 0,
      soldCount: sessAgg.sold_count || 0,
      triedCount: sessAgg.tried_count || 0,
      returnedCount: sessAgg.returned_count || 0,
      unclassifiedCount: sessAgg.unclassified_count || 0,
      repeatInteractionRate: repeatRate,
      repeatDenominator: repeatStats.active_products || 0,
      repeatNumerator: repeatStats.repeat_products || 0,
      mostEngagedProduct: topProduct || null,
      mostEngagedDress: topProduct || null,
    };
  }

  function resolveBoutiqueTimezoneContext(filters) {
    if (filters.storeId) {
      const store = db.prepare('SELECT id, name, timezone FROM stores WHERE id = ? AND deleted_at IS NULL').get(filters.storeId);
      const tz = getSafeTimezone(store?.timezone || 'UTC');
      return {
        primaryTimezone: tz,
        label: store?.name ? `${store.name} (${tz})` : tz,
        shortLabel: tz.replace('_', ' '),
        timezones: [tz],
        isMixed: false,
      };
    }
    const activeStores = db.prepare('SELECT id, name, timezone FROM stores WHERE deleted_at IS NULL ORDER BY id ASC').all();
    const tzList = Array.from(new Set(activeStores.map((s) => getSafeTimezone(s.timezone || 'UTC'))));
    const sysTzRow = db.prepare("SELECT setting_value FROM system_settings WHERE setting_key = 'default_timezone'").get();
    const fallbackTz = tzList[0] || getSafeTimezone(sysTzRow?.setting_value || 'UTC');
    return {
      primaryTimezone: fallbackTz,
      label: tzList.length <= 1 ? fallbackTz : `Boutique Local Time (${tzList.join(', ')})`,
      shortLabel: tzList.length <= 1 ? fallbackTz : 'Boutique Local Time',
      timezones: tzList.length > 0 ? tzList : [fallbackTz],
      isMixed: tzList.length > 1,
    };
  }

  function computeLocalTemporalStats(whereClause, params) {
    const rows = db.prepare(`
      SELECT s.first_detected_at, s.duration_sec, COALESCE(st.timezone, 'UTC') AS store_timezone
      FROM interaction_sessions s
      LEFT JOIN stores st ON st.id = s.store_id
      WHERE ${whereClause}
    `).all(...params);

    const hourCounts = Array.from({ length: 24 }, () => 0);
    const matrixMap = new Map();
    const dayTypeAcc = {
      Weekday: { sessions: 0, totalDur: 0, dates: new Set() },
      Weekend: { sessions: 0, totalDur: 0, dates: new Set() },
    };

    for (const r of rows) {
      const parts = getZonedParts(r.first_detected_at, r.store_timezone);
      hourCounts[parts.hour] += 1;
      const mKey = `${parts.dow}-${parts.hour}`;
      matrixMap.set(mKey, (matrixMap.get(mKey) || 0) + 1);
      const bucket = parts.dow === 0 || parts.dow === 6 ? dayTypeAcc.Weekend : dayTypeAcc.Weekday;
      bucket.sessions += 1;
      bucket.totalDur += Number(r.duration_sec || 0);
      bucket.dates.add(parts.dateStr);
    }

    const peakHours = hourCounts.map((sessions, hour) => ({
      hour,
      label: `${String(hour).padStart(2, '0')}:00`,
      sessions,
    }));

    const dayparts = [
      { label: 'Morning (06:00–11:59)', sessions: peakHours.filter((h) => h.hour >= 6 && h.hour < 12).reduce((a, b) => a + b.sessions, 0) },
      { label: 'Afternoon (12:00–16:59)', sessions: peakHours.filter((h) => h.hour >= 12 && h.hour < 17).reduce((a, b) => a + b.sessions, 0) },
      { label: 'Evening (17:00–22:59)', sessions: peakHours.filter((h) => h.hour >= 17 && h.hour < 23).reduce((a, b) => a + b.sessions, 0) },
    ];

    const weekdayVsWeekend = ['Weekday', 'Weekend']
      .filter((k) => dayTypeAcc[k].sessions > 0)
      .map((k) => ({
        day_type: k,
        sessions: dayTypeAcc[k].sessions,
        avg_duration_sec: Number((dayTypeAcc[k].totalDur / dayTypeAcc[k].sessions).toFixed(1)),
        active_days: dayTypeAcc[k].dates.size,
      }));

    const timeOfDayMatrix = Array.from(matrixMap.entries()).map(([k, sessions]) => {
      const [dow, hour] = k.split('-').map(Number);
      return { dow, hour, sessions };
    });

    return { peakHours, dayparts, weekdayVsWeekend, timeOfDayMatrix };
  }

  function getExecutiveDashboard(rawFilters, authUser) {
    const filters = applyUserStoreScope(rawFilters, authUser);
    const timezone = resolveBoutiqueTimezoneContext(filters);
    const range = resolveDateRange(rawFilters, timezone.primaryTimezone);
    const rules = getSessionizationRules(db);

    const current = computePeriodMetrics(filters, range.startIso, range.endIso);
    const previous = computePeriodMetrics(filters, range.prevStartIso, range.prevEndIso);

    // Reader counts
    const rClauses = ['r.deleted_at IS NULL', 'r.is_active = 1'];
    const rParams = [];
    if (filters.storeId) {
      rClauses.push('r.store_id = ?');
      rParams.push(filters.storeId);
    }
    if (filters.zoneId) {
      rClauses.push('r.store_zone_id = ?');
      rParams.push(filters.zoneId);
    }
    if (filters.readerId) {
      rClauses.push('r.id = ?');
      rParams.push(filters.readerId);
    }
    const rWhere = rClauses.join(' AND ');
    const readerRows = db.prepare(`SELECT r.status, COUNT(*) AS cnt FROM rfid_readers r WHERE ${rWhere} GROUP BY r.status`).all(...rParams);
    const readerStatusMap = { online: 0, offline: 0, disconnected: 0, warning: 0, unknown: 0, simulated: 0 };
    for (const row of readerRows) readerStatusMap[row.status] = row.cnt;
    const totalReaders = Object.values(readerStatusMap).reduce((a, b) => a + b, 0);

    const curSessW = buildSessionWhere(filters, range.startIso, range.endIso, 's');
    const prevSessW = buildSessionWhere(filters, range.prevStartIso, range.prevEndIso, 's');

    // Daily, Weekly, Monthly Dress Trends
    const dailyTrend = db.prepare(`
      SELECT substr(s.first_detected_at, 1, 10) AS bucket, COUNT(*) AS sessions, ROUND(AVG(s.duration_sec), 1) AS avg_duration
      FROM interaction_sessions s
      WHERE ${curSessW.where}
      GROUP BY bucket
      ORDER BY bucket ASC
    `).all(...curSessW.params);

    const prevDailyTrend = db.prepare(`
      SELECT substr(s.first_detected_at, 1, 10) AS bucket, COUNT(*) AS sessions
      FROM interaction_sessions s
      WHERE ${prevSessW.where}
      GROUP BY bucket
      ORDER BY bucket ASC
    `).all(...prevSessW.params);

    const weeklyTrend = db.prepare(`
      SELECT strftime('%Y-W%W', s.first_detected_at) AS bucket, COUNT(*) AS sessions
      FROM interaction_sessions s WHERE ${curSessW.where}
      GROUP BY bucket ORDER BY bucket ASC
    `).all(...curSessW.params);

    const monthlyTrend = db.prepare(`
      SELECT substr(s.first_detected_at, 1, 7) AS bucket, COUNT(*) AS sessions
      FROM interaction_sessions s WHERE ${curSessW.where}
      GROUP BY bucket ORDER BY bucket ASC
    `).all(...curSessW.params);

    // Top Fashion Products (up to 42 so Top 5 / Top 10 / Top 20 & gallery work across Men & Women)
    const topProducts = db.prepare(`
      SELECT p.id, p.sku, p.name, p.department, p.brand, p.material, p.available_sizes, p.stock_status,
             c.id AS category_id, c.name AS category_name,
             COALESCE(NULLIF(p.subcategory, ''), p.dress_type, c.name) AS subcategory,
             COALESCE(p.size, p.dress_size) AS size,
             COALESCE(p.color, p.dress_color) AS color,
             p.dress_type, p.dress_size, p.dress_color, p.unit_price, p.image_url, p.created_at,
             COUNT(*) AS sessions,
             SUM(s.detection_count) AS detections,
             ROUND(AVG(s.duration_sec), 1) AS avg_duration_sec
      FROM interaction_sessions s
      JOIN products p ON p.id = s.product_id
      JOIN product_categories c ON c.id = p.category_id
      WHERE ${curSessW.where}
      GROUP BY p.id
      ORDER BY sessions DESC, avg_duration_sec DESC
      LIMIT 42
    `).all(...curSessW.params);

    const prevProdMap = new Map(
      db.prepare(`
        SELECT s.product_id, COUNT(*) AS sessions
        FROM interaction_sessions s
        WHERE ${prevSessW.where} AND s.product_id IS NOT NULL
        GROUP BY s.product_id
      `).all(...prevSessW.params).map((r) => [r.product_id, r.sessions])
    );

    const rankedProducts = topProducts.map((d, idx) => {
      const prevSess = prevProdMap.get(d.id) || 0;
      return {
        ...d,
        rank: idx + 1,
        previousSessions: prevSess,
        growthPct: calcGrowthPct(d.sessions, prevSess),
        engagementSharePct: current.totalSessions > 0 ? Number(((d.sessions / current.totalSessions) * 100).toFixed(1)) : 0,
      };
    });

    const categoryDistribution = db.prepare(`
      SELECT c.id AS category_id, c.name AS label, c.department, COUNT(*) AS sessions,
             ROUND(AVG(s.duration_sec), 1) AS avg_duration_sec
      FROM interaction_sessions s
      JOIN products p ON p.id = s.product_id
      JOIN product_categories c ON c.id = p.category_id
      WHERE ${curSessW.where}
      GROUP BY c.id
      ORDER BY sessions DESC
    `).all(...curSessW.params);

    const dressTypeDistribution = db.prepare(`
      SELECT COALESCE(NULLIF(p.subcategory, ''), p.dress_type, c.name) AS label, COUNT(*) AS sessions
      FROM interaction_sessions s
      JOIN products p ON p.id = s.product_id
      JOIN product_categories c ON c.id = p.category_id
      WHERE ${curSessW.where}
      GROUP BY label
      ORDER BY sessions DESC
      LIMIT 12
    `).all(...curSessW.params);

    // Department comparison (respecting non-department filters so comparison stays true when switching date/store)
    const deptBaseFilters = { ...filters, department: '', categoryId: null, subcategory: '', productId: null };
    const menMetrics = computePeriodMetrics({ ...deptBaseFilters, department: 'men' }, range.startIso, range.endIso);
    const womenMetrics = computePeriodMetrics({ ...deptBaseFilters, department: 'women' }, range.startIso, range.endIso);
    const prevMen = computePeriodMetrics({ ...deptBaseFilters, department: 'men' }, range.prevStartIso, range.prevEndIso);
    const prevWomen = computePeriodMetrics({ ...deptBaseFilters, department: 'women' }, range.prevStartIso, range.prevEndIso);
    const deptSessW = buildSessionWhere(deptBaseFilters, range.startIso, range.endIso, 's');

    const deptDailyRaw = db.prepare(`
      SELECT substr(s.first_detected_at, 1, 10) AS bucket,
             SUM(CASE WHEN p.department = 'men' THEN 1 ELSE 0 END) AS men,
             SUM(CASE WHEN p.department = 'women' THEN 1 ELSE 0 END) AS women
      FROM interaction_sessions s
      JOIN products p ON p.id = s.product_id
      WHERE ${deptSessW.where}
      GROUP BY bucket
      ORDER BY bucket ASC
    `).all(...deptSessW.params);

    const categoryComparison = db.prepare(`
      SELECT p.department, c.id AS category_id, c.name AS category_name,
             COUNT(*) AS sessions,
             SUM(s.detection_count) AS detections,
             ROUND(AVG(s.duration_sec), 1) AS avg_duration_sec
      FROM interaction_sessions s
      JOIN products p ON p.id = s.product_id
      JOIN product_categories c ON c.id = p.category_id
      WHERE ${deptSessW.where}
      GROUP BY p.department, c.id
      ORDER BY sessions DESC
    `).all(...deptSessW.params);

    const deptZoneComparison = db.prepare(`
      SELECT z.name AS zone_name, st.name AS store_name,
             SUM(CASE WHEN p.department = 'men' THEN 1 ELSE 0 END) AS men_sessions,
             SUM(CASE WHEN p.department = 'women' THEN 1 ELSE 0 END) AS women_sessions,
             COUNT(*) AS total_sessions
      FROM interaction_sessions s
      JOIN products p ON p.id = s.product_id
      JOIN store_zones z ON z.id = s.store_zone_id
      JOIN stores st ON st.id = z.store_id
      WHERE ${deptSessW.where}
      GROUP BY z.id
      ORDER BY total_sessions DESC
      LIMIT 10
    `).all(...deptSessW.params);

    const departmentDistribution = [
      { department: 'women', label: "Women's Wear", sessions: womenMetrics.totalSessions, avg_duration_sec: womenMetrics.avgDurationSec },
      { department: 'men', label: "Men's Wear", sessions: menMetrics.totalSessions, avg_duration_sec: menMetrics.avgDurationSec },
    ];

    const readersFleet = db.prepare(`
      SELECT r.id, r.reader_code, r.name, r.status, r.pipeline, r.integration_mode, r.last_heartbeat_at, r.last_event_at, r.is_live_hardware,
             st.name AS store_name, z.name AS zone_name, z.code AS zone_code
      FROM rfid_readers r
      LEFT JOIN stores st ON st.id = r.store_id
      LEFT JOIN store_zones z ON z.id = r.store_zone_id
      WHERE ${rWhere}
      ORDER BY CASE r.status WHEN 'offline' THEN 0 WHEN 'disconnected' THEN 1 WHEN 'warning' THEN 2 WHEN 'unknown' THEN 3 WHEN 'simulated' THEN 4 ELSE 5 END, r.reader_code ASC
    `).all(...rParams);

    const evW = buildEventWhere(filters, range.startIso, range.endIso, 'e');
    const recentEvents = db.prepare(`
      SELECT e.id, e.event_uid, e.tag_epc, e.reader_code, e.event_type, e.status, e.rssi,
             e.event_timestamp, e.pipeline, e.data_source_label, e.is_simulated, e.is_baseline,
             p.name AS product_name, p.sku AS product_sku, p.department,
             z.code AS zone_code, z.name AS zone_name
      FROM rfid_events e
      LEFT JOIN products p ON p.id = e.product_id
      LEFT JOIN store_zones z ON z.id = e.store_zone_id
      WHERE ${evW.where}
      ORDER BY e.event_timestamp DESC, e.id DESC
      LIMIT 15
    `).all(...evW.params);

    const productDistribution = rankedProducts.map((d) => ({
      id: d.id,
      name: d.name,
      department: d.department,
      category_name: d.category_name,
      image_url: d.image_url,
      dress_type: d.dress_type,
      subcategory: d.subcategory,
      sessions: d.sessions,
      sharePct: d.engagementSharePct,
    }));

    // Fashion Engagement by Store Zone
    const zonePerformance = db.prepare(`
      SELECT z.id, z.code, z.name, z.zone_type, st.name AS store_name,
             COUNT(*) AS sessions,
             SUM(s.detection_count) AS detections,
             ROUND(AVG(s.duration_sec), 1) AS avg_duration_sec
      FROM interaction_sessions s
      JOIN store_zones z ON z.id = s.store_zone_id
      JOIN stores st ON st.id = z.store_id
      WHERE ${curSessW.where}
      GROUP BY z.id
      ORDER BY sessions DESC
    `).all(...curSessW.params);

    // Peak Fashion Interaction Hours + Daypart summary in boutique configured timezone
    const temporal = computeLocalTemporalStats(curSessW.where, curSessW.params);
    const { peakHours, dayparts, weekdayVsWeekend } = temporal;

    const insights = generateInsights({
      current,
      previous,
      zonePerformance,
      topProducts,
      peakHours,
      readerStatusMap,
      range,
      menMetrics,
      womenMetrics,
      timezone,
    });

    const simCount = db.prepare(`SELECT COUNT(*) AS cnt FROM interaction_sessions s WHERE ${curSessW.where} AND s.is_simulated = 1`).get(...curSessW.params).cnt;
    const liveCount = db.prepare(`SELECT COUNT(*) AS cnt FROM interaction_sessions s WHERE ${curSessW.where} AND s.is_simulated = 0`).get(...curSessW.params).cnt;
    const deptScopeLabel = filters.department === 'men' ? "Men's Wear" : filters.department === 'women' ? "Women's Wear" : "Men's & Women's Fashion";

    const dbHealthRow = filters.storeId
      ? db.prepare(`
          SELECT
            COUNT(*) AS total_sessions_db,
            SUM(CASE WHEN is_simulated = 0 THEN 1 ELSE 0 END) AS live_sessions_db,
            SUM(CASE WHEN is_simulated = 1 THEN 1 ELSE 0 END) AS simulated_sessions_db,
            MAX(first_detected_at) AS latest_session_at
          FROM interaction_sessions
          WHERE store_id = ?
        `).get(filters.storeId)
      : db.prepare(`
          SELECT
            COUNT(*) AS total_sessions_db,
            SUM(CASE WHEN is_simulated = 0 THEN 1 ELSE 0 END) AS live_sessions_db,
            SUM(CASE WHEN is_simulated = 1 THEN 1 ELSE 0 END) AS simulated_sessions_db,
            MAX(first_detected_at) AS latest_session_at
          FROM interaction_sessions
        `).get();
    const latestEventRow = db.prepare(`
      SELECT MAX(event_timestamp) AS latest_event_at
      FROM rfid_events
      WHERE status = 'processed'
    `).get();

    const storeScopedWindowCount = filters.storeId
      ? db.prepare(`
          SELECT COUNT(*) AS cnt FROM interaction_sessions s
          WHERE s.first_detected_at >= ? AND s.first_detected_at <= ? AND s.store_id = ?
        `).get(range.startIso, range.endIso, filters.storeId).cnt
      : db.prepare(`
          SELECT COUNT(*) AS cnt FROM interaction_sessions s
          WHERE s.first_detected_at >= ? AND s.first_detected_at <= ?
        `).get(range.startIso, range.endIso).cnt;

    let reasonCode = 'ok';
    let reasonMessage = '';
    if (range.invalidRange) {
      reasonCode = 'invalid_date_range';
      reasonMessage = 'Start date is later than end date. Adjust the custom date range to load analytics.';
    } else if (current.totalSessions === 0) {
      if ((dbHealthRow.total_sessions_db || 0) === 0) {
        reasonCode = 'no_data';
        reasonMessage = 'No qualified RFID interaction sessions have been recorded in the database yet.';
      } else if (filters.dataSource === 'live' && (dbHealthRow.live_sessions_db || 0) === 0) {
        reasonCode = 'live_only_no_hardware';
        reasonMessage = `Live Hardware Only filter is active, but zero live hardware reads have been ingested (${(dbHealthRow.simulated_sessions_db || 0).toLocaleString()} simulated sessions exist).`;
      } else if (storeScopedWindowCount > 0) {
        reasonCode = 'filter_no_match';
        reasonMessage = `${storeScopedWindowCount.toLocaleString()} sessions occurred in this date window, but none matched your active attribute, zone, or collection filters.`;
      } else {
        reasonCode = 'no_activity_in_window';
        reasonMessage = dbHealthRow.latest_session_at
          ? `No qualifying RFID detections were recorded between ${range.startIso.slice(0, 10)} and ${range.endIso.slice(0, 10)}. Latest recorded session was on ${dbHealthRow.latest_session_at.slice(0, 10)}.`
          : 'No qualifying RFID detections were recorded in the selected date range.';
      }
    }

    return {
      range,
      timezone,
      rules,
      departmentComparison: {
        men: { ...menMetrics, previousSessions: prevMen.totalSessions, growthPct: calcGrowthPct(menMetrics.totalSessions, prevMen.totalSessions) },
        women: { ...womenMetrics, previousSessions: prevWomen.totalSessions, growthPct: calcGrowthPct(womenMetrics.totalSessions, prevWomen.totalSessions) },
        dailySeries: deptDailyRaw,
        categoryComparison,
        zoneComparison: deptZoneComparison,
      },
      dataNotice: {
        containsSimulatedData: simCount > 0,
        simulatedSessionsCount: simCount,
        liveSessionsCount: liveCount,
        totalSessionsCount: current.totalSessions,
        methodologyNote: `All metrics reflect active ${deptScopeLabel} RFID telemetry. Qualified sessions group consecutive reads using configurable inactivity rules and do not identify individual shoppers.`,
        dataAvailability: {
          reasonCode,
          reasonMessage,
          invalidRange: Boolean(range.invalidRange),
          latestSessionAt: dbHealthRow.latest_session_at || null,
          latestEventAt: latestEventRow.latest_event_at || null,
          totalSessionsInDb: dbHealthRow.total_sessions_db || 0,
          liveSessionsInDb: dbHealthRow.live_sessions_db || 0,
          simulatedSessionsInDb: dbHealthRow.simulated_sessions_db || 0,
          totalReaders,
          onlineReaders: readerStatusMap.online,
          warningReaders: readerStatusMap.warning,
          offlineReaders: readerStatusMap.offline,
        },
      },
      kpis: [
        {
          id: 'total_detections',
          title: 'Total RFID Detections',
          value: current.totalDetections,
          previousValue: previous.totalDetections,
          changePct: calcGrowthPct(current.totalDetections, previous.totalDetections),
          unit: 'reads',
          definition: 'Total valid RFID tag detection events mapped to active fashion garments.',
        },
        {
          id: 'total_tagged_garments',
          title: 'Total Tagged Garments',
          value: current.totalTaggedGarments,
          subValue: `${current.totalCatalogProducts} active SKUs in catalog`,
          previousValue: null,
          changePct: null,
          unit: 'garments',
          definition: 'Active fashion garments with assigned RFID EPC tags in selected store/collection scope.',
        },
        {
          id: 'total_sessions',
          title: 'Qualified Product Interactions',
          value: current.qualifiedSessions,
          previousValue: previous.qualifiedSessions,
          changePct: calcGrowthPct(current.qualifiedSessions, previous.qualifiedSessions),
          unit: 'sessions',
          definition: `Sessions satisfying configured qualification rules (${rules.inactivityTimeoutSec}s inactivity timeout).`,
        },
        {
          id: 'unique_dresses',
          title: 'Unique Products Detected',
          value: current.uniqueEpcsDetected,
          subValue: `${current.uniqueProducts} of ${current.totalCatalogProducts} catalog SKUs`,
          previousValue: previous.uniqueEpcsDetected,
          changePct: calcGrowthPct(current.uniqueEpcsDetected, previous.uniqueEpcsDetected),
          unit: 'EPCs',
          definition: 'Distinct RFID EPCs detected in valid events during the selected period.',
        },
        {
          id: 'avg_duration',
          title: 'Average Interaction Duration',
          value: current.avgDurationSec,
          previousValue: previous.avgDurationSec,
          changePct: current.avgDurationSec !== null && previous.avgDurationSec !== null ? calcGrowthPct(current.avgDurationSec, previous.avgDurationSec) : null,
          unit: 'sec',
          subValue: current.totalSessions > 0 ? `Median: ${current.medianDurationSec}s • ${current.longCount} deep (>60s)` : 'No qualifying sessions',
          definition: 'Total valid session duration divided by valid interaction sessions (N/A when zero sessions).',
        },
        {
          id: 'repeat_rate',
          title: 'Repeat Garment Engagement',
          value: current.repeatInteractionRate,
          previousValue: previous.totalSessions > 0 ? previous.repeatInteractionRate : null,
          changePct: current.repeatInteractionRate !== null && previous.repeatInteractionRate !== null ? calcGrowthPct(current.repeatInteractionRate, previous.repeatInteractionRate) : null,
          unit: '%',
          subValue: current.repeatDenominator > 0 ? `${current.repeatNumerator} of ${current.repeatDenominator} garments` : 'No interacted garments',
          definition: current.repeatDenominator > 0
            ? `Garments with >1 qualifying session (${current.repeatNumerator}/${current.repeatDenominator}) divided by garments with >=1 qualifying session.`
            : 'Garments with multiple qualifying sessions divided by garments with >=1 qualifying session.',
        },
      ],
      outcomeKpis: [
        {
          id: 'sold_items',
          title: 'Sold Items',
          outcome: 'SOLD',
          value: current.soldCount,
          previousValue: previous.soldCount,
          changePct: calcGrowthPct(current.soldCount, previous.soldCount),
          unit: 'sessions',
          definition: 'Sessions supported by simulated or real POS sale confirmation evidence.',
        },
        {
          id: 'tried_items',
          title: 'Tried Items',
          outcome: 'TRIED',
          value: current.triedCount,
          previousValue: previous.triedCount,
          changePct: calcGrowthPct(current.triedCount, previous.triedCount),
          unit: 'sessions',
          definition: 'Sessions with fitting-room zone detection evidence (Z03/Z04).',
        },
        {
          id: 'returned_items',
          title: 'Returned Items',
          outcome: 'RETURNED',
          value: current.returnedCount,
          previousValue: previous.returnedCount,
          changePct: calcGrowthPct(current.returnedCount, previous.returnedCount),
          unit: 'sessions',
          definition: `Sessions returning to display racks under configured return rule (${rules.returnRuleThresholdSec}s).`,
        },
        {
          id: 'unclassified_items',
          title: 'Unclassified Items',
          outcome: 'UNCLASSIFIED',
          value: current.unclassifiedCount,
          previousValue: previous.unclassifiedCount,
          changePct: calcGrowthPct(current.unclassifiedCount, previous.unclassifiedCount),
          unit: 'sessions',
          definition: 'Sessions without sufficient POS, fitting-room, or return evidence.',
        },
      ],
      recentEvents,
      charts: {
        interactionTrend: {
          daily: dailyTrend,
          previousDaily: prevDailyTrend,
          hasPreviousData: previous.totalSessions > 0 && prevDailyTrend.length > 0,
          weekly: weeklyTrend,
          monthly: monthlyTrend,
        },
        productRanking: rankedProducts,
        dressRanking: rankedProducts,
        productDistribution,
        dressDistribution: productDistribution,
        categoryDistribution,
        departmentDistribution,
        dressTypeDistribution,
        zonePerformance,
        peakHours,
        dayparts,
        weekdayVsWeekend,
        durationSummary: {
          avgSec: current.avgDurationSec,
          medianSec: current.medianDurationSec,
          maxSec: current.maxDurationSec,
        },
        durationDistribution: [
          { label: `Short (0–${rules.shortMaxSec}s)`, key: 'short', count: current.shortCount },
          { label: `Medium (${rules.shortMaxSec + 1}–${rules.mediumMaxSec}s)`, key: 'medium', count: current.mediumCount },
          { label: `Long (>${rules.mediumMaxSec}s)`, key: 'long', count: current.longCount },
        ],
        readerStatus: readerStatusMap,
        readers: readersFleet,
      },
      insights,
    };
  }

  function generateInsights({ current, previous, zonePerformance, topProducts, peakHours, readerStatusMap, range, menMetrics, womenMetrics, timezone }) {
    const insights = [];
    if (current.totalSessions === 0) {
      insights.push({
        type: 'empty',
        severity: 'info',
        title: 'No Fashion Interactions in Selected Period',
        summary: `Zero qualified interaction sessions were recorded between ${range.startIso.slice(0, 10)} and ${range.endIso.slice(0, 10)}.`,
        metric: '0 sessions',
      });
      return insights;
    }

    if (menMetrics && womenMetrics && (menMetrics.totalSessions > 0 || womenMetrics.totalSessions > 0)) {
      const totalCombined = Math.max(1, menMetrics.totalSessions + womenMetrics.totalSessions);
      const womenShare = Number(((womenMetrics.totalSessions / totalCombined) * 100).toFixed(1));
      const menShare = Number((100 - womenShare).toFixed(1));
      insights.push({
        type: 'department',
        severity: 'info',
        title: `Department Split: Women's ${womenShare}% vs Men's ${menShare}%`,
        summary: `Women's Wear recorded ${womenMetrics.totalSessions} sessions (${womenMetrics.avgDurationSec}s avg) compared to Men's Wear with ${menMetrics.totalSessions} sessions (${menMetrics.avgDurationSec}s avg).`,
        metric: `${womenMetrics.totalSessions}W / ${menMetrics.totalSessions}M`,
      });
    }

    if (zonePerformance.length > 0) {
      const topZ = zonePerformance[0];
      const share = Number(((topZ.sessions / current.totalSessions) * 100).toFixed(1));
      insights.push({
        type: 'zone',
        severity: 'info',
        title: `Highest Engagement Zone: ${topZ.name}`,
        summary: `${topZ.name} (${topZ.store_name}) captured ${topZ.sessions} fashion sessions (${share}% share) at ${topZ.avg_duration_sec}s avg duration.`,
        metric: `${share}% share`,
      });
    }

    if (topProducts.length > 0) {
      const topD = topProducts[0];
      insights.push({
        type: 'product',
        severity: 'success',
        title: `Most Interacted SKU: ${topD.name}`,
        summary: `${topD.name} (${topD.department === 'men' ? "Men's" : "Women's"} • ${topD.category_name || topD.subcategory || 'Fashion'}, ${topD.size || '-'}) recorded ${topD.sessions} sessions at ${topD.avg_duration_sec}s average engagement.`,
        metric: `${topD.sessions} sessions`,
      });
    }

    const sortedHours = [...peakHours].sort((a, b) => b.sessions - a.sessions);
    if (sortedHours[0]?.sessions > 0) {
      const topHour = sortedHours[0];
      const nextHour = (topHour.hour + 1) % 24;
      const tzLabel = timezone?.shortLabel || 'Boutique Local Time';
      insights.push({
        type: 'peak_hour',
        severity: 'info',
        title: `Peak Activity Hour: ${topHour.label}–${String(nextHour).padStart(2, '0')}:00`,
        summary: `Garment interaction volume peaked at ${topHour.label} (${tzLabel}) with ${topHour.sessions} qualified sessions over the ${range.spanDays}-day window.`,
        metric: `${topHour.sessions} sessions`,
      });
    }

    const growth = calcGrowthPct(current.totalSessions, previous.totalSessions);
    if (growth !== null) {
      insights.push({
        type: 'trend',
        severity: growth >= 0 ? 'success' : 'warning',
        title: `Fashion Engagement ${growth >= 0 ? 'Up' : 'Down'} ${Math.abs(growth)}% vs Prior Period`,
        summary: `Qualified product sessions moved from ${previous.totalSessions} to ${current.totalSessions} compared to the previous ${range.spanDays}-day period.`,
        metric: `${growth >= 0 ? '+' : ''}${growth}%`,
      });
    }

    if (readerStatusMap.offline > 0) {
      insights.push({
        type: 'hardware',
        severity: 'warning',
        title: `${readerStatusMap.offline} Reader(s) Offline`,
        summary: `Check RFID reader heartbeat connectivity to avoid blind spots in garment zone tracking.`,
        metric: `${readerStatusMap.offline} offline`,
      });
    }

    return insights;
  }

  function getInteractionAnalytics(rawFilters, authUser) {
    const filters = applyUserStoreScope(rawFilters, authUser);
    const timezone = resolveBoutiqueTimezoneContext(filters);
    const range = resolveDateRange(rawFilters, timezone.primaryTimezone);
    const rules = getSessionizationRules(db);
    const current = computePeriodMetrics(filters, range.startIso, range.endIso);
    const sessW = buildSessionWhere(filters, range.startIso, range.endIso, 's');

    const page = Math.max(1, Number(rawFilters.page || 1));
    const pageSize = Math.min(100, Math.max(5, Number(rawFilters.pageSize || 20)));
    const offset = (page - 1) * pageSize;

    const sortMap = {
      first_detected_at: 's.first_detected_at',
      last_detected_at: 's.last_detected_at',
      duration_sec: 's.duration_sec',
      detection_count: 's.detection_count',
    };
    const sortCol = sortMap[rawFilters.sortBy] || 's.first_detected_at';
    const sortDir = String(rawFilters.sortDir).toUpperCase() === 'ASC' ? 'ASC' : 'DESC';

    const extraClauses = [sessW.where];
    const extraParams = [...sessW.params];

    if (rawFilters.classification) {
      extraClauses.push('s.classification = ?');
      extraParams.push(rawFilters.classification);
    }
    if (rawFilters.outcome) {
      extraClauses.push('s.outcome = ?');
      extraParams.push(String(rawFilters.outcome).toUpperCase());
    }
    if (rawFilters.search) {
      const q = `%${String(rawFilters.search).trim()}%`;
      extraClauses.push('(s.session_code LIKE ? OR p.name LIKE ? OR p.sku LIKE ? OR t.epc LIKE ? OR z.name LIKE ?)');
      extraParams.push(q, q, q, q, q);
    }

    const fullWhere = extraClauses.join(' AND ');
    const total = db.prepare(`
      SELECT COUNT(*) AS cnt
      FROM interaction_sessions s
      JOIN products p ON p.id = s.product_id
      LEFT JOIN rfid_tags t ON t.id = s.rfid_tag_id
      LEFT JOIN store_zones z ON z.id = s.store_zone_id
      WHERE ${fullWhere}
    `).get(...extraParams).cnt;

    const sessions = db.prepare(`
      SELECT s.*, p.name AS product_name, p.sku AS product_sku, p.image_url AS product_image_url,
             COALESCE(NULLIF(p.department, ''), c.department, 'women') AS department,
             c.name AS category_name,
             COALESCE(NULLIF(p.subcategory, ''), p.dress_type) AS subcategory,
             COALESCE(p.size, p.dress_size) AS size,
             COALESCE(p.color, p.dress_color) AS color,
             p.dress_type, p.dress_size, p.dress_color,
             t.epc AS tag_epc, st.name AS store_name, st.code AS store_code,
             z.name AS zone_name, z.code AS zone_code,
             pz.name AS previous_zone_name, pz.code AS previous_zone_code,
             r.reader_code, r.name AS reader_name,
             pt.transaction_ref AS pos_ref, pt.purchased_at AS pos_purchased_at
      FROM interaction_sessions s
      JOIN products p ON p.id = s.product_id
      JOIN product_categories c ON c.id = p.category_id
      LEFT JOIN rfid_tags t ON t.id = s.rfid_tag_id
      LEFT JOIN stores st ON st.id = s.store_id
      LEFT JOIN store_zones z ON z.id = s.store_zone_id
      LEFT JOIN store_zones pz ON pz.id = s.previous_zone_id
      LEFT JOIN rfid_readers r ON r.id = s.rfid_reader_id
      LEFT JOIN pos_transactions pt ON pt.id = s.pos_transaction_id
      WHERE ${fullWhere}
      ORDER BY ${sortCol} ${sortDir}
      LIMIT ? OFFSET ?
    `).all(...extraParams, pageSize, offset);

    const repeatProducts = db.prepare(`
      SELECT p.id, p.sku, p.name, p.department, c.name AS category_name,
             COALESCE(NULLIF(p.subcategory, ''), p.dress_type) AS subcategory,
             COALESCE(p.size, p.dress_size) AS size,
             COALESCE(p.color, p.dress_color) AS color,
             p.dress_type, p.dress_size, p.dress_color, p.image_url,
             COUNT(*) AS session_count,
             ROUND(AVG(s.duration_sec), 1) AS avg_duration_sec,
             SUM(s.detection_count) AS total_detections
      FROM interaction_sessions s
      JOIN products p ON p.id = s.product_id
      JOIN product_categories c ON c.id = p.category_id
      WHERE ${sessW.where}
      GROUP BY p.id
      HAVING session_count > 1
      ORDER BY session_count DESC
      LIMIT 20
    `).all(...sessW.params);

    const dailyTrends = db.prepare(`
      SELECT substr(s.first_detected_at, 1, 10) AS date,
             COUNT(*) AS sessions,
             COUNT(DISTINCT s.rfid_tag_id) AS active_tags,
             ROUND(AVG(s.duration_sec), 1) AS avg_duration_sec
      FROM interaction_sessions s
      WHERE ${sessW.where}
      GROUP BY date
      ORDER BY date ASC
    `).all(...sessW.params);

    const posWhere = ['purchased_at >= ?', 'purchased_at <= ?'];
    const posParams = [range.startIso, range.endIso];
    if (filters.storeId) {
      posWhere.push('store_id = ?');
      posParams.push(filters.storeId);
    }
    if (filters.dataSource === 'live' || filters.dataSource === 'physical') {
      posWhere.push("pipeline = 'physical'");
    } else if (filters.dataSource === 'simulated') {
      posWhere.push("pipeline = 'synthetic'");
    }
    const posPurchases = db.prepare(`SELECT COUNT(*) AS cnt FROM pos_transactions WHERE ${posWhere.join(' AND ')}`).get(...posParams).cnt;
    const deepEngagements = current.mediumCount + current.longCount;

    const funnel = [
      {
        stage: 'Valid Garment RFID Reads',
        count: current.totalDetections,
        basis: 'Observed',
        description: 'Valid RFID detection events mapped to active fashion garments.',
      },
      {
        stage: 'Qualified Product Sessions',
        count: current.qualifiedSessions,
        basis: 'Sessionized',
        description: `Reads grouped with ${rules.inactivityTimeoutSec}s timeout & ${rules.duplicateWindowSec}s duplicate suppression.`,
      },
      {
        stage: 'Fitting-Room & Deep Engagement',
        count: current.triedCount + current.returnedCount + current.soldCount || deepEngagements,
        basis: 'Inferred',
        description: `Garments tried in fitting suites (${current.triedCount} TRIED, ${current.returnedCount} RETURNED) or deep engagement (> ${rules.mediumMaxSec}s).`,
      },
      {
        stage: 'POS-Confirmed Sales',
        count: posPurchases > 0 ? posPurchases : null,
        basis: posPurchases > 0 ? 'POS Confirmed' : 'Not Connected',
        description: posPurchases > 0
          ? `${posPurchases} POS-confirmed sale records matching RFID tags (never inferred from signal loss alone).`
          : 'No POS sale records in selected source/window. RFID signal loss alone does not classify a sale.',
      },
    ];

    return {
      range,
      timezone,
      rules,
      metrics: {
        ...current,
        interactionsPerHour: Number((current.totalSessions / (range.spanDays * 24)).toFixed(2)),
      },
      outcomeBreakdown: [
        { outcome: 'SOLD', count: current.soldCount },
        { outcome: 'TRIED', count: current.triedCount },
        { outcome: 'RETURNED', count: current.returnedCount },
        { outcome: 'UNCLASSIFIED', count: current.unclassifiedCount },
      ],
      sessions: {
        items: sessions,
        total,
        page,
        pageSize,
        totalPages: Math.max(1, Math.ceil(total / pageSize)),
      },
      repeatProducts,
      dailyTrends,
      funnel,
    };
  }

  function getSessionDetail(sessionId, authUser) {
    if (!Number.isInteger(sessionId) || sessionId <= 0) return null;
    const scope = applyUserStoreScope({}, authUser);

    const session = db.prepare(`
      SELECT s.*, p.name AS product_name, p.sku AS product_sku, p.image_url AS product_image_url,
             COALESCE(NULLIF(p.department, ''), c.department, 'women') AS department,
             c.name AS category_name,
             COALESCE(NULLIF(p.subcategory, ''), p.dress_type) AS subcategory,
             COALESCE(p.size, p.dress_size) AS size,
             COALESCE(p.color, p.dress_color) AS color,
             p.garment_type, p.style, p.barcode,
             t.epc AS tag_epc, st.name AS store_name, st.code AS store_code, st.timezone AS store_timezone,
             z.name AS zone_name, z.code AS zone_code, z.zone_type AS zone_type,
             pz.name AS previous_zone_name, pz.code AS previous_zone_code,
             r.reader_code, r.name AS reader_name,
             pt.transaction_ref AS pos_ref, pt.purchased_at AS pos_purchased_at, pt.amount AS pos_amount, pt.quantity AS pos_quantity
      FROM interaction_sessions s
      JOIN products p ON p.id = s.product_id
      JOIN product_categories c ON c.id = p.category_id
      LEFT JOIN rfid_tags t ON t.id = s.rfid_tag_id
      LEFT JOIN stores st ON st.id = s.store_id
      LEFT JOIN store_zones z ON z.id = s.store_zone_id
      LEFT JOIN store_zones pz ON pz.id = s.previous_zone_id
      LEFT JOIN rfid_readers r ON r.id = s.rfid_reader_id
      LEFT JOIN pos_transactions pt ON pt.id = s.pos_transaction_id
      WHERE s.id = ?
        ${scope.storeId ? 'AND s.store_id = ?' : ''}
    `).get(sessionId, ...(scope.storeId ? [scope.storeId] : []));

    if (!session) return null;

    const timeline = db.prepare(`
      SELECT e.id, e.event_uid, e.tag_epc, e.reader_code, e.rssi, e.antenna_port,
             e.event_timestamp, e.status, e.source_type, e.pipeline, e.is_simulated,
             z.code AS zone_code, z.name AS zone_name
      FROM rfid_events e
      LEFT JOIN store_zones z ON z.id = e.store_zone_id
      WHERE e.rfid_tag_id = ?
        AND e.store_id = ?
        AND e.event_timestamp >= strftime('%Y-%m-%dT%H:%M:%fZ', datetime(?, '-5 seconds'))
        AND e.event_timestamp <= strftime('%Y-%m-%dT%H:%M:%fZ', datetime(?, '+5 seconds'))
        AND e.pipeline = ?
      ORDER BY e.event_timestamp ASC, e.id ASC
      LIMIT 60
    `).all(
      session.rfid_tag_id,
      session.store_id,
      session.first_detected_at,
      session.last_detected_at,
      session.pipeline || 'synthetic'
    );

    const signalLossEvents = db.prepare(`
      SELECT id, last_successful_detection_at, inferred_signal_loss_start_at, signal_loss_confirmed_at,
             missing_duration_sec, threshold_sec, status
      FROM signal_loss_events
      WHERE rfid_tag_id = ? AND store_id = ?
        AND last_successful_detection_at >= strftime('%Y-%m-%dT%H:%M:%fZ', datetime(?, '-60 seconds'))
        AND last_successful_detection_at <= strftime('%Y-%m-%dT%H:%M:%fZ', datetime(?, '+300 seconds'))
      ORDER BY last_successful_detection_at ASC
      LIMIT 10
    `).all(session.rfid_tag_id, session.store_id, session.first_detected_at, session.last_detected_at);

    return {
      session,
      timeline,
      signalLossEvents,
    };
  }

  function getProductIntelligence(rawFilters, authUser) {
    const filters = applyUserStoreScope(rawFilters, authUser);
    const timezone = resolveBoutiqueTimezoneContext(filters);
    const range = resolveDateRange(rawFilters, timezone.primaryTimezone);
    const curW = buildSessionWhere(filters, range.startIso, range.endIso, 's');
    const prevW = buildSessionWhere(filters, range.prevStartIso, range.prevEndIso, 's');

    const totalSessions = db.prepare(`SELECT COUNT(*) AS cnt FROM interaction_sessions s WHERE ${curW.where}`).get(...curW.params).cnt;

    const prodClauses = [`p.deleted_at IS NULL`];
    const prodParams = [];
    if (filters.storeId) {
      prodClauses.push('p.store_id = ?');
      prodParams.push(filters.storeId);
    }
    if (filters.department) {
      prodClauses.push('p.department = ?');
      prodParams.push(filters.department);
    }
    if (filters.categoryId) {
      prodClauses.push('p.category_id = ?');
      prodParams.push(filters.categoryId);
    }
    if (filters.subcategory) {
      prodClauses.push("COALESCE(NULLIF(p.subcategory, ''), p.dress_type) = ?");
      prodParams.push(filters.subcategory);
    }
    if (filters.size) {
      prodClauses.push('COALESCE(p.size, p.dress_size) = ?');
      prodParams.push(filters.size);
    }
    if (filters.color) {
      prodClauses.push('COALESCE(p.color, p.dress_color) = ?');
      prodParams.push(filters.color);
    }

    const productRows = db.prepare(`
      SELECT p.id, p.sku, p.name, p.unit_price, p.is_active, p.image_url,
             COALESCE(NULLIF(p.department, ''), c.department, 'women') AS department,
             p.brand, p.material, p.available_sizes, p.stock_status,
             COALESCE(NULLIF(p.subcategory, ''), p.dress_type, c.name) AS subcategory,
             COALESCE(p.size, p.dress_size) AS size,
             COALESCE(p.color, p.dress_color) AS color,
             p.dress_type, p.dress_size, p.dress_color,
             c.id AS category_id, c.name AS category_name, st.name AS store_name, z.name AS default_zone_name,
             COUNT(s.id) AS sessions,
             COALESCE(SUM(s.detection_count), 0) AS detections,
             ROUND(COALESCE(AVG(s.duration_sec), 0), 1) AS avg_duration_sec,
             COALESCE(MAX(s.duration_sec), 0) AS max_duration_sec,
             SUM(CASE WHEN s.classification = 'long' THEN 1 ELSE 0 END) AS long_sessions
      FROM products p
      JOIN product_categories c ON c.id = p.category_id
      LEFT JOIN stores st ON st.id = p.store_id
      LEFT JOIN store_zones z ON z.id = p.default_zone_id
      LEFT JOIN interaction_sessions s ON s.product_id = p.id AND (${curW.where})
      WHERE ${prodClauses.join(' AND ')}
      GROUP BY p.id
      ORDER BY sessions DESC, avg_duration_sec DESC, p.name ASC
    `).all(...curW.params, ...prodParams);

    const prevMap = new Map(
      db.prepare(`
        SELECT s.product_id, COUNT(*) AS sessions
        FROM interaction_sessions s
        WHERE ${prevW.where} AND s.product_id IS NOT NULL
        GROUP BY s.product_id
      `).all(...prevW.params).map((r) => [r.product_id, r.sessions])
    );

    const enriched = productRows.map((row, idx) => {
      const prevSessions = prevMap.get(row.id) || 0;
      const growthPct = calcGrowthPct(row.sessions, prevSessions);
      const sharePct = totalSessions > 0 ? Number(((row.sessions / totalSessions) * 100).toFixed(1)) : 0;
      return {
        ...row,
        rank: idx + 1,
        previousSessions: prevSessions,
        growthPct,
        engagementSharePct: sharePct,
      };
    });

    const departmentBreakdown = db.prepare(`
      SELECT COALESCE(NULLIF(p.department, ''), c.department, 'women') AS department,
             CASE WHEN COALESCE(NULLIF(p.department, ''), c.department, 'women') = 'men' THEN 'Men''s Wear' ELSE 'Women''s Wear' END AS label,
             COUNT(DISTINCT p.id) AS product_count,
             COUNT(s.id) AS sessions,
             COALESCE(SUM(s.detection_count), 0) AS detections,
             ROUND(COALESCE(AVG(s.duration_sec), 0), 1) AS avg_duration_sec
      FROM products p
      JOIN product_categories c ON c.id = p.category_id
      LEFT JOIN interaction_sessions s ON s.product_id = p.id AND (${curW.where})
      WHERE ${prodClauses.join(' AND ')}
      GROUP BY COALESCE(NULLIF(p.department, ''), c.department, 'women')
      ORDER BY sessions DESC
    `).all(...curW.params, ...prodParams).map((r) => ({
      ...r,
      sharePct: totalSessions > 0 ? Number(((r.sessions / totalSessions) * 100).toFixed(1)) : 0,
    }));

    const categoryBreakdown = db.prepare(`
      SELECT c.id AS category_id, c.department, c.name AS label,
             COUNT(DISTINCT p.id) AS product_count,
             COUNT(s.id) AS sessions,
             COALESCE(SUM(s.detection_count), 0) AS detections,
             ROUND(COALESCE(AVG(s.duration_sec), 0), 1) AS avg_duration_sec
      FROM products p
      JOIN product_categories c ON c.id = p.category_id
      LEFT JOIN interaction_sessions s ON s.product_id = p.id AND (${curW.where})
      WHERE ${prodClauses.join(' AND ')}
      GROUP BY c.id
      ORDER BY sessions DESC
    `).all(...curW.params, ...prodParams).map((r) => ({
      ...r,
      sharePct: totalSessions > 0 ? Number(((r.sessions / totalSessions) * 100).toFixed(1)) : 0,
    }));

    const sizeBreakdown = db.prepare(`
      SELECT COALESCE(p.size, p.dress_size) AS label,
             COUNT(DISTINCT p.id) AS product_count,
             COUNT(s.id) AS sessions,
             COALESCE(SUM(s.detection_count), 0) AS detections,
             ROUND(COALESCE(AVG(s.duration_sec), 0), 1) AS avg_duration_sec
      FROM products p
      JOIN product_categories c ON c.id = p.category_id
      LEFT JOIN interaction_sessions s ON s.product_id = p.id AND (${curW.where})
      WHERE ${prodClauses.join(' AND ')} AND COALESCE(p.size, p.dress_size) IS NOT NULL AND TRIM(COALESCE(p.size, p.dress_size)) != ''
      GROUP BY label
      ORDER BY sessions DESC
    `).all(...curW.params, ...prodParams).map((r) => ({
      ...r,
      sharePct: totalSessions > 0 ? Number(((r.sessions / totalSessions) * 100).toFixed(1)) : 0,
    }));

    const colorBreakdown = db.prepare(`
      SELECT COALESCE(p.color, p.dress_color) AS label,
             COUNT(DISTINCT p.id) AS product_count,
             COUNT(s.id) AS sessions,
             COALESCE(SUM(s.detection_count), 0) AS detections,
             ROUND(COALESCE(AVG(s.duration_sec), 0), 1) AS avg_duration_sec
      FROM products p
      JOIN product_categories c ON c.id = p.category_id
      LEFT JOIN interaction_sessions s ON s.product_id = p.id AND (${curW.where})
      WHERE ${prodClauses.join(' AND ')} AND COALESCE(p.color, p.dress_color) IS NOT NULL AND TRIM(COALESCE(p.color, p.dress_color)) != ''
      GROUP BY label
      ORDER BY sessions DESC
    `).all(...curW.params, ...prodParams).map((r) => ({
      ...r,
      sharePct: totalSessions > 0 ? Number(((r.sessions / totalSessions) * 100).toFixed(1)) : 0,
    }));

    const typeBreakdown = db.prepare(`
      SELECT COALESCE(NULLIF(p.subcategory, ''), p.dress_type, c.name) AS label,
             COUNT(DISTINCT p.id) AS product_count,
             COUNT(s.id) AS sessions,
             COALESCE(SUM(s.detection_count), 0) AS detections,
             ROUND(COALESCE(AVG(s.duration_sec), 0), 1) AS avg_duration_sec
      FROM products p
      JOIN product_categories c ON c.id = p.category_id
      LEFT JOIN interaction_sessions s ON s.product_id = p.id AND (${curW.where})
      WHERE ${prodClauses.join(' AND ')} AND COALESCE(NULLIF(p.subcategory, ''), p.dress_type, c.name) IS NOT NULL
      GROUP BY label
      ORDER BY sessions DESC
    `).all(...curW.params, ...prodParams).map((r) => ({
      ...r,
      sharePct: totalSessions > 0 ? Number(((r.sessions / totalSessions) * 100).toFixed(1)) : 0,
    }));

    let comparison = null;
    if (rawFilters.compareIds) {
      const ids = String(rawFilters.compareIds)
        .split(',')
        .map((x) => Number(x.trim()))
        .filter((x) => Number.isFinite(x) && x > 0);
      if (ids.length > 0) {
        const placeholders = ids.map(() => '?').join(',');
        const items = enriched.filter((p) => ids.includes(p.id));
        const trendRows = db.prepare(`
          SELECT s.product_id, substr(s.first_detected_at, 1, 10) AS date, COUNT(*) AS sessions
          FROM interaction_sessions s
          WHERE ${curW.where} AND s.product_id IN (${placeholders})
          GROUP BY s.product_id, date
          ORDER BY date ASC
        `).all(...curW.params, ...ids);
        comparison = { items, trend: trendRows };
      }
    }

    return {
      range,
      rankingCriteria: "Men's & Women's fashion SKUs ranked by qualified interaction sessions in the selected window, with average duration as tie-breaker.",
      totalSessions,
      products: enriched,
      rankings: {
        mostInteracted: enriched.slice(0, 12),
        leastInteracted: [...enriched].sort((a, b) => a.sessions - b.sessions || a.avg_duration_sec - b.avg_duration_sec).slice(0, 12),
        highestGrowth: [...enriched].filter((p) => p.growthPct !== null && p.sessions > 0).sort((a, b) => b.growthPct - a.growthPct).slice(0, 12),
        declining: [...enriched].filter((p) => p.growthPct !== null && p.growthPct < 0).sort((a, b) => a.growthPct - b.growthPct).slice(0, 12),
      },
      breakdowns: {
        departments: departmentBreakdown,
        categories: categoryBreakdown,
        sizes: sizeBreakdown,
        colors: colorBreakdown,
        types: typeBreakdown,
      },
      comparison,
    };
  }

  function getStoreZoneIntelligence(rawFilters, authUser) {
    const filters = applyUserStoreScope(rawFilters, authUser);
    const timezone = resolveBoutiqueTimezoneContext(filters);
    const range = resolveDateRange(rawFilters, timezone.primaryTimezone);
    const curW = buildSessionWhere(filters, range.startIso, range.endIso, 's');
    const evW = buildEventWhere(filters, range.startIso, range.endIso, 'e');

    const aggRow = db.prepare(`
      SELECT COUNT(*) AS cnt,
             ROUND(COALESCE(AVG(s.duration_sec), 0), 1) AS avg_duration_sec
      FROM interaction_sessions s
      WHERE ${curW.where}
    `).get(...curW.params);
    const totalSessions = aggRow?.cnt || 0;
    const avgDurationSec = aggRow?.avg_duration_sec || 0;
    const activeHours = Math.max(1, range.spanDays * 12);

    const zoneFilterClauses = ['z.deleted_at IS NULL'];
    const zoneFilterParams = [];
    if (filters.storeId) {
      zoneFilterClauses.push('z.store_id = ?');
      zoneFilterParams.push(filters.storeId);
    }
    if (filters.zoneId) {
      zoneFilterClauses.push('z.id = ?');
      zoneFilterParams.push(filters.zoneId);
    }

    const zones = db.prepare(`
      SELECT z.*, st.name AS store_name, st.code AS store_code, st.timezone AS store_timezone,
             (
               SELECT COUNT(DISTINCT r.id)
               FROM rfid_readers r
               LEFT JOIN reader_zone_assignments rza ON rza.reader_id = r.id AND rza.is_active = 1
               WHERE (r.store_zone_id = z.id OR rza.store_zone_id = z.id)
                 AND r.deleted_at IS NULL AND r.is_active = 1
             ) AS reader_count,
             COUNT(s.id) AS sessions,
             COALESCE(SUM(s.detection_count), 0) AS detections,
             ROUND(COALESCE(AVG(s.duration_sec), 0), 1) AS avg_duration_sec
      FROM store_zones z
      JOIN stores st ON st.id = z.store_id
      LEFT JOIN interaction_sessions s ON s.store_zone_id = z.id AND (${curW.where})
      WHERE ${zoneFilterClauses.join(' AND ')}
      GROUP BY z.id
      ORDER BY sessions DESC, z.code ASC, z.name ASC
    `).all(...curW.params, ...zoneFilterParams);

    const maxSessions = Math.max(1, ...zones.map((z) => z.sessions));
    const zoneSessionRows = db.prepare(`
      SELECT s.store_zone_id, s.first_detected_at
      FROM interaction_sessions s
      WHERE ${curW.where}
    `).all(...curW.params);

    const zoneHourMaps = new Map();
    const zoneTzById = new Map(zones.map((z) => [z.id, getSafeTimezone(z.store_timezone || timezone.primaryTimezone)]));
    for (const row of zoneSessionRows) {
      const tz = zoneTzById.get(row.store_zone_id) || timezone.primaryTimezone;
      const parts = getZonedParts(row.first_detected_at, tz);
      if (!zoneHourMaps.has(row.store_zone_id)) zoneHourMaps.set(row.store_zone_id, new Map());
      const hm = zoneHourMaps.get(row.store_zone_id);
      hm.set(parts.hour, (hm.get(parts.hour) || 0) + 1);
    }

    const enrichedZones = zones.map((z) => {
      const sharePct = totalSessions > 0 ? Number(((z.sessions / totalSessions) * 100).toFixed(1)) : 0;
      const hm = zoneHourMaps.get(z.id);
      let bestHour = null;
      let bestCnt = -1;
      if (hm) {
        for (const [hr, cnt] of hm.entries()) {
          if (cnt > bestCnt) {
            bestCnt = cnt;
            bestHour = hr;
          }
        }
      }

      const readers = db.prepare(`
        SELECT DISTINCT r.id, r.reader_code, r.name, r.status, r.pipeline, r.is_live_hardware
        FROM rfid_readers r
        LEFT JOIN reader_zone_assignments rza ON rza.reader_id = r.id AND rza.is_active = 1
        WHERE (r.store_zone_id = ? OR rza.store_zone_id = ?) AND r.deleted_at IS NULL AND r.is_active = 1
        ORDER BY r.reader_code ASC
      `).all(z.id, z.id);

      const zoneTz = getSafeTimezone(z.store_timezone || timezone.primaryTimezone);
      return {
        ...z,
        engagementSharePct: sharePct,
        sessionsPerActiveHour: Number((z.sessions / activeHours).toFixed(2)),
        intensityRatio: Number((z.sessions / maxSessions).toFixed(2)),
        peakHour: bestHour !== null ? `${String(bestHour).padStart(2, '0')}:00 (${zoneTz})` : 'N/A',
        readers,
      };
    });

    function classifyDirection(fromType, toType, fromName, toName) {
      const fn = `${fromType || ''} ${fromName || ''}`.toLowerCase();
      const tn = `${toType || ''} ${toName || ''}`.toLowerCase();
      const fromIsFit = fn.includes('fitting');
      const toIsFit = tn.includes('fitting');
      const toIsBill = tn.includes('checkout') || tn.includes('billing') || tn.includes('sales');
      const fromIsBill = fn.includes('checkout') || fn.includes('billing') || fn.includes('sales');
      if (toIsBill && !fromIsBill) return 'To Billing';
      if (!fromIsFit && toIsFit) return 'Display -> Fitting';
      if (fromIsFit && !toIsFit) return 'Fitting -> Display';
      return 'Cross-Zone';
    }

    const rawTransitions = db.prepare(`
      SELECT s.store_id,
             st.name AS store_name,
             st.code AS store_code,
             s.previous_zone_id AS from_zone_id,
             pz.code AS from_code,
             pz.name AS from_zone,
             pz.zone_type AS from_zone_type,
             s.store_zone_id AS to_zone_id,
             z.code AS to_code,
             z.name AS to_zone,
             z.zone_type AS to_zone_type,
             COUNT(*) AS transition_count
      FROM interaction_sessions s
      JOIN store_zones pz ON pz.id = s.previous_zone_id
      JOIN store_zones z ON z.id = s.store_zone_id
      JOIN stores st ON st.id = s.store_id
      WHERE ${curW.where} AND s.previous_zone_id IS NOT NULL
      GROUP BY s.store_id, s.previous_zone_id, s.store_zone_id
      ORDER BY transition_count DESC
      LIMIT 200
    `).all(...curW.params);

    const transitions = rawTransitions.map((t) => ({
      ...t,
      id: `${t.store_id}-${t.from_zone_id}-${t.to_zone_id}`,
      direction: classifyDirection(t.from_zone_type, t.to_zone_type, t.from_zone, t.to_zone),
    }));

    const movementEvents = rawTransitions.reduce((acc, r) => acc + Number(r.transition_count || 0), 0);

    const movementTrend = db.prepare(`
      SELECT substr(s.first_detected_at, 1, 10) AS date, COUNT(*) AS transitions
      FROM interaction_sessions s
      WHERE ${curW.where} AND s.previous_zone_id IS NOT NULL
      GROUP BY date
      ORDER BY date ASC
    `).all(...curW.params);

    const storeDailyTrends = db.prepare(`
      SELECT s.store_id,
             substr(s.first_detected_at, 1, 10) AS date,
             COUNT(*) AS sessions,
             SUM(CASE WHEN s.previous_zone_id IS NOT NULL THEN 1 ELSE 0 END) AS transitions,
             ROUND(COALESCE(AVG(s.duration_sec), 0), 1) AS avg_duration_sec
      FROM interaction_sessions s
      WHERE ${curW.where}
      GROUP BY s.store_id, date
      ORDER BY date ASC
    `).all(...curW.params);

    const storeWhere = ['st.deleted_at IS NULL'];
    const storeParams = [];
    if (filters.storeId) {
      storeWhere.push('st.id = ?');
      storeParams.push(filters.storeId);
    }

    const baseStores = db.prepare(`
      SELECT st.*,
             (SELECT COUNT(*) FROM store_zones z WHERE z.store_id = st.id AND z.deleted_at IS NULL) AS zone_count,
             (
               SELECT COUNT(DISTINCT r.id)
               FROM rfid_readers r
               LEFT JOIN reader_zone_assignments rza ON rza.reader_id = r.id AND rza.is_active = 1
               LEFT JOIN store_zones rz_z ON rz_z.id = COALESCE(rza.store_zone_id, r.store_zone_id)
               WHERE r.deleted_at IS NULL AND r.is_active = 1
                 AND (r.store_id = st.id OR rz_z.store_id = st.id)
             ) AS reader_count,
             (
               SELECT COUNT(DISTINCT r.id)
               FROM rfid_readers r
               LEFT JOIN reader_zone_assignments rza ON rza.reader_id = r.id AND rza.is_active = 1
               LEFT JOIN store_zones rz_z ON rz_z.id = COALESCE(rza.store_zone_id, r.store_zone_id)
               WHERE r.deleted_at IS NULL AND r.is_active = 1
                 AND r.status IN ('online', 'simulated')
                 AND (r.store_id = st.id OR rz_z.store_id = st.id)
             ) AS active_reader_count,
             (
               SELECT COUNT(DISTINCT p.id)
               FROM products p
               WHERE p.store_id = st.id AND p.deleted_at IS NULL AND p.is_active = 1
                 AND (${filters.department ? 'p.department = ?' : '1=1'})
             ) AS tagged_products
      FROM stores st
      WHERE ${storeWhere.join(' AND ')}
      ORDER BY st.id ASC
    `).all(...(filters.department ? [filters.department] : []), ...storeParams);

    const storeSessionAgg = db.prepare(`
      SELECT s.store_id,
             COUNT(*) AS sessions,
             ROUND(COALESCE(AVG(s.duration_sec), 0), 1) AS avg_duration_sec,
             SUM(CASE WHEN s.previous_zone_id IS NOT NULL THEN 1 ELSE 0 END) AS movement_events
      FROM interaction_sessions s
      WHERE ${curW.where}
      GROUP BY s.store_id
    `).all(...curW.params);
    const storeAggMap = new Map(storeSessionAgg.map((r) => [r.store_id, r]));

    const stores = baseStores.map((st) => {
      const agg = storeAggMap.get(st.id) || { sessions: 0, avg_duration_sec: 0, movement_events: 0 };
      const activityStatus = !st.is_active
        ? 'inactive'
        : agg.sessions > 0 || st.active_reader_count > 0
          ? 'active'
          : 'idle';
      return {
        id: st.id,
        code: st.code,
        name: st.name,
        city: st.city,
        country: st.country,
        timezone: st.timezone,
        floor_area_sqm: st.floor_area_sqm,
        is_active: st.is_active,
        zone_count: st.zone_count,
        reader_count: st.reader_count,
        active_reader_count: st.active_reader_count,
        tagged_products: st.tagged_products,
        sessions: agg.sessions,
        avg_duration_sec: agg.avg_duration_sec,
        movement_events: agg.movement_events,
        activity_status: activityStatus,
      };
    });

    const taggedGarments = stores.reduce((acc, s) => acc + Number(s.tagged_products || 0), 0);

    const readerWhere = ['r.deleted_at IS NULL', 'r.is_active = 1'];
    const readerParams = [];
    if (filters.storeId) {
      readerWhere.push('(r.store_id = ? OR rz_z.store_id = ?)');
      readerParams.push(filters.storeId, filters.storeId);
    }
    if (filters.readerId) {
      readerWhere.push('r.id = ?');
      readerParams.push(filters.readerId);
    }
    if (filters.dataSource === 'live') {
      readerWhere.push("r.pipeline = 'physical'");
    } else if (filters.dataSource === 'simulated') {
      readerWhere.push("r.pipeline = 'synthetic'");
    }

    const storeReaders = db.prepare(`
      SELECT r.id, r.reader_code, r.name, r.status, r.pipeline, r.is_live_hardware,
             GROUP_CONCAT(DISTINCT COALESCE(rz_z.store_id, r.store_id)) AS assigned_store_ids,
             GROUP_CONCAT(DISTINCT (rz_z.code || ' · ' || rz_z.name)) AS assigned_zones
      FROM rfid_readers r
      LEFT JOIN reader_zone_assignments rza ON rza.reader_id = r.id AND rza.is_active = 1
      LEFT JOIN store_zones rz_z ON rz_z.id = COALESCE(rza.store_zone_id, r.store_zone_id)
      WHERE ${readerWhere.join(' AND ')}
      GROUP BY r.id
      ORDER BY r.reader_code ASC
    `).all(...readerParams);

    const totalReaders = storeReaders.length;
    const activeReaders = storeReaders.filter((r) => r.status === 'online' || r.status === 'simulated').length;

    const recentActivity = db.prepare(`
      SELECT e.id, e.event_timestamp, e.tag_epc, e.store_id, e.pipeline, e.is_simulated,
             st.name AS store_name, st.code AS store_code,
             z.name AS zone_name, z.code AS zone_code,
             r.reader_code,
             p.name AS product_name, p.sku
      FROM rfid_events e
      JOIN stores st ON st.id = e.store_id
      LEFT JOIN store_zones z ON z.id = e.store_zone_id
      LEFT JOIN rfid_readers r ON r.id = e.rfid_reader_id
      LEFT JOIN products p ON p.id = e.product_id
      WHERE ${evW.where}
      ORDER BY e.event_timestamp DESC
      LIMIT 40
    `).all(...evW.params);

    return {
      range,
      timezone,
      totalSessions,
      summary: {
        totalStores: stores.length,
        taggedGarments,
        qualifiedInteractions: totalSessions,
        avgDurationSec,
        activeReaders,
        totalReaders,
        movementEvents,
      },
      stores,
      storeReaders,
      storeDailyTrends,
      recentActivity,
      layoutNote: 'Logical simulation zones (Z01–Z06) scaled by garment interaction sessions; not confirmed physical reader coverage.',
      zones: enrichedZones,
      transitions,
      movementTrend,
    };
  }

  function getBusinessIntelligence(rawFilters, authUser) {
    const filters = applyUserStoreScope(rawFilters, authUser);
    const timezone = resolveBoutiqueTimezoneContext(filters);
    const range = resolveDateRange(rawFilters, timezone.primaryTimezone);
    const curW = buildSessionWhere(filters, range.startIso, range.endIso, 's');

    const temporal = computeLocalTemporalStats(curW.where, curW.params);
    const weekdayVsWeekend = temporal.weekdayVsWeekend;
    const matrix = temporal.timeOfDayMatrix;

    const daily = db.prepare(`
      SELECT substr(s.first_detected_at, 1, 10) AS period, COUNT(*) AS sessions, ROUND(AVG(s.duration_sec), 1) AS avg_duration_sec
      FROM interaction_sessions s WHERE ${curW.where}
      GROUP BY period ORDER BY period ASC
    `).all(...curW.params);

    const weekly = db.prepare(`
      SELECT strftime('%Y-W%W', s.first_detected_at) AS period, COUNT(*) AS sessions, ROUND(AVG(s.duration_sec), 1) AS avg_duration_sec
      FROM interaction_sessions s WHERE ${curW.where}
      GROUP BY period ORDER BY period ASC
    `).all(...curW.params);

    const monthly = db.prepare(`
      SELECT substr(s.first_detected_at, 1, 7) AS period, COUNT(*) AS sessions, ROUND(AVG(s.duration_sec), 1) AS avg_duration_sec
      FROM interaction_sessions s WHERE ${curW.where}
      GROUP BY period ORDER BY period ASC
    `).all(...curW.params);

    const storeComparison = db.prepare(`
      SELECT st.id, st.code, st.name, st.timezone,
             COUNT(s.id) AS sessions,
             COALESCE(SUM(s.detection_count), 0) AS detections,
             ROUND(COALESCE(AVG(s.duration_sec), 0), 1) AS avg_duration_sec,
             COUNT(DISTINCT s.product_id) AS active_products,
             COUNT(DISTINCT s.product_id) AS active_dresses
      FROM stores st
      LEFT JOIN interaction_sessions s ON s.store_id = st.id AND (${curW.where})
      WHERE st.deleted_at IS NULL
        ${filters.storeId ? 'AND st.id = ?' : ''}
      GROUP BY st.id
      ORDER BY sessions DESC
    `).all(...curW.params, ...(filters.storeId ? [filters.storeId] : []));

    const executive = getExecutiveDashboard(rawFilters, authUser);

    return {
      range,
      timezone,
      weekdayVsWeekend,
      timeOfDayMatrix: matrix,
      trends: { daily, weekly, monthly },
      storeComparison,
      departmentComparison: executive.departmentComparison,
      peakHours: executive.charts.peakHours,
      dayparts: executive.charts.dayparts,
      insights: executive.insights,
    };
  }

  function getDigitalTwinState(rawFilters = {}, authUser = null) {
    const baseFilters = applyUserStoreScope(rawFilters, authUser);
    const allStores = db.prepare(`
      SELECT id, code, name, city, country, timezone, floor_area_sqm, is_active
      FROM stores
      WHERE deleted_at IS NULL
      ORDER BY id ASC
    `).all();

    const activeStore =
      allStores.find((s) => String(s.id) === String(baseFilters.storeId)) || allStores[0] || null;

    if (!activeStore) {
      return { store: null, stores: [], summary: {}, zones: [], readers: [], garmentNodes: [], movementArcs: [], recentEvents: [] };
    }

    const scopedFilters = {
      ...baseFilters,
      storeId: activeStore.id,
    };
    const timezone = resolveBoutiqueTimezoneContext(scopedFilters);
    const range = resolveDateRange(rawFilters, timezone.primaryTimezone);
    const curW = buildSessionWhere(scopedFilters, range.startIso, range.endIso, 's');
    const evW = buildEventWhere(scopedFilters, range.startIso, range.endIso, 'e');

    const zoneRows = db.prepare(`
      SELECT z.id, z.code, z.name, z.zone_type, z.description, z.layout_x, z.layout_y, z.layout_w, z.layout_h,
             COUNT(s.id) AS sessions,
             COALESCE(SUM(s.detection_count), 0) AS detections,
             ROUND(COALESCE(AVG(s.duration_sec), 0), 1) AS avg_duration_sec,
             COUNT(DISTINCT s.rfid_tag_id) AS active_tags,
             SUM(CASE WHEN s.outcome = 'SOLD' THEN 1 ELSE 0 END) AS sold_count,
             SUM(CASE WHEN s.outcome = 'TRIED' THEN 1 ELSE 0 END) AS tried_count,
             SUM(CASE WHEN s.outcome = 'RETURNED' THEN 1 ELSE 0 END) AS returned_count,
             SUM(CASE WHEN s.outcome = 'UNCLASSIFIED' THEN 1 ELSE 0 END) AS unclassified_count
      FROM store_zones z
      LEFT JOIN interaction_sessions s ON s.store_zone_id = z.id AND (${curW.where})
      WHERE z.deleted_at IS NULL AND z.store_id = ?
      GROUP BY z.id
      ORDER BY z.code ASC, z.id ASC
    `).all(...curW.params, activeStore.id);

    const totalSessions = zoneRows.reduce((acc, z) => acc + Number(z.sessions || 0), 0);
    const maxSessions = Math.max(1, ...zoneRows.map((z) => Number(z.sessions || 0)));

    // Keep core logical zones (Z01-Z06) plus any zones that have active sessions or assigned readers
    const zonesWithReaders = zoneRows.map((z) => {
      const readers = db.prepare(`
        SELECT DISTINCT r.id, r.reader_code, r.name, r.status, r.pipeline, r.is_live_hardware
        FROM rfid_readers r
        LEFT JOIN reader_zone_assignments rza ON rza.reader_id = r.id AND rza.is_active = 1
        WHERE (r.store_zone_id = ? OR rza.store_zone_id = ?) AND r.deleted_at IS NULL AND r.is_active = 1
        ORDER BY r.reader_code ASC
      `).all(z.id, z.id);
      return {
        ...z,
        readers,
        engagementSharePct: totalSessions > 0 ? Number(((z.sessions / totalSessions) * 100).toFixed(1)) : 0,
        intensityRatio: Number((Number(z.sessions || 0) / maxSessions).toFixed(2)),
      };
    });

    const logicalOrActiveZones = zonesWithReaders.filter(
      (z) => /^Z0[1-6]$/i.test(z.code) || z.sessions > 0 || z.readers.length > 0
    );

    const readerWhere = ['r.deleted_at IS NULL', 'r.is_active = 1', '(r.store_id = ? OR rz_z.store_id = ?)'];
    const readerParams = [activeStore.id, activeStore.id];
    if (scopedFilters.dataSource === 'live') readerWhere.push("r.pipeline = 'physical'");
    else if (scopedFilters.dataSource === 'simulated') readerWhere.push("r.pipeline = 'synthetic'");

    const readers = db.prepare(`
      SELECT r.id, r.reader_code, r.name, r.status, r.pipeline, r.is_live_hardware, r.last_heartbeat_at,
             GROUP_CONCAT(DISTINCT rz_z.code) AS assigned_zone_codes,
             GROUP_CONCAT(DISTINCT rz_z.name) AS assigned_zone_names
      FROM rfid_readers r
      LEFT JOIN reader_zone_assignments rza ON rza.reader_id = r.id AND rza.is_active = 1
      LEFT JOIN store_zones rz_z ON rz_z.id = COALESCE(rza.store_zone_id, r.store_zone_id)
      WHERE ${readerWhere.join(' AND ')}
      GROUP BY r.id
      ORDER BY r.reader_code ASC
    `).all(...readerParams);

    const garmentNodes = db.prepare(`
      SELECT s.id AS session_id, s.session_code, s.product_id, s.duration_sec, s.detection_count,
             s.classification, s.outcome, s.pipeline, s.last_detected_at,
             p.sku, p.name,
             COALESCE(NULLIF(p.department, ''), c.department, 'women') AS department,
             COALESCE(p.size, p.dress_size) AS size,
             COALESCE(p.color, p.dress_color) AS color,
             t.epc,
             z.id AS zone_id, z.code AS zone_code, z.name AS zone_name,
             pz.code AS previous_zone_code
      FROM interaction_sessions s
      JOIN products p ON p.id = s.product_id
      JOIN product_categories c ON c.id = p.category_id
      LEFT JOIN rfid_tags t ON t.id = s.rfid_tag_id
      LEFT JOIN store_zones z ON z.id = s.store_zone_id
      LEFT JOIN store_zones pz ON pz.id = s.previous_zone_id
      WHERE ${curW.where}
      ORDER BY s.last_detected_at DESC
      LIMIT 36
    `).all(...curW.params);

    const movementArcs = db.prepare(`
      SELECT pz.code AS from_code, pz.name AS from_zone,
             z.code AS to_code, z.name AS to_zone,
             COUNT(*) AS transition_count
      FROM interaction_sessions s
      JOIN store_zones pz ON pz.id = s.previous_zone_id
      JOIN store_zones z ON z.id = s.store_zone_id
      WHERE ${curW.where} AND s.previous_zone_id IS NOT NULL AND pz.code != z.code
      GROUP BY pz.code, z.code
      ORDER BY transition_count DESC
      LIMIT 12
    `).all(...curW.params);

    const recentEvents = db.prepare(`
      SELECT e.id, e.event_uid, e.event_timestamp, e.tag_epc, e.rssi, e.status, e.pipeline, e.is_simulated,
             z.code AS zone_code, z.name AS zone_name,
             r.reader_code,
             p.name AS product_name, p.sku
      FROM rfid_events e
      LEFT JOIN store_zones z ON z.id = e.store_zone_id
      LEFT JOIN rfid_readers r ON r.id = e.rfid_reader_id
      LEFT JOIN products p ON p.id = e.product_id
      WHERE ${evW.where}
      ORDER BY e.event_timestamp DESC
      LIMIT 25
    `).all(...evW.params);

    const sigLossOpen = db.prepare(`
      SELECT COUNT(*) AS cnt
      FROM signal_loss_events
      WHERE store_id = ? AND status IN ('inferred', 'confirmed')
        ${scopedFilters.dataSource === 'live' ? "AND pipeline = 'physical'" : scopedFilters.dataSource === 'simulated' ? "AND pipeline = 'synthetic'" : ''}
    `).get(activeStore.id).cnt;

    const taggedCount = db.prepare(`
      SELECT COUNT(DISTINCT p.id) AS cnt
      FROM products p
      WHERE p.store_id = ? AND p.deleted_at IS NULL AND p.is_active = 1
    `).get(activeStore.id).cnt;

    const latestSimRun = db.prepare(`
      SELECT id, run_code, status, scenario, events_processed, progress_pct, is_baseline
      FROM simulation_runs
      ORDER BY id DESC
      LIMIT 1
    `).get() || null;

    const summary = {
      taggedGarments: taggedCount,
      qualifiedSessions: totalSessions,
      activeReaders: readers.filter((r) => r.status === 'online' || r.status === 'simulated').length,
      totalReaders: readers.length,
      soldCount: zonesWithReaders.reduce((acc, z) => acc + Number(z.sold_count || 0), 0),
      triedCount: zonesWithReaders.reduce((acc, z) => acc + Number(z.tried_count || 0), 0),
      returnedCount: zonesWithReaders.reduce((acc, z) => acc + Number(z.returned_count || 0), 0),
      unclassifiedCount: zonesWithReaders.reduce((acc, z) => acc + Number(z.unclassified_count || 0), 0),
      signalLossOpenCount: sigLossOpen,
      inferredTransitions: movementArcs.reduce((acc, a) => acc + Number(a.transition_count || 0), 0),
    };

    return {
      range,
      timezone,
      store: activeStore,
      stores: allStores,
      summary,
      zones: logicalOrActiveZones,
      readers,
      garmentNodes,
      movementArcs,
      recentEvents,
      simulationRun: latestSimRun,
    };
  }

  return {
    applyUserStoreScope,
    getExecutiveDashboard,
    getInteractionAnalytics,
    getSessionDetail,
    getProductIntelligence,
    getStoreZoneIntelligence,
    getBusinessIntelligence,
    getDigitalTwinState,
  };
}
