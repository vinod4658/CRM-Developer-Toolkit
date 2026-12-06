importScripts("coverage-context.js");
// CRM Advanced Metadata Searcher background service worker.
// Uses the browser's existing Salesforce session cookie; no OAuth flow,
// client secret, token persistence, or token logging.
const versions = new Map();
const approved = /^(?:[a-z0-9-]+\.)+(?:my\.salesforce(?:-setup)?\.com|lightning\.(?:force|salesforce)\.com)$/i;
function senderOrigin(sender) {
  if (sender.id !== chrome.runtime.id || !sender.tab?.url || !sender.url) throw new Error("Invalid sender");
  const origin = apiOriginFromTab(sender.tab.url);
  if (apiOriginFromTab(sender.url) !== origin) throw new Error("Cross-org frame");
  return origin;
}
async function versionFor(origin,sid,state) {
  assertSession(state);
  const key = state.scope;
  if (versions.size >= 128 && !versions.has(key)) versions.clear();
  if (!versions.has(key)) {
    const task = (async()=>{
      const r=await fetch(origin+'/services/data/',{headers:{Authorization:`Bearer ${sid}`},redirect:'error',cache:'no-store',credentials:'omit',signal:sessionSignal(state)});
      await checkResponse(r,state);
      if(!r.ok) throw new Error('API discovery failed');
      const data=await boundedJson(r);
      assertSession(state);
      if(!Array.isArray(data)||data.length>1000) throw new Error('Invalid API discovery');
      const v=[...new Set(data.filter(x=>x && typeof x === "object" && /^\d{2,3}\.0$/.test(x.version)&&x.url==='/services/data/v'+x.version).map(x=>Number(x.version)))].sort((a,b)=>b-a);
      if(v.length<2) throw new Error('Insufficient API versions');
      return 'v'+v[1]+'.0';
    })(); versions.set(key,task); task.catch(()=>versions.delete(key));
  } const selected=await versions.get(key); assertSession(state); return selected;
}
async function fingerprint(s) {return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(s))),x=>x.toString(16).padStart(2,'0')).join('');}
const pages = new Map();
const describeNames = new Map();
function purgeScope(scope){versions.delete(scope);validations.delete(scope);describeNames.delete(scope);for(const [k,v] of pages)if(v.scope===scope)pages.delete(k);}
const operations = new Map();
const opKey = (s,o)=>o+":"+s.tab.id+":"+s.frameId+":"+(s.documentId||"");
const logId = x=>typeof x==="string"&&/^07L[a-zA-Z0-9]{12}(?:[a-zA-Z0-9]{3})?$/.test(x);
async function beginDelete(m,s) {
 if(!debugContext(s)||!s.documentId||!Array.isArray(m.ids)||!m.ids.length||m.ids.length>100000||new Set(m.ids).size!==m.ids.length||!m.ids.every(logId))throw new Error("Invalid deletion selection");
 const {sid,state}=await sessionContext(s), key=opKey(s,state.owner.origin);
 for(const [k,v] of operations){if(v.expires<Date.now()&&!v.count)operations.delete(k);else if(v.owner===state.owner.key)throw new Error("Deletion already in progress");}
 const op={owner:state.owner.key,session:state.scope,ids:new Set(),active:new Set(),done:new Set(),count:0,expires:Date.now()+600000}; operations.set(key,op);
 try {
 const base=state.owner.origin+'/services/data/'+await versionFor(state.owner.origin,sid,state)+'/tooling/query/';
 let url=base+'?q='+encodeURIComponent('SELECT Id, LogLength FROM ApexLog'); const live=new Set(),seen=new Set();
 while(url){if(seen.has(url)||seen.size>=1000)throw new Error('Invalid log pagination');seen.add(url);
 const r=await fetch(url,{headers:{Authorization:`Bearer ${sid}`,Accept:'application/json'},redirect:'error',credentials:'omit',cache:'no-store',signal:sessionSignal(state)});await checkResponse(r,state);if(!r.ok)throw new Error('Log authorization query failed');const data=await boundedJson(r);assertSession(state);
 if(!Array.isArray(data.records)||typeof data.done!=='boolean')throw new Error('Invalid log response');for(const row of data.records){if(!logId(row.Id))throw new Error('Invalid log ID');live.add(row.Id);if(live.size>100000)throw new Error('Too many logs');}
 if(data.done)url=null;else {const next=data.nextRecordsUrl;if(typeof next!=='string'||!next.startsWith(new URL(base).pathname)||!/^\/services\/data\/v\d+\.0\/tooling\/query\/[a-zA-Z0-9_-]+$/.test(next))throw new Error('Invalid log pagination');url=state.owner.origin+next;}}
 if(!m.ids.every(id=>live.has(id)))throw new Error('Log selection changed; confirm again');assertSession(state);if(operations.get(key)!==op)throw new Error('Deletion authorization expired');op.ids=new Set(m.ids);
 }catch(e){if(operations.get(key)===op)operations.delete(key);throw e;}
}
async function boundedText(r,limit=64*1024*1024){const reader=r.body?.getReader();if(!reader)return '';let size=0;const decoder=new TextDecoder();let text='';try{while(true){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>limit)throw new Error('API response too large');text+=decoder.decode(value,{stream:true});}return text+decoder.decode();}finally{await reader.cancel().catch(()=>{});reader.releaseLock();}}
async function boundedJson(r){return JSON.parse(await boundedText(r));}
const queryTemplates = new Set(["SELECT Id, Name, MasterLabel, Value, NamespacePrefix FROM ExternalString ORDER BY Name", "SELECT Id, Name, DeveloperName, Subject, Body, HtmlValue, TemplateType FROM EmailTemplate ORDER BY Name", "SELECT Id, DeveloperName, NamespacePrefix, TableEnumOrId FROM CustomField ORDER BY DeveloperName", "SELECT Id, DeveloperName, MasterLabel FROM CustomTab ORDER BY DeveloperName", "SELECT Id, DeveloperName, LatestVersionId, LatestVersion.MasterLabel, LatestVersion.VersionNumber, LatestVersion.Status FROM FlowDefinition ORDER BY DeveloperName", "SELECT Id, ValidationName, EntityDefinitionId, EntityDefinition.QualifiedApiName, Active, Description, ErrorMessage FROM ValidationRule ORDER BY ValidationName", "SELECT Id, Name, DeveloperName, SobjectType, IsActive FROM RecordType ORDER BY Name", "SELECT DurableId, QualifiedApiName, Label, IsCustomSetting FROM EntityDefinition WHERE QualifiedApiName LIKE '%__c' ORDER BY QualifiedApiName", "SELECT DurableId, QualifiedApiName, Label, IsCustomSetting, KeyPrefix FROM EntityDefinition WHERE QualifiedApiName LIKE '%__c' ORDER BY QualifiedApiName", "SELECT Id, Name, DeveloperName FROM Group WHERE Type = 'Queue' ORDER BY Name", "SELECT Id, Name, DeveloperName FROM Group WHERE Type = 'Regular' ORDER BY Name", "SELECT Id, Name FROM Profile ORDER BY Name", "SELECT Id, Name, Label, NamespacePrefix FROM PermissionSet WHERE IsOwnedByProfile = false ORDER BY Name", "SELECT Id, DeveloperName, MasterLabel FROM PermissionSetGroup ORDER BY DeveloperName", "SELECT Id, Name, ApiVersion, Status FROM ApexClass ORDER BY Name", "SELECT Id, Body FROM ApexClass ORDER BY Name", "SELECT Id, DeveloperName, MasterLabel FROM FlexiPage ORDER BY DeveloperName", "SELECT Id, Name, TableEnumOrId FROM Layout ORDER BY Name", "SELECT Id, Name, MasterLabel, Markup FROM ApexPage ORDER BY Name", "SELECT Id, LogLength FROM ApexLog", "SELECT Id, Name, Body, Status, TableEnumOrId FROM ApexTrigger ORDER BY Name", "SELECT Id, Name, Body, ApiVersion, Status FROM ApexClass ORDER BY Name", "SELECT Id, Name, LastModifiedDate FROM ApexClass ORDER BY Name", "SELECT Id, Name, LastModifiedDate FROM ApexTrigger ORDER BY Name", "SELECT Id, Name, LastModifiedDate FROM ApexPage ORDER BY Name", "SELECT Id, Name, DeveloperName, LastModifiedDate FROM EmailTemplate ORDER BY Name", "SELECT DurableId, QualifiedApiName, Label FROM EntityDefinition WHERE QualifiedApiName LIKE '%__mdt' ORDER BY QualifiedApiName", "SELECT DurableId, QualifiedApiName, Label, KeyPrefix FROM EntityDefinition WHERE QualifiedApiName LIKE '%__mdt' ORDER BY QualifiedApiName"]);
function allowedQuery(q) {if(typeof q!=="string"||q.length>32000)return false;return queryTemplates.has(q) || /^SELECT DurableId, QualifiedApiName FROM EntityDefinition WHERE (?:DurableId|QualifiedApiName) IN \('[a-zA-Z0-9_]+'(?:,'[a-zA-Z0-9_]+')*\) LIMIT 200$/.test(q);}
function debugContext(sender) {senderOrigin(sender); const frame = new URL(sender.url), top = new URL(sender.tab.url); return /^\/(?:setup\/ui\/(?:listDebugLogs\.apexp|listApexTraces\.apexp|debugLogs\.jsp)|lightning\/setup\/(?:ApexDebugLogs|DebugLogs)\/(?:home|page)|07L)\/?$/i.test(frame.pathname) && /^\/(?:setup\/ui\/(?:listDebugLogs\.apexp|listApexTraces\.apexp|debugLogs\.jsp)|lightning\/setup\/(?:ApexDebugLogs|DebugLogs)\/(?:home|page)|07L)\/?$/i.test(top.pathname);}


