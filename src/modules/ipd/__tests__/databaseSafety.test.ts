import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
it("isolated actual IPD functions protect admission, ledger and nursing rules", async () => {
const db = new PGlite();
try {
await db.exec(readFileSync("src/modules/ipd/__tests__/fixtures/safety.sql", "utf8"));
const h='10000000-0000-0000-0000-000000000001', u='20000000-0000-0000-0000-000000000001', p='30000000-0000-0000-0000-000000000001', bed='40000000-0000-0000-0000-000000000001', w='50000000-0000-0000-0000-000000000001';
await db.exec(`INSERT INTO hospitals(id,name) VALUES('${h}','Synthetic QA'); INSERT INTO user_roles(user_id,role,hospital_id) VALUES('${u}','hospital_admin','${h}'); SELECT set_config('test.user','${u}',false); INSERT INTO wards(id,hospital_id,name) VALUES('${w}','${h}','QA'); INSERT INTO beds(id,hospital_id,ward_id,bed_number) VALUES('${bed}','${h}','${w}','QA-1'); INSERT INTO patients(id,hospital_id,name,registration_number,mobile) VALUES('${p}','${h}','Synthetic QA','QA-1','0000000000');`);
const tests=[];function check(name,ok){expect(ok, name).toBe(true);tests.push(name)}
const payload={patient_id:p,bed_id:bed,admitting_doctor:'QA Doctor'};const key='60000000-0000-0000-0000-000000000001';
const call=async(fn,args)=> (await db.query<any>(`select ${fn}(${args.map((_,i)=>'$'+(i+1)).join(',')}) result`,args)).rows[0].result;
const a=await call('admit_ipd_patient',[payload,key]);check('Admission created with independent number',a.success&&a.admission.admission_number.startsWith('IPD-'));
const occupied=(await db.query<any>('select * from beds where id=$1',[bed])).rows[0];check('Bed and bill linked in same transaction',occupied.admission_id===a.admission.id&&!!a.bill_id);
const retry=await call('admit_ipd_patient',[payload,key]);check('Same admission request is idempotent',retry.admission.id===a.admission.id);
async function rejects(name,fn){let rejected=false;try{await fn()}catch{rejected=true}check(name,rejected)}
await rejects('Duplicate active patient rejected',()=>call('admit_ipd_patient',[payload,'60000000-0000-0000-0000-000000000002']));
await call('ipd_bill_add_custom_item',[a.bill_id,'Other Charges','QA charge',1,10000,null]);
const payKey='70000000-0000-0000-0000-000000000001';const splits=[{mode:'Cash',amount:8000}];await call('ipd_bill_add_payment',[a.bill_id,'payment',splits,false,payKey]);await call('ipd_bill_add_payment',[a.bill_id,'payment',splits,false,payKey]);
check('Payment retry records only one payment',(await db.query<any>('select count(*)::int n from ipd_bill_payments where bill_id=$1',[a.bill_id])).rows[0].n===1);
await call('ipd_bill_add_custom_item',[a.bill_id,'Other Charges','QA extra',1,500,null]);const b=(await db.query<any>('select * from ipd_bills where id=$1',[a.bill_id])).rows[0];check('10000 bill + 500 charge preserves 8000 paid and 2500 due',Number(b.net_total)===10500&&Number(b.paid_total)===8000&&Number(b.balance_due)===2500);
await rejects('Changed payment retry payload rejected',()=>call('ipd_bill_add_payment',[a.bill_id,'payment',[{mode:'Cash',amount:100}],false,payKey]));
await rejects('Overpayment rejected',()=>call('ipd_bill_add_payment',[a.bill_id,'payment',[{mode:'Cash',amount:3000}],false,'70000000-0000-0000-0000-000000000002']));
await rejects('Admission deletion blocked',()=>db.query<any>('delete from ipd_admissions where id=$1',[a.admission.id]));
await rejects('Occupied bed cannot enter maintenance',()=>call('set_ipd_bed_maintenance',[bed,true]));
await db.exec(`UPDATE user_roles SET role='pharmacist' WHERE user_id='${u}'`);
await rejects('Pharmacist cannot admit',()=>call('admit_ipd_patient',[payload,key]));await rejects('Pharmacist cannot collect IPD payment',()=>call('ipd_bill_add_payment',[a.bill_id,'payment',splits,false,payKey]));
await db.exec(`UPDATE user_roles SET role='nurse' WHERE user_id='${u}'`);await call('record_ipd_observation',[a.admission.id,{spo2:'98',pulse:'80'},'80000000-0000-0000-0000-000000000001']);check('Nurse records admission-linked vitals',(await db.query<any>('select patient_id,admission_id from ipd_observations')).rows[0].admission_id===a.admission.id);
await rejects('Invalid saturation rejected',()=>call('record_ipd_observation',[a.admission.id,{spo2:'101'},'80000000-0000-0000-0000-000000000002']));
expect(tests.length).toBe(14);
} finally { await db.close(); }
}, 30000);
