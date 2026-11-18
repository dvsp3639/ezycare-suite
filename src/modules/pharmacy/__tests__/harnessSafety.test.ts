import { PGlite } from '@electric-sql/pglite';
import { readFileSync } from 'node:fs';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { postingFixtureManifest, postingMigrationManifest } from './fixtures/manifest';

let db: PGlite;
beforeAll(async () => {
  db = new PGlite('memory://');
  for (const file of [...postingFixtureManifest, ...postingMigrationManifest]) {
    await db.exec(readFileSync(file, 'utf8'));
  }
}, 60000);
afterAll(async () => { await db?.close(); });

it('current posting function bodies match read-only draft catalog evidence', async () => {
  // Captured from this draft's local catalog on 18 November 2026; helpers are
  // simplified fixtures, not hosted auth proof. Changes require a fresh review.
  const expected = {
    pharmacy_post_sale: '4a27e35ea4a1c0dd6aadb37513f8c830',
    pharmacy_save_prescription: 'd0237c46045ee7f06ea4c393272f1f6d',
    pharmacy_require_permission: '0cef7aaff6262fb9bf25bfede1e39a69',
    import_purchase_invoice: '7e983b1ae31ad7a930bf637ff3442cc6',
    request_stock_adjustment: 'cc97d43824c90e5981d850fc212b2c2e',
    review_stock_adjustment: '3e7f0cfa1ca38f54be6814a52e1e7649',
    pharmacy_record_vendor_payment: '03cc59709ff271e0eff7b83665fee487',
    pharmacy_allocate_vendor_advance: '2584077f9f171dc264dd4f359c58707b',
    pharmacy_create_purchase_return: '962e798106fa3db11e5123235cd0a1df',
  };
  const result = await db.query<{ proname: string; hash: string }>(
    "select proname, md5(prosrc) hash from pg_proc where pronamespace='public'::regnamespace and proname=any($1::text[])",
    [Object.keys(expected)],
  );
  expect(Object.fromEntries(result.rows.map(row => [row.proname, row.hash]))).toEqual(expected);
});

it('synthetic A/B roles authorize only the selected hospital in the local fixture', async () => {
  const a = '11000000-0000-0000-0000-000000000001';
  const b = '11000000-0000-0000-0000-000000000002';
  const admin = '22000000-0000-0000-0000-000000000001';
  const staff = '22000000-0000-0000-0000-000000000002';
  await db.query("insert into hospitals(id,name) values($1,'Fixture A'),($2,'Fixture B')", [a,b]);
  await db.query("insert into user_roles(user_id,role,hospital_id) values($1,'hospital_admin',$3),($2,'receptionist',$4)", [admin,staff,a,b]);
  await db.query("select set_config('test.user',$1,false)", [admin]);
  await db.query("select pharmacy_require_permission($1,'sell')", [a]);
  await expect(db.query("select pharmacy_require_permission($1,'sell')", [b])).rejects.toThrow('access denied');
  await db.query("select set_config('test.user',$1,false)", [staff]);
  await expect(db.query("select pharmacy_require_permission($1,'sell')", [b])).rejects.toThrow('Not authorized');
  await expect(db.query("select pharmacy_require_permission($1,'sell')", [a])).rejects.toThrow('access denied');
});

it('synthetic memory-only recovery retains fixture rows and function definitions', async () => {
  const before = await db.query('select id,name from hospitals order by id');
  expect(before.rows).toHaveLength(2);
  // PGlite memory image only, NOT pg_dump or a real project export/backup.
  const image = await db.dumpDataDir();
  // jsdom's File lacks arrayBuffer; adapt bytes, not schema or test assertions.
  const bytes = await new Promise<ArrayBuffer>((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(reader.error);
    reader.onload = () => reader.result instanceof ArrayBuffer
      ? resolve(reader.result) : reject(new Error('Expected binary fixture image'));
    reader.readAsArrayBuffer(image);
  });
  const restoredImage = new Blob([bytes]);
  Object.defineProperty(restoredImage, 'arrayBuffer', { value: async () => bytes });
  const restored = new PGlite({ dataDir: 'memory://', loadDataDir: restoredImage });
  try {
    expect((await restored.query('select id,name from hospitals order by id')).rows).toEqual(before.rows);
    expect((await restored.query<{ n: number }>("select count(*)::int n from pg_proc where proname='pharmacy_post_sale'")).rows[0]?.n).toBe(1);
    await restored.query("update hospitals set name='Recovered synthetic only'");
    expect((await db.query('select id,name from hospitals order by id')).rows).toEqual(before.rows);
  } finally { await restored.close(); }
}, 60000);