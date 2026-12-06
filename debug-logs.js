(() => {
  const base = '/services/data/current/tooling/';
  const id = 'sfsh-debug-manager';
  let busy = false;
  async function api(path, type = 'SFSH_API_GET') {
    const r = await chrome.runtime.sendMessage({type, path, batchSize: 2000});
    if (!r?.ok) throw new Error(r?.error || 'API request failed');
    return r.data;
  }
  async function logs() {
    let path = base + 'query/?q=' + encodeURIComponent('SELECT Id, LogLength FROM ApexLog');
    const rows = new Map();
    const seen = new Set();
    while (path) {
      if (seen.has(path)) throw new Error("Repeated log query page");
      seen.add(path);
      const p = await api(path);
      if (!Array.isArray(p?.records) || typeof p.done !== "boolean") throw new Error("Invalid log query response");
      for (const r of p.records) {
        if (!/^07L[a-zA-Z0-9]{12}(?:[a-zA-Z0-9]{3})?$/.test(r.Id)) throw new Error("Invalid ApexLog ID");
        rows.set(r.Id, r);
      }
      if (!p.done && !p.nextRecordsUrl) throw new Error('Incomplete log query');
      path = p.done ? null : p.nextRecordsUrl;
    }
    return [...rows.values()];
  }
  const relevant = () => /^\/(?:setup\/ui\/(?:listDebugLogs\.apexp|listApexTraces\.apexp|debugLogs\.jsp)|lightning\/setup\/(?:ApexDebugLogs|DebugLogs)\/(?:home|page)|07L)\/?$/i.test(location.pathname);
  function mount() {
    if (!relevant() || document.getElementById(id)) return;
    // Match the actual native log table, including when embedded in Lightning.
    const table = [...document.querySelectorAll('table')].filter(t => {
      const heads = [...t.querySelectorAll('th')].map(x => x.textContent.trim().toLowerCase());
      return heads.includes('log size (bytes)') && heads.includes('start time') && heads.includes('operation');
    }).sort((a,b)=>a.querySelectorAll('th').length-b.querySelectorAll('th').length || a.querySelectorAll('*').length-b.querySelectorAll('*').length)[0];
    if (!table) return;
    const block = table.closest('.bPageBlock, .apexp, .slds-card');
    const scope = block || table.parentElement;
    const native = [...scope.querySelectorAll('input, button, a')].find(el => (el.value || el.textContent || '').trim().toLowerCase() === 'delete all');
    if (!native) return;
    const panel = document.createElement('span'); panel.id = id;
    panel.style.cssText = 'display:inline-flex;align-items:center;flex-wrap:wrap;gap:8px;margin-left:8px;vertical-align:middle;color:#181818;font:12px Arial,sans-serif';
    const stats = document.createElement('span'); stats.textContent = ' (…)';
    const status = document.createElement('span'); status.setAttribute('role','status'); status.setAttribute('aria-live','polite');
    const del = document.createElement('button'); del.type = 'button'; del.textContent = 'Clear All Logs';
    const nativeStyle = getComputedStyle(native);
    for (const prop of ['fontFamily','fontSize','fontWeight','lineHeight','padding','borderRadius','borderWidth','borderStyle','boxSizing']) del.style[prop] = nativeStyle[prop];
    del.style.setProperty('height', `${native.getBoundingClientRect().height || 21}px`, 'important'); del.style.boxSizing='border-box'; del.style.minHeight='0'; del.style.margin='0'; del.style.verticalAlign='middle';
    del.style.color='#fff'; del.style.background='#ba0517'; del.style.borderColor='#a50015'; del.style.cursor='pointer';
    const heading = [...scope.querySelectorAll('h1,h2,h3,h4,.mainTitle,.pbTitle')].find(el => el.textContent.trim() === 'Debug Logs');
    if (heading) { stats.style.cssText='display:inline !important;white-space:nowrap;font:normal 12px Arial,sans-serif;color:#555;margin-left:5px;vertical-align:baseline'; heading.style.setProperty('white-space','nowrap','important'); heading.append(stats); }
    else panel.append(stats);
    panel.append(del,status); native.after(panel);
    function show(rows) { const bytes=rows.reduce((n,r)=>n+(Number(r.LogLength)||0),0); stats.textContent=` (${rows.length.toLocaleString()}) | ${(bytes/1048576).toFixed(2)} MiB`; }
    async function run(fn) { if(busy)return; busy=true; del.disabled=true; try { await fn(); } catch(e) { status.textContent=e.message; if (stats.textContent === ' (…)') stats.textContent=' (unavailable)'; } finally { busy=false; del.disabled=false; } }
    const refreshCount=()=>run(async()=>{status.textContent='Counting…'; show(await logs()); status.textContent='';});
    del.onclick=event=>{if(!event.isTrusted)return; return run(async()=>{
      status.textContent='Retrieving logs…'; const rows=await logs(); show(rows);
      if(!rows.length){status.textContent='No logs to delete.';return;}
      if(!confirm(`Permanently delete ${rows.length} accessible debug logs in this Salesforce org, including other users’ logs? Trace flags will remain active.`)){status.textContent='';return;}
      const ids = rows.map(r=>r.Id);
      const auth=await chrome.runtime.sendMessage({type:"SFSH_LOG_BEGIN",ids}); if(!auth?.ok) throw new Error(auth?.error||"Deletion authorization failed");
      try {
      const confirmed = new Set();
      async function remove(batch,type) {
        const result = await chrome.runtime.sendMessage({type,ids:batch});
        if (!result?.ok) throw new Error(result?.error || 'Bulk deletion failed');
        for (const id of result.succeeded || []) if (batch.includes(id)) confirmed.add(id);
      }
      let processed=0;
      async function pool(targets, retry=false) {
        const batches=[];
        for(let i=0;i<targets.length;i+=200) batches.push(targets.slice(i,i+200));
        let next=0, completed=0, stopped=false;
        async function worker(){
          while(!stopped && next<batches.length){
            const batch=batches[next++];
            try { await remove(batch,'SFSH_LOG_COLLECTION_DELETE'); }
            catch(e){ stopped=true; console.warn('[SFSH] Collections deletion interrupted'); }
            completed+=batch.length;
            if(!retry) processed+=batch.length;
            status.textContent=retry
              ? `Retrying ${completed}/${targets.length} · Confirmed deleted ${confirmed.size}`
              : `Processed ${processed}/${ids.length} · Confirmed deleted ${confirmed.size}`;
          }
        }
        await Promise.all(Array.from({length:Math.min(10,batches.length)},()=>worker()));
      }
      await pool(ids);
      // Never automatically replay uncertain destructive requests.
      try {
        const remaining=await logs(); show(remaining);
        const live=new Set(remaining.map(r=>r.Id));
        const failed=ids.filter(id=>live.has(id)).length;
        status.textContent=`${ids.length-failed} of ${ids.length} selected logs removed; ${failed} remain.`;
        if(!remaining.length&&!failed) setTimeout(()=>location.reload(),2200);
      } catch(e){status.textContent=`Confirmed deleted ${confirmed.size}. Could not verify remaining logs.`;}

      } finally {await chrome.runtime.sendMessage({type:"SFSH_LOG_END"});}
    });};
    refreshCount();
  }
  let timer; const observer=new MutationObserver(()=>{clearTimeout(timer);timer=setTimeout(mount,200);});
  function routeChanged(){
    observer.disconnect();clearTimeout(timer);
    if(!relevant()){document.getElementById(id)?.remove();return;}
    observer.observe(document.documentElement,{childList:true,subtree:true});mount();
  }
  window.navigation?.addEventListener('currententrychange',routeChanged);
  window.addEventListener('popstate',routeChanged);
  window.addEventListener('pageshow',routeChanged);
  routeChanged();
})();
