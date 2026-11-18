import { describe, expect, it } from 'vitest';
import { ASSIGNABLE_MODULE_IDS, canOpenModule } from '../access';
import { ASSIGNABLE_MODULES, MANAGEABLE_ROLES, resolveHospital, validateCreate, validateModules, validatePassword, validateRole, validateUpdate } from '../../../../supabase/functions/admin-api/validation';
import { readFileSync } from 'node:fs';

const staff = { isHospitalAdmin: false, isSuperAdmin: false, allowedModules: ['clinic-management'] };
describe('module route access (UR-03 client guard)', () => {
  it('staff can open only granted modules', () => {
    expect(canOpenModule('clinic-management', staff)).toBe(true);
    expect(canOpenModule('accounts', staff)).toBe(false);
  });
  it('admin-only modules stay closed to staff even if granted', () => {
    expect(canOpenModule('users-roles', { ...staff, allowedModules: ['users-roles'] })).toBe(false);
  });
  it('hospital admins open everything', () => {
    expect(canOpenModule('accounts', { ...staff, isHospitalAdmin: true })).toBe(true);
  });
  it('client, edge and database module allowlists are identical', () => {
    expect([...ASSIGNABLE_MODULE_IDS]).toEqual([...ASSIGNABLE_MODULES]);
    const sql = readFileSync('drizzle/migrations/0024_users_roles_remediation.sql', 'utf8');
    const dbList = sql.match(/_allowed text\[\] := ARRAY\[([^\]]+)\]/)![1].split(',').map((s) => s.trim().replace(/'/g, ''));
    expect(dbList).toEqual([...ASSIGNABLE_MODULES]);
  });
});

describe('hospital-user request validation', () => {
  it('requires an explicit hospital when the admin manages several (UR-09)', () => {
    expect(resolveHospital(['h1'], null)).toBe('h1');
    expect(() => resolveHospital(['11111111-1111-4111-8111-111111111111', '22222222-2222-4222-8222-222222222222'], null)).toThrow(/Select a hospital/);
    expect(() => resolveHospital(['11111111-1111-4111-8111-111111111111'], '33333333-3333-4333-8333-333333333333')).toThrow(/Access denied/);
  });
  it('rejects passwords shorter than 8 characters (UR-13)', () => {
    expect(() => validatePassword('Abc1234')).toThrow(/at least 8/);
    expect(validatePassword('Abc12345')).toBe('Abc12345');
  });
  it('never allows hospital_admin or super_admin to be assigned', () => {
    expect(() => validateRole('hospital_admin')).toThrow(/Invalid role/);
    expect(() => validateRole('super_admin')).toThrow(/Invalid role/);
    expect(MANAGEABLE_ROLES).toContain('staff');
  });
  it('rejects unknown and admin-only modules, de-duplicates', () => {
    expect(() => validateModules(['users-roles'])).toThrow(/Invalid module/);
    expect(validateModules(['ipd', 'ipd'])).toEqual(['ipd']);
  });
  it('normalizes email and leaves modules untouched on edit when omitted', () => {
    expect(validateCreate({ email: ' A@X.test ', password: 'Abc12345', role: 'nurse' }).email).toBe('a@x.test');
    expect(() => validateCreate({ email: 'bad', password: 'Abc12345', role: 'nurse' })).toThrow(/valid email/);
    expect(validateUpdate({ role: 'nurse' }).modules).toBeNull();
  });
});
