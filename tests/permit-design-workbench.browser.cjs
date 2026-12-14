const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const assert=require('node:assert/strict');
const {readFileSync}=require('node:fs');
const path=require('node:path');
(async()=>{
 const b=await chromium.launch({executablePath:process.env.CHROMIUM_EXECUTABLE,args:['--no-sandbox','--disable-dev-shm-usage','--disable-gpu']});
 try {
 for (const width of [1920,1360,1100,390,320]) {
  const page=await b.newPage({viewport:{width,height:920}});
  page.on('pageerror',e=>console.error('PAGE',e.message));page.setDefaultTimeout(4500);
  const origin='https://atlantawholesaleled.com';
  const p={project:'1234567890abcdef1234567890abcdef',title:'J&J Sample Market',stage:'Awaiting Permit',deposit:'Not recorded',sites:[{id:'city',authority:'Example City',name:'Example City',applicationIds:[]},{id:'county',authority:'Example County',name:'Example County',applicationIds:[]}],events:[],rows:[{category:'Sign Design (Sizing)',complete:'5 × 10',pending:''}],refs:[],check:[]};
  await page.addInitScript(()=>{
   localStorage.setItem('awl_session',JSON.stringify({token:'fictional'}));
   Object.defineProperty(navigator,'clipboard',{value:{writeText:async text=>{window.fixtureClipboard=text;}}});
  });
  const headers={'access-control-allow-origin':origin,'access-control-allow-methods':'POST, OPTIONS','access-control-allow-headers':'content-type'};
  await page.route('**/*',async r=>{
   const req=r.request(),u=new URL(req.url());
   if(req.method()==='OPTIONS')return r.fulfill({status:204,headers});
   if(u.origin===origin&&['/permits.html','/permits.js'].includes(u.pathname))return r.fulfill({contentType:u.pathname.endsWith('html')?'text/html':'text/javascript',body:readFileSync(path.join(__dirname,'..',u.pathname.slice(1)))});
   if(process.env.PERMIT_ASSETS && u.origin===origin && (u.pathname==='/permit-design.js'||u.pathname.startsWith('/permit-assets/')))return r.fulfill({contentType:u.pathname.endsWith('.json')?'application/json':'text/javascript',body:readFileSync(path.join(process.env.PERMIT_ASSETS,u.pathname.slice(1)))});
   if(u.pathname==='/permit-assets/fonts.json')return r.fulfill({json:{}});
   if(u.pathname==='/permit-design.js')return r.fulfill({contentType:'text/javascript',body:"window.PDFLib={};window.fontkit={};window.AwlPermitDesign={generate:async data=>{if(window.failPDF)throw Error('Fixture rendering error');window.fixturePDF=data;return new Uint8Array([37,80,68,70]);}};"});
   if(u.pathname.endsWith('.js')&&u.origin===origin)return r.fulfill({contentType:'text/javascript',body:''});
   if(u.pathname.endsWith('/awl-permits'))return r.fulfill({headers,json:{projects:[p,{...p,project:'2234567890abcdef1234567890abcdff',address:'200 Sample Ave',sites:[{name:'Second site',address:'200 Sample Ave',applicationIds:[]}]}]}});
   if(u.pathname.endsWith('/permits-notion-pilot')){
    assert.deepEqual(req.postDataJSON(),{projectId:p.project,token:'fictional'});
    return r.fulfill({json:{url:'https://www.notion.so/'+p.project,fields:[{label:'Status',value:'Fixture Notion status'}],notes:null,comments:[{text:'Fixture comment',date:'2026-12-08T01:14:00Z'}],files:['Fixture.pdf'],status:{notes:'unavailable',comments:'checked',files:'partial'}}});
   }
   if(u.pathname.endsWith('/awl-permit-tasks'))return r.fulfill({headers,status:503,json:{}});
   return r.abort();
  });
  await page.goto(origin+'/permits.html');
  await page.getByRole('heading',{name:'J&J Sample Market',exact:true}).waitFor();
  await page.getByText('Project Status Board').click();
  assert.equal(await page.locator('.permit-status-board button').count(),2);
  assert.equal(await page.getByRole('table').getByText('5 × 10').count(),1);
  const design=page.locator('#permit-panel-design'),mid=page.locator('#permit-panel-overview'),out=page.locator('#permit-panel-outreach');
  await mid.getByText('Notion · read-only pilot',{exact:true}).click();
  await mid.getByRole('button',{name:'Check Notion'}).click();
  await mid.getByText('Status: Fixture Notion status',{exact:true}).waitFor();
  assert.equal(await mid.getByText('Fixture.pdf',{exact:true}).count(),1);
  assert.equal(await mid.getByText(/1:14:00.* · Fixture comment/).count(),1);
  assert.equal(await mid.getByText('Not available in this check.',{exact:true}).count(),1);
  assert.equal(await mid.getByText('Partial results. Open Notion for the full record.',{exact:true}).count(),1);
  await mid.getByText('Notion · read-only pilot',{exact:true}).click();
  if(width>=1100){
   const [a,c,d]=await Promise.all([design.boundingBox(),mid.boundingBox(),out.boundingBox()]);
   assert.ok(a.x<c.x&&c.x<d.x&&c.width>a.width&&c.width>d.width);
   assert.ok(a.x<25&&width-(d.x+d.width)<25&&920-(d.y+d.height)<20);
   assert.equal(a.height,c.height);assert.equal(c.height,d.height);
   assert.equal(await mid.evaluate(n=>getComputedStyle(n).overflowY),'auto');
   await page.getByRole('button',{name:'← Design & PDF'}).click();
   assert.ok(!(await design.isVisible())&&(await mid.boundingBox()).width>c.width);
   await page.getByRole('button',{name:'← Design & PDF'}).click();
  }
  else {assert.ok(!(await design.isVisible())&&!(await out.isVisible()));await page.getByRole('button',{name:'← Design & PDF'}).click();}
  const brief=design.getByRole('textbox',{name:'Describe the sign'});
  await brief.fill('Letters: SAMPLE MARKET\nFace color: yellow');
  await design.getByRole('button',{name:'Use sign brief'}).click();
  assert.equal(await design.getByLabel('Sign lettering · Line 1').isVisible(),false);
  assert.equal(await design.getByLabel('Sign lettering · Line 2').isVisible(),true);
  assert.equal(await design.getByRole('button',{name:'Generate PDF'}).isEnabled(),false);
  await design.getByLabel('Sign lettering · Line 2').fill('GROCERY');
  await design.getByRole('button',{name:'Generate PDF'}).click();
  await design.getByRole('link',{name:'Download PDF'}).waitFor();
  if(process.env.PERMIT_ASSETS){
   const [download]=await Promise.all([page.waitForEvent('download'),design.getByRole('link',{name:'Download PDF'}).click()]);
   const bytes=readFileSync(await download.path());
   assert.equal(bytes.subarray(0,4).toString(),'%PDF');assert.ok(bytes.length>1000);
  }else assert.deepEqual(await page.evaluate(()=>window.fixturePDF),{project:'J&J Sample Market',line1:'SAMPLE MARKET',line2:'GROCERY',color:'#fecc03',version:1});
  if(!process.env.PERMIT_ASSETS){
   const pick=design.getByRole('combobox',{name:'Permit office'});
   await design.getByRole('button',{name:'Attach to draft'}).click();
   await pick.selectOption({index:1});
   await design.getByRole('button',{name:'Attach to draft'}).click();
   await design.getByRole('button',{name:'Edit details'}).click();
   await design.getByLabel('Sign lettering · Line 1').fill('CORRECTED MARKET');
   if(width<1100)await page.getByRole('button',{name:'Permit Outreach →'}).click();
   const drafts=out.locator('.permit-composer');
   await drafts.nth(0).locator('summary').click();
   await drafts.nth(1).locator('summary').click();
   assert.equal(await out.getByText('Earlier revision: design changed.',{exact:false}).count(),2);
   await drafts.nth(0).getByRole('button',{name:'Copy draft'}).click();
   await drafts.nth(0).getByText('The attached PDF is an earlier revision.',{exact:false}).waitFor();
   await page.evaluate(()=>window.failPDF=true);
   await drafts.nth(0).getByRole('button',{name:'Generate and replace'}).click();
   await drafts.nth(0).getByText('PDF not replaced: Fixture rendering error').waitFor();
   assert.equal(await out.getByRole('button',{name:'Download earlier PDF'}).count(),2);
   await page.evaluate(()=>window.failPDF=false);
   await drafts.nth(0).getByRole('button',{name:'Generate and replace'}).click();
   await drafts.nth(0).getByText('Updated PDF attached to this office draft.',{exact:false}).waitFor();
   assert.equal(await drafts.nth(0).getByRole('button',{name:'Download attached PDF'}).count(),1);
   assert.equal(await drafts.nth(1).getByRole('button',{name:'Download earlier PDF'}).count(),1);
   assert.match(await drafts.nth(0).locator('.permit-draft-attachment').textContent(),/v2.pdf/);
   assert.match(await drafts.nth(1).locator('.permit-draft-attachment').textContent(),/v1.pdf/);
   assert.equal((await page.evaluate(()=>window.fixturePDF)).line1,'CORRECTED MARKET');
   if(width<1100)await page.getByRole('button',{name:'← Design & PDF'}).click();
  }
  await brief.fill('Unsent follow-up');
  const search=page.getByRole('searchbox',{name:'Find a project'});
  const picker=page.getByRole('combobox',{name:'Project',exact:true});
  await search.fill('J&J Sample Market');
  assert.equal(await brief.inputValue(),'Unsent follow-up');
  assert.match(await design.locator('.permit-design-summary').textContent(),/GROCERY/);
  await picker.selectOption('1');
  if(width<1100)await page.getByRole('button',{name:'← Design & PDF'}).click();
  assert.equal(await brief.inputValue(),'');
  assert.equal(await design.getByRole('button',{name:'Generate PDF'}).isVisible(),false);
  await picker.selectOption('0');
  if(width<1100)await page.getByRole('button',{name:'← Design & PDF'}).click();
  assert.equal(await brief.inputValue(),'Unsent follow-up');
  assert.match(await design.locator('.permit-design-summary').textContent(),/GROCERY/);
  await brief.fill('Line 1: FIRST\nLetters: SECOND');
  await design.getByRole('button',{name:'Use sign brief'}).click();
  assert.ok(await design.getByLabel('Sign lettering · Line 1').isVisible());
  assert.equal(await design.getByRole('button',{name:'Generate PDF'}).isEnabled(),false);
  if(width<1100){await page.getByRole('button',{name:'Permit Outreach →'}).click();assert.ok(await out.isVisible());}
  const overflow=await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth);assert.equal(overflow,false);
  await page.reload();
  await page.getByRole('heading',{name:'J&J Sample Market',exact:true}).waitFor();
  if(width<1100)await page.getByRole('button',{name:'← Design & PDF'}).click();
  assert.equal(await brief.inputValue(),'');
  assert.equal(await design.getByRole('button',{name:'Generate PDF'}).isVisible(),false);
  await brief.fill('Clear on sign-out');
  await page.evaluate(()=>{localStorage.removeItem('awl_session');window.dispatchEvent(new StorageEvent('storage',{key:'awl_session'}));});
  await page.getByText('Sign in to Atlanta Wholesale LED’s Staff workspace, then open Permits.').waitFor();
  await page.evaluate(()=>{localStorage.setItem('awl_session',JSON.stringify({token:'next-fixture-session'}));window.dispatchEvent(new StorageEvent('storage',{key:'awl_session'}));});
  await page.getByRole('heading',{name:'J&J Sample Market',exact:true}).waitFor();
  if(width<1100)await page.getByRole('button',{name:'← Design & PDF'}).click();
  assert.equal(await brief.inputValue(),'');
  await page.close();
 }
 console.log('PASS: desktop three-panel layout, mobile tabs, status board, project table, missing/ambiguous rows, per-project navigation, reset on refresh/sign-out, PDF handoff; fictional projects; real PDF assets when PERMIT_ASSETS is set');
 }finally{await b.close();}
})().catch(e=>{console.error(e);process.exitCode=1});