function apiOriginFromTab(tabUrl) {
  const tab = new URL(tabUrl);
  if (tab.protocol !== "https:" || tab.port || tab.username || tab.password || !approved.test(tab.hostname)) throw new Error("Salesforce must be open over HTTPS.");
  let host = tab.hostname;
  if (host.endsWith(".my.salesforce-setup.com")) {
    host = host.replace(/\.my\.salesforce-setup\.com$/i, ".my.salesforce.com");
  } else if (host.endsWith(".lightning.force.com")) {
    host = host.replace(/\.lightning\.force\.com$/i, ".my.salesforce.com");
  } else if (host.endsWith(".lightning.salesforce.com")) {
    host = host.replace(/\.lightning\.salesforce\.com$/i, ".my.salesforce.com");
  }
  if (!/(^|\.)salesforce\.com$/i.test(host) && !/(^|\.)force\.com$/i.test(host)) {
    throw new Error("This tab is not on a supported Salesforce domain.");
  }
  return `https://${host}`;
}

async function getSessionId(apiOrigin, sender) {
  const stores = await chrome.cookies.getAllCookieStores();
  const store = stores.find(s=>s.tabIds.includes(sender.tab.id));
  if (!store) throw new Error("Cookie store unavailable");
  const sid = await chrome.cookies.get({url:apiOrigin,name:"sid",storeId:store.id});
  return sid?.secure && sid.storeId===store.id && (sid.session || sid.expirationDate>Date.now()/1000) && new URL(apiOrigin).hostname===sid.domain.replace(/^\./, "") ? sid.value : "";
}

