import {
  BarChart2,
  LayoutGrid,
  Radio,
  Repeat,
  Settings,
  Shield,
  Shirt,
  Store,
} from 'lucide-react';

/**
 * Six-module Primary Navigation (flat single-level sidebar links; no nested submenus).
 * Administration and Settings are surfaced cleanly in the User Profile menu based on permissions.
 */
export const MAIN_NAV = [
  {
    id: 'overview',
    label: 'Overview',
    path: '/dashboard',
    icon: LayoutGrid,
    perm: 'dashboard.view',
    matchPrefixes: ['/dashboard', '/live', '/kpis'],
  },
  {
    id: 'rfid',
    label: 'RFID Monitoring',
    path: '/rfid/readers',
    icon: Radio,
    perm: 'rfid.view',
    matchPrefixes: ['/rfid/', '/overhead-rfid'],
  },
  {
    id: 'product_interactions',
    label: 'Product Interactions',
    path: '/analytics/overview',
    icon: Repeat,
    perm: 'analytics.view',
    matchPrefixes: ['/analytics/'],
  },
  {
    id: 'product_management',
    label: 'Product Management',
    path: '/admin/products',
    icon: Shirt,
    perm: 'products.view',
    matchPrefixes: ['/admin/products', '/admin/categories', '/products/'],
  },
  {
    id: 'store_analytics',
    label: 'Store Analytics',
    path: '/stores/overview',
    icon: Store,
    perm: 'analytics.view',
    anyPerms: ['analytics.view', 'stores.view'],
    matchPrefixes: ['/stores/', '/bi/'],
  },
  {
    id: 'reports',
    label: 'Reports',
    path: '/reports/custom',
    icon: BarChart2,
    perm: 'reports.view',
    matchPrefixes: ['/reports/'],
  },
];

/**
 * Contextual page-level tabs rendered inside each of the 6 primary modules and Profile sections.
 */
export const SECTION_TABS = {
  overview: [
    { label: 'Executive Overview', path: '/dashboard', perm: 'dashboard.view' },
    { label: 'Live Activity', path: '/live', perm: 'rfid.view' },
    { label: 'KPI Definitions', path: '/kpis', perm: 'dashboard.view' },
  ],
  rfid: [
    { label: 'RFID Readers', path: '/rfid/readers', perm: 'rfid.view' },
    { label: 'Virtual Readers', path: '/rfid/virtual-readers', perm: 'rfid.view' },
    { label: 'RFID Tags', path: '/rfid/tags', perm: 'rfid.view' },
    { label: 'Detection Events', path: '/rfid/events', perm: 'rfid.view' },
    { label: 'Signal Loss', path: '/rfid/signal-loss', perm: 'rfid.view' },
    { label: 'Simulation Studio', path: '/rfid/simulation', perm: 'rfid.view' },
    { label: 'Physical Adapter', path: '/rfid/physical', perm: 'rfid.view' },
  ],
  // Strictly the 7 Product Interactions areas (garment-level, privacy-compliant)
  product_interactions: [
    { label: 'Product Engagement', path: '/analytics/overview', perm: 'analytics.view' },
    { label: 'Product Preferences', path: '/analytics/preferences', perm: 'analytics.view' },
    { label: 'Interaction Duration', path: '/analytics/duration', perm: 'analytics.view' },
    { label: 'Shopping Behaviour', path: '/analytics/sessions', perm: 'analytics.view' },
    { label: 'Repeat Engagement', path: '/analytics/repeat', perm: 'analytics.view' },
    { label: 'Engagement Segmentation', path: '/analytics/product-engagement', perm: 'analytics.view' },
    { label: 'Product Journey', path: '/analytics/funnel', perm: 'analytics.view' },
  ],
  product_management: [
    { label: 'Product Catalog', path: '/admin/products', perm: 'products.view' },
    { label: "Men's Collection", path: '/admin/products/men', perm: 'products.view' },
    { label: "Women's Collection", path: '/admin/products/women', perm: 'products.view' },
    { label: 'Product Performance', path: '/products/performance', perm: 'products.view' },
    { label: 'Sizes & Colours', path: '/products/colours', perm: 'products.view' },
    { label: 'Categories', path: '/admin/categories', perm: 'products.view' },
    { label: 'RFID EPC Mapping', path: '/products/rfid-mapping', perm: 'rfid.view' },
  ],
  store_analytics: [
    { label: 'Store Overview', path: '/stores/overview', perm: 'stores.view' },
    { label: '3D Digital Twin', path: '/stores/digital-twin', perm: 'stores.view' },
    { label: 'Zone Activity', path: '/stores/zone-performance', perm: 'stores.view' },
    { label: 'Product Movement', path: '/stores/movement', perm: 'stores.view' },
    { label: 'Zone Heatmap', path: '/stores/heatmap', perm: 'stores.view' },
    { label: 'Time-Based Activity', path: '/bi/peak-hours', perm: 'analytics.view' },
    { label: 'Store Comparison', path: '/bi/comparative', perm: 'analytics.view' },
  ],
  reports: [
    { label: 'Custom Reports', path: '/reports/custom', perm: 'reports.view' },
    { label: 'Daily Reports', path: '/reports/daily', perm: 'reports.view' },
    { label: 'Weekly Reports', path: '/reports/weekly', perm: 'reports.view' },
    { label: 'Monthly Reports', path: '/reports/monthly', perm: 'reports.view' },
    { label: 'Product & Zone', path: '/reports/product', perm: 'reports.view' },
    { label: 'Outcomes & Simulation', path: '/reports/simulation', perm: 'reports.view' },
    { label: 'Export History', path: '/reports/history', perm: 'reports.view' },
  ],
  administration: [
    { label: 'Users', path: '/admin/users', perm: 'admin.users' },
    { label: 'Roles & Permissions', path: '/admin/roles', perm: 'admin.roles' },
    { label: 'Stores & Zones', path: '/admin/stores', perm: 'stores.manage' },
    { label: 'Audit Logs', path: '/admin/audit-logs', perm: 'admin.audit' },
    { label: 'Data Quality', path: '/admin/data-quality', perm: 'rfid.view' },
    { label: 'Simulation Studio', path: '/admin/simulation', perm: 'rfid.ingest' },
  ],
  settings: [
    { label: 'General & Store', path: '/settings/general', perm: 'settings.view' },
    { label: 'Analytics Rules', path: '/settings/analytics', perm: 'settings.view' },
    { label: 'RFID & Signal Loss', path: '/settings/rfid', perm: 'settings.view' },
    { label: 'Retention & Security', path: '/settings/retention', perm: 'settings.manage' },
    { label: 'My Profile', path: '/settings/profile', perm: null },
  ],
};

