// Reviewed test-only baseline. Never enumerate or replay the entire migration directory.
// 0012/0013 adjustment audit/notification dependencies are outside this posting fixture;
// 0018 supplies the current adjustment definitions. SYS-01 is not certified by this fixture.
// 0019 adds diagnostic and appointment triggers; 0020–0024 add support/user controls,
// not replacements for the Pharmacy posting functions tested here.
export const postingMigrationManifest = [
  'drizzle/migrations/0014_pharmacy_prescription_integrity.sql',
  'drizzle/migrations/0015_pharmacy_batch_stock_integrity.sql',
  'drizzle/migrations/0016_pharmacy_atomic_sale_return_payment.sql',
  'drizzle/migrations/0017_pharmacy_procurement_security_audit.sql',
  'drizzle/migrations/0018_pharmacy_supplier_retry_adjustment_guards.sql',
] as const;

export const postingFixtureManifest = [
  'src/modules/pharmacy/__tests__/fixtures/schema.sql',
  'src/modules/pharmacy/__tests__/fixtures/bootstrap.sql',
  'src/modules/pharmacy/__tests__/fixtures/payable.sql',
] as const;