const sessionStates = new Map();
const ownerCleanup = new Map();
function queueOwnerCleanup(owner, work) {
  const task = (ownerCleanup.get(owner.key) || Promise.resolve()).catch(()=>{}).then(work);
  ownerCleanup.set(owner.key, task);
  const release=()=>{if(ownerCleanup.get(owner.key)===task)ownerCleanup.delete(owner.key);};
  task.then(release,release);
  return task;
}
async function sessionContext(sender) {
  const owner=await cacheOwner(sender);
  while(ownerCleanup.has(owner.key)) await ownerCleanup.get(owner.key);
  const sid=await getSessionId(owner.origin,sender);
  const scope=sid?await fingerprint(owner.origin+"|"+owner.storeId+"|"+sid):null;
  if(ownerCleanup.has(owner.key))return sessionContext(sender);
  let state=sessionStates.get(owner.key);
  if(state && state.scope!==scope){state.controller.abort(); purgeScope(state.scope); sessionStates.delete(owner.key); state=null;}
  if(!state){state={owner,scope,controller:new AbortController()};sessionStates.set(owner.key,state);}
  if(!sid){await invalidateSession(state);throw new Error("No Salesforce session");}
  assertSession(state);return {state,sid,scope};
}
function assertSession(state){if(state.controller.signal.aborted||sessionStates.get(state.owner.key)!==state)throw new Error("Salesforce session expired");}
function sessionSignal(state){assertSession(state);return AbortSignal.any([state.controller.signal,AbortSignal.timeout(25000)]);}
async function notifySession(owner,scope){const stores=await chrome.cookies.getAllCookieStores();for(const id of stores.find(x=>x.id===owner.storeId)?.tabIds||[]){try{const tab=await chrome.tabs.get(id);if(apiOriginFromTab(tab.url)===owner.origin)await chrome.tabs.sendMessage(id,{type:"SFSH_CACHE_INVALIDATED",scope});}catch(_){}}}
async function invalidateSession(state){if(sessionStates.get(state.owner.key)!==state)return;state.controller.abort();sessionStates.delete(state.owner.key);purgeScope(state.scope);for(const [key,op] of operations)if(op.owner===state.owner.key)operations.delete(key);await queueOwnerCleanup(state.owner,async()=>{await reconcileOwner(state.owner,null);await notifySession(state.owner,null);});}
async function checkResponse(response,state){if(response.status===401){await invalidateSession(state);throw new Error("Salesforce session expired");}assertSession(state);}
async function retryRead(url,options){try{return await fetch(url,options);}catch(e){if(!(e instanceof TypeError)||options.method!=="GET")throw e;await new Promise(r=>setTimeout(r,400));return fetch(url,{...options,signal:options.signal});}}
async function handleApiRequest(message, sender) {
  if (!sender.tab?.url) throw new Error("Could not identify the Salesforce tab. Reload Salesforce and try again.");
  const apiOrigin = senderOrigin(sender);
  let path=message.path;
  if(typeof path!=="string"||path.length>64000||!path.startsWith("/services/data/")||/[\\#\r\n]/.test(path))throw new Error("Invalid API path");
  const {sid,state}=await sessionContext(sender);
  const version=await versionFor(apiOrigin,sid,state);
  const u=new URL(path,apiOrigin); if(u.origin!==apiOrigin||u.hash||u.username||u.password) throw new Error('Invalid API destination');
  path=u.pathname+u.search;
  path=path.replace(/^\/services\/data\/current(?=\/)/,'/services/data/'+version);
  const base='/services/data/'+version+'/'; if(!path.startsWith(base)) throw new Error('Invalid API version');
  const endpoint=path.slice(base.length); const parsed=new URL(path,apiOrigin);
  if(!sender.documentId)throw new Error("Invalid document");
  const pageKey=state.scope+":"+sender.tab.id+":"+sender.frameId+":"+sender.documentId+":";
  for(const [k,v] of pages)if(v.expires<Date.now())pages.delete(k);
  let logQuery=false;
  if (/^(?:tooling\/)?query\/?\?/.test(endpoint)) {
    const q=parsed.searchParams.get('q'); logQuery=typeof q==='string'&&q.includes('FROM ApexLog'); if([...parsed.searchParams].length!==1||!allowedQuery(q)||(q.includes('FROM ApexLog')&&!debugContext(sender))||(!q.includes('FROM ApexLog')&&sender.frameId!==0)) throw new Error('Query blocked');
  } else if (/^(?:tooling\/)?query\/[a-zA-Z0-9_-]+$/.test(endpoint)) {const grant=pages.get(pageKey+path);if(!grant||grant.expires<Date.now()||(grant.logQuery&&!debugContext(sender))||(!grant.logQuery&&sender.frameId!==0))throw new Error('Unknown pagination');logQuery=grant.logQuery;}
  else if(!/^(?:tabs|sobjects\/?|sobjects\/[a-zA-Z][a-zA-Z0-9_]*\/describe)$/.test(endpoint)) throw new Error('Endpoint blocked');
  if(sender.frameId!==0&&!logQuery)throw new Error('Invalid frame');
  const describe=endpoint.match(/^sobjects\/([a-zA-Z][a-zA-Z0-9_]*)\/describe$/);
  if(describe&&!describeNames.get(state.scope)?.has(describe[1]))throw new Error('Describe object blocked');
  const response = await retryRead(apiOrigin + path, {
    method: "GET",
    headers: {
      "Accept": "application/json",
      "Authorization": `Bearer ${sid}`,
      ...(message.batchSize === 2000 && /^\/services\/data\/v[0-9]+\.0\/(?:tooling\/)?query(?:\/|\?)/.test(path) ? {"Sforce-Query-Options": "batchSize=2000"} : {})
    },
    cache: "no-store",
    redirect: "error", credentials:"omit",
    signal: sessionSignal(state)
  });
  await checkResponse(response,state);
  const text = await boundedText(response);
  assertSession(state);
  let data;
  try { data = text ? JSON.parse(text) : null; }
  catch (_) { data = text; }

  if (!response.ok) {
    const first = Array.isArray(data) ? data[0] : data;
    const code = first?.errorCode || "";
    if (response.status === 401 || code === "INVALID_SESSION_ID") {
      await invalidateSession(state);
      throw new Error("Salesforce session expired or not API-enabled");
    }
    if (response.status === 403) {
      throw new Error("Salesforce API access denied (HTTP 403)");
    }
    throw new Error(`Salesforce API returned HTTP ${response.status}`);
  }
  if(data?.nextRecordsUrl && typeof data.nextRecordsUrl==='string' && data.nextRecordsUrl.startsWith(base) && /^\/services\/data\/v\d+\.0\/(?:tooling\/)?query\/[a-zA-Z0-9_-]+$/.test(data.nextRecordsUrl)) {if(pages.size>10000) pages.clear(); pages.set(pageKey+data.nextRecordsUrl,{scope:state.scope,expires:Date.now()+600000,logQuery});}
  if(/^sobjects\/?$/.test(endpoint)&&Array.isArray(data?.sobjects)){
    if(data.sobjects.length>100000)throw new Error('Too many objects');
    describeNames.set(state.scope,new Set(data.sobjects.map(x=>x?.name).filter(x=>typeof x==='string'&&/^[a-zA-Z][a-zA-Z0-9_]*$/.test(x))));
  }
  return { data, apiHost: new URL(apiOrigin).hostname };
}

// Only ApexLog IDs are accepted; construct every destructive endpoint internally.
async function deleteLogBatch(message, sender) {
  const ids = message.ids;
  
  if (!debugContext(sender)) throw new Error("Invalid debug log context");
  if (!Array.isArray(ids) || !ids.length || ids.length > 200 ||
      new Set(ids).size !== ids.length || !ids.every(id => typeof id === "string" && /^07L[a-zA-Z0-9]{12}(?:[a-zA-Z0-9]{3})?$/.test(id))) {
    throw new Error("Invalid ApexLog batch.");
  }
  const origin = senderOrigin(sender);
  const {sid,state} = await sessionContext(sender);
  if (!sid) throw new Error("No Salesforce session.");
  const op=operations.get(opKey(sender,origin));
  if(!op||op.ending||op.expires<Date.now()||op.session!==state.scope||op.count>=10||ids.some(id=>!op.ids.has(id)||op.active.has(id)||op.done.has(id))) throw new Error("Deletion authorization invalid");
  op.count++; ids.forEach(id=>op.active.add(id));
  try {
  const base = `/services/data/${await versionFor(origin,sid,state)}/composite`;
  const url = batch => base + "/sobjects?ids=" + batch.join(",") + "&allOrNone=false";
  const response = await fetch(origin + url(ids), {
    method: "DELETE", headers:{Authorization:`Bearer ${sid}`,Accept:"application/json"},
    redirect:"error",cache:"no-store",credentials:"omit",signal:sessionSignal(state)
  });
  await checkResponse(response,state);
  if (!response.ok) throw new Error(`Bulk deletion HTTP ${response.status}`);
  const data = await boundedJson(response);
  assertSession(state);
  const succeeded = new Set();
  const collect = (body, batch) => {
    if (!Array.isArray(body)) return;
    for (const r of body) if (r?.success === true && batch.includes(r.id)) succeeded.add(r.id);
  };
  collect(data, ids);
  ids.forEach(id=>op.done.add(id)); return {succeeded:[...succeeded]};
  } finally {ids.forEach(id=>op.done.add(id));op.count--; ids.forEach(id=>op.active.delete(id));if(op.ending&&!op.count&&operations.get(opKey(sender,origin))===op)operations.delete(opKey(sender,origin));}
}

// Fixed, read-only Setup endpoint; never accept a caller-supplied URL.
async function fetchTabSetup(sender) {
  const origin = senderOrigin(sender);
  const {state}=await sessionContext(sender);
  const url = origin + "/setup/ui/customtabs.jsp?setupid=CustomTabs&retURL=%2Fui%2Fsetup%2FSetup%3Fsetupid%3DDevTools";
  const response = await fetch(url, {credentials:"include", cache:"no-store", redirect:"error", signal:sessionSignal(state), headers:{Accept:"text/html"}});
  await checkResponse(response,state);
  if (!response.ok || apiOriginFromTab(response.url) !== origin || !new URL(response.url).pathname.endsWith("/customtabs.jsp")) throw new Error("Salesforce did not return the Custom Tabs Setup listing.");
  const html=await boundedText(response); assertSession(state); if(html.length>10000000)throw new Error("Setup response too large"); return {html, url:response.url, origin};
}

// Cache is extension-origin IndexedDB, shared across Salesforce UI domains.
const CACHE_TYPES = new Set("customFields customTabs flows recordTypes validationRules apex triggers labels customMetadataRecords customMetadata customObjects customSettings customSettingsRecords templates flexiPages pageLayouts permissionSetGroups permissionSets profiles publicGroups queues visualforce".split(" "));
async function cacheOwner(sender) {
  const origin=senderOrigin(sender), stores=await chrome.cookies.getAllCookieStores();
  const store=stores.find(x=>x.tabIds.includes(sender.tab.id));
  if(!store) throw new Error("Cookie store unavailable");
  return {origin,storeId:store.id,key:"owner:"+store.id+":"+origin};
}
async function reconcileOwner(owner,scope,state) {
  const db=await openCache();
  try { await new Promise((resolve,reject)=>{
    if(state)assertSession(state);
    const tx=db.transaction("entries","readwrite"), store=tx.objectStore("entries"), req=store.get(owner.key);
    const abort=()=>{try{tx.abort();}catch(_){}};
    if(state)state.controller.signal.addEventListener("abort",abort,{once:true});
    const release=()=>state?.controller.signal.removeEventListener("abort",abort);
    tx.oncomplete=()=>{release();resolve();}; tx.onabort=tx.onerror=()=>{release();reject(tx.error||new Error("Cache cleanup failed"));};
    req.onsuccess=()=>{const old=req.result; if(old&&old!==scope){const cursor=store.openCursor();cursor.onsuccess=()=>{const c=cursor.result;if(c){if(String(c.key).startsWith(old+":"))c.delete();c.continue();}};}
      if(scope)store.put(scope,owner.key);else store.delete(owner.key);
    };
  }); } finally {db.close();}
}
const validations=new Map();
async function cacheScopeFor(sender,validate=false) {
  const {state,sid,scope}=await sessionContext(sender), owner=state.owner;
  await reconcileOwner(owner,scope,state);assertSession(state);
  if(validate){
    let existing=validations.get(scope);
    if(!existing||Date.now()-existing.time>30000){
      const task=(async()=>{const version=await versionFor(owner.origin,sid,state);const r=await fetch(owner.origin+"/services/data/"+version+"/sobjects/",{headers:{Authorization:`Bearer ${sid}`,Accept:"application/json"},redirect:"error",credentials:"omit",cache:"no-store",signal:sessionSignal(state)});await checkResponse(r,state);if(!r.ok)throw new Error("Unable to validate Salesforce session");})();
      existing={time:Date.now(),task};validations.set(scope,existing);task.catch(()=>{if(validations.get(scope)===existing)validations.delete(scope);});
    }
    await existing.task;
  }
  assertSession(state);return scope;
}

// Cookie removal/rotation invalidates only the corresponding org and cookie store.
chrome.cookies.onChanged.addListener(change=>{
  const c=change.cookie;if(c.name!=="sid")return;
  let origin;try{origin=apiOriginFromTab("https://"+c.domain.replace(/^\./,""));}catch(_){return;}
  const owner={origin,storeId:c.storeId,key:"owner:"+c.storeId+":"+origin};
  const state=sessionStates.get(owner.key);if(state){state.controller.abort();purgeScope(state.scope);sessionStates.delete(owner.key);}for(const [key,op] of operations)if(op.owner===owner.key)operations.delete(key);
  queueOwnerCleanup(owner,async()=>{const current=await chrome.cookies.get({url:origin,name:"sid",storeId:c.storeId});const scope=current?.value?await fingerprint(origin+"|"+c.storeId+"|"+current.value):null;await reconcileOwner(owner,scope);await notifySession(owner,scope);}).catch(()=>{});
});
function openCache() {
  return new Promise((resolve,reject) => {
    const req = indexedDB.open("sfshMetadata237", 4);
    req.onupgradeneeded = event => { if(event.oldVersion===0) req.result.createObjectStore("entries"); else if(event.oldVersion<3) req.transaction.objectStore("entries").clear(); else { const cursor=req.transaction.objectStore("entries").openCursor(); cursor.onsuccess=()=>{const c=cursor.result;if(c){if(/^[a-f0-9]{64}:/.test(String(c.key))&&SENSITIVE_TYPES.has(String(c.key).split(":")[1]))c.delete();c.continue();}}; } };
    req.onsuccess = () => { req.result.onversionchange=()=>req.result.close(); resolve(req.result); };
    req.onerror = () => reject(req.error);
  });
}
let cleanupTask;
function cleanupLegacy() {
  return cleanupTask ||= (async () => {
    const keys = chrome.storage.local.getKeys ? await chrome.storage.local.getKeys() : Object.keys(await chrome.storage.local.get(null));
    const obsolete = keys.filter(k => /^sfshCacheV8(?::(?:235|236))?:[a-f0-9]{64}:[A-Za-z]+$/.test(k) && CACHE_TYPES.has(k.split(":").pop()));
    if (obsolete.length) await chrome.storage.local.remove(obsolete);
  })().catch(e => { cleanupTask = null; console.warn("[SFSH] Legacy cache cleanup failed"); });
}
const SENSITIVE_TYPES=new Set(["apex","triggers","labels","templates","visualforce","validationRules","customSettingsRecords","customMetadataRecords"]);
const CACHE_FIELDS=new Set(["type","typeLabel","name","apiName","description","body","status","id","url","extra","detail","objectKey"]);
function validCacheEntry(entry,category){return !!entry&&Number.isFinite(entry.time)&&Array.isArray(entry.records)&&entry.records.length<=100000&&entry.records.every(r=>r&&typeof r==='object'&&!Array.isArray(r)&&r.type===category&&Object.entries(r).every(([k,v])=>CACHE_FIELDS.has(k)&&typeof v==='string'&&v.length<=2000000&&(k!=='body'||v==='')))&&JSON.stringify(entry.records).length<=32*1024*1024;}
async function cacheRequest(message,sender) {
  const scope = await cacheScopeFor(sender, true);
  const {state}=await sessionContext(sender);
  if(state.scope!==scope)throw new Error("Salesforce session expired");
  if (message.scope !== scope) throw new Error("Salesforce session changed; reload the page.");
  await cleanupLegacy();
  const db = await openCache();
  try {
    return await new Promise((resolve,reject) => {
      assertSession(state);
      const clearing = message.type === "SFSH_CACHE_CLEAR";
      const writing = clearing || message.type === "SFSH_CACHE_PUT";
      const tx = db.transaction("entries", writing ? "readwrite" : "readonly");
      const store = tx.objectStore("entries");
      const entries = {};
      const abort=()=>{try{tx.abort();}catch(_){}};state.controller.signal.addEventListener("abort",abort,{once:true});
      tx.oncomplete = () => {state.controller.signal.removeEventListener("abort",abort);if(state.controller.signal.aborted)reject(new Error("Salesforce session expired"));else resolve({entries});};
      tx.onabort = tx.onerror = () => {state.controller.signal.removeEventListener("abort",abort);reject(tx.error || new Error("Cache transaction failed"));};
      if (clearing) { const cursor=store.openCursor(); cursor.onsuccess=()=>{const c=cursor.result;if(c){if(String(c.key).startsWith(scope+":")) c.delete();c.continue();}}; } else if (writing) {
        if (!CACHE_TYPES.has(message.category) || !Array.isArray(message.entry?.records) || message.entry.records.length>100000 || !Number.isFinite(message.entry.time) || message.entry.records.some(r=>!r||typeof r!=="object"||r.type!==message.category||Object.values(r).some(v=>typeof v!=="string"||v.length>2000000))) { tx.abort(); return; }
        const fields=["type","typeLabel","name","apiName","description","body","status","id","url","extra","detail","objectKey"];
        if(SENSITIVE_TYPES.has(message.category)){tx.abort();return;}
        const records=message.entry.records.map(r=>Object.fromEntries(fields.map(k=>[k,k==="body"?"":String(r[k]||"")])));
        if(JSON.stringify(records).length>32*1024*1024){tx.abort();return;}
        store.put({records,time:message.entry.time}, scope + ":" + (message.category === "customTabs" ? "customTabs:238" : message.category));
      } else {
        for (const category of CACHE_TYPES) {
          if(SENSITIVE_TYPES.has(category))continue;
          const req = store.get(scope + ":" + (category === "customTabs" ? "customTabs:238" : category));
          req.onsuccess = () => { const entry=req.result;if(!SENSITIVE_TYPES.has(category)&&validCacheEntry(entry,category))entries[category]=entry; };
        }
      }
    });
  } finally { db.close(); }
}

const coverageProbes = new Map();
function validateCoverageResponse(data,id) {
  const invalid=()=>{throw new Error("Invalid coverage response");};
  if(!Array.isArray(data?.records)||data.records.length>1)invalid();
  if(!data.records.length)return null;
  const rec=data.records[0];
  if(typeof rec?.ApexClassOrTriggerId!=="string"||rec.ApexClassOrTriggerId.slice(0,15)!==id.slice(0,15))invalid();
  const n=rec.NumLinesCovered,m=rec.NumLinesUncovered;
  if(!Number.isSafeInteger(n)||!Number.isSafeInteger(m)||n<0||m<0||n+m>100000)invalid();
  if(rec.Coverage===null&&n===0&&m===0)return null;
  const rawA=rec.Coverage?.coveredLines,rawC=rec.Coverage?.uncoveredLines;
  const a=rawA===null&&n===0?[]:rawA,c=rawC===null&&m===0?[]:rawC;
  if(!Array.isArray(a)||!Array.isArray(c)||((a.length!==n||c.length!==m)&&!(a.length===0&&c.length===0))||new Set([...a,...c]).size!==a.length+c.length||![...a,...c].every(x=>Number.isSafeInteger(x)&&x>0))invalid();
  if(n+m===0)return null;
  return {ApexClassOrTriggerId:rec.ApexClassOrTriggerId,NumLinesCovered:n,NumLinesUncovered:m,Coverage:{coveredLines:a,uncoveredLines:c}};
}
async function readCoverage(sender) {
  const origin=senderOrigin(sender), id=coverageRecord(sender.url), top=coverageRecord(sender.tab.url);
  if(!id||!top||id.slice(0,15)!==top.slice(0,15)) throw new Error("Invalid coverage context");
  const {sid,state}=await sessionContext(sender), version=await versionFor(origin,sid,state);
  const q=`SELECT ApexClassOrTriggerId, NumLinesCovered, NumLinesUncovered, Coverage FROM ApexCodeCoverageAggregate WHERE ApexClassOrTriggerId = '${id}' LIMIT 1`;
  const r=await fetch(origin+'/services/data/'+version+'/tooling/query/?q='+encodeURIComponent(q),{headers:{Authorization:`Bearer ${sid}`,Accept:'application/json'},redirect:'error',credentials:'omit',cache:'no-store',signal:sessionSignal(state)});
  await checkResponse(r,state); if(!r.ok)throw new Error('Coverage unavailable (HTTP '+r.status+')');
  const data=await boundedJson(r); assertSession(state);
  const record=validateCoverageResponse(data,id); return {record,state};
}

const PUBLIC_ERRORS=new Set(["API discovery failed", "API response too large", "Cache cleanup failed", "Cache transaction failed", "Cookie store unavailable", "Could not identify the Salesforce tab. Reload Salesforce and try again.", "Coverage busy. Try again.", "Coverage cannot be safely aligned with this code viewer.", "Coverage page changed", "Cross-org frame", "Deletion already in progress", "Deletion authorization expired", "Deletion authorization invalid", "Describe object blocked", "Endpoint blocked", "Insufficient API versions", "Invalid API destination", "Invalid API discovery", "Invalid API path", "Invalid API version", "Invalid ApexLog batch.", "Invalid coverage context", "Invalid coverage frame", "Invalid coverage response", "Invalid debug context", "Invalid debug log context", "Invalid deletion selection", "Invalid document", "Invalid frame", "Invalid log ID", "Invalid log pagination", "Invalid log response", "Invalid sender", "Log authorization query failed", "Log selection changed; confirm again", "No Salesforce session", "No Salesforce session.", "No stored coverage. Run tests in Salesforce first.", "No supported coverage viewer found in this page.", "Query blocked", "Salesforce API access denied (HTTP 403)", "Salesforce did not return the Custom Tabs Setup listing.", "Salesforce must be open over HTTPS.", "Salesforce session changed; reload the page.", "Salesforce session expired", "Salesforce session expired or not API-enabled", "Setup response too large", "This tab is not on a supported Salesforce domain.", "Too many logs", "Too many objects", "Unable to validate Salesforce session", "Unknown pagination"]);
function publicError(error){const message=error?.message; if(PUBLIC_ERRORS.has(message))return message; if(typeof message==="string"&&/^(?:Salesforce API returned HTTP |Bulk deletion HTTP )[1-5][0-9]{2}$/.test(message))return message; if(typeof message==="string"&&/^Coverage unavailable \(HTTP [1-5][0-9]{2}\)$/.test(message))return message; if(error?.name==="TimeoutError")return "signal timed out"; return "Salesforce operation unavailable. Try Refresh.";}
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (!message || typeof message.type!=="string") return;
  const schemas={SFSH_FRAME_OUTSIDE_CLICK:[],SFSH_COVERAGE_DOCK:['hide'],SFSH_COVERAGE_READY:['nonce'],SFSH_LOG_BEGIN:['ids'],SFSH_LOG_END:[],SFSH_LOG_COLLECTION_DELETE:['ids'],SFSH_TAB_SETUP:[],SFSH_CACHE_SCOPE:[],SFSH_CACHE_GET:['scope'],SFSH_CACHE_PUT:['scope','category','entry'],SFSH_CACHE_CLEAR:['scope'],SFSH_API_GET:['path','batchSize']};
  if(!Object.hasOwn(schemas,message.type)||Object.keys(message).some(k=>k!=='type'&&!schemas[message.type].includes(k))){sendResponse({ok:false,error:'Invalid message'});return;}
  if (message.type === "SFSH_FRAME_OUTSIDE_CLICK") {
    try {
      if (!Number.isInteger(sender.frameId) || sender.frameId <= 0 || Object.keys(message).length !== 1) throw new Error("Invalid frame");
      senderOrigin(sender);
      chrome.tabs.sendMessage(sender.tab.id, {type:"SFSH_DISMISS_PANEL"}, {frameId:0}).catch(()=>{});
      sendResponse({ok:true});
    } catch { sendResponse({ok:false}); }
    return;
  }
  if(message.type==='SFSH_COVERAGE_READY'){
    try {
      const probe=coverageProbes.get(message.nonce);
      if(!probe||probe.expires<Date.now()||sender.tab?.id!==probe.tabId||!sender.documentId||!Number.isInteger(sender.frameId)||senderOrigin(sender)!==probe.origin||coverageRecord(sender.url)?.slice(0,15)!==probe.id||coverageRecord(sender.tab.url)?.slice(0,15)!==probe.id)throw new Error('Invalid coverage frame');
      if(!probe.target)probe.target={documentId:sender.documentId,frameId:sender.frameId};
      sendResponse({ok:probe.target.documentId===sender.documentId});
    }catch{sendResponse({ok:false});}return;
  }
  if (sender.frameId!==0 && !["SFSH_API_GET","SFSH_LOG_BEGIN","SFSH_LOG_END","SFSH_LOG_COLLECTION_DELETE"].includes(message.type)) {sendResponse({ok:false,error:"Invalid frame"});return;}
  if (sender.frameId!==0 && !(()=>{try{return debugContext(sender);}catch{return false;}})()) {sendResponse({ok:false,error:"Invalid frame"});return;}
  if(message?.type==="SFSH_COVERAGE_DOCK"){
    (async()=>{
      senderOrigin(sender);const id=coverageRecord(sender.url),top=coverageRecord(sender.tab.url);
      if(sender.frameId!==0||!id||!top||id.slice(0,15)!==top.slice(0,15)||typeof message.hide!=="boolean")throw new Error("Invalid coverage context");
      const result=message.hide?{}:await readCoverage(sender);
      if(!message.hide&&!result.record)throw new Error("No stored coverage. Run tests in Salesforce first.");
      const tab=await chrome.tabs.get(sender.tab.id);
      if(coverageRecord(tab.url)?.slice(0,15)!==id.slice(0,15)||apiOriginFromTab(tab.url)!==senderOrigin(sender))throw new Error("Coverage page changed");
      const rec=result.record;
      if(rec&&rec.NumLinesCovered>0&&rec.Coverage.coveredLines.length===0&&rec.Coverage.uncoveredLines.length===0){
        assertSession(result.state);
        return {summary:{covered:rec.NumLinesCovered,uncovered:rec.NumLinesUncovered}};
      }
      const nonce=crypto.randomUUID(), probe={tabId:sender.tab.id,origin:senderOrigin(sender),id:id.slice(0,15),expires:Date.now()+5000,target:null};
      if(coverageProbes.size>=128)throw new Error('Coverage busy. Try again.');
      coverageProbes.set(nonce,probe);
      try {
        await chrome.tabs.sendMessage(sender.tab.id,{type:'SFSH_COVERAGE_PROBE',id:probe.id,nonce,hide:message.hide}).catch(()=>{});
        if(!probe.target||probe.expires<Date.now())throw new Error('No supported coverage viewer found in this page.');
        const live=await chrome.tabs.get(sender.tab.id);
        if(coverageRecord(live.url)?.slice(0,15)!==probe.id||apiOriginFromTab(live.url)!==probe.origin)throw new Error('Coverage page changed');
        if(result.state)assertSession(result.state);
        const response=await chrome.tabs.sendMessage(sender.tab.id,{type:'SFSH_COVERAGE_PAINT',id:probe.id,hide:message.hide,record:result.record,nonce},{documentId:probe.target.documentId});
        if(result.state){try{assertSession(result.state);}catch(e){await chrome.tabs.sendMessage(sender.tab.id,{type:'SFSH_CACHE_INVALIDATED',scope:null},{documentId:probe.target.documentId}).catch(()=>{});throw e;}}
        if(!response?.painted)throw new Error('Coverage cannot be safely aligned with this code viewer.');
      } finally {coverageProbes.delete(nonce);}
      return rec?.NumLinesCovered===0?{allRed:true}:{};
    })().then(result=>sendResponse({ok:true,...result})).catch(e=>sendResponse({ok:false,error:publicError(e)}));return true;
  }
  if(message?.type === "SFSH_LOG_BEGIN" || message?.type === "SFSH_LOG_END") { (async()=>{if(message.type==="SFSH_LOG_BEGIN") await beginDelete(message,sender); else {if(!debugContext(sender))throw new Error("Invalid debug context");const key=opKey(sender,senderOrigin(sender)),op=operations.get(key);if(op){op.ending=true;if(!op.count)operations.delete(key);}} return {};})().then(()=>sendResponse({ok:true})).catch(e=>sendResponse({ok:false,error:publicError(e)})); return true; }
  if (["SFSH_LOG_COLLECTION_DELETE"].includes(message?.type)) {
    deleteLogBatch(message,sender).then(result=>sendResponse({ok:true,...result})).catch(error=>sendResponse({ok:false,error:publicError(error)}));
    return true;
  }
  if (message?.type === "SFSH_TAB_SETUP") {
    fetchTabSetup(sender).then(result => sendResponse({ok:true,...result})).catch(error => sendResponse({ok:false,error:publicError(error)}));
    return true;
  }
  if (message?.type === "SFSH_CACHE_SCOPE") {
    (async () => {
      const scope = await cacheScopeFor(sender, true);
      sendResponse({ok: true, scope});
    })().catch(error => sendResponse({ok: false, error: publicError(error)}));
    return true;
  }
  if (["SFSH_CACHE_GET", "SFSH_CACHE_PUT", "SFSH_CACHE_CLEAR"].includes(message?.type)) {
    cacheRequest(message,sender).then(result => sendResponse({ok:true,...result}))
      .catch(error => sendResponse({ok:false,error:publicError(error)}));
    return true;
  }
  if (!["SFSH_API_GET"].includes(message?.type)) return;
  handleApiRequest(message, sender)
    .then(result => sendResponse({ ok: true, ...result }))
    .catch(error => sendResponse({ ok: false, error: publicError(error) }));
  return true;
});

// Apply the cache privacy migration on installation/update, without a Salesforce session.
chrome.runtime.onInstalled.addListener(()=>{openCache().then(db=>db.close()).catch(()=>console.warn("[SFSH] Cache migration failed"));cleanupLegacy();});
