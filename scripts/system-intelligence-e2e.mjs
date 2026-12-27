import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import { chromium } from 'playwright';
import pixelmatch from 'pixelmatch';
import { PNG } from 'pngjs';

const ROOT=process.cwd();
const ARTIFACTS=path.resolve(process.env.E2E_ARTIFACTS_DIR||'artifacts/system-intelligence-e2e');
const BASELINE_DIR=process.env.E2E_BASELINE_DIR?path.resolve(process.env.E2E_BASELINE_DIR):'';
const VIEWS=[{id:'desktop',width:1440,height:1000},{id:'mobile',width:390,height:844}];
const TYPES={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.svg':'image/svg+xml','.png':'image/png','.jpg':'image/jpeg','.jpeg':'image/jpeg','.webp':'image/webp','.json':'application/json; charset=utf-8','.woff2':'font/woff2'};
async function mkdir(dir){await fs.mkdir(dir,{recursive:true})}
function safeName(value){return path.basename(value).replace(/[^a-z0-9._-]/gi,'-').replace(/\.html$/i,'')}
function startStaticServer(root,port){
 const absolute=path.resolve(root);
 const server=http.createServer(async(req,res)=>{
  try{
   const url=new URL(req.url||'/', 'http://127.0.0.1:'+port);
   let relative=decodeURIComponent(url.pathname).replace(/^\/+/, '');
   if(!relative)relative='index.html';
   const candidate=path.resolve(absolute,relative);
   if(candidate!==absolute&&!candidate.startsWith(absolute+path.sep)){res.writeHead(403);res.end('Forbidden');return}
   const stat=await fs.stat(candidate).catch(()=>null);
   if(!stat||!stat.isFile()){res.writeHead(404,{'Content-Type':'text/plain'});res.end('Not found');return}
   const body=await fs.readFile(candidate);
   res.writeHead(200,{'Content-Type':TYPES[path.extname(candidate).toLowerCase()]||'application/octet-stream','Cache-Control':'no-store','Access-Control-Allow-Origin':'*'});
   res.end(body);
  }catch(error){res.writeHead(500);res.end(String(error.message||error))}
 });
 return new Promise((resolve,reject)=>{
  server.once('error',reject);server.listen(port,'127.0.0.1',()=>resolve({server,origin:'http://127.0.0.1:'+port}));
 });
}
async function rootPages(root){
 const entries=await fs.readdir(root,{withFileTypes:true});
 return entries.filter(x=>x.isFile()&&x.name.endsWith('.html')).map(x=>x.name).sort();
}
async function wait(ms){return new Promise(resolve=>setTimeout(resolve,ms))}
async function captureProject(browser,root,port,label){
 const host=await startStaticServer(root,port);
 const results=[];
 const folder=path.join(ARTIFACTS,label);
 await mkdir(folder);
 try{
  const pages=await rootPages(root);
  for(const filename of pages){
   for(const view of VIEWS){
    const context=await browser.newContext({viewport:{width:view.width,height:view.height},deviceScaleFactor:1,isMobile:view.id==='mobile',hasTouch:view.id==='mobile'});
    const page=await context.newPage();
    const errors=[],localResourceFailures=[],cancelledLocalResources=[];
    page.on('pageerror',error=>errors.push(String(error.message||error).slice(0,240)));
    page.on('response',response=>{
     const request=response.request(),type=request.resourceType();
     if(!['document','script','stylesheet','image','font'].includes(type))return;
     try{if(new URL(response.url()).origin!==host.origin)return}catch{return}
     if(response.status()>=400)localResourceFailures.push({type,status:response.status(),url:new URL(response.url()).pathname});
    });
    page.on('requestfailed',request=>{
     const type=request.resourceType();
     if(!['document','script','stylesheet','image','font'].includes(type))return;
     try{if(new URL(request.url()).origin!==host.origin)return}catch{return}
     const failure=request.failure()?.errorText||'request failed';
     const item={type,status:0,url:new URL(request.url()).pathname,error:failure};
     if(failure==='net::ERR_ABORTED')cancelledLocalResources.push(item);else localResourceFailures.push(item);
    });
    let navigationStatus=0,navigationError='';
 await page.route('**/*',route=>{
     const url=new URL(route.request().url());
     if(url.origin!==host.origin)return route.abort('blockedbyclient');
     return route.continue();
    });
    try{
     const response=await page.goto(host.origin+'/'+filename,{waitUntil:'domcontentloaded',timeout:20000});
     navigationStatus=response?response.status():0;
     await wait(300);
    }catch(error){navigationError=String(error.message||error).slice(0,320)}
    const metrics=await page.evaluate(()=>{
     const visible=node=>{const s=getComputedStyle(node),r=node.getBoundingClientRect();return s.display!=='none'&&s.visibility!=='hidden'&&r.width>0&&r.height>0};
     const controls=[...document.querySelectorAll('button,a[href],input,select,textarea,[role="button"]')].filter(visible);
     const unlabeled=controls.filter(node=>!node.getAttribute('aria-label')&&!node.getAttribute('title')&&!(node.textContent||'').trim()&&!(node.labels&&node.labels.length)).length;
     return {title:document.title||'',lang:document.documentElement.lang||'',dir:document.documentElement.dir||'',
      authenticationGate:document.title==='تسجيل الدخول إلى مركز الأدوات',
      viewportWidth:innerWidth,documentWidth:document.documentElement.scrollWidth,
      horizontalOverflow:document.documentElement.scrollWidth>innerWidth+4,
      h1Count:document.querySelectorAll('h1').length,runtimeHeadingExpected:!!document.querySelector('[data-si-runtime-heading]'),mainCount:document.querySelectorAll('main').length,
      visibleControls:controls.length,unlabeledControls:unlabeled,scriptCount:document.scripts.length,
      stylesheetCount:document.styleSheets.length,bodyHeight:document.documentElement.scrollHeight};
    }).catch(()=>({}));
    const stem=safeName(filename)+'-'+view.id;
    const screenshot=path.join(folder,stem+'.png');
    try{await page.screenshot({path:screenshot,fullPage:true,animations:'disabled',timeout:15000})}
    catch(error){navigationError=(navigationError+' | screenshot: '+error.message).slice(0,500)}
    results.push({file:filename,view:view.id,url:host.origin+'/'+filename,finalUrl:page.url(),status:navigationStatus,error:navigationError,
     pageErrors:errors,localResourceFailures,cancelledLocalResources,metrics,screenshot:path.relative(ARTIFACTS,screenshot)});
    await context.close();
   }
  }
  return {label,origin:host.origin,pages:pages.length,results};
 }finally{await new Promise(resolve=>host.server.close(resolve))}
}
async function compareScreenshots(current,baseline){
 const diffs=[],baseResults=new Map((baseline&&baseline.results||[]).map(x=>[x.file+'|'+x.view,x]));
 const diffDir=path.join(ARTIFACTS,'diff');await mkdir(diffDir);
 for(const now of current.results){
  const before=baseResults.get(now.file+'|'+now.view);
  if(!before||!before.screenshot)continue;
  const currentPath=path.join(ARTIFACTS,now.screenshot),oldPath=path.join(ARTIFACTS,before.screenshot);
  let a,b;
  try{a=PNG.sync.read(await fs.readFile(currentPath));b=PNG.sync.read(await fs.readFile(oldPath))}catch(ignore){continue}
  if(a.width!==b.width||a.height!==b.height){
   diffs.push({file:now.file,view:now.view,dimensionChanged:true,previous:{width:b.width,height:b.height},current:{width:a.width,height:a.height},changedPixelPercent:100});
   continue;
  }
  const output=new PNG({width:a.width,height:a.height});
  const changed=pixelmatch(b.data,a.data,output.data,a.width,a.height,{threshold:0.12,includeAA:false});
  const percent=Number((changed/(a.width*a.height)*100).toFixed(3));
  const diffFile=path.join(diffDir,safeName(now.file)+'-'+now.view+'-diff.png');
  await fs.writeFile(diffFile,PNG.sync.write(output));
  diffs.push({file:now.file,view:now.view,dimensionChanged:false,changedPixels:changed,changedPixelPercent:percent,diffScreenshot:path.relative(ARTIFACTS,diffFile)});
 }
 return diffs;
}
async function runFormsCenterScenario(browser,origin){
 const context=await browser.newContext({viewport:{width:1440,height:1000}});
 const page=await context.newPage(),pageErrors=[],formsApiRequests=[];
 page.on('pageerror',error=>pageErrors.push(String(error&&error.message||error).slice(0,300)));
 page.on('request',request=>{
  try{
   const url=new URL(request.url());
   if(url.pathname.includes('/api/forms'))formsApiRequests.push(url.pathname);
  }catch(ignore){}
 });
 await page.addInitScript(()=>{
  window.confirm=()=>true;
  window.print=()=>{window.__formsPrinted=true};
 });
 await page.route('**/*',route=>{
  const url=new URL(route.request().url());
  if(url.origin!==origin)return route.abort('blockedbyclient');
  return route.continue();
 });
 await page.route('**/assets/config.js*',route=>route.fulfill({
  status:200,contentType:'text/javascript',
  body:'window.TGC={"رابط خادم الذكاء الاصطناعي":"'+origin+'/mock-worker"};'
 }));
 await page.route('**/assets/core.js*',route=>route.fulfill({
  status:200,contentType:'text/javascript',
  body:'window.TG={C:window.TGC,getIdToken:async function(){return "synthetic-forms-token"},getAccountIdentity:function(){return "firebase:playwright-forms-user"},init:function(){}};'
 }));
 await page.route('**/mock-worker/api/permissions',route=>route.fulfill({
  status:200,contentType:'application/json',body:JSON.stringify({tools:{forms_center:true}})
 }));
 await page.goto(origin+'/forms-center.html',{waitUntil:'domcontentloaded',timeout:20000});
 await page.locator('#forms-app').waitFor({state:'visible',timeout:10000});
 if(!(await page.locator('#forms-gate').evaluate(node=>node.hidden)))throw new Error('Forms Center authorization gate remained visible after a successful mocked permission response.');
 if((await page.locator('.forms-template').count())!==7)throw new Error('Forms Center did not render all seven workplace templates.');
 await page.locator('.forms-template').filter({hasText:'طلب إجازة'}).click();
 await page.locator('#forms-editor').waitFor({state:'visible',timeout:5000});
 await page.locator('[name="employeeName"]').fill('موظف اختبار <script>');
 await page.locator('[name="jobTitle"]').fill('محاسب');
 await page.locator('[name="department"]').fill('الشؤون المالية');
 await page.locator('[name="leaveType"]').selectOption('سنوية');
 await page.locator('[name="fromDate"]').fill('2026-12-21');
 await page.locator('[name="toDate"]').fill('2026-12-23');
 await page.locator('[name="reason"]').fill('إجازة سنوية لأغراض اختبار واجهة وهمية.');
 await page.locator('#forms-save').click();
 await page.waitForFunction(()=>String(document.querySelector('#forms-status')?.textContent||'').includes('تم حفظ المسودة محلياً'),{timeout:5000});
 if((await page.locator('#forms-draft-count').innerText())!=='1')throw new Error('The locally saved draft count did not increment.');
 await page.locator('#forms-preview').click();
 await page.waitForTimeout(100);
 const previewState=await page.evaluate(()=>({
  visible:!!document.querySelector('#forms-preview-panel')&&!document.querySelector('#forms-preview-panel').classList.contains('is-hidden'),
  status:document.querySelector('#forms-status')?.textContent||'',
  fields:[...document.querySelectorAll('#forms-fields [data-field]')].map(node=>({name:node.name,value:node.value,required:node.required}))
 }));
 if(!previewState.visible)throw new Error('Forms Center preview did not open: '+JSON.stringify(previewState));
 await page.locator('#forms-preview-panel').waitFor({state:'visible',timeout:5000});
 const preview=await page.locator('#forms-preview-panel').innerText();
 if(!preview.includes('موظف اختبار <script>'))throw new Error('The preview did not preserve form values as plain text.');
 const previewSafety=await page.evaluate(()=>({
  legacyPreviewButtons:document.querySelectorAll('[id="forms-preview"]').length,
  previewPanels:document.querySelectorAll('[id="forms-preview-panel"]').length,
  injectedScripts:document.querySelectorAll('#forms-preview-panel script').length
 }));
 if(previewSafety.legacyPreviewButtons!==1||previewSafety.previewPanels!==1||previewSafety.injectedScripts!==0)throw new Error('Forms Center preview IDs or safe text rendering regressed: '+JSON.stringify(previewSafety));
 await page.locator('#forms-edit').click();
 if(await page.locator('#forms-editor').isHidden())throw new Error('The return-to-edit action did not reopen the editor.');
 if(await page.locator('[name="employeeName"]').inputValue()!=='موظف اختبار <script>')throw new Error('Returning to edit lost the employee name.');
 await page.locator('[name="reason"]').fill('تم تعديل المسودة في سيناريو Playwright.');
 await page.locator('#forms-save').click();
 await page.waitForFunction(()=>String(document.querySelector('#forms-status')?.textContent||'').includes('تم حفظ المسودة محلياً'),{timeout:5000});
 await page.locator('#forms-print').click();
 if(!(await page.evaluate(()=>window.__formsPrinted===true)))throw new Error('The Print / PDF action did not invoke the browser print surface.');
 await page.locator('#forms-edit').click();
 await page.locator('#forms-save').click();
 await page.reload({waitUntil:'domcontentloaded'});
 await page.locator('#forms-app').waitFor({state:'visible',timeout:10000});
 if((await page.locator('#forms-draft-count').innerText())!=='1')throw new Error('A locally saved draft was not restored after reloading the page.');
 await page.locator('.forms-draft button').first().click();
 await page.locator('#forms-editor').waitFor({state:'visible',timeout:5000});
 if(!(await page.locator('[name="reason"]').inputValue()).includes('سيناريو Playwright'))throw new Error('Reloading and opening the saved draft did not restore its values.');
 const localStorageKeys=await page.evaluate(()=>Object.keys(localStorage).filter(key=>key.startsWith('tg:forms-center:v1:')));
 if(localStorageKeys.length!==1||localStorageKeys[0].includes('playwright-forms-user'))throw new Error('Forms Center local storage key is not scoped through an opaque account digest.');
 await page.screenshot({path:path.join(ARTIFACTS,'forms-center-authenticated-desktop.png'),fullPage:true,animations:'disabled'});
 await page.setViewportSize({width:390,height:844});
 const mobile=await page.evaluate(()=>({viewport:innerWidth,document:document.documentElement.scrollWidth,overflow:document.documentElement.scrollWidth>innerWidth+4}));
 if(mobile.overflow)throw new Error('Authenticated Forms Center layout overflows the mobile viewport: '+JSON.stringify(mobile));
 await page.screenshot({path:path.join(ARTIFACTS,'forms-center-authenticated-mobile.png'),fullPage:true,animations:'disabled'});
 await page.locator('#forms-clear-drafts').click();
 if((await page.locator('#forms-draft-count').innerText())!=='0')throw new Error('Clear local drafts did not clear the current account draft list.');
 if(formsApiRequests.length)throw new Error('Forms Center unexpectedly sent document data to a Forms API: '+formsApiRequests.join(','));
 if(pageErrors.length)throw new Error('Forms Center browser errors: '+pageErrors.join(' | '));
 await context.close();
 return {status:'passed',templates:7,previewSafety,reloadDrafts:'passed',localStorageScope:'opaque account digest',formsApiRequests:formsApiRequests.length,mobile};
}

async function runDashboardScenarios(browser,origin){
 const context=await browser.newContext({viewport:{width:1440,height:1000},acceptDownloads:true});
 const page=await context.newPage(),blocked=[],pageErrors=[],mockWorker='http://127.0.0.1:4173/mock-worker';
  page.on('pageerror',error=>pageErrors.push(String(error&&error.message||error).slice(0,300)));
 await page.route('**/*',route=>{
  const url=new URL(route.request().url());
  if(url.origin!==origin){blocked.push(url.origin);return route.abort('blockedbyclient')}
  return route.continue();
 });
 await page.route('**/assets/config.js*',route=>route.fulfill({status:200,contentType:'text/javascript',
  body:'window.TGC={"رابط خادم الذكاء الاصطناعي":"'+mockWorker+'"};'}));
 await page.route('**/assets/core.js*',route=>route.fulfill({status:200,contentType:'text/javascript',
  body:'window.TG={C:window.TGC,loggedIn:function(){return true},getIdToken:async function(){return "playwright-dummy-token"},init:function(){}};window.AI={ask:async function(prompt,images,opt){window.__mockAiCall={imageCount:images.length,mime:images[0]&&images[0].mime,toolId:opt&&opt.toolId};return {text:JSON.stringify({summary:"تم تحليل لقطة الاختبار التجريبية",visualAssessment:"الصورة التجريبية مقروءة؛ لا توجد بيانات حقيقية.",observations:[{title:"اختبار بصري تجريبي",details:"تم تمرير صورة اصطناعية إلى محرك الاختبار.",severity:"low"}],proposedLayout:{pageTitle:"مختبر الصفحات",pageType:"diagnostics",description:"ترتيب مقترح لاختبار النسخة المعزولة.",primaryAction:"تشغيل الفحص",secondaryActions:["تنزيل التقرير"],sections:[{kind:"summary",title:"ملخص الفحص",items:["نتائج الفحص","عدد الصفحات"]},{kind:"cards",title:"الاختلالات والتوصيات",items:["الاختلالات","التوصيات"]}]},proposedChanges:[{title:"تحسين تجريبي للواجهة",file:"assets/example.css",reason:"مقترح ناتج عن اختبار المحلل الوهمي.",change:"إضافة تنسيق توضيحي بعد مراجعة الملف.",risk:"منخفض — اختبار فقط.",severity:"low",patch:".example { outline: 1px solid currentColor; }"}]})}}};'
 }));
 await page.route('**/mock-worker/api/**',async route=>{
  const url=new URL(route.request().url()),path=url.pathname;let body={ok:true};
  if(path==='/mock-worker/api/admin/context')body={isAssistant:false,role:'owner',isOwner:true,canManageMemberPermissions:true,canManageInternalToolPermissions:true,canManageGlobalSettings:true,canManageSystemIntelligence:true};
  else if(path==='/mock-worker/api/admin/system-health')body={generatedAt:new Date().toISOString(),checks:[
   {id:'storage',label:'مخزن ACCESS_KV',ready:true,detail:'ربط اختباري جاهز'},
   {id:'assets',label:'ملفات الواجهة',ready:true,detail:'ملفات محلية متاحة'},
   {id:'firebase',label:'Firebase',ready:true,detail:'إعداد تجريبي'},
   {id:'ai',label:'الذكاء الاصطناعي',ready:true,detail:'استجابة محاكية'},
   {id:'python',label:'خدمة Python',ready:false,detail:'مثال على إعداد اختباري غير مكتمل'}
  ]};
  else if(path==='/mock-worker/api/admin/system-settings')body={settings:{modules:{ai_assistant:true,pdf:true,employee_academy:true,overtime:false},security:{sessionMinutes:720,auditRetentionDays:180},backup:{reminderDays:30,lastExportAt:new Date().toISOString()},appearance:{defaultSize:100}}};
  await route.fulfill({status:200,contentType:'application/json',body:JSON.stringify(body)});
 });
 await page.goto(origin+'/system-intelligence.html',{waitUntil:'domcontentloaded',timeout:20000});
 await page.locator('#si-app').waitFor({state:'visible',timeout:10000});
 await page.screenshot({path:path.join(ARTIFACTS,'system-intelligence-dashboard-initial-desktop.png'),fullPage:true,animations:'disabled'});
 await page.locator('#si-run-all').click();
 await page.waitForFunction(()=>document.querySelector('#si-export-json')&&!document.querySelector('#si-export-json').disabled,{timeout:45000});
 const pagesText=await page.locator('#si-page-count').innerText();
 if(!/صفحة مفحوصة/.test(pagesText)){
  const state=await page.evaluate(()=>({
   progressTitle:document.querySelector('#si-progress-title')?.textContent||'',
   progressDetail:document.querySelector('#si-progress-detail')?.textContent||'',
   reportSummary:document.querySelector('#si-report-summary')?.innerText||'',
   findings:document.querySelector('#si-findings-list')?.innerText||'',
   services:document.querySelector('#si-service-list')?.innerText||'',
   architecture:document.querySelector('#si-architecture-summary')?.innerText||''
  }));
  throw new Error('The system intelligence audit did not finish its page scan. '+JSON.stringify({pagesText,state,pageErrors}));
 }
 await page.screenshot({path:path.join(ARTIFACTS,'system-intelligence-dashboard-report-desktop.png'),fullPage:true,animations:'disabled'});
 const downloadPromise=page.waitForEvent('download');
 await page.locator('#si-export-json').click();
 const download=await downloadPromise,reportPath=path.join(ARTIFACTS,'playwright-dummy-diagnostic-report.json');
 await download.saveAs(reportPath);
 const report=JSON.parse(await fs.readFile(reportPath,'utf8'));
 if(!report.summary||report.summary.pages<1)throw new Error('The diagnostic report did not include page scan results.');
 if(report.schemaVersion!==2||!report.architecture||!Array.isArray(report.architecture.pages)||!report.architecture.pages.length)throw new Error('The diagnostic report did not include page classification and architecture profiles.');
 if(!report.architecture.current||!report.architecture.layoutPlan||!report.architecture.current.classification)throw new Error('The diagnostic report did not include the current page layout blueprint.');
 if(!report.security||!Array.isArray(report.security.indicators)||!report.security.disclaimer)throw new Error('The diagnostic report did not include passive security review results.');
  if(report.security.indicators.some(item=>item.id==='SEC-PASSWORD-GET'))throw new Error('A credential form still defaults to GET in the passive security audit.');
  const diagnosticsPage=report.architecture.pages.find(item=>/system-intelligence\.html$/.test(item.path||''));
  if(!diagnosticsPage||diagnosticsPage.classification.type!=='diagnostics')throw new Error('The page architect did not classify the diagnostics dashboard correctly.');
 await page.locator('#si-architecture-list .si-page-item').first().waitFor({state:'visible',timeout:10000});
 await page.locator('#si-security-list').waitFor({state:'visible',timeout:5000});
 if(!(await page.locator('#si-layout-plan').innerText()).includes('ترتيب مقترح'))throw new Error('The current page layout plan was not rendered.');
 await page.locator('[data-si-filter="high"]').click();
 const fileBuffer=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jXioAAAAASUVORK5CYII=','base64');
 await page.locator('#si-ai-page-context option[value="system-intelligence.html"]').waitFor({state:'attached',timeout:10000});
 const catalogPaths=await page.locator('#si-ai-page-context option').evaluateAll(options=>options.map(option=>option.value).filter(Boolean));
 const requiredCatalogPages=['system-intelligence.html','budget.html','team-tasks.html','overtime-beta.html','ai-chat.html','custody.html'];
 if(catalogPaths.length!==30||new Set(catalogPaths).size!==30||requiredCatalogPages.some(path=>!catalogPaths.includes(path))||catalogPaths.some(path=>path.includes('/')||path.startsWith('tools-site/')))throw new Error('The page selector must contain all 30 unique active root HTML pages and omit archived or nested copies.');
 await page.locator('#si-ai-page-context').selectOption('account-tree.html');
 await page.locator('#si-ai-scan-selected-page').click();
 await page.locator('#si-ai-selected-scan-results').waitFor({state:'visible',timeout:15000});
 await page.waitForFunction(()=>String(document.querySelector('#si-ai-selected-scan-status')?.textContent||'').includes('اكتمل الفحص'),{timeout:20000});
 const unnamedControlCard=page.locator('.si-ai-selected-scan-card').filter({hasText:'تسميات عناصر التحكم'});
 if(!(await unnamedControlCard.innerText()).includes('0 بلا تسمية'))throw new Error('Hidden upload inputs were incorrectly counted as visible unnamed controls.');
 const selectedFrame=page.locator('#si-ai-selected-scan-frame-stage iframe[data-si-sandbox-frame="selected-scan"]');
 await selectedFrame.waitFor({state:'visible',timeout:10000});
 const selectedSafety=await selectedFrame.evaluate(frame=>({
  scripts:frame.contentDocument.querySelectorAll('script').length,
  activeLinks:frame.contentDocument.querySelectorAll('a[href]').length,
  enabledControls:[...frame.contentDocument.querySelectorAll('button,input,select,textarea,[role="button"]')].filter(node=>!node.disabled&&node.getAttribute('aria-disabled')!=='true').length
 }));
 if(selectedSafety.scripts||selectedSafety.activeLinks||selectedSafety.enabledControls)throw new Error('Selected-page scan snapshot is not safely isolated.');
 await page.locator('#si-ai-page-context').selectOption('system-intelligence.html');
 await page.locator('#si-ai-image-file').setInputFiles({name:'synthetic-screen.png',mimeType:'image/png',buffer:fileBuffer});
 if(await page.locator('#si-ai-analyze').isDisabled())throw new Error('Image analyzer did not enable for a valid synthetic image.');
 await page.locator('#si-ai-analyze').click();
 await page.getByText(/اكتمل التحليل\. راجع مقارنة قبل\/بعد/).waitFor({timeout:15000});
 await page.screenshot({path:path.join(ARTIFACTS,'system-intelligence-dashboard-proposals-desktop.png'),fullPage:true,animations:'disabled'});
 await page.locator('#si-ai-create-sandbox').click();
 await page.locator('#si-ai-sandbox-workspace iframe[data-si-sandbox-frame="after"]').waitFor({state:'visible',timeout:15000});
 await page.locator('#si-ai-sandbox-test').click();
 await page.locator('#si-ai-sandbox-checks .si-ai-sandbox-check').first().waitFor({state:'visible',timeout:5000});
 const sandboxSafety=await page.locator('#si-ai-sandbox-workspace iframe[data-si-sandbox-frame="after"]').evaluate(frame=>({
  scripts:frame.contentDocument.querySelectorAll('script').length,
  activeLinks:frame.contentDocument.querySelectorAll('a[href]').length,
  enabledControls:[...frame.contentDocument.querySelectorAll('button,input,select,textarea,[role="button"]')].filter(node=>!node.disabled&&node.getAttribute('aria-disabled')!=='true').length,
  banner:!!frame.contentDocument.querySelector('.si-sandbox-review-banner')
 }));
 if(sandboxSafety.scripts||sandboxSafety.activeLinks||sandboxSafety.enabledControls||!sandboxSafety.banner)throw new Error('The isolated page snapshot did not disable active content and controls. '+JSON.stringify(sandboxSafety));
 await page.locator('#si-ai-sandbox-workspace .si-ai-device-controls button').filter({hasText:'هاتف'}).click();
 const sandboxMobile=await page.locator('#si-ai-sandbox-workspace iframe[data-si-sandbox-frame="after"]').evaluate(frame=>({width:frame.contentWindow.innerWidth,overflow:frame.contentDocument.documentElement.scrollWidth>frame.contentWindow.innerWidth+8}));
 await page.locator('#si-ai-sandbox-workspace .si-ai-device-controls button').filter({hasText:'حاسوب'}).click();
 await page.screenshot({path:path.join(ARTIFACTS,'system-intelligence-page-sandbox-desktop.png'),fullPage:true,animations:'disabled'});
 await page.locator('#si-ai-final-approval-check').check();
 const finalApprovalDownload=page.waitForEvent('download');
 await page.locator('#si-ai-final-approval').click();
 const finalDownload=await finalApprovalDownload,finalPath=path.join(ARTIFACTS,'playwright-dummy-final-page-approval.json');
 await finalDownload.saveAs(finalPath);
 const finalPackage=JSON.parse(await fs.readFile(finalPath,'utf8'));
 if(finalPackage.finalApproval!==true||String(finalPackage.source.path||'').split('/').pop()!=='system-intelligence.html'||finalPackage.production.changed!==false||finalPackage.production.deployed!==false||!finalPackage.tests.safeForReview||finalPackage.layoutApplied!==true)throw new Error('The sandbox final approval package did not preserve production isolation or apply a mapped layout.');
 const firstProposal=page.locator('.si-repair-card').first();
 await firstProposal.waitFor({state:'visible',timeout:5000});
 const planDownloadPromise=page.waitForEvent('download');
 await firstProposal.getByRole('button',{name:'اعتماد ضمن خطة المراجعة'}).click();
 await page.locator('#si-export-repair-plan').click();
 const planDownload=await planDownloadPromise,planPath=path.join(ARTIFACTS,'playwright-dummy-approved-repair-plan.json');
 await planDownload.saveAs(planPath);
 const plan=JSON.parse(await fs.readFile(planPath,'utf8'));
 if(plan.applied!==false||plan.approvedCount<1)throw new Error('Repair-plan approval was not correctly marked as review-only.');
 await page.setViewportSize({width:390,height:844});
 await page.screenshot({path:path.join(ARTIFACTS,'system-intelligence-dashboard-mobile.png'),fullPage:true,animations:'disabled'});
 const mobile=await page.evaluate(()=>({viewport:innerWidth,document:document.documentElement.scrollWidth,overflow:document.documentElement.scrollWidth>innerWidth+4}));
 await fs.writeFile(path.join(ARTIFACTS,'dashboard-dummy-scenario.json'),JSON.stringify({
  status:'passed',scannedPages:report.summary.pages,findings:report.summary.findings,
  aiImageMockCalls:await page.evaluate(()=>window.__mockAiCall||null),
  approvedRepairPlanCount:plan.approvedCount,finalPageApproval:finalPackage.finalApproval,layoutApplied:finalPackage.layoutApplied,sandboxSafety,sandboxMobile,mobile,blockedExternalOrigins:[...new Set(blocked)]
 },null,2));
 await context.close();
 return {status:'passed',scannedPages:report.summary.pages,findings:report.summary.findings,approvedRepairPlanCount:plan.approvedCount,finalPageApproval:finalPackage.finalApproval,sandboxSafety,sandboxMobile,mobile,blockedExternalOrigins:[...new Set(blocked)]};
}

async function runGlobalInspectorScenario(browser,origin){
 async function openFixture(allowed){
  const context=await browser.newContext({viewport:{width:1440,height:1000},acceptDownloads:true});
  const page=await context.newPage(),errors=[];
  page.on('pageerror',error=>errors.push(String(error.message||error).slice(0,240)));
  await page.route('**/*',route=>{
   const url=new URL(route.request().url());
   if(url.origin!==origin)return route.abort('blockedbyclient');
   return route.continue();
  });
  await page.route('**/assets/config.js*',route=>route.fulfill({status:200,contentType:'text/javascript',body:'window.TGC={"رابط خادم الذكاء الاصطناعي":"'+origin+'/mock-worker"};'}));
  await page.route('**/assets/core.js*',route=>route.fulfill({status:200,contentType:'text/javascript',body:'window.TG={C:window.TGC,loggedIn:function(){return true},getIdToken:async function(){return "playwright-visual-inspector-token"},init:function(){var s=document.createElement("script");s.src="assets/system-inspector.js?v=1";s.async=true;s.setAttribute("data-test-inspector-loader","");document.head.appendChild(s)}};'}));
  await page.route('**/mock-worker/api/admin/context',route=>route.fulfill({status:200,contentType:'application/json',body:JSON.stringify({isOwner:allowed,canManageSystemIntelligence:allowed,canManageMemberPermissions:allowed})}));
  await page.goto(origin+'/index.html',{waitUntil:'domcontentloaded',timeout:20000});
  return {context,page,errors};
 }
 const authorized=await openFixture(true);
 try{
  await authorized.page.locator('#tg-si-inspector-open').waitFor({state:'visible',timeout:10000});
  await authorized.page.evaluate(()=>{
   const overflow=document.createElement('div');overflow.id='si-e2e-overflow-fixture';
   overflow.style.cssText='position:relative;width:'+Math.ceil(innerWidth*1.3)+'px;height:4px;';
   document.body.appendChild(overflow);
   const extraMain=document.createElement('main');extraMain.id='si-e2e-extra-main';extraMain.textContent='منطقة رئيسية تجريبية إضافية';document.body.appendChild(extraMain);
   const secondExtraMain=document.createElement('main');secondExtraMain.id='si-e2e-second-extra-main';secondExtraMain.textContent='منطقة رئيسية تجريبية ثانية';document.body.appendChild(secondExtraMain);
   const form=document.createElement('form');form.id='si-e2e-label-fixture';
   const field=document.createElement('input');field.type='text';field.placeholder='حقل تجريبي بلا تسمية';field.value='PRIVATE_FIELD_VALUE_MUST_NOT_BE_EXPORTED';
   form.appendChild(field);document.body.appendChild(form);
  });
  await authorized.page.locator('#tg-si-inspector-open').click();
  await authorized.page.locator('#tg-si-inspector-results').getByText('منطقة المحتوى الرئيسية').waitFor({timeout:10000});
  const desktop=await authorized.page.evaluate(()=>{
   const panel=document.querySelector('#tg-si-inspector-panel'),summary=document.querySelector('#tg-si-inspector-summary');
   return {visible:!panel.hidden,width:panel.querySelector('.tg-si-inspector-dialog').getBoundingClientRect().width,summary:summary.textContent,resultCount:panel.querySelectorAll('#tg-si-inspector-results > li').length};
  });
  if(!desktop.visible||desktop.width<300||desktop.resultCount<1)throw new Error('The global inspector did not produce its desktop report.');
  const mainFinding=authorized.page.locator('#tg-si-inspector-results .tg-si-inspector-result').filter({hasText:'منطقة المحتوى الرئيسية'});
  await mainFinding.getByRole('button',{name:'تحديد الموضع'}).click();
  await authorized.page.waitForFunction(()=>!!document.querySelector('#si-e2e-extra-main')&&document.querySelector('#si-e2e-extra-main').classList.contains('tg-si-inspector-highlight'),{timeout:5000});
  await authorized.page.screenshot({path:path.join(ARTIFACTS,'global-visual-inspector-desktop.png'),fullPage:false,animations:'disabled'});
  const exportPromise=authorized.page.waitForEvent('download');
  await authorized.page.locator('#tg-si-inspector-export').click();
  const exported=await exportPromise,reportPath=path.join(ARTIFACTS,'global-visual-inspector-report.json');
  await exported.saveAs(reportPath);
  const report=JSON.parse(await fs.readFile(reportPath,'utf8'));
  if(!report.summary||!report.findings.some(x=>x.title==='منطقة المحتوى الرئيسية'))throw new Error('Global visual inspector JSON is missing the duplicate-main landmark finding.');
  const mainTarget=report.findings.find(x=>x.title==='منطقة المحتوى الرئيسية').target;
  if(!mainTarget||!/^#si-e2e-extra-main$/.test(mainTarget))throw new Error('Global inspector did not identify the additional main landmark precisely.');
  if(JSON.stringify(report).includes('PRIVATE_FIELD_VALUE_MUST_NOT_BE_EXPORTED'))throw new Error('Global inspector report unexpectedly included a form field value.');
  await authorized.page.setViewportSize({width:390,height:844});
  await authorized.page.locator('#tg-si-inspector-run').click();
  const mobile=await authorized.page.evaluate(()=>{
   const panel=document.querySelector('#tg-si-inspector-panel'),rect=panel.querySelector('.tg-si-inspector-dialog').getBoundingClientRect();
   return {viewport:innerWidth,width:rect.width,height:rect.height,overflow:rect.width>innerWidth+2||rect.height>innerHeight+2};
  });
  if(mobile.overflow)throw new Error('Global visual inspector panel overflows the mobile viewport.');
  await authorized.page.screenshot({path:path.join(ARTIFACTS,'global-visual-inspector-mobile.png'),fullPage:false,animations:'disabled'});
  if(authorized.errors.length)throw new Error('Global inspector browser errors: '+authorized.errors.join(' | '));
  await authorized.page.close();
  const denied=await openFixture(false);
  try{
   await wait(600);
   if(await denied.page.locator('#tg-si-inspector-open').count())throw new Error('Global visual inspector was exposed to an account without system-intelligence permission.');
   if(denied.errors.length)throw new Error('Permission-gated inspector browser errors: '+denied.errors.join(' | '));
  }finally{await denied.context.close()}
  return {status:'passed',desktop,mobile,permissionGate:'passed',reportFindings:report.findings.length};
 }finally{await authorized.context.close()}
}

function htmlReport(payload){
 const rows=payload.current.results.map(item=>{
  const metric=item.metrics||{};
  return '<tr><td>'+item.file+'</td><td>'+item.view+'</td><td>'+(item.status||'-')+'</td><td>'+(metric.horizontalOverflow?'نعم':'لا')+'</td><td>'+(item.pageErrors||[]).length+'</td><td>'+(item.localResourceFailures||[]).length+'</td><td>'+(item.cancelledLocalResources||[]).length+'</td><td>'+(item.error||'')+'</td></tr>';
 }).join('');
 const comparisons=(payload.comparisons||[]).map(x=>'<tr><td>'+x.file+'</td><td>'+x.view+'</td><td>'+x.changedPixelPercent+'%</td><td>'+(x.dimensionChanged?'تغير المقاس':'مقاس ثابت')+'</td></tr>').join('');
 return '<!doctype html><html lang="ar" dir="rtl"><meta charset="utf-8"><title>تقرير مختبر Playwright</title><style>body{font:15px Arial,sans-serif;max-width:1200px;margin:32px auto;padding:0 16px;color:#17283b}h1,h2{margin-top:28px}table{border-collapse:collapse;width:100%;margin:16px 0}td,th{border:1px solid #d6dde5;padding:8px;text-align:right}th{background:#edf4f7}.status{padding:10px;border-radius:10px;background:#e9f7ef}</style><h1>مختبر الجودة واختبار الواجهات</h1><p class="status">حالة السيناريو التفاعلي: '+payload.scenarios.status+'</p><p>الصفحات: '+payload.current.pages+' · لقطات الشاشة: '+payload.current.results.length+' · المقارنات: '+(payload.comparisons||[]).length+'</p><h2>فحص الصفحات والأجهزة</h2><table><thead><tr><th>الصفحة</th><th>الجهاز</th><th>HTTP</th><th>تمدد أفقي</th><th>أخطاء JavaScript</th><th>ملفات محلية فاشلة</th><th>طلبات ألغيت مع الانتقال</th><th>ملاحظات</th></tr></thead><tbody>'+rows+'</tbody></table><h2>مقارنة النسخة السابقة</h2><table><thead><tr><th>الصفحة</th><th>الجهاز</th><th>نسبة اختلاف البكسلات</th><th>المقاس</th></tr></thead><tbody>'+(comparisons||'<tr><td colspan="4">لا توجد نسخة سابقة للمقارنة.</td></tr>')+'</tbody></table><p>هذا التقرير ناتج عن بيانات تجريبية في متصفح محلي. تم حظر الاتصالات الخارجية أثناء فحص صفحات الواجهة.</p></html>';
}
async function main(){
 await mkdir(ARTIFACTS);
 const browser=await chromium.launch({headless:true});
 let current,baseline=null,comparisons=[];
 try{
  if(BASELINE_DIR){try{baseline=await captureProject(browser,BASELINE_DIR,4174,'baseline')}catch(error){console.warn('Baseline capture skipped:',error.message)}}
  current=await captureProject(browser,ROOT,4173,'current');
  if(baseline)comparisons=await compareScreenshots(current,baseline);
  const scenariosHost=await startStaticServer(ROOT,4173);let scenarios,inspector,formsCenter;
  try{scenarios=await runDashboardScenarios(browser,scenariosHost.origin);formsCenter=await runFormsCenterScenario(browser,scenariosHost.origin);inspector=await runGlobalInspectorScenario(browser,scenariosHost.origin)}finally{await new Promise(resolve=>scenariosHost.server.close(resolve))}
  const navigationFailures=current.results.filter(x=>x.status!==200);
  const headingExceptions=new Set(['academy.html','login.html','admin-recovery.html','owner-password-recovery.html','ai-chat.html','ai-studio.html','ai-tool.html']);
  const missingHeadings=current.results.filter(x=>x.view==='desktop'&&!headingExceptions.has(x.file)&&!(x.metrics&&x.metrics.authenticationGate)&&!(x.metrics&&x.metrics.h1Count>0)&&!(x.metrics&&x.metrics.runtimeHeadingExpected)).map(x=>x.file);
  const newlyOverflowing=current.results.filter(now=>{
   if(!now.metrics||!now.metrics.horizontalOverflow)return false;
   const before=baseline&&baseline.results.find(x=>x.file===now.file&&x.view===now.view);
   return !before||!before.metrics||!before.metrics.horizontalOverflow;
  });
  const payload={
   schemaVersion:1,generatedAt:new Date().toISOString(),
   environment:{browser:'Chromium via Playwright',target:'local repository snapshot',externalNetwork:'blocked',worktreeBaseline:!!baseline},
   current,baseline:baseline?{pages:baseline.pages,resultsCount:baseline.results.length}:null,
   comparisons,scenarios,formsCenter,inspector,
   summary:{pages:current.pages,viewports:VIEWS.map(x=>x.id),screenshots:current.results.length,comparisonCount:comparisons.length,
    navigationFailures:navigationFailures.length,newHorizontalOverflow:newlyOverflowing.length,missingHeadings:missingHeadings.length,
    runtimeErrors:current.results.reduce((sum,item)=>sum+(item.pageErrors||[]).length,0),
    localResourceFailures:current.results.reduce((sum,item)=>sum+(item.localResourceFailures||[]).length,0),
    localRequestCancellations:current.results.reduce((sum,item)=>sum+(item.cancelledLocalResources||[]).length,0)}
  };
  await fs.writeFile(path.join(ARTIFACTS,'system-intelligence-e2e.json'),JSON.stringify(payload,null,2));
  await fs.writeFile(path.join(ARTIFACTS,'index.html'),htmlReport(payload));
  console.log(JSON.stringify({summary:payload.summary,scenarios,formsCenter,inspector},null,2));
  if(navigationFailures.length)throw new Error('One or more HTML pages failed to load from the local repository snapshot.');
  if(missingHeadings.length)throw new Error('Pages missing an H1 after runtime-aware checking: '+missingHeadings.join(', '));
  const runtimeFailures=current.results.filter(item=>(item.pageErrors||[]).length);
  if(runtimeFailures.length)throw new Error('Uncaught browser JavaScript errors: '+JSON.stringify(runtimeFailures.map(item=>({file:item.file,view:item.view,errors:item.pageErrors})).slice(0,12)));
  const resourceFailures=current.results.filter(item=>(item.localResourceFailures||[]).length);
  if(resourceFailures.length)throw new Error('Local HTML/JS/CSS/image resources failed to load: '+JSON.stringify(resourceFailures.map(item=>({file:item.file,view:item.view,failures:item.localResourceFailures})).slice(0,12)));
  if(scenarios.status!=='passed')throw new Error('The dummy-data Playwright scenario did not pass.');
  if(formsCenter.status!=='passed')throw new Error('The Forms Center authenticated scenario did not pass.');
  if(inspector.status!=='passed')throw new Error('The global visual inspector scenario did not pass.');
 }finally{await browser.close()}
}
main().catch(error=>{console.error(error);process.exitCode=1});
