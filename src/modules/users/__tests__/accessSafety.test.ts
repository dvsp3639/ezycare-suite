import { PGlite } from '@electric-sql/pglite';
import { readFileSync } from 'node:fs';
import { beforeAll, afterAll, describe, expect, it } from 'vitest';

// Synthetic Hospital A/B. Applies the real migration and its rollback SQL to an in-memory Postgres.
const HA = 'aaaaaaaa-0000-4000-8000-000000000001', HB = 'bbbbbbbb-0000-4000-8000-000000000001';
const adminA = 'aaaaaaaa-0000-4000-8000-0000000000a1', doctorA = 'aaaaaaaa-0000-4000-8000-0000000000d1', receptionA = 'aaaaaaaa-0000-4000-8000-0000000000e1', admin2A = 'aaaaaaaa-0000-4000-8000-0000000000a2';
const adminB = 'bbbbbbbb-0000-4000-8000-0000000000a1', doctorB = 'bbbbbbbb-0000-4000-8000-0000000000d1', fresh = 'cccccccc-0000-4000-8000-000000000001', old = 'cccccccc-0000-4000-8000-000000000002';
const migration = readFileSync('drizzle/migrations/0024_users_roles_remediation.sql', 'utf8').replace(/--> statement-breakpoint/g, '');
const rollback = readFileSync('drizzle/rollback/0020_users_roles_remediation_rollback.sql', 'utf8');
const db = new PGlite();
const as = (uid: string | null) => db.exec(`RESET ROLE; SELECT set_config('test.uid','${uid ?? ''}',false); ${uid ? 'SET ROLE authenticated;' : ''}`);
const roleId = async (u: string) => (await db.query<any>('SELECT id FROM public.user_roles WHERE user_id=$1', [u])).rows[0]?.id;
const baseSchema = `CREATE ROLE authenticated; CREATE ROLE anon; CREATE ROLE service_role; CREATE SCHEMA auth;
 CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT nullif(current_setting('test.uid',true),'')::uuid $$;
 CREATE TABLE auth.users(id uuid PRIMARY KEY, email text, created_at timestamptz DEFAULT now());
 CREATE TYPE public.app_role AS ENUM ('super_admin','hospital_admin','doctor','nurse','staff','lab_technician','pharmacist','receptionist');
 CREATE TABLE public.hospitals(id uuid PRIMARY KEY, name text);
 CREATE TABLE public.user_roles(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), user_id uuid REFERENCES auth.users ON DELETE CASCADE, role public.app_role, hospital_id uuid REFERENCES public.hospitals, UNIQUE(user_id, role, hospital_id));
 CREATE TABLE public.profiles(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), user_id uuid UNIQUE, full_name text, phone text);
 CREATE TABLE public.user_module_permissions(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), user_id uuid, hospital_id uuid REFERENCES public.hospitals, module_id text, created_at timestamptz DEFAULT now(), CONSTRAINT user_module_permissions_user_id_module_id_key UNIQUE(user_id, module_id));
 CREATE FUNCTION public.has_role(_user_id uuid, _role public.app_role) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER AS $$ SELECT EXISTS(SELECT 1 FROM public.user_roles WHERE user_id=_user_id AND role=_role) $$;
 CREATE FUNCTION public.get_user_hospital_id(_user_id uuid) RETURNS uuid LANGUAGE sql STABLE SECURITY DEFINER AS $$ SELECT CASE WHEN count(DISTINCT hospital_id)=1 THEN min(hospital_id::text)::uuid END FROM public.user_roles WHERE user_id=_user_id AND hospital_id IS NOT NULL $$;
 ALTER TABLE public.user_module_permissions ENABLE ROW LEVEL SECURITY;
 GRANT USAGE ON SCHEMA public, auth TO authenticated; GRANT SELECT,INSERT,UPDATE,DELETE ON ALL TABLES IN SCHEMA public TO authenticated;
 CREATE POLICY users_read_own_permissions ON public.user_module_permissions FOR SELECT TO authenticated USING (user_id = auth.uid());
 CREATE POLICY super_admin_user_module_permissions ON public.user_module_permissions FOR ALL TO authenticated USING (public.has_role(auth.uid(),'super_admin')) WITH CHECK (public.has_role(auth.uid(),'super_admin'));
 CREATE POLICY hospital_access_user_module_permissions ON public.user_module_permissions FOR ALL TO authenticated USING (hospital_id = public.get_user_hospital_id(auth.uid())) WITH CHECK (hospital_id = public.get_user_hospital_id(auth.uid()));
 CREATE POLICY user_module_permissions_admin_insert ON public.user_module_permissions FOR INSERT TO authenticated WITH CHECK (public.has_role(auth.uid(),'hospital_admin'));
 CREATE POLICY user_module_permissions_admin_update ON public.user_module_permissions FOR UPDATE TO authenticated USING (public.has_role(auth.uid(),'hospital_admin')) WITH CHECK (public.has_role(auth.uid(),'hospital_admin'));
 CREATE POLICY user_module_permissions_admin_delete ON public.user_module_permissions FOR DELETE TO authenticated USING (public.has_role(auth.uid(),'hospital_admin'));
 INSERT INTO public.hospitals VALUES ('${HA}','Synthetic A'),('${HB}','Synthetic B');
 INSERT INTO auth.users(id,email) VALUES ('${adminA}','a-admin@example.test'),('${admin2A}','a-admin2@example.test'),('${doctorA}','a-doc@example.test'),('${receptionA}','a-rec@example.test'),('${adminB}','b-admin@example.test'),('${doctorB}','b-doc@example.test'),('${fresh}','fresh@example.test');
 INSERT INTO auth.users(id,email,created_at) VALUES ('${old}','old@example.test', now() - interval '2 days');
 INSERT INTO public.profiles(user_id, full_name) SELECT id, email FROM auth.users;
 INSERT INTO public.user_roles(user_id, role, hospital_id) VALUES ('${adminA}','hospital_admin','${HA}'),('${admin2A}','hospital_admin','${HA}'),('${doctorA}','doctor','${HA}'),('${receptionA}','receptionist','${HA}'),('${adminB}','hospital_admin','${HB}'),('${doctorB}','doctor','${HB}');
 INSERT INTO public.user_module_permissions(user_id,hospital_id,module_id) VALUES ('${doctorA}','${HA}','clinic-management'),('${doctorB}','${HB}','clinic-management');`;

