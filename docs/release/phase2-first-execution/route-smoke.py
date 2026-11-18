import asyncio, contextlib, re, json, os
from pathlib import Path
from playwright.async_api import async_playwright, expect
OUT=Path('/tmp/browser/phase2'); results=[]
ROUTES=[('/dashboard',r'Good '),('/patient-registration','Patient Registration'),('/clinic-management','Clinic Management'),('/day-care','Day Care Services'),('/ipd','In-Patient Department (IPD)'),('/accounts','Accounts & Revenue'),('/diagnostics','Diagnostics'),('/inventory','Inventory Management'),('/pharmacy','Pharmacy'),('/staff-payroll','Staff Attendance & Payroll'),('/users-roles','Users & Roles'),('/hospital-setup','Hospital Setup'),('/support','Support')]
async def main():
 async with async_playwright() as p:
  browser=await p.chromium.launch(headless=True)
  context=await browser.new_context(viewport={'width':1280,'height':1800})
  async def to_draft_db(route):
   try:
    if not route.request.frame.url.startswith('http://localhost:8080/'): return await route.abort()
    req=route.request
    tail=req.url.split('/_port_8001',1)[1]
    # No app writes, including lifecycle reads that hide writes. /me is reviewed read-only.
    if req.method not in ('GET','HEAD','OPTIONS') and not (req.method=='POST' and tail.split('?')[0] in ('/functions/v1/admin-api/me','/rest/v1/rpc/prescription_order_counts','/rest/v1/rpc/get_ipd_reconciliation')):
     blocked.append({'method':req.method,'path':tail.split('?')[0]})
     return await route.abort()
    await route.fulfill(response=await route.fetch(url='http://127.0.0.1:8001'+tail,max_redirects=0,timeout=15000))
   except Exception:
    with contextlib.suppress(Exception): await route.abort()
  await context.route(re.compile(r'^https?://[^/]+/_port_8001/'),to_draft_db)
  await context.add_init_script(r'''(() => { if (location.origin !== "http://localhost:8080") return;
 const W=WebSocket; WebSocket=new Proxy(W,{construct(t,a){a[0]=String(a[0]).replace(/^wss?:[/][/][^/]+[/]_port_8001(?=[/])/,"ws://127.0.0.1:8001");return Reflect.construct(t,a);}}); })()''')
  # Deny unrelated remote requests; never send the injected session elsewhere.
  async def external_guard(route):
   url=route.request.url
   if '/_port_8001/' in url: return await route.fallback()
   if not url.startswith('http://localhost:8080/'): return await route.abort()
   await route.continue_()
  await context.route('**/*',external_guard)
  page=await context.new_page(); errors=[]; blocked=[]; failed=[]
  page.on('pageerror',lambda e:errors.append(str(e)))
  page.on('response',lambda r: failed.append({'status':r.status,'path':r.url.split('/_port_8001',1)[-1].split('?')[0]}) if r.status>=400 else None)
  with open(os.path.expanduser('~/.cache/lovable-auth/session.json')) as f: minted=json.load(f)
  await page.goto('http://localhost:8080')
  await page.evaluate('([k,v])=>localStorage.setItem(k,v)',[minted['storage_key'],json.dumps(minted['session'])])
  for label,w,h in [('desktop',1280,1800),('tablet',1024,866),('phone',390,844)]:
   await page.set_viewport_size({'width':w,'height':h})
   for route,heading in ROUTES:
    errors.clear(); blocked.clear(); failed.clear()
    await page.goto('http://localhost:8080'+route,wait_until='domcontentloaded')
    try:
     await expect(page.get_by_role('heading',name=re.compile(heading) if route=='/dashboard' else heading,exact=route!='/dashboard')).to_be_visible(timeout=15000)
    except Exception:
     print(await page.locator('body').aria_snapshot())
     raise
    await expect(page.get_by_text('Loading schedules...', exact=True)).to_have_count(0,timeout=15000)
    await page.screenshot(path=str(OUT/f'{label}-{route[1:]}.png'))
    row={'viewport':label,'route':route,'url':page.url,'heading_visible':True,'body_overflow':await page.locator('body').evaluate('(el)=>el.scrollWidth>window.innerWidth'),'page_errors':list(errors),'blocked_mutations':list(blocked),'http_errors':list(failed)}
    results.append(row); print(json.dumps(row))
  (OUT/'results.json').write_text(json.dumps(results,indent=2))
  await browser.close()
asyncio.run(main())
