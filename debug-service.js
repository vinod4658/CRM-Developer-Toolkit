// Debug-management service worker code. Only fixed Salesforce endpoints and
// validated record IDs are used; no caller-supplied queries or delete URLs.
// Snapshot authorizations are bound to the org, cookie store, session,
// tab/document/frame, exact route, and selected filter. Never persisted.
const DEBUG_TYPES = new Set(['SFSH_DEBUG_SUMMARY','SFSH_DEBUG_PREPARE','SFSH_DEBUG_CONFIRM','SFSH_DEBUG_STEP','SFSH_DEBUG_VERIFY','SFSH_DEBUG_END']);
const DEBUG_KIND = {
  logs:{query:'SELECT Id, LogLength FROM ApexLog',id:/^07L[A-Za-z0-9]{12}(?:[A-Za-z0-9]{3})?$/},
  flags:{query:"SELECT Id, TracedEntityId, LogType FROM TraceFlag WHERE LogType IN ('USER_DEBUG','DEVELOPER_LOG')",id:/^7tf[A-Za-z0-9]{12}(?:[A-Za-z0-9]{3})?$/}
};
const DEBUG_USER=/^005[A-Za-z0-9]{12}(?:[A-Za-z0-9]{3})?$/;
const DEBUG_TOKEN=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
const debugUserId = v=>typeof v==='string'&&DEBUG_USER.test(v)?v.slice(0,15):null;
function debugKind(kind){if(typeof kind!=='string'||!Object.hasOwn(DEBUG_KIND,kind))throw Error('Invalid debug selection');return DEBUG_KIND[kind];}
function debugFilter(kind,filter){
  debugKind(kind);
  if(!(kind==='flags'?['all','mine','devconsole']:['all']).includes(filter))throw Error('Invalid debug selection');
  return {filter};
}
function debugMatching(row,filter,current){
  if(filter==='all')return true;
  if(filter==='devconsole')return row.type==='DEVELOPER_LOG';
  const uid=debugUserId(row.user);
  return filter==='mine'&&uid!==null&&uid===current;
}
function debugValidateRow(kind,row){
  if(!row||!debugKind(kind).id.test(typeof row.Id==='string'?row.Id:''))throw Error('Invalid debug response');
  if(kind==='logs'){
    if(!Number.isSafeInteger(row.LogLength)||row.LogLength<0)throw Error('Invalid debug response');
    return {id:row.Id,bytes:row.LogLength,type:''};
  }
  if(!debugUserId(row.TracedEntityId)||!['USER_DEBUG','DEVELOPER_LOG'].includes(row.LogType))throw Error('Invalid debug response');
  return {id:row.Id,user:row.TracedEntityId,bytes:0,type:row.LogType};
}
async function debugLive(sender){
  if(!sender.documentId||!Number.isInteger(sender.frameId)||sender.frameId<0||!debugContext(sender))throw Error('Invalid debug context');
  const tab=await chrome.tabs.get(sender.tab.id);
  if(tab.url!==sender.tab.url||apiOriginFromTab(tab.url)!==senderOrigin(sender))throw Error('Debug page changed; reopen the tool');
}
async function debugAccess(sender){
  await debugLive(sender);
  const {sid,state}=await sessionContext(sender);
  const version=await versionFor(state.owner.origin,sid,state);
  await debugLive(sender);assertSession(state);
  return {sid,state,version,origin:state.owner.origin,sender};
}
async function debugFetch(ctx,path,method='GET'){
  assertSession(ctx.state);
  const r=await fetch(ctx.origin+path,{method,headers:{Authorization:'Bearer '+ctx.sid,Accept:'application/json',...(method==='GET'&&path.includes('/query/')?{'Sforce-Query-Options':'batchSize=2000'}:{})},redirect:'error',credentials:'omit',cache:'no-store',signal:sessionSignal(ctx.state)});
  await checkResponse(r,ctx.state);return r;
}
async function debugQuery(ctx,query){
  // Only internal callers use fixed Tooling API queries.
  const root='/services/data/'+ctx.version+'/tooling/query/';
  let path=root+'?q='+encodeURIComponent(query);
  const seen=new Set(),rows=[];
  while(path){
    if(seen.has(path)||seen.size>=1000)throw Error('Invalid debug pagination');
    seen.add(path);
    const r=await debugFetch(ctx,path);
    if(!r.ok)throw Error('Debug query unavailable');
    const data=await boundedJson(r);assertSession(ctx.state);
    if(!Array.isArray(data.records)||typeof data.done!=='boolean')throw Error('Invalid debug response');
    for(const row of data.records){rows.push(row);if(rows.length>100000)throw Error('Too many debug records');}
    if(data.done){path=null;continue;}
    const next=data.nextRecordsUrl;
    if(typeof next!=='string'||!next.startsWith(root)||! /^[A-Za-z0-9_-]+$/.test(next.slice(root.length)))throw Error('Invalid debug pagination');
    path=next;
  }
  return rows;
}
async function debugRows(ctx,kind){
  const rows=(await debugQuery(ctx,debugKind(kind).query)).map(r=>debugValidateRow(kind,r));
  if(new Set(rows.map(r=>r.id.slice(0,15))).size!==rows.length)throw Error('Invalid debug response');
  return rows;
}
async function debugCurrentUser(ctx){
  const r=await debugFetch(ctx,'/services/data/'+ctx.version+'/chatter/users/me');
  if(!r.ok)throw Error('Unable to identify current Salesforce user');
  const data=await boundedJson(r);assertSession(ctx.state);
  const id=debugUserId(data?.id);
  if(!id)throw Error('Unable to identify current Salesforce user');
  return id;
}
const debugKey=(sender,origin)=>origin+':'+sender.tab.id+':'+sender.frameId+':'+sender.documentId;
function debugPrune(){for(const [k,op] of operations)if(op.expires<Date.now()&&!op.count)operations.delete(k);}
function debugGet(ctx,token,phase){
  const key=debugKey(ctx.sender,ctx.origin),op=operations.get(key);
  if(typeof token!=='string'||!DEBUG_TOKEN.test(token)||!op||op.token!==token||op.owner!==ctx.state.owner.key||op.session!==ctx.state.scope||op.expires<Date.now()||op.route!==ctx.sender.url||op.top!==ctx.sender.tab.url||op.ending||(phase&&op.phase!==phase)||op.count)throw Error('Deletion authorization invalid');
  return {key,op};
}
function debugSame(ctx,key,op){
  assertSession(ctx.state);
  if(operations.get(key)!==op||op.ending||op.expires<Date.now())throw Error('Deletion authorization expired');
}
async function debugPrepare(ctx,message){
  if(Object.hasOwn(message,'users'))throw Error('Invalid debug selection');
  const selection=debugFilter(message.kind,message.filter);
  const current=selection.filter==='mine'?await debugCurrentUser(ctx):null;
  const rows=await debugRows(ctx,message.kind);
  const selected=rows.filter(row=>debugMatching(row,selection.filter,current));
  await debugLive(ctx.sender);assertSession(ctx.state);debugPrune();
  if(!selected.length)return {total:0};
  const key=debugKey(ctx.sender,ctx.origin);
  for(const op of operations.values())if(op.owner===ctx.state.owner.key)throw Error('Deletion already in progress');
  if(operations.size>=64)throw Error('Deletion already in progress');
  const op={owner:ctx.state.owner.key,session:ctx.state.scope,route:ctx.sender.url,top:ctx.sender.tab.url,token:crypto.randomUUID(),kind:message.kind,selection,current,ids:selected.map(row=>row.id),phase:'preview',next:0,succeeded:0,count:0,stopped:false,expires:Date.now()+120000};
  operations.set(key,op);
  return {token:op.token,total:op.ids.length,org:new URL(ctx.origin).hostname};
}
async function debugConfirm(ctx,message){
  const {key,op}=debugGet(ctx,message.token,'preview');op.count=1;
  try{
    if(op.selection.filter==='mine'&&await debugCurrentUser(ctx)!==op.current)throw Error('Debug selection changed; confirm again');
    const live=await debugRows(ctx,op.kind);
    const allowed=new Set(live.filter(row=>debugMatching(row,op.selection.filter,op.current)).map(row=>row.id));
    if(!op.ids.every(id=>allowed.has(id)))throw Error('Debug selection changed; confirm again');
    await debugLive(ctx.sender);debugSame(ctx,key,op);
    op.phase='confirmed';op.expires=Date.now()+600000;
    return {total:op.ids.length};
  }catch(e){if(operations.get(key)===op)operations.delete(key);throw e;}
  finally{op.count=0;}
}
async function debugDeleteCollection(ctx,ids){
  if(!ids.length||ids.length>200||ids.some(id=>!DEBUG_KIND.logs.id.test(id)))throw Error('Invalid debug selection');
  const r=await debugFetch(ctx,'/services/data/'+ctx.version+'/composite/sobjects?ids='+ids.join(',')+'&allOrNone=false','DELETE');
  if(!r.ok)throw Error('Debug deletion interrupted');
  const data=await boundedJson(r);assertSession(ctx.state);
  if(!Array.isArray(data))throw Error('Invalid debug response');
  const success=new Set();
  for(const item of data)if(item?.success===true&&ids.includes(item.id))success.add(item.id);
  return success.size;
}
async function debugDeleteFlag(ctx,id){
  if(!DEBUG_KIND.flags.id.test(id))throw Error('Invalid debug selection');
  const r=await debugFetch(ctx,'/services/data/'+ctx.version+'/tooling/sobjects/TraceFlag/'+id,'DELETE');
  if(r.status!==204)throw Error('Debug deletion interrupted');
  return 1;
}
async function debugStep(ctx,message){
  const {key,op}=debugGet(ctx,message.token,'confirmed');
  if(op.stopped||op.next>=op.ids.length)throw Error('Deletion authorization invalid');
  op.count=1;
  try{
    await debugLive(ctx.sender);debugSame(ctx,key,op);
    const batchSize=op.kind==='logs'?200:1,batches=[];
    for(let i=0;i<10&&op.next<op.ids.length;i++){
      batches.push(op.ids.slice(op.next,op.next+batchSize));op.next+=batches.at(-1).length;
    }
    const results=await Promise.allSettled(batches.map(ids=>op.kind==='logs'?debugDeleteCollection(ctx,ids):debugDeleteFlag(ctx,ids[0])));
    assertSession(ctx.state);
    for(const result of results){if(result.status==='fulfilled')op.succeeded+=result.value;else op.stopped=true;}
    if(op.ending)op.stopped=true;
    // Never replay uncertain destructive requests; further work stops on failure.
    return {total:op.ids.length,processed:op.next,succeeded:op.succeeded,done:op.stopped||op.next===op.ids.length,stopped:op.stopped};
  }finally{op.count=0;if(op.ending&&operations.get(key)===op)operations.delete(key);}
}
async function debugVerify(ctx,message){
  const {key,op}=debugGet(ctx,message.token,'confirmed');op.count=1;
  try{
    const rows=await debugRows(ctx,op.kind),live=new Set(rows.map(r=>r.id));
    const remaining=op.ids.filter(id=>live.has(id)).length;
    await debugLive(ctx.sender);assertSession(ctx.state);
    return {total:op.ids.length,remaining,succeeded:op.succeeded,accessible:rows.length,bytes:rows.reduce((n,r)=>n+r.bytes,0),stopped:op.stopped};
  }finally{op.count=0;if(op.ending&&operations.get(key)===op)operations.delete(key);}
}
async function debugEnd(sender,message){
  if(!sender.documentId||!debugContext(sender)||typeof message.token!=='string'||!DEBUG_TOKEN.test(message.token))throw Error('Invalid debug context');
  const key=debugKey(sender,senderOrigin(sender)),op=operations.get(key);
  if(op?.token===message.token){op.ending=true;if(!op.count)operations.delete(key);}
  return {};
}
async function handleDebug(message,sender){
  if(message.type==='SFSH_DEBUG_END')return debugEnd(sender,message);
  debugPrune();
  const ctx=await debugAccess(sender);
  if(message.type==='SFSH_DEBUG_SUMMARY'){
    const rows=await debugRows(ctx,message.kind);await debugLive(sender);assertSession(ctx.state);
    return {total:rows.length,bytes:rows.reduce((n,r)=>n+r.bytes,0)};
  }
  if(message.type==='SFSH_DEBUG_PREPARE')return debugPrepare(ctx,message);
  if(message.type==='SFSH_DEBUG_CONFIRM')return debugConfirm(ctx,message);
  if(message.type==='SFSH_DEBUG_STEP')return debugStep(ctx,message);
  if(message.type==='SFSH_DEBUG_VERIFY')return debugVerify(ctx,message);
  throw Error('Invalid debug selection');
}
