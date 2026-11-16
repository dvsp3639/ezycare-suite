"""Actual isolated PostgREST tests. Requires local draft backend and private test sessions."""
import json,os,subprocess,requests
from pathlib import Path
ROOT='http://127.0.0.1:8001/rest/v1'
ACCOUNTS=json.loads(Path('/tmp/browser/p0/accounts.json').read_text())
KEY=os.environ['SUPABASE_SERVICE_ROLE_KEY']
RESULTS=[]
A='a1000000-0000-0000-0000-000000000001'; B='b1000000-0000-0000-0000-000000000001'
AI='a1000000-0000-0000-0000-000000000002'; BI='b1000000-0000-0000-0000-000000000002'
def snapshot():
 sql="select jsonb_build_object("+','.join("'%s',(select coalesce(jsonb_agg(to_jsonb(t) order by t.id),'[]') from public.%s t)"%(t,t) for t in ['medicines','inventory_items','stock_adjustments','stock_adjustment_audit','notifications','notification_audit'])+")"
 return subprocess.check_output(['psql','-X','-Atc',sql],text=True).strip()
def call(who,path,data=None,method='POST'):
 headers={'apikey':KEY,'Authorization':'Bearer '+ACCOUNTS[who]['token']} if who else {'apikey':os.environ.get('SUPABASE_PUBLISHABLE_KEY',KEY),'Authorization':'Bearer '+os.environ.get('SUPABASE_PUBLISHABLE_KEY',KEY)}
 if who is None: headers={'apikey':KEY,'Authorization':'Bearer '+os.environ.get('SUPABASE_ANON_KEY','')}
 return requests.request(method,ROOT+'/'+path,headers=headers,json=data)
def denied(name,who,path,data,method='POST'):
 before=snapshot();r=call(who,path,data,method);after=snapshot()
 assert r.status_code>=400,(name,r.status_code,r.text)
 assert before==after,name+' changed state'
 RESULTS.append({'case':name,'result':'PASS','http':r.status_code,'state_unchanged':True})
def request(who,item,source='medicine',**kwargs):
 d={'_source':source,'_item_id':item,'_batch_no':'P0-BATCH','_direction':'decrease','_quantity':5,'_reason':'Damage','_notes':'P0 staging test'};d.update(kwargs)
 return call(who,'rpc/request_stock_adjustment',d)
def reqdata(item,**kwargs):
 d={'_source':'medicine','_item_id':item,'_batch_no':'P0-BATCH','_direction':'decrease','_quantity':5,'_reason':'Damage','_notes':'P0 staging test'};d.update(kwargs);return d
def reviewdata(id,approve=True):return {'_adjustment_id':id,'_approve':approve,'_notes':'P0 staging review'}
def success_request(name,who,item,source='medicine',**kwargs):
 before=snapshot();r=request(who,item,source,**kwargs);assert r.status_code==200,(name,r.status_code,r.text)
 row=r.json();assert row['status']=='Pending' and row['requested_by']==ACCOUNTS[who]['id'] and row['requested_by_name']==who
 assert row['stock_after'] is None
 RESULTS.append({'case':name,'result':'PASS','http':200,'adjustment_id':row['id'],'stock_before':row['stock_before']})
 return row
# tenant, role and malformed-input attacks
b=success_request('B admin requests B','b_admin',B)
for who,name in [('a_admin','A admin requests B'),('staff','staff requests B'),('unlinked','unlinked request'),('global','global administrator without membership requests B')]:denied(name,who,'rpc/request_stock_adjustment',reqdata(B))
for who,name in [('a_admin','A admin approves B'),('staff','ordinary staff approves B'),('unlinked','unlinked approves B'),('global','global admin without membership approves B'),('multi','member B admin only A approves B')]:
 denied(name,who,'rpc/review_stock_adjustment',reviewdata(b['id']))
 denied(name+' rejection',who,'rpc/review_stock_adjustment',reviewdata(b['id'],False))
for changes in [{'_item_id':'00000000-0000-0000-0000-000000000000'},{'_item_id':None},{'_quantity':None},{'_quantity':'NaN'},{'_quantity':'Infinity'},{'_quantity':'-Infinity'},{'_quantity':0},{'_quantity':-1},{'_quantity':1.5},{'_source':None},{'_direction':None},{'_batch_no':None},{'_batch_no':'FORGED'},{'_reason':None}]:
 denied('invalid request '+str(changes),'a_admin','rpc/request_stock_adjustment',reqdata(A,**changes))
for id in [None,'00000000-0000-0000-0000-000000000000']:
 denied('invalid adjustment '+str(id),'a_admin','rpc/review_stock_adjustment',reviewdata(id))
denied('null decision','b_admin','rpc/review_stock_adjustment',reviewdata(b['id'],None))
# own ordinary staff review denial
ar=success_request('A admin requests A','a_admin',A)
denied('ordinary staff approves A','staff','rpc/review_stock_adjustment',reviewdata(ar['id']))
denied('ordinary staff rejects A','staff','rpc/review_stock_adjustment',reviewdata(ar['id'],False))
# visible rows and direct stock/history writes
for who in ['a_admin','global','unlinked']:
 r=call(who,'stock_adjustments?id=eq.'+b['id'],method='GET');assert r.status_code==200 and r.json()==[],r.text
 RESULTS.append({'case':who+' cannot read B adjustment','result':'PASS','http':200})