// Preserve compatibility alias for any legacy references
SECTION_TABS.customer_analysis = SECTION_TABS.product_interactions;

export const ADMIN_NAV = {
  id: 'administration',
  label: 'Administration',
  icon: Shield,
  items: [
    { label: 'Users & Access', path: '/admin/users', perm: 'admin.users' },
    { label: 'Roles & Permissions', path: '/admin/roles', perm: 'admin.roles' },
    { label: 'Stores & Zones', path: '/admin/stores', perm: 'stores.manage' },
    { label: 'Data Quality', path: '/admin/data-quality', perm: 'rfid.view' },
    { label: 'Simulation Studio', path: '/admin/simulation', perm: 'rfid.ingest' },
    { label: 'Audit Logs', path: '/admin/audit-logs', perm: 'admin.audit' },
  ],
};

export const SETTINGS_NAV = {
  id: 'settings',
  label: 'Settings',
  icon: Settings,
  items: [
    { label: 'General & Store Settings', path: '/settings/general', perm: 'settings.view' },
    { label: 'Analytics & Outcome Rules', path: '/settings/analytics', perm: 'settings.view' },
    { label: 'RFID & Signal-Loss Rules', path: '/settings/rfid', perm: 'settings.view' },
    { label: 'Retention & Security', path: '/settings/retention', perm: 'settings.manage' },
    { label: 'My Profile', path: '/settings/profile', perm: null },
  ],
};

export const SIDEBAR_MENUS = MAIN_NAV;

