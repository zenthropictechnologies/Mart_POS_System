export type SubModuleId =
  | 'exec_kpis'
  | 'product_matrix'
  | 'org_directory'
  | 'org_onboard'
  | 'org_suspended'
  | 'lic_issue'
  | 'lic_revoke'
  | 'lic_verify'
  | 'bill_plans'
  | 'bill_ledger'
  | 'bill_counters'
  | 'term_list'
  | 'term_provision'
  | 'usr_directory'
  | 'usr_create'
  | 'usr_roles'
  | 'tel_catalog'
  | 'tel_sales'
  | 'aud_all'
  | 'aud_security'
  | 'aud_complaints'
  | 'env_compare'
  | 'env_security';

export interface AccordionGroup {
  id: string;
  label: string;
  items: Array<{ id: SubModuleId; label: string }>;
}

export const MASTER_NAV_GROUPS: AccordionGroup[] = [
  {
    id: 'dashboard',
    label: 'Dashboard & Overview',
    items: [
      { id: 'exec_kpis', label: 'Executive KPIs & Health' },
      { id: 'product_matrix', label: 'Product Portfolio Matrix' },
    ],
  },
  {
    id: 'orgs',
    label: 'Organizations & Tenants',
    items: [
      { id: 'org_directory', label: 'All Organizations' },
      { id: 'org_onboard', label: 'Onboard New Organization' },
      { id: 'org_suspended', label: 'Suspended & Expired' },
    ],
  },
  {
    id: 'licensing',
    label: 'Licensing & Keys',
    items: [
      { id: 'lic_issue', label: 'Issue Enterprise Key' },
      { id: 'lic_revoke', label: 'Revoke / Extend Trial' },
      { id: 'lic_verify', label: 'Decode & Verify Key' },
    ],
  },
  {
    id: 'billing',
    label: 'Subscriptions & Billing',
    items: [
      { id: 'bill_plans', label: 'Plan & Pricing Matrix' },
      { id: 'bill_ledger', label: 'Billing & MRR Ledger' },
      { id: 'bill_counters', label: 'Counter Limit Overrides' },
    ],
  },
  {
    id: 'terminals',
    label: 'Terminals & Counters',
    items: [
      { id: 'term_list', label: 'Connected Terminals' },
      { id: 'term_provision', label: 'Provision New Counter' },
    ],
  },
  {
    id: 'users',
    label: 'Users & Role Access',
    items: [
      { id: 'usr_directory', label: 'Staff & Role Directory' },
      { id: 'usr_create', label: 'Add Staff to Organization' },
      { id: 'usr_roles', label: 'Role Permissions Matrix' },
    ],
  },
  {
    id: 'telemetry',
    label: 'Product Telemetry',
    items: [
      { id: 'tel_catalog', label: 'Cloud Catalog SKUs' },
      { id: 'tel_sales', label: 'Cloud Sales & Invoices' },
    ],
  },
  {
    id: 'audit',
    label: 'Audit Trail & Security',
    items: [
      { id: 'aud_all', label: 'Global Activity Logs' },
      { id: 'aud_security', label: 'Security & Login Events' },
      { id: 'aud_complaints', label: 'Complaints & Support' },
    ],
  },
  {
    id: 'env',
    label: 'UAT & PRD Control',
    items: [
      { id: 'env_compare', label: 'UAT vs PRD Comparison' },
      { id: 'env_security', label: 'System & Security Policies' },
    ],
  },
];