for t in ['stock_adjustments','stock_adjustment_audit']:
 denied('direct insert '+t,'a_admin',t,{'id':'eeeeeeee-0000-0000-0000-000000000001'})
 denied('direct edit '+t,'a_admin',t+'?'+('adjustment_id' if t.endswith('audit') else 'id')+'=eq.'+ar['id'],{'actor_name':'forged'} if t.endswith('audit') else {'status':'Approved'},'PATCH')
 denied('direct delete '+t,'a_admin',t+'?adjustment_id=eq.'+ar['id'] if t.endswith('audit') else t+'?id=eq.'+ar['id'],None,'DELETE')
denied('manual stock bypass own medicine','a_admin','medicines?id=eq.'+A,{'stock':999},'PATCH')
denied('manual stock bypass own inventory','a_admin','inventory_items?id=eq.'+AI,{'stock':999},'PATCH')
denied('batch overwrite bypass','a_admin','medicines?id=eq.'+A,{'batch_no':'FORGED'},'PATCH')
# valid request/review/rejection and notification wrapper
for who,item,source in [('a_admin',A,'medicine'),('b_admin',B,'medicine'),('a_admin',AI,'inventory'),('b_admin',BI,'inventory'),('pharmacist',A,'medicine')]:
 for approve in [True,False]:
  rr=success_request(f'{who} {source} request for '+('approve' if approve else 'reject'),who,item,source)
  reviewer='b_admin' if item.startswith('b') else 'a_admin'
  response=call(reviewer,'rpc/review_stock_adjustment',reviewdata(rr['id'],approve));assert response.status_code==200,response.text
  row=response.json();assert row['status']==('Approved' if approve else 'Rejected') and row['reviewed_by_name']==reviewer
  assert row['stock_after']==row['stock_before']-(5 if approve else 0)
  RESULTS.append({'case':reviewer+' '+source+' '+row['status'],'result':'PASS','stock_before':row['stock_before'],'stock_after':row['stock_after'],'adjustment_id':rr['id']})
  denied('repeat review '+rr['id'],reviewer,'rpc/review_stock_adjustment',reviewdata(rr['id'],approve))
rr=success_request('notification workflow request','b_admin',B)
r=call('b_admin','notifications?record_id=eq.'+rr['id'],method='GET');assert r.status_code==200 and len(r.json())==1,r.text
nid=r.json()[0]['id']
for approve in [True,False]:denied('cross-hospital notification '+str(approve),'a_admin','rpc/notification_resolve',{'_id':nid,'_approve':approve,'_note':'attack'})
r=call('b_admin','rpc/notification_resolve',{'_id':nid,'_approve':False,'_note':'valid rejection'});assert r.status_code==200 and r.json()['module_result']['status']=='Rejected',r.text
RESULTS.append({'case':'B notification wrapper rejection','result':'PASS','http':200})
# Actual anonymous API calls and anonymous RLS read.
for path,data in [('rpc/request_stock_adjustment',reqdata(A)),('rpc/review_stock_adjustment',reviewdata(ar['id'])),('rpc/notification_resolve',{'_id':nid,'_approve':False,'_note':'attack'})]:
 denied('anonymous '+path,None,path,data)
r=call(None,'stock_adjustments',method='GET');assert r.status_code>=400,r.text
RESULTS.append({'case':'anonymous RLS read denied','result':'PASS','http':r.status_code})
# Tenant membership does not turn pharmacist into a reviewer.
denied('pharmacist unauthorized approval','pharmacist','rpc/review_stock_adjustment',reviewdata(ar['id']))
# Approval through notification wrapper.
wr=success_request('B wrapper approval request','b_admin',B)
r=call('b_admin','notifications?record_id=eq.'+wr['id'],method='GET');assert r.status_code==200 and len(r.json())==1,r.text
wn=r.json()[0]['id'];r=call('b_admin','rpc/notification_resolve',{'_id':wn,'_approve':True,'_note':'valid approval'});assert r.status_code==200 and r.json()['module_result']['status']=='Approved',r.text
RESULTS.append({'case':'B wrapper valid approval','result':'PASS','http':200})
denied('repeat wrapper review','b_admin','rpc/notification_resolve',{'_id':wn,'_approve':True,'_note':'retry'})
# Explicit audit writes, including actual matching rows, must be denied.
r=call('a_admin','stock_adjustment_audit?adjustment_id=eq.'+ar['id'],method='GET');assert r.status_code==200 and len(r.json())==1,r.text
audit_id=r.json()[0]['id']
denied('immutable existing audit actor','a_admin','stock_adjustment_audit?id=eq.'+audit_id,{'actor_name':'forged'},'PATCH')
denied('immutable existing audit delete','a_admin','stock_adjustment_audit?id=eq.'+audit_id,None,'DELETE')
# anon requests: obtain JWT-free anonymous key from local env if present, otherwise use psql role for explicit SQL privilege check
for fn in ['request_stock_adjustment(text,uuid,text,text,numeric,text,text)','review_stock_adjustment(uuid,boolean,text)','notification_resolve(uuid,boolean,text)']:
 out=subprocess.check_output(['psql','-X','-Atc',f"select has_function_privilege('anon','public.{fn}','EXECUTE')"],text=True).strip();assert out=='f'
 RESULTS.append({'case':'anonymous execute revoked '+fn,'result':'PASS','execute':False})
Path('/tmp/browser/p0/results.json').write_text(json.dumps(RESULTS,indent=2))
print('PASS:',len(RESULTS),'deployed-staging cases')
