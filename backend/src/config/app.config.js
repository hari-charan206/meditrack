export const appConfig = {
  nearExpiryDays: [30, 60, 90],
  expiryBuckets: ['expired', 'd30', 'd60', 'd90', 'safe'],
  defaultPageSize: 25,
  maxPageSize: 200,
  sessionLengthHours: 8,
  refreshTokenBytes: 48,
  invoicePrefix: 'INV',
  money: { currency: 'INR', locale: 'en-IN' },
  dateFormat: 'dd MMM yyyy',
  // Amounts in the seeded limits are Indian rupees (blueprint 7.2).
  limits: ['discount_pct', 'refund_value', 'writeoff_value', 'po_value', 'export_rows'],
  modules: ['dashboard', 'medicines', 'inventory', 'sales', 'purchases', 'reports', 'admin'],
};