const ROUTE_META = {
  '/dashboard': { group: 'Overview', page: 'Executive Overview' },
  '/live': { group: 'Overview', page: 'Live Activity' },
  '/kpis': { group: 'Overview', page: 'KPI Definitions' },

  '/rfid/readers': { group: 'RFID Monitoring', page: 'RFID Readers' },
  '/rfid/virtual-readers': { group: 'RFID Monitoring', page: 'Virtual Readers' },
  '/rfid/tags': { group: 'RFID Monitoring', page: 'RFID Tags' },
  '/rfid/events': { group: 'RFID Monitoring', page: 'Detection Events' },
  '/rfid/signal-loss': { group: 'RFID Monitoring', page: 'Signal-Loss Events' },
  '/rfid/simulation': { group: 'RFID Monitoring', page: 'Simulation Studio' },
  '/rfid/physical': { group: 'RFID Monitoring', page: 'Physical RFID Adapter' },
  '/rfid/health': { group: 'RFID Monitoring', page: 'Device Health' },
  '/rfid/config': { group: 'RFID Monitoring', page: 'Device Configuration' },
  '/rfid/status': { group: 'RFID Monitoring', page: 'Reader Connection Status' },
  '/overhead-rfid': { group: 'RFID Monitoring', page: 'Overhead RFID Reference' },

  '/analytics/overview': { group: 'Product Interactions', page: 'Product Engagement' },
  '/analytics/preferences': { group: 'Product Interactions', page: 'Product Preferences' },
  '/analytics/duration': { group: 'Product Interactions', page: 'Interaction Duration' },
  '/analytics/sessions': { group: 'Product Interactions', page: 'Shopping Behaviour' },
  '/analytics/repeat': { group: 'Product Interactions', page: 'Repeat Engagement' },
  '/analytics/product-engagement': { group: 'Product Interactions', page: 'Engagement Segmentation' },
  '/analytics/funnel': { group: 'Product Interactions', page: 'Product Journey' },
  '/analytics/departments': { group: 'Product Interactions', page: "Men's vs Women's Analytics" },
  '/analytics/visit-trends': { group: 'Product Interactions', page: 'Interaction Trends' },

  '/admin/products': { group: 'Product Management', page: 'Product Catalog' },
  '/admin/products/men': { group: 'Product Management', page: "Men's Collection" },
  '/admin/products/women': { group: 'Product Management', page: "Women's Collection" },
  '/admin/categories': { group: 'Product Management', page: 'Categories' },
  '/products/rfid-mapping': { group: 'Product Management', page: 'RFID EPC Mapping' },
  '/products/performance': { group: 'Product Management', page: 'Product Performance' },
  '/products/most-interacted': { group: 'Product Management', page: 'Most Interacted Products' },
  '/products/least-interacted': { group: 'Product Management', page: 'Least Interacted Products' },
  '/products/ranking': { group: 'Product Management', page: 'Product Ranking' },
  '/products/compare': { group: 'Product Management', page: 'Compare SKUs' },
  '/products/sizes': { group: 'Product Management', page: 'Size Analysis' },
  '/products/colours': { group: 'Product Management', page: 'Sizes & Colours' },

  '/stores/overview': { group: 'Store Analytics', page: 'Store Overview' },
  '/stores/digital-twin': { group: 'Store Analytics', page: '3D Digital Twin' },
  '/stores/zones': { group: 'Store Analytics', page: 'Store Zones' },
  '/stores/zone-performance': { group: 'Store Analytics', page: 'Zone Activity' },
  '/stores/heatmap': { group: 'Store Analytics', page: 'Zone Heatmap' },
  '/stores/movement': { group: 'Store Analytics', page: 'Product Movement' },
  '/stores/layout': { group: 'Store Analytics', page: 'Store Layout Analytics' },
  '/bi/daily': { group: 'Store Analytics', page: 'Engagement Trends' },
  '/bi/weekly': { group: 'Store Analytics', page: 'Weekly Trends' },
  '/bi/monthly': { group: 'Store Analytics', page: 'Monthly Trends' },
  '/bi/peak-hours': { group: 'Store Analytics', page: 'Time-Based Activity' },
  '/bi/insights': { group: 'Store Analytics', page: 'Analytical Insights' },
  '/bi/comparative': { group: 'Store Analytics', page: 'Store Comparison' },

  '/reports/daily': { group: 'Reports', page: 'Daily Reports' },
  '/reports/weekly': { group: 'Reports', page: 'Weekly Reports' },
  '/reports/monthly': { group: 'Reports', page: 'Monthly Reports' },
  '/reports/product': { group: 'Reports', page: 'Product Performance' },
  '/reports/store': { group: 'Reports', page: 'Zone Performance' },
  '/reports/simulation': { group: 'Reports', page: 'Outcomes & Simulation' },
  '/reports/custom': { group: 'Reports', page: 'Custom Reports' },
  '/reports/history': { group: 'Reports', page: 'Export History' },

  '/admin/users': { group: 'Administration', page: 'User Management' },
  '/admin/roles': { group: 'Administration', page: 'Roles & Permissions' },
  '/admin/stores': { group: 'Administration', page: 'Stores & Zones' },
  '/admin/devices': { group: 'Administration', page: 'RFID Devices' },
  '/admin/audit-logs': { group: 'Administration', page: 'Audit Logs' },
  '/admin/data-quality': { group: 'Administration', page: 'Data Quality' },
  '/admin/simulation': { group: 'Administration', page: 'Simulation Studio' },

  '/settings/general': { group: 'Settings', page: 'General & Store' },
  '/settings/profile': { group: 'Settings', page: 'My Profile' },
  '/settings/notifications': { group: 'Settings', page: 'Notification Settings' },
  '/settings/analytics': { group: 'Settings', page: 'Analytics Rules' },
  '/settings/rfid': { group: 'Settings', page: 'RFID & Signal Loss' },
  '/settings/retention': { group: 'Settings', page: 'Retention & Security' },
  '/settings/security': { group: 'Settings', page: 'Security Settings' },
};

export function findBreadcrumb(pathname) {
  return ROUTE_META[pathname] || { group: 'Overview', page: 'Executive Overview' };
}
