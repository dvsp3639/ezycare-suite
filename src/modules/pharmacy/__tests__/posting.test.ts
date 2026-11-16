import { PGlite } from '@electric-sql/pglite';
import { readFileSync, readdirSync } from 'node:fs';
import { beforeAll, afterAll, describe, it, expect } from 'vitest';
const migrations='.lovable/drafts/drft_01m7d5862texm90dtsy96rbv7h/migrations';
const h='10000000-0000-0000-0000-000000000001', other='10000000-0000-0000-0000-000000000002';
const u='20000000-0000-0000-0000-000000000001', p='30000000-0000-0000-0000-000000000001';
const med='40000000-0000-0000-0000-000000000001';
let db:PGlite;
async function call(fn:string,args:unknown[]) { return (await db.query<{result:any}>(`select public.${fn}(${args.map((_,i)=>'$'+(i+1)).join(',')}) result`,args)).rows[0]?.result; }
const order=(payments:unknown[]=[{mode:'Cash',amount:100}])=>({hospital_id:h,issue_type:'OP Sale',sale_channel:'Direct',customer_name:'Synthetic Customer',payments});
const line=(quantity=1)=>({medicine_id:med,quantity});
const key=()=>crypto.randomUUID();
beforeAll(async()=>{
 db=new PGlite();
 await db.exec(readFileSync('src/modules/pharmacy/__tests__/fixtures/schema.sql','utf8'));
 await db.exec(readFileSync('src/modules/pharmacy/__tests__/fixtures/bootstrap.sql','utf8'));
 await db.exec(readFileSync('src/modules/pharmacy/__tests__/fixtures/payable.sql','utf8'));
 for(const file of readdirSync(migrations).filter(f=>f.endsWith('.sql')).sort()) await db.exec(readFileSync(`${migrations}/${file}`,'utf8'));
 await db.exec(`INSERT INTO hospitals(id,name) VALUES('${h}','Synthetic A'),('${other}','Synthetic B');INSERT INTO user_roles(user_id,role,hospital_id) VALUES('${u}','hospital_admin','${h}'); SELECT set_config('test.user','${u}',false); INSERT INTO profiles(user_id,full_name) VALUES('${u}','Synthetic Pharmacist'); INSERT INTO patients(id,hospital_id,name,registration_number) VALUES('${p}','${h}','Synthetic Patient','SYN-1');INSERT INTO medicines(id,hospital_id,name,batch_no,expiry_date,selling_price,mrp,gst_percent,stock) VALUES('${med}','${h}','Synthetic Medicine','SYN-A','2099-12-31',100,120,0,100);`);
},60000);
afterAll(async()=>{await db?.close()});
describe('synthetic actual PostgreSQL Pharmacy posting safeguards',()=>{
 it('stock 5 with duplicate lines 3+3 is rejected and remains 5',async()=>{
  await db.query('update medicines set stock=5 where id=$1',[med]);
  await expect(call('pharmacy_post_sale',[order([{mode:'Cash',amount:600}]),[line(3),line(3)],key()])).rejects.toThrow('aggregate stock');
  expect((await db.query<{stock:number}>('select stock from medicines where id=$1',[med])).rows[0]?.stock).toBe(5);
 });
 it('same sale request replays exactly once and changed retry is rejected',async()=>{
  const k=key(),o=order();const a=await call('pharmacy_post_sale',[o,[line()],k]);const b=await call('pharmacy_post_sale',[o,[line()],k]);expect(a.id).toBe(b.id);
  await expect(call('pharmacy_post_sale',[o,[line(2)],k])).rejects.toThrow('retry details changed');
  expect((await db.query<{n:number}>('select count(*)::int n from pharmacy_orders where posting_request_id=$1',[k])).rows[0]?.n).toBe(1);
 });
 it('requires customer name and rejects inconsistent negative payments',async()=>{
  await expect(call('pharmacy_post_sale',[{...order(),customer_name:' '},[line()],key()])).rejects.toThrow('Customer name');
  await expect(call('pharmacy_post_sale',[order([{mode:'Cash',amount:-1}]),[line()],key()])).rejects.toThrow('positive paise');
 });
 it('expired and inactive batches are rejected at posting',async()=>{
  const id=key();await db.query(`insert into medicines(id,hospital_id,name,batch_no,expiry_date,selling_price,mrp,gst_percent,stock) values($1,$2,'Synthetic expired','EX','2000-01-01',100,100,0,1)`,[id,h]);
  await expect(call('pharmacy_post_sale',[order(),[{medicine_id:id,quantity:1}],key()])).rejects.toThrow('Expired');
  await db.query(`update medicines set is_active=false where id=$1`,[med]);await expect(call('pharmacy_post_sale',[order(),[line()],key()])).rejects.toThrow('inactive');await db.query(`update medicines set is_active=true,stock=100 where id=$1`,[med]);
 });
 it('1000 billed with 400 collected retains 600 outstanding and only 400 payment events',async()=>{
  const s=await call('pharmacy_post_sale',[order([{mode:'Cash',amount:200},{mode:'UPI',amount:200}]),[line(10)],key()]);
  expect(Number(s.net_amount)).toBe(1000);expect(Number(s.amount_paid)).toBe(400);expect(Number(s.net_amount)-Number(s.amount_paid)).toBe(600);expect(s.payment_status).toBe('Partial');
  expect(Number((await db.query<{total:string}>('select sum(amount) total from pharmacy_payment_events where sale_id=$1',[s.id])).rows[0]?.total)).toBe(400);
 });
 it('credit creates no fabricated collection',async()=>{
  const s=await call('pharmacy_post_sale',[order([]),[line()],key()]);expect(s.payment_status).toBe('Credit');expect(Number(s.amount_paid)).toBe(0);
 });
 it('original sale returns are cumulative, idempotent and refunds require an event',async()=>{
  const s=await call('pharmacy_post_sale',[order([{mode:'Cash',amount:300}]),[line(3)],key()]);
  const orig=(await db.query<{id:string}>('select id from pharmacy_order_items where order_id=$1',[s.id])).rows[0];
  const r={...order(),issue_type:'OP Return',original_sale_id:s.id,return_reason:'Synthetic unopened return'};
  const l={...line(),original_sale_item_id:orig?.id,return_condition:'saleable'};const k=key();
  const a=await call('pharmacy_post_sale',[r,[l],k]);expect((await call('pharmacy_post_sale',[r,[l],k])).id).toBe(a.id);expect(Number(a.amount_refunded)).toBe(100);
  expect((await db.query<{n:number}>("select count(*)::int n from pharmacy_payment_events where sale_id=$1 and kind='refund'",[a.id])).rows[0]?.n).toBe(1);
  await expect(call('pharmacy_post_sale',[{...r,payments:[]},[{...l,quantity:3}],key()])).rejects.toThrow('Return exceeds');
 });
 it('damaged return does not restock and no-refund status is truthful',async()=>{
  const s=await call('pharmacy_post_sale',[order(),[line()],key()]);const orig=(await db.query<{id:string}>('select id from pharmacy_order_items where order_id=$1',[s.id])).rows[0];
  const before=(await db.query<{stock:number}>('select stock from medicines where id=$1',[med])).rows[0]?.stock;
  const r=await call('pharmacy_post_sale',[{...order([]),issue_type:'OP Return',original_sale_id:s.id,return_reason:'Synthetic damage'},[{...line(),original_sale_item_id:orig?.id,return_condition:'damaged'}],key()]);
  expect(r.payment_status).toBe('Return Recorded');expect(Number(r.amount_refunded)).toBe(0);expect((await db.query<{stock:number}>('select stock from medicines where id=$1',[med])).rows[0]?.stock).toBe(before);
 });
 it('foreign hospital and unlinked caller cannot post',async()=>{
  await expect(call('pharmacy_post_sale',[{...order(),hospital_id:other},[line()],key()])).rejects.toThrow('access denied');
  await db.query("select set_config('test.user',$1,false)",[key()]);await expect(call('pharmacy_post_sale',[order(),[line()],key()])).rejects.toThrow('access denied');await db.query("select set_config('test.user',$1,false)",[u]);
 });
 it('accepted prescription cannot be overwritten and partial sales retain exact quantities',async()=>{
  const a=key();await db.query('insert into appointments(id,hospital_id,patient_id,patient_name,registration_number,doctor_name) values($1,$2,$3,$4,$5,$6)',[a,h,p,'Synthetic Patient','SYN-1','Synthetic Doctor']);
  const items=[{medicine_id:med,medicine_name:'Synthetic Medicine',quantity:10}];const k=key();const rx=await call('pharmacy_save_prescription',['OPD',a,items,'',k]);expect((await call('pharmacy_save_prescription',['OPD',a,items,'',k])).order_id).toBe(rx.order_id);
  await db.query("update prescription_orders set status='Accepted' where id=$1",[rx.order_id]);
  await expect(call('pharmacy_save_prescription',['OPD',a,[{...items[0],quantity:11}],'',key()])).rejects.toThrow('history cannot be replaced');
  const ri=(await db.query<{id:string}>('select id from prescription_order_items where order_id=$1',[rx.order_id])).rows[0];
  const o={...order([{mode:'Cash',amount:400}]),sale_channel:'Patient',patient_id:p,prescription_order_id:rx.order_id};
  const s=await call('pharmacy_post_sale',[o,[{...line(4),prescription_item_id:ri?.id}],key()]);
  expect((await db.query<{status:string}>('select status from prescription_orders where id=$1',[rx.order_id])).rows[0]?.status).toBe('Partially Dispensed');
  await expect(call('pharmacy_post_sale',[{...o,payments:[]},[{...line(7),prescription_item_id:ri?.id}],key()])).rejects.toThrow('remaining quantity');
  await call('pharmacy_post_sale',[{...o,payments:[{mode:'UPI',amount:600}]},[{...line(6),prescription_item_id:ri?.id}],key()]);
  expect((await db.query<{status:string}>('select status from prescription_orders where id=$1',[rx.order_id])).rows[0]?.status).toBe('Dispensed');
  expect((await db.query<{n:number}>('select count(*)::int n from pharmacy_orders where prescription_order_id=$1',[rx.order_id])).rows[0]?.n).toBe(2);expect(s.id).toBeTruthy();
 });
 it('batch identity cannot be overwritten and negative stock is rejected',async()=>{
  await expect(db.query('update medicines set batch_no=$1 where id=$2',['WRONG',med])).rejects.toThrow('identity is immutable');await expect(db.query('update medicines set stock=-1 where id=$1',[med])).rejects.toThrow('negative');
 });
 it('uses profile.user_id for actual actor attribution',async()=>{
  const s=await call('pharmacy_post_sale',[order(),[line()],key()]);expect(s.created_by_name).toBe('Synthetic Pharmacist');expect(s.created_by).toBe(u);
 });
 it('future receipts preserve separate batches and reject duplicate supplier invoices',async()=>{
  const supplier={name:'Synthetic Supplier'};
  const invoice={invoiceNo:'SYN-INVOICE-1',totalAmount:100,netPayable:100};
  const items=[{name:'Synthetic Medicine',batchNo:'SYN-B',expiryDate:'2098-12-31',quantity:2,freeQuantity:0,purchaseRate:50,mrp:120,sellingRate:100,gstPercent:0}];
  const request=key();const receipt=await call('import_purchase_invoice',[supplier,invoice,items,{request_id:request}]);
  expect((await call('import_purchase_invoice',[supplier,invoice,items,{request_id:request}])).bill_id).toBe(receipt.bill_id);
  expect((await db.query<{batch_no:string}>('select batch_no from medicines where id=$1',[med])).rows[0]?.batch_no).toBe('SYN-A');
  expect((await db.query<{n:number}>("select count(*)::int n from medicines where name='Synthetic Medicine' and batch_no='SYN-B'")).rows[0]?.n).toBe(1);
  await expect(call('import_purchase_invoice',[supplier,invoice,items,{request_id:key()}])).rejects.toThrow('duplicate_invoice');
  await expect(call('import_purchase_invoice',[supplier,{...invoice,invoiceNo:'SYN-INVOICE-2'},items,{request_id:key(),force:true}])).rejects.toThrow('Force duplicate');
 });
 it('audit and recorded payments cannot be updated or deleted',async()=>{
  await expect(db.query("update pharmacy_audit_events set reason='tampered'")).rejects.toThrow('append-only');
  await expect(db.query('delete from pharmacy_payment_events')).rejects.toThrow('history cannot be deleted');
 });
 it('unauthorized receptionist cannot sell or modify stock directly',async()=>{
  await db.query("update user_roles set role='receptionist' where user_id=$1",[u]);
  await expect(call('pharmacy_post_sale',[order(),[line()],key()])).rejects.toThrow('Not authorized');
  await db.query("update user_roles set role='hospital_admin' where user_id=$1",[u]);
  await db.exec('GRANT SELECT,UPDATE ON medicines TO authenticated; SET ROLE authenticated');
  try { await expect(db.query('update medicines set stock=stock+1 where id=$1',[med])).rejects.toThrow('Stock changes require'); }
  finally {await db.exec('RESET ROLE');}
 });
});