beforeAll(async () => { await db.exec(baseSchema); }, 30000);
afterAll(() => db.close());

describe('before remediation (documents the original defects)', () => {
  it('UR-01: Admin A could write a Hospital B permission row', async () => {
    await as(adminA);
    await db.query(`INSERT INTO public.user_module_permissions(user_id,hospital_id,module_id) VALUES ($1,$2,'accounts')`, [doctorB, HB]);
    await as(null); await db.query(`DELETE FROM public.user_module_permissions WHERE user_id=$1 AND module_id='accounts'`, [doctorB]);
  });
  it('UR-02: a receptionist could grant themselves a module', async () => {
    await as(receptionA);
    await db.query(`INSERT INTO public.user_module_permissions(user_id,hospital_id,module_id) VALUES ($1,$2,'accounts')`, [receptionA, HA]);
    await as(null); await db.query(`DELETE FROM public.user_module_permissions WHERE user_id=$1`, [receptionA]);
  });
});

describe('after remediation', () => {
  beforeAll(async () => { await as(null); await db.exec(migration); });

  it('UR-01: Admin A cannot insert, update or delete Hospital B permissions directly', async () => {
    await as(adminA);
    await expect(db.query(`INSERT INTO public.user_module_permissions(user_id,hospital_id,module_id) VALUES ($1,$2,'accounts')`, [doctorB, HB])).rejects.toThrow(/permission denied/);
    await expect(db.query(`UPDATE public.user_module_permissions SET module_id='accounts' WHERE user_id=$1`, [doctorB])).rejects.toThrow(/permission denied/);
    await expect(db.query(`DELETE FROM public.user_module_permissions WHERE user_id=$1`, [doctorB])).rejects.toThrow(/permission denied/);
    expect((await db.query<any>(`SELECT count(*)::int c FROM public.user_module_permissions WHERE hospital_id=$1`, [HB])).rows[0].c).toBe(0); // invisible
  });
  it('UR-02: receptionist and doctor cannot grant themselves modules, directly or via RPC', async () => {
    await as(receptionA);
    await expect(db.query(`INSERT INTO public.user_module_permissions(user_id,hospital_id,module_id) VALUES ($1,$2,'accounts')`, [receptionA, HA])).rejects.toThrow(/permission denied/);
    await expect(db.query(`SELECT public.update_hospital_user($1,null,null,null,null,ARRAY['accounts'])`, [await roleIdAs(receptionA)])).rejects.toThrow(/Access denied/);
    await as(doctorA);
    await expect(db.query(`SELECT public.update_hospital_user($1,null,'doctor',null,null,ARRAY['accounts'])`, [await roleIdAs(doctorA)])).rejects.toThrow(/Access denied/);
  });
  it('doctor sees only own permissions; Admin A sees own hospital only', async () => {
    await as(doctorA); expect((await db.query<any>('SELECT user_id FROM public.user_module_permissions')).rows.every((r: any) => r.user_id === doctorA)).toBe(true);
    await as(adminA); const rows = (await db.query<any>('SELECT hospital_id FROM public.user_module_permissions')).rows;
    expect(rows.length).toBeGreaterThan(0); expect(rows.every((r: any) => r.hospital_id === HA)).toBe(true);
  });
  it('Admin A directory lists Hospital A manageable staff only; Admin A cannot list Hospital B', async () => {
    await as(adminA);
    const list = (await db.query<any>('SELECT * FROM public.hospital_user_directory($1)', [HA])).rows;
    expect(list.map((r: any) => r.user_id).sort()).toEqual([doctorA, receptionA].sort());
    expect(list.find((r: any) => r.user_id === doctorA).email).toBe('a-doc@example.test');
    await expect(db.query('SELECT * FROM public.hospital_user_directory($1)', [HB])).rejects.toThrow(/Access denied/);
    await as(doctorA); await expect(db.query('SELECT * FROM public.hospital_user_directory($1)', [HA])).rejects.toThrow(/Access denied/);
  });
  it('Admin A cannot update, reset or deactivate Hospital B staff', async () => {
    const b = await roleIdAs(doctorB); await as(adminA);
    await expect(db.query(`SELECT public.update_hospital_user($1,null,'nurse',null,null,null)`, [b])).rejects.toThrow(/Access denied/);
    await expect(db.query(`SELECT public.authorize_hospital_user_action($1,'reset_password')`, [b])).rejects.toThrow(/Access denied/);
    await expect(db.query(`SELECT public.deactivate_hospital_user($1,'test reason')`, [b])).rejects.toThrow(/Access denied/);
  });
  it('UR-08: Admin A cannot demote, reset or deactivate a peer administrator or themselves', async () => {
    const peer = await roleIdAs(admin2A), self = await roleIdAs(adminA); await as(adminA);
    await expect(db.query(`SELECT public.update_hospital_user($1,null,'doctor',null,null,null)`, [peer])).rejects.toThrow(/cannot be managed/);
    await expect(db.query(`SELECT public.authorize_hospital_user_action($1,'reset_password')`, [peer])).rejects.toThrow(/cannot be managed/);
    await expect(db.query(`SELECT public.deactivate_hospital_user($1,'test reason')`, [peer])).rejects.toThrow(/cannot be managed/);
    await expect(db.query(`SELECT public.deactivate_hospital_user($1,'test reason')`, [self])).rejects.toThrow(/yourself/);
  });
  it('cannot promote anyone to hospital_admin or super_admin', async () => {
    const d = await roleIdAs(doctorA); await as(adminA);
    await expect(db.query(`SELECT public.update_hospital_user($1,null,'hospital_admin',null,null,null)`, [d])).rejects.toThrow(/Invalid role/);
    await expect(db.query(`SELECT public.update_hospital_user($1,null,'super_admin',null,null,null)`, [d])).rejects.toThrow(/Invalid role/);
  });
  it('rejects unknown modules (no grant beyond defined modules, including users-roles)', async () => {
    const d = await roleIdAs(doctorA); await as(adminA);
    await expect(db.query(`SELECT public.update_hospital_user($1,null,null,null,null,ARRAY['users-roles'])`, [d])).rejects.toThrow(/Invalid module/);
  });
  it('Admin A updates role, profile and modules atomically with audit; stale edit rejected', async () => {
    const d = await roleIdAs(doctorA); await as(adminA);
    await db.query(`SELECT public.update_hospital_user($1,'doctor','nurse','Dr A','9876543210',ARRAY['ipd','pharmacy'])`, [d]);
    await as(null);
    expect((await db.query<any>('SELECT role FROM public.user_roles WHERE id=$1', [d])).rows[0].role).toBe('nurse');
    expect((await db.query<any>('SELECT array_agg(module_id ORDER BY module_id) m FROM public.user_module_permissions WHERE user_id=$1', [doctorA])).rows[0].m).toEqual(['ipd', 'pharmacy']);
    const audit = (await db.query<any>(`SELECT * FROM public.user_access_audit WHERE action='update_user' AND target_role_id=$1`, [d])).rows[0];
    expect(audit.actor_id).toBe(adminA); expect(audit.hospital_id).toBe(HA); expect(audit.previous_value.role).toBe('doctor'); expect(audit.new_value.role).toBe('nurse');
    await as(adminA);
    await expect(db.query(`SELECT public.update_hospital_user($1,'doctor','lab_technician',null,null,null)`, [d])).rejects.toThrow(/changed by someone else/);
  });
  it('a failed update leaves everything unchanged (transaction rollback)', async () => {
    const d = await roleIdAs(doctorA); await as(adminA);
    await expect(db.query(`SELECT public.update_hospital_user($1,'nurse','doctor','Changed',null,ARRAY['ipd','bogus'])`, [d])).rejects.toThrow(/Invalid module/);
    await as(null);
    expect((await db.query<any>('SELECT role FROM public.user_roles WHERE id=$1', [d])).rows[0].role).toBe('nurse');
    expect((await db.query<any>('SELECT full_name FROM public.profiles WHERE user_id=$1', [doctorA])).rows[0].full_name).toBe('Dr A');
  });
  it('provisioning: only a brand-new unattached login; correct hospital and modules; duplicates rejected', async () => {
    await as(adminA);
    await expect(db.query(`SELECT public.provision_hospital_user($1,$2,'doctor','X',null,'{}')`, [HA, old])).rejects.toThrow(/newly created/);
    await expect(db.query(`SELECT public.provision_hospital_user($1,$2,'doctor','X',null,'{}')`, [HA, doctorB])).rejects.toThrow(/newly created|already belongs/);
    await expect(db.query(`SELECT public.provision_hospital_user($1,$2,'hospital_admin','X',null,'{}')`, [HA, fresh])).rejects.toThrow(/Invalid role/);
    await expect(db.query(`SELECT public.provision_hospital_user($1,$2,'doctor','X',null,'{}')`, [HB, fresh])).rejects.toThrow(/Access denied/);
    const id = (await db.query<any>(`SELECT public.provision_hospital_user($1,$2,'receptionist','New Rec','9000000000',ARRAY['patient-registration']) id`, [HA, fresh])).rows[0].id;
    expect(id).toBeTruthy();
    await expect(db.query(`SELECT public.provision_hospital_user($1,$2,'receptionist','New Rec',null,'{}')`, [HA, fresh])).rejects.toThrow(/already belongs/);
    await as(null);
    expect((await db.query<any>('SELECT hospital_id, role FROM public.user_roles WHERE user_id=$1', [fresh])).rows).toEqual([{ hospital_id: HA, role: 'receptionist' }]);
    expect((await db.query<any>(`SELECT count(*)::int c FROM public.user_access_audit WHERE action='create_user' AND target_user_id=$1`, [fresh])).rows[0].c).toBe(1);
  });
  it('UR-04: deactivation revokes only the membership, keeps login/profile, history, and can be reactivated', async () => {
    const r = await roleIdAs(receptionA); await as(adminA);
    await expect(db.query(`SELECT public.deactivate_hospital_user($1,'')`, [r])).rejects.toThrow(/reason/);
    const res = (await db.query<any>(`SELECT public.deactivate_hospital_user($1,'Left the hospital') r`, [r])).rows[0].r;
    expect(res.remaining_memberships).toBe(0);
    await as(null);
    expect((await db.query<any>('SELECT count(*)::int c FROM public.user_roles WHERE user_id=$1', [receptionA])).rows[0].c).toBe(0);
    expect((await db.query<any>('SELECT count(*)::int c FROM auth.users WHERE id=$1', [receptionA])).rows[0].c).toBe(1);
    expect((await db.query<any>('SELECT count(*)::int c FROM public.profiles WHERE user_id=$1', [receptionA])).rows[0].c).toBe(1);
    await as(adminA);
    const list = (await db.query<any>('SELECT * FROM public.hospital_user_directory($1)', [HA])).rows;
    expect(list.find((x: any) => x.user_id === receptionA).status).toBe('deactivated');
    await as(adminB); await expect(db.query('SELECT public.reactivate_hospital_user($1)', [res.revocation_id])).rejects.toThrow(/Access denied/);
    await as(adminA); await db.query('SELECT public.reactivate_hospital_user($1)', [res.revocation_id]);
    await expect(db.query('SELECT public.reactivate_hospital_user($1)', [res.revocation_id])).rejects.toThrow(/already reactivated/);
    await as(null);
    expect((await db.query<any>('SELECT role FROM public.user_roles WHERE user_id=$1', [receptionA])).rows[0].role).toBe('receptionist');
  });
  it('UR-10: audit and revocation history are append-only, even for privileged sessions', async () => {
    await as(null);
    await expect(db.query('DELETE FROM public.user_access_audit')).rejects.toThrow(/append-only/);
    await expect(db.query(`UPDATE public.user_access_audit SET result='failed'`)).rejects.toThrow(/append-only/);
    await expect(db.query('DELETE FROM public.user_membership_revocations')).rejects.toThrow(/cannot be deleted/);
    await expect(db.query(`UPDATE public.user_membership_revocations SET reason='x'`)).rejects.toThrow(/immutable/);
    await as(adminA);
    await expect(db.query(`INSERT INTO public.user_access_audit(action,result) VALUES ('x','success')`)).rejects.toThrow(/permission denied|row-level/);
    await as(adminB);
    expect((await db.query<any>('SELECT count(*)::int c FROM public.user_access_audit WHERE hospital_id=$1', [HA])).rows[0].c).toBe(0);
    await as(doctorB);
    expect((await db.query<any>('SELECT count(*)::int c FROM public.user_access_audit')).rows[0].c).toBe(0);
  });
  it('denied attempts can be logged by the actor but only as denied/failed', async () => {
    await as(adminA);
    await db.query(`SELECT public.log_user_access_attempt($1,'update_user',null,'denied','synthetic')`, [HB]);
    await expect(db.query(`SELECT public.log_user_access_attempt($1,'update_user',null,'success','x')`, [HB])).rejects.toThrow(/Invalid result/);
  });
  it('password reset authorization returns the target login only for a single-hospital manageable user', async () => {
    const d = await roleIdAs(doctorA); await as(adminA);
    expect((await db.query<any>(`SELECT public.authorize_hospital_user_action($1,'reset_password') u`, [d])).rows[0].u).toBe(doctorA);
    await db.query(`SELECT public.record_hospital_user_action($1,'reset_password','success',null)`, [d]);
  });
  it('rollback restores the original policies and constraint, keeps history tables, and re-apply works', async () => {
    await as(null);
    await db.exec(rollback);
    const pol = (await db.query<any>(`SELECT policyname FROM pg_policies WHERE tablename='user_module_permissions' ORDER BY 1`)).rows.map((r: any) => r.policyname);
    expect(pol).toEqual(['hospital_access_user_module_permissions', 'super_admin_user_module_permissions', 'user_module_permissions_admin_delete', 'user_module_permissions_admin_insert', 'user_module_permissions_admin_update', 'users_read_own_permissions']);
    expect((await db.query<any>(`SELECT count(*)::int c FROM public.user_access_audit`)).rows[0].c).toBeGreaterThan(0);
    // Remove the retained objects only inside this throwaway test database so the migration can be re-applied.
    await db.exec(`DROP TABLE public.user_access_audit; DROP TABLE public.user_membership_revocations; DROP FUNCTION public.uam_audit_immutable(); DROP FUNCTION public.uam_revocation_guard();`);
    await db.exec(migration);
    expect((await db.query<any>(`SELECT count(*)::int c FROM pg_policies WHERE tablename='user_module_permissions'`)).rows[0].c).toBe(3);
  });
});

async function roleIdAs(u: string) { await as(null); return roleId(u); }
