(() => {
  "use strict";

  let cacheScope = null;
  let invalidated=false;
  const sessionController=new AbortController();
  function assertSession(){if(invalidated)throw new Error("Salesforce session expired");}
  const refreshedAt = {};
  const API_VERSION = "current";

  const TYPES = {
    customFields: { label: "Custom Fields", mode: "tooling" },
    customTabs: { label: "Custom Tabs", mode: "tooling" },
    flows: { label: "Flows", mode: "tooling" },
    recordTypes: { label: "Record Types", mode: "api" },
    validationRules: { label: "Validation Rules", mode: "tooling" },
    apex: { label: "Apex Classes", mode: "tooling" },
    triggers: { label: "Apex Triggers", mode: "tooling" },
    labels: { label: "Custom Labels", mode: "setup" },
    customMetadataRecords: { label: "Custom Metadata Types - Record", mode: "api" },
    customMetadata: { label: "Custom Metadata Types", mode: "api" },
    customObjects: { label: "Custom Objects", mode: "api" },
    customSettings: { label: "Custom Settings", mode: "api" },
    customSettingsRecords: { label: "Custom Settings - Record", mode: "api" },
    templates: { label: "Email Templates", mode: "api" },
    flexiPages: { label: "Flexi Pages", mode: "tooling" },
    pageLayouts: { label: "Page Layouts", mode: "tooling" },
    permissionSetGroups: { label: "Permission Set Groups", mode: "api" },
    permissionSets: { label: "Permission Sets", mode: "api" },
    profiles: { label: "Profiles", mode: "api" },
    publicGroups: { label: "Public Groups", mode: "api" },
    queues: { label: "Queues", mode: "api" },
    visualforce: { label: "Visualforce Pages", mode: "tooling" }
  };

  const state = { cache: {}, lastRefresh: 0, initialized: false };

  // Setup HTML is fetched from the active UI origin. REST/Tooling API requests
  // are delegated to the extension service worker, which uses the existing
  // Salesforce sid cookie for the matching My Domain host.
  function orgBase() {
    return `${location.protocol}//${location.host}`;
  }

  // Accept only HTTPS Salesforce application origins, with a complete
  // domain-label boundary and no credentials or non-default port.
  function salesforceOrg(url) {
    try {
      const u = new URL(url);
      if (u.protocol !== "https:" || u.port || u.username || u.password) return null;
      const match = /^([a-z0-9-]+(?:\.[a-z0-9-]+)*)\.(my\.salesforce(?:-setup)?\.com|lightning\.(?:force|salesforce)\.com)$/i.exec(u.hostname);
      return match ? {org: match[1].toLowerCase(), domain: match[2].toLowerCase(), path: u.pathname} : null;
    } catch (_) { return null; }
  }
  function isLightningInterface() {
    const site = salesforceOrg(location.href);
    return Boolean(site && (site.domain === "my.salesforce-setup.com" ||
      site.domain === "lightning.force.com" || site.domain === "lightning.salesforce.com" ||
      site.path.startsWith("/lightning/")));
  }

  function safeText(value) {
    return String(value ?? "").replace(/\s+/g, " ").trim();
  }

  function absoluteUrl(value) {
    try { return new URL(value, orgBase()).href; }
    catch (_) { return ""; }
  }

  async function fetchWithTimeout(url, options, timeoutMs = 30000) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      return await fetch(url, { ...options, signal: AbortSignal.any([controller.signal,sessionController.signal]) });
    } catch (error) {
      if (error.name === "AbortError") {
        throw new Error(`Salesforce request timed out after ${Math.round(timeoutMs / 1000)} seconds. Check your session and try Refresh.`);
      }
      throw error;
    } finally {
      clearTimeout(timer);
    }
  }

  async function requestText(path) {
    const u = new URL(path,orgBase()); if(u.origin!==orgBase() || !/^\/(101|lightning\/setup\/CustomSettings\/home)$/.test(u.pathname)) throw new Error("Setup URL blocked");
    const response = await fetchWithTimeout(u.href, {
      credentials: "include", redirect:"error",
      headers: { "Accept": "text/html,application/json" }
    });
    if (!response.ok) throw new Error(`Salesforce returned HTTP ${response.status} while loading ${path}`);
    return response.text();
  }

  async function requestJson(path, batchSize = 2000) {
    assertSession();
    const result = await chrome.runtime.sendMessage({ type: "SFSH_API_GET", path, batchSize });
    assertSession();
    if (!result) throw new Error("The Salesforce authentication service did not respond. Reload the extension and Salesforce.");
    if (!result.ok) throw new Error(result.error || "Salesforce API request failed.");
    return result.data;
  }

  // Extract only inert table/text/link data. Never feed remote markup into an HTML sink.
  function parseHtml(html) {
    if(typeof html!=="string"||html.length>16000000)throw new Error("Setup response too large");
    const root = document.createDocumentFragment(), stack = [root];
    const allowed = new Set(["table","thead","tbody","tfoot","tr","td","th","a","span","div","p","b","strong","i","em","br"]);
    const raw = new Set(["script","style","iframe","object","textarea","title","xmp","noscript","template","svg","math"]);
    const entities = {amp:"&",lt:"<",gt:">",quot:'"',apos:"'",nbsp:" ",raquo:"»",rsaquo:"›"};
    const decode = value => value.replace(/&(#x[0-9a-f]+|#[0-9]+|[a-z]+);/gi,(all,k)=>{ if(k[0]!=="#") return entities[k.toLowerCase()] ?? all; const n=k[1].toLowerCase()==="x"?parseInt(k.slice(2),16):Number(k.slice(1)); return n>0&&n<=0x10ffff&&!(n>=0xd800&&n<=0xdfff)?String.fromCodePoint(n):"�"; });
    // Scan each character at most once; reject malformed unfinished tags.
    function* tokenize(input) {
      let i=0;
      while(i<input.length){
        if(skipped){
          const end=new RegExp("</"+skipped+"\\s*>","ig");end.lastIndex=i;
          const found=end.exec(input);if(!found)return;
          i=end.lastIndex;yield found[0];continue;
        }
        const start=i;
        if(input[i]!=="<"){const end=input.indexOf("<",i);i=end<0?input.length:end;yield input.slice(start,i);continue;}
        if(input.startsWith("<!--",i)){const end=input.indexOf("-->",i+4);i=end<0?input.length:end+3;continue;}
        if(!/^<(?:!|\/?[a-zA-Z])/.test(input.slice(i,i+3))){i++;yield "<";continue;}
        let quote="", closed=false;
        for(i++;i<input.length;i++){
          const c=input[i];
          if(quote){if(c===quote)quote="";continue;}
          if(c==='"'||c==="'"){quote=c;continue;}
          if(c==="<")throw new Error("Malformed Setup markup");
          if(c===">"){i++;closed=true;break;}
        }
        if(!closed)throw new Error("Unterminated Setup markup");
        yield input.slice(start,i);
      }
    }
    let skipped = null, count=0;
    const close = name => { for(let i=stack.length-1;i>0;i--) if(stack[i].localName===name){stack.length=i;return;} };
    for (const token of tokenize(html)) {
      if(++count>500000)throw new Error("Setup markup too complex");
      const tag=/^<(\/?)([a-zA-Z][\w:-]*)/.exec(token);
      if(skipped){if(tag&&tag[1]&&tag[2].toLowerCase()===skipped) skipped=null;continue;}
      if(!tag){if(!token.startsWith("<!")) stack.at(-1).appendChild(document.createTextNode(decode(token)));continue;}
      const name=tag[2].toLowerCase();
      if(raw.has(name)){if(!tag[1]) skipped=name;continue;}
      if(!allowed.has(name))continue;
      if(tag[1]){close(name);continue;}
      if(name==="tr"){close("td");close("th");close("tr");}
      if(name==="td"||name==="th"){close("td");close("th");}
      if(name==="a")close("a");
      const el=document.createElement(name);
      if(name==="a"){
        const attrs=/([^\s=/>]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+)))?/g;
        let attr; const rest=token.slice(tag[0].length,-1);
        while((attr=attrs.exec(rest))!==null){const key=attr[1].toLowerCase(),value=decode(attr[2]??attr[3]??attr[4]??"");
          if(key==="href"){try{const u=new URL(value,orgBase());if(u.protocol==="https:"&&!u.username&&!u.password&&!u.port&&u.origin===orgBase())el.setAttribute(key,value);}catch(_){}}
          else if(["title","aria-label","rel","class"].includes(key))el.setAttribute(key,value);
        }
      }
      stack.at(-1).appendChild(el);if(name!=="br"){if(stack.length>=128)throw new Error("Setup markup too deep");stack.push(el); }
    }
    return root;
  }

  function getIdFromUrl(url) {
    try {
      const parts = new URL(url, orgBase()).pathname.split("/").filter(Boolean);
      return parts.length ? parts[parts.length - 1] : "";
    } catch (_) { return ""; }
  }

  function normalizeRecord(type, record) {
    return {
      type,
      typeLabel: TYPES[type]?.label || type,
      name: safeText(record.name || record.apiName || record.Name),
      apiName: safeText(record.apiName || record.name || record.Name),
      description: safeText(record.description || record.value || record.body || ""),
      body: String(record.body || record.value || ""),
      status: safeText(record.status || ""),
      id: safeText(record.id || record.recordId || ""),
      url: record.url || "",
      extra: safeText(record.extra || ""),
      detail: safeText(record.detail || ""),
      objectKey: safeText(record.objectKey || "")
    };
  }

  async function loadCache() {
    try {
      const result = await chrome.runtime.sendMessage({type: "SFSH_CACHE_SCOPE"});
      assertSession();
      if (!result?.ok || typeof result.scope !== "string" || !result.scope) throw new Error(result?.error || "Metadata session initialization unavailable. Try Refresh.");
      cacheScope = result.scope;
      if (cacheScope) {
        const result = await chrome.runtime.sendMessage({type:"SFSH_CACHE_GET",scope:cacheScope});
        if (!result?.ok) throw new Error(result?.error || "Cache read failed");
        assertSession();
        const saved = result.entries;
        for (const type of Object.keys(TYPES)) {
          if (["apex","triggers","labels","templates","visualforce","validationRules","customSettingsRecords","customMetadataRecords"].includes(type)) continue;
          const entry = saved[type];
          if (Array.isArray(entry?.records)) {
            state.cache[type] = entry.records;
            refreshedAt[type] = entry.time || 0;
            state.lastRefresh = Math.max(state.lastRefresh, refreshedAt[type]);
          }
        }
      }
    } catch (error) { if(!cacheScope || invalidated) throw error; console.warn("[SFSH] Cache unavailable"); }
    state.initialized = true;
  }

  async function saveCache(type) {
    assertSession();
    state.lastRefresh = refreshedAt[type] = Date.now();
    if (!cacheScope || ["apex","triggers","labels","templates","visualforce","validationRules","customSettingsRecords","customMetadataRecords"].includes(type)) return;
    const result = await chrome.runtime.sendMessage({type:"SFSH_CACHE_PUT",scope:cacheScope,category:type,
      entry:{records:state.cache[type],time:refreshedAt[type]}});
    if (!result?.ok) throw new Error(result?.error || "Cache write failed");
  }

  function extractLabelRows(doc) {
    const candidates = [...doc.querySelectorAll("table")];
    let table = candidates.find(t => {
      const text = safeText(t.textContent).toLowerCase();
      return text.includes("name") && (text.includes("value") || text.includes("category"));
    });
    if (!table) table = candidates[3];
    if (!table) return [];

    const rows = [];
    for (const tr of table.querySelectorAll("tr")) {
      const cells = [...tr.querySelectorAll("th,td")];
      if (cells.length < 3) continue;

      const cellTexts = cells.map(c => safeText(c.textContent));
      // In the Salesforce External Strings list, API Name is traditionally
      // column 4 (index 3). Prefer that value; otherwise find an API-name-like
      // cell. Do not use the first link blindly: it is often an Edit action.
      let apiName = cells.length >= 4 ? cellTexts[3] : "";
      if (!/^[A-Za-z][A-Za-z0-9_]*$/.test(apiName)) {
        apiName = cellTexts.find((value, index) =>
          index > 0 && /^[A-Za-z][A-Za-z0-9_]*$/.test(value)
        ) || "";
      }
      if (!apiName || /^(name|label|edit|delete)$/i.test(apiName)) continue;

      const links = [...tr.querySelectorAll("a[href]")];
      const nameLink = links.find(a => safeText(a.textContent) === apiName);
      const recordLink = nameLink || links.find(a => {
        const href = a.getAttribute("href") || "";
        return /\/[a-zA-Z0-9]{15,18}(?:[/?#]|$)/.test(href);
      });
      const href = recordLink?.getAttribute("href") || "";
      const value = cellTexts.length >= 5 ? cellTexts[4] : "";
      const language = cellTexts.length >= 6 ? cellTexts[5] : "";
      const category = cellTexts.length >= 3 ? cellTexts[2] : "";

      rows.push(normalizeRecord("labels", {
        name: apiName,
        apiName,
        description: [category, value, language].filter(Boolean).join(" | "),
        body: value,
        id: href ? getIdFromUrl(absoluteUrl(href)) : "",
        url: href ? absoluteUrl(href) : ""
      }));
    }
    return rows;
  }

  function findNextPageUrl(doc) {
    const anchors = [...doc.querySelectorAll("a[href]")];
    const nextAnchor = anchors.find(a => {
      const text = safeText(a.textContent).toLowerCase();
      const title = safeText(a.getAttribute("title")).toLowerCase();
      const aria = safeText(a.getAttribute("aria-label")).toLowerCase();
      const rel = safeText(a.getAttribute("rel")).toLowerCase();
      const classes = String(a.className || "").toLowerCase();
      return rel.split(/\s+/).includes("next") ||
        text === "next" || text.includes("next page") ||
        title.includes("next") || aria.includes("next") ||
        /(^|\s)(next|nextPage|next_page)(\s|$)/i.test(classes);
    });

    if (nextAnchor) {
      const href = nextAnchor.getAttribute("href");
      if (href && href !== "#" && !/^javascript:/i.test(href)) return href;
    }

    // Some Salesforce Classic list pages use arrow-only pagination controls.
    const arrow = anchors.find(a => {
      const text = safeText(a.textContent);
      const title = `${a.getAttribute("title") || ""} ${a.getAttribute("aria-label") || ""}`.toLowerCase();
      const href = a.getAttribute("href") || "";
      return (text === "›" || text === "»" || text === ">" || /next/i.test(title)) &&
        /(?:start|page|offset|rows|setupid)/i.test(href);
    });
    return arrow?.getAttribute("href") || "";
  }

  async function fetchAllLabelPages(onProgress = () => {}) {
    let next = "/101?retURL=%2Fui%2Fsetup%2FSetup%3Fsetupid%3DDevTools&setupid=ExternalStrings";
    const seen = new Set();
    const byApiName = new Map();
    let pageCount = 0;

    while (next && pageCount < 100) {
      const absolute = absoluteUrl(next);
      if (seen.has(absolute)) {
        console.warn("[SFSH] Repeated Custom Labels pagination URL; stopping to avoid a loop.");
        break;
      }
      seen.add(absolute);
      pageCount++;
      onProgress({ message: `Fetching Custom Labels page ${pageCount}…`, page: pageCount, records: byApiName.size });

      const html = await requestText(next);
      const doc = parseHtml(html);
      const pageRows = extractLabelRows(doc);
      for (const record of pageRows) byApiName.set(record.apiName.toLowerCase(), record);
      onProgress({ message: `Read page ${pageCount}: ${byApiName.size} labels found…`, page: pageCount, records: byApiName.size });

      const nextUrl = findNextPageUrl(doc);
      next = nextUrl ? absoluteUrl(nextUrl) : "";
    }

    const records = [...byApiName.values()];
    console.info(`[SFSH] Custom Labels: indexed ${records.length} unique labels across ${pageCount} page(s).`);
    onProgress({ message: `Saving ${records.length} Custom Labels…`, page: pageCount, records: records.length });
    if (pageCount === 1) {
      console.warn("[SFSH] Only one Custom Labels page was detected. If Salesforce shows additional pages, inspect the page's Next pagination link.");
    }
    return records;
  }

  async function queryTooling(soql, onProgress = () => {}, batchSize, onPage = () => {}) {
    const path = `/services/data/${API_VERSION}/tooling/query/?q=${encodeURIComponent(soql)}`;
    let page = await requestJson(path, batchSize);
    const records = [...(page.records || [])];
    const total = page.totalSize;
    let guard = 0;
    onPage(page.records || []);
    onProgress({message: `Indexed ${records.length} records…`, records: records.length, total});
    while (!page.done && page.nextRecordsUrl && guard++ < 10000) {
      page = await requestJson(page.nextRecordsUrl, batchSize);
      records.push(...(page.records || []));
      onPage(page.records || []);
      onProgress({message: `Indexed ${records.length} records…`, records: records.length, total});
    }
    if (!page.done) throw new Error("Incomplete Tooling API pagination. Refresh to retry.");
    return records;
  }

  async function fetchLabels(onProgress) {
    try {
      onProgress({message: "Querying Custom Labels via Tooling API…"});
      const rows = await queryTooling("SELECT Id, Name, MasterLabel, Value, NamespacePrefix FROM ExternalString ORDER BY Name", onProgress);
      if (rows.some(r => !r.Id || !r.Name)) throw new Error("Incomplete label records");
      return rows.map(r => normalizeRecord("labels", {
        name: r.NamespacePrefix ? `${r.NamespacePrefix}__${r.Name}` : r.Name,
        apiName: r.Name, id: r.Id, description: r.MasterLabel, body: r.Value
      }));
    } catch (error) {
      console.warn("[SFSH] Label API unavailable; using Setup pagination");
      onProgress({message: "Using Custom Labels Setup fallback…"});
      return fetchAllLabelPages(onProgress);
    }
  }

  async function fetchApex(type, onProgress) {
    const isTrigger = type === "triggers";
    const object = isTrigger ? "ApexTrigger" : "ApexClass";
    const fields = isTrigger
      ? "Id, Name, Body, Status, TableEnumOrId"
      : "Id, Name, Body, ApiVersion, Status";
    const records = await queryTooling(`SELECT ${fields} FROM ${object} ORDER BY Name`, onProgress, 2000);
    return records.map(r => normalizeRecord(type, {
      name: r.Name, apiName: r.Name, body: r.Body || "",
      description: "", id: r.Id,
      // Keep Apex Classes and Triggers result rows name-only.
      // API version, active status, and trigger table are intentionally hidden.
      status: "",
      extra: "",
      url: ""
    }));
  }

  async function fetchEmailTemplates(onProgress) {
    const soql = "SELECT Id, Name, DeveloperName, Subject, Body, HtmlValue, TemplateType FROM EmailTemplate ORDER BY Name";
    const result = await requestJson(`/services/data/${API_VERSION}/query/?q=${encodeURIComponent(soql)}`);
    const records = [...(result.records || [])];
    let page = result;
    onProgress({records: records.length, total: result.totalSize});
    let guard = 0;
    while (!page.done && page.nextRecordsUrl && guard++ < 100) {
      page = await requestJson(page.nextRecordsUrl);
      records.push(...(page.records || []));
      onProgress({records: records.length, total: result.totalSize});
    }
    if (!page.done) throw new Error("Incomplete Email Template pagination.");
    return records.map(r => normalizeRecord("templates", {
      name: r.Name, apiName: r.DeveloperName || r.Name,
      body: `${r.Subject || ""}\n${r.Body || ""}\n${r.HtmlValue || ""}`,
      description: r.Subject || r.TemplateType || "",
      id: r.Id, extra: "",
      url: ""
    }));
  }

  // Remove event attributes from start tags before parsing Setup HTML.
  // Preserve quoted attribute values, comments and raw-text elements.
  // This is a targeted CSP mitigation, not a general HTML sanitizer.
  function stripTabEventAttributes(html) {
    const tokens = /<!--[\s\S]*?-->|<(script|style|textarea|title|xmp|iframe|noembed|noframes)\b(?:"[^"]*"|'[^']*'|[^'">])*?>[\s\S]*?<\/\1\s*>|<[a-z][\w:.-]*(?:"[^"]*"|'[^']*'|[^'">])*?>/gi;
    return html.replace(tokens, token => {
      if (token.startsWith("<!--")) return token;
      const head = /^<[a-z][\w:.-]*/i.exec(token)[0];
      const attrs = /\s+([^\s=/>]+)(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+))?/gy;
      let pos = head.length, out = head;
      while (pos < token.length) {
        attrs.lastIndex = pos;
        const attr = attrs.exec(token);
        if (!attr) return out + token.slice(pos);
        if (!/^on/i.test(attr[1])) out += attr[0];
        pos = attrs.lastIndex;
      }
      return out;
    });
  }

  async function fetchCustomTabs(rows, onProgress) {
    const records = new Map(rows.map(r => [r.Id.slice(0,15), {
      id:r.Id, name:r.MasterLabel || r.DeveloperName, apiName:r.DeveloperName, description:r.MasterLabel || ""
    }]));
    const key = v => safeText(v).toLowerCase().replace(/__c$/, "");
    const byName = new Map(rows.map(r => [key(r.DeveloperName), r.Id.slice(0,15)]));
    onProgress({message:"Reading tab labels from Salesforce Setup…"});
    try {
      const tabs = await requestJson(`/services/data/${API_VERSION}/tabs`);
      for (const tab of Array.isArray(tabs) ? tabs : []) {
        const id = [tab.customTabId,tab.id].map(v => String(v || "").slice(0,15)).find(v => records.has(v)) ||
          [tab.name,tab.sobjectName].map(v => byName.get(key(v))).find(Boolean);
        if (id && tab.label) {
          const r = records.get(id);
          r.description += " " + tab.label;
          r.name = tab.label;
        }
      }
    } catch (error) { console.warn("[SFSH] REST tab labels unavailable"); }
    try {
      const path = creationRoutes.customTabs[2];
      const result = await chrome.runtime.sendMessage({type:"SFSH_TAB_SETUP"});
      if (!result?.ok) throw new Error(result?.error || "Setup request failed");
      const doc = parseHtml(result.html);
      let parsedRows = 0;
      const sameOrg = host => host.replace(/\.my\.salesforce-setup\.com$/i,".my.salesforce.com").replace(/\.lightning\.(?:force|salesforce)\.com$/i,".my.salesforce.com") === new URL(result.origin).hostname;
      for (const table of doc.querySelectorAll("table")) {
        const trs = [...table.rows];
        let labelIndex = -1, apiIndex = -1;
        for (const tr of trs) {
          const cells = [...tr.cells];
          const texts = cells.map(c => safeText(c.textContent));
          const header = texts.findIndex(t => /^(tab label|tab name|label|custom tab|custom object|web tab|visualforce tab|lightning (?:component|page) tab)$/i.test(t));
          if (header >= 0 && (cells.some(c => c.tagName === "TH") || texts.some(t => /^action$/i.test(t)))) {
            labelIndex = header;
            apiIndex = texts.findIndex(t => /^(api name|developer name|tab api name)$/i.test(t));
            continue;
          }
          const links = [...tr.querySelectorAll("a[href]")];
          const candidates = links.map(a => {
            const href = a.getAttribute("href") || "";
            try {
              const u = new URL(href, result.url);
              if (!sameOrg(u.hostname) || !/^https:$/.test(u.protocol)) return null;
              const ids = href.match(/0[a-zA-Z0-9]{14}(?:[a-zA-Z0-9]{3})?(?=[^a-zA-Z0-9]|$)/g) || [];
              const id = ids.map(v => v.slice(0,15)).find(v => records.has(v)) || ids.find(v => /^0G[0-9A-Za-z]/.test(v))?.slice(0,15);
              return id ? {id, path:u.pathname+u.search, text:safeText(a.textContent)} : null;
            } catch (_) { return null; }
          }).filter(Boolean);
          const link = candidates.find(c => c.text && !/^(edit|del|delete|new)$/i.test(c.text)) || candidates.find(c => /^edit$/i.test(c.text)) || candidates[0];
          const api = apiIndex >= 0 ? texts[apiIndex] : "";
          const id = link?.id || byName.get(key(api));
          if (!id) continue;
          const label = (labelIndex >= 0 ? texts[labelIndex] : "") ||
            (link && !/^(edit|del|delete|new)$/i.test(link.text) ? link.text : "") ||
            texts.find(t => t && !/^(?:edit|del|delete|new|\s|\|)+$/i.test(t));
          if (!label) continue;
          const r = records.get(id) || {id,apiName:api || label,description:""};
          r.description += " " + (r.name || "") + " " + label;
          r.name = label;
          if (api) r.apiName = api;
          if (link && !/^(del|delete|new)$/i.test(link.text) && !/delete|remove/i.test(link.path)) r.url = link.path;
          records.set(id,r);
          parsedRows++;
        }
      }
      if (!parsedRows && rows.length) throw new Error("No tab labels found in Setup response");
    } catch (error) { throw new Error("Custom Tabs index incomplete: " + error.message + ". Refresh to retry."); }
    return [...records.values()].map(r => normalizeRecord("customTabs",r));
  }

  async function fetchNewType(type, onProgress) {
    const queries = {
      customFields: "SELECT Id, DeveloperName, NamespacePrefix, TableEnumOrId FROM CustomField ORDER BY DeveloperName",
      customTabs: "SELECT Id, DeveloperName, MasterLabel FROM CustomTab ORDER BY DeveloperName",
      flows: "SELECT Id, DeveloperName, LatestVersionId, LatestVersion.MasterLabel, LatestVersion.VersionNumber, LatestVersion.Status FROM FlowDefinition ORDER BY DeveloperName",
      validationRules: "SELECT Id, ValidationName, EntityDefinitionId, EntityDefinition.QualifiedApiName, Active, Description, ErrorMessage FROM ValidationRule ORDER BY ValidationName"
    };
    let rows;
    if (type === "recordTypes") {
      rows = [];
      let next = `/services/data/${API_VERSION}/query/?q=${encodeURIComponent("SELECT Id, Name, DeveloperName, SobjectType, IsActive FROM RecordType ORDER BY Name")}`;
      const seen = new Set();
      while (next) {
        if (seen.has(next)) throw new Error("Repeated pagination URL");
        seen.add(next);
        const page = await requestJson(next);
        rows.push(...page.records);
        onProgress({records:rows.length,total:page.totalSize});
        if (!page.done && !page.nextRecordsUrl) throw new Error("Incomplete record type query");
        next = page.done ? null : page.nextRecordsUrl;
      }
    } else {
      rows = await queryTooling(queries[type], onProgress);
    }
    let objects = new Map();
    if (type === "customFields" || type === "recordTypes") {
      onProgress({message:"Resolving object names…"});
      const keys = [...new Set(rows.map(r => r.TableEnumOrId || r.SobjectType).filter(Boolean))];
      // EntityDefinition cannot use queryMore. Resolve only referenced objects,
      // in bounded single-page queries; split further if Salesforce truncates.
      async function resolve(keys, field) {
        if (!keys.length) return;
        const values = keys.map(k => "'" + k.replace(/[^a-zA-Z0-9_]/g, "") + "'").join(",");
        const q = `SELECT DurableId, QualifiedApiName FROM EntityDefinition WHERE ${field} IN (${values}) LIMIT 200`;
        const page = await requestJson(`/services/data/${API_VERSION}/tooling/query/?q=${encodeURIComponent(q)}`);
        if (!page.done || page.records.length >= 200) {
          if (keys.length === 1) throw new Error("Object lookup exceeded single-page limit.");
          const mid = Math.ceil(keys.length / 2);
          await resolve(keys.slice(0,mid),field); await resolve(keys.slice(mid),field); return;
        }
        for (const e of page.records) {
          objects.set(e.DurableId,e); objects.set(e.QualifiedApiName,e);
          if (/^[a-zA-Z0-9]{15}(?:[a-zA-Z0-9]{3})?$/.test(e.DurableId || "")) objects.set(e.DurableId.slice(0,15),e);
        }
      }
      const ids = keys.filter(k => /^[a-zA-Z0-9]{15}(?:[a-zA-Z0-9]{3})?$/.test(k) && /^[0-9]/.test(k)).map(k => k.slice(0,15));
      const names = keys.filter(k => !(/^[a-zA-Z0-9]{15}(?:[a-zA-Z0-9]{3})?$/.test(k) && /^[0-9]/.test(k)));
      for (const [list,field] of [[ids,"DurableId"],[names,"QualifiedApiName"]]) {
        for (let i=0;i<list.length;i+=100) await resolve(list.slice(i,i+100),field);
      }
    }
    const fieldApiName = r => `${r.NamespacePrefix ? r.NamespacePrefix + "__" : ""}${r.DeveloperName}__c`;
    const entityFor = r => objects.get(r.TableEnumOrId || r.SobjectType) || objects.get((r.TableEnumOrId || r.SobjectType || "").slice(0,15));
    if (type === "customFields") {
      const global = await requestJson(`/services/data/${API_VERSION}/sobjects/`);
      const liveNames = new Set((global.sobjects || []).map(o => o.name));
      const byObject = new Map();
      for (const r of rows) {
        const name = entityFor(r)?.QualifiedApiName || r.TableEnumOrId;
        if (!liveNames.has(name)) continue;
        if (!byObject.has(name)) byObject.set(name, []);
        byObject.get(name).push(r);
      }
      const entries = [...byObject.entries()];
      const valid = []; let completed = 0;
      onProgress({message:"Checking live fields…", records:0, total:entries.length});
      for (let i=0; i<entries.length; i+=6) {
        await Promise.all(entries.slice(i,i+6).map(async ([name, candidates]) => {
          const desc = await requestJson(`/services/data/${API_VERSION}/sobjects/${encodeURIComponent(name)}/describe`);
          const fields = new Map((desc.fields || []).filter(f => f.custom).map(f => [f.name.toLowerCase(), f]));
          for (const r of candidates) {
            const f = fields.get(fieldApiName(r).toLowerCase());
            if (f) valid.push({...r, liveObject:name, liveLabel:f.label});
          }
          onProgress({message:"Checking live fields…", records:++completed, total:entries.length});
        }));
      }
      rows = valid.sort((a,b) => fieldApiName(a).localeCompare(fieldApiName(b)));
    }
    if (type === "customTabs") return fetchCustomTabs(rows, onProgress);
    return rows.filter(r => type !== "flows" || r.LatestVersionId).map(r => {
      if (type === "flows") {
        const v = r.LatestVersion || {};
        return normalizeRecord(type,{id:r.LatestVersionId,name:v.MasterLabel || r.DeveloperName,apiName:r.DeveloperName,detail:[v.VersionNumber != null ? `Version ${v.VersionNumber}` : "Latest version",v.Status].filter(Boolean).join(" · ")});
      }

      const raw = r.TableEnumOrId || r.SobjectType || r.EntityDefinitionId;
      const entity = objects.get(raw) || objects.get(raw?.slice(0,15));
      const object = r.liveObject || r.EntityDefinition?.QualifiedApiName || entity?.QualifiedApiName || raw;
      const objectKey = entity?.DurableId || raw;
      const apiName = type === "customFields" ? `${r.NamespacePrefix ? r.NamespacePrefix + "__" : ""}${r.DeveloperName}__c` : r.DeveloperName || r.ValidationName;
      return normalizeRecord(type,{id:r.Id,name:r.Name || apiName,apiName,extra:object,detail:object,objectKey,description:[r.liveLabel,r.Description,r.ErrorMessage].filter(Boolean).join(" ")});
    });
  }

  async function fetchAdditionalType(type, onProgress) {
    const queries = {
      customObjects: "SELECT DurableId, QualifiedApiName, Label, IsCustomSetting FROM EntityDefinition WHERE QualifiedApiName LIKE '%__c' ORDER BY QualifiedApiName",
      customSettings: "SELECT DurableId, QualifiedApiName, Label, IsCustomSetting, KeyPrefix FROM EntityDefinition WHERE QualifiedApiName LIKE '%__c' ORDER BY QualifiedApiName",
      queues: "SELECT Id, Name, DeveloperName FROM Group WHERE Type = 'Queue' ORDER BY Name",
      publicGroups: "SELECT Id, Name, DeveloperName FROM Group WHERE Type = 'Regular' ORDER BY Name",
      profiles: "SELECT Id, Name FROM Profile ORDER BY Name",
      permissionSets: "SELECT Id, Name, Label, NamespacePrefix FROM PermissionSet WHERE IsOwnedByProfile = false ORDER BY Name",
      permissionSetGroups: "SELECT Id, DeveloperName, MasterLabel FROM PermissionSetGroup ORDER BY DeveloperName"
    };
    let next = `/services/data/${API_VERSION}/query/?q=${encodeURIComponent(queries[type])}`;
    const records = [], seen = new Set();
    let total;
    while (next) {
      if (seen.has(next)) throw new Error("Repeated API pagination URL.");
      seen.add(next);
      const page = await requestJson(next);
      if (!Array.isArray(page.records)) throw new Error("Unexpected Salesforce query response.");
      records.push(...page.records);
      total ??= page.totalSize;
      const filtered = ["customObjects", "customSettings"].includes(type);
      onProgress({records: filtered ? records.filter(r => r.QualifiedApiName?.endsWith("__c") && Boolean(r.IsCustomSetting) === (type === "customSettings")).length : records.length, total: filtered ? undefined : total});
      if (!page.done && !page.nextRecordsUrl) throw new Error("Incomplete Salesforce query response.");
      next = page.done ? null : page.nextRecordsUrl;
    }
    return records.filter(r => !(["customObjects", "customSettings"].includes(type)) || (r.QualifiedApiName?.endsWith("__c") && Boolean(r.IsCustomSetting) === (type === "customSettings"))).map(r => {
      const name = r.QualifiedApiName || r.DeveloperName || r.Name;
      return normalizeRecord(type, {name: ["customObjects", "customSettings"].includes(type) ? (r.Label || name) : ["queues", "publicGroups"].includes(type) ? (r.Name || name) : name, apiName: name, id: r.DurableId || r.Id,
        extra: r.KeyPrefix, description: [r.Label, r.MasterLabel, r.NamespacePrefix].filter(Boolean).join(" ")});
    });
  }

  async function fetchCustomMetadataTypes(onProgress = () => {}, forRecords = false) {
    onProgress({ message: "Querying Custom Metadata type definitions…" });
    const soql = `SELECT DurableId, QualifiedApiName, Label${forRecords ? ", KeyPrefix" : ""} FROM EntityDefinition WHERE QualifiedApiName LIKE '%__mdt' ORDER BY QualifiedApiName`;
    let page = await requestJson(`/services/data/${API_VERSION}/query/?q=${encodeURIComponent(soql)}`);
    const records = [...(page.records || [])];
    const total = page.totalSize;
    onProgress({records: records.length, total});
    let guard = 0;
    while (!page.done && page.nextRecordsUrl && guard++ < 100) {
      page = await requestJson(page.nextRecordsUrl);
      records.push(...(page.records || []));
      onProgress({records: records.length, total});
    }
    if (!page.done) throw new Error("Incomplete Custom Metadata pagination.");
    return records.filter(r => r.QualifiedApiName?.endsWith("__mdt")).map(r =>
      normalizeRecord(forRecords ? "customMetadataRecords" : "customMetadata", {
        extra: r.KeyPrefix,
        name: forRecords ? (r.Label || r.QualifiedApiName) : r.QualifiedApiName, apiName: r.QualifiedApiName,
        description: r.Label || "",
        id: r.DurableId,
        url: ""
      })
    );
  }

  async function fetchSetupList(type) {
    // Setup pages vary between Salesforce Classic, Lightning and org configuration.
    // These pages are parsed defensively; unsupported pages report a useful error.
    const paths = {
      customSettings: "/lightning/setup/CustomSettings/home"
    };
    const html = await requestText(paths[type]);
    const doc = parseHtml(html);
    const rows = [];
    for (const a of doc.querySelectorAll("a[href]")) {
      const name = safeText(a.textContent);
      const href = a.getAttribute("href") || "";
      if (!name || name.length < 2 || /^(edit|delete|new|help|home)$/i.test(name)) continue;
      if (!/\/(lightning\/setup|setup\/)/i.test(href)) continue;
      rows.push(normalizeRecord(type, { name, apiName: name, id: getIdFromUrl(absoluteUrl(href)), url: absoluteUrl(href) }));
    }
    const unique = new Map();
    rows.forEach(r => unique.set(`${r.name}|${r.url}`, r));
    return [...unique.values()];
  }

  let apexProgress = null;
  let apexBodyTask = null;
  function publishApex(phase, count, total, error = "") {
    apexProgress = {phase, count, total, error};
    window.dispatchEvent(new Event("sfsh-apex-progress"));
  }
  async function indexApex(onProgress) {
    if (apexBodyTask) await apexBodyTask;
    publishApex("names", 0, 0);
    const rows = await queryTooling("SELECT Id, Name, ApiVersion, Status FROM ApexClass ORDER BY Name", u => {
      publishApex("names", u.records, u.total || apexProgress.total);
      onProgress({message: `Indexing Apex class names: ${u.records}…`});
    }, 2000);
    const records = rows.map(r => normalizeRecord("apex", {name:r.Name, apiName:r.Name, id:r.Id}));
    assertSession();
    state.cache.apex = records;
    const byId = new Map(records.map(r => [r.id, r]));
    publishApex("body", 0, records.length);
    let count = 0;
    apexBodyTask = (async () => {
      try {
        await queryTooling("SELECT Id, Body FROM ApexClass ORDER BY Name", () => {}, 2000, page => {
          for (const r of page) { const target = byId.get(r.Id); if (target) { target.body = r.Body || ""; count++; } }
          publishApex("body", count, records.length);
        });
        if (count !== records.length) throw new Error("Class list changed during indexing; refresh to retry.");
        publishApex("done", count, records.length);
        await saveCache("apex").catch(e => !invalidated && console.warn("[SFSH] Cache persistence failed"));
      } catch (e) { publishApex("error", count, records.length, e.message); }
    })().finally(() => { apexBodyTask = null; });
    return records.length;
  }

  const pending = new Map();
  const progressByType = {};
  function publishType(type, update) {
    progressByType[type] = update;
    window.dispatchEvent(new Event("sfsh-type-progress"));
  }
  function refreshType(type, onProgress = () => {}) {
    assertSession();
    if (pending.has(type)) return pending.get(type);
    publishType(type, {records: 0, loading: true});
    const task = refreshTypeImpl(type, update => {
      const previous = progressByType[type];
      const reset = update.message?.includes("fallback");
      publishType(type, {...(reset ? {} : previous), ...update, loading: true});
      onProgress(update);
    }).then(count => { publishType(type, {records: count, total: count, loading: false}); return count; })
      .catch(error => { publishType(type, {...progressByType[type], loading: false, error: error.message}); throw error; })
      .finally(() => pending.delete(type));
    pending.set(type, task);
    return task;
  }
  async function refreshTypeImpl(type, onProgress = () => {}) {
    await initialize();
    if (type === "apex") return indexApex(onProgress);
    const records = await fetchSnapshot(type, onProgress);
    assertSession();
    state.cache[type] = records;
    saveCache(type).catch(error => !invalidated && console.warn("[SFSH] Cache persistence failed"));
    return records.length;
  }

  async function fetchSnapshot(type, onProgress = () => {}) {
    let records;
    onProgress({ message: `Connecting to Salesforce: ${TYPES[type]?.label || type}…` });
    switch (type) {
      case "customFields":
      case "customTabs":
      case "flows":
      case "recordTypes":
      case "validationRules": records = await fetchNewType(type, onProgress); break;
      case "labels": records = await fetchLabels(onProgress); break;
      case "triggers": onProgress({ message: "Querying Salesforce Tooling API…" }); records = await fetchApex(type, onProgress); break;
      case "templates": onProgress({ message: "Querying Email Templates…" }); records = await fetchEmailTemplates(onProgress); break;
      case "customSettingsRecords":
        records = (await fetchAdditionalType("customSettings", onProgress)).map(r => ({...r, type, typeLabel: TYPES[type].label})); break;
      case "customObjects":
      case "customSettings":
      case "queues":
      case "publicGroups":
      case "profiles":
      case "permissionSets":
      case "permissionSetGroups": records = await fetchAdditionalType(type, onProgress); break;
      case "customMetadataRecords": records = await fetchCustomMetadataTypes(onProgress, true); break;
      case "customMetadata": records = await fetchCustomMetadataTypes(onProgress); break;
      case "flexiPages": {
        const pages = await queryTooling("SELECT Id, DeveloperName, MasterLabel FROM FlexiPage ORDER BY DeveloperName", onProgress);
        records = pages.map(r => normalizeRecord(type, {name: r.MasterLabel || r.DeveloperName, apiName: r.DeveloperName, id: r.Id}));
        break;
      }
      case "pageLayouts": {
        const layouts = await queryTooling("SELECT Id, Name, TableEnumOrId FROM Layout ORDER BY Name", onProgress);
        records = layouts.map(r => normalizeRecord(type, {name: r.Name, apiName: r.Name, id: r.Id, extra: r.TableEnumOrId}));
        break;
      }
      case "visualforce": {
        onProgress({message: "Querying Visualforce pages…"});
        const pages = await queryTooling("SELECT Id, Name, MasterLabel, Markup FROM ApexPage ORDER BY Name", onProgress);
        records = pages.map(r => normalizeRecord(type, {name: r.Name, apiName: r.Name, id: r.Id, description: r.MasterLabel, body: r.Markup}));
        break;
      }
      default: throw new Error(`Unknown metadata type: ${type}`);
    }
    return records;
  }

  // Read-only checks never publish indexing progress or replace the cache.
  async function checkChanges(type) {
    await initialize();
    const cached = state.cache[type];
    if (!cached || pending.has(type) || (type === "apex" && apexBodyTask)) return null;
    const sourceObjects = {apex:"ApexClass",triggers:"ApexTrigger",visualforce:"ApexPage",templates:"EmailTemplate"};
    if (sourceObjects[type]) {
      const object = sourceObjects[type];
      const fields = type === "templates" ? "Id, Name, DeveloperName, LastModifiedDate" : "Id, Name, LastModifiedDate";
      const query = `SELECT ${fields} FROM ${object} ORDER BY Name`;
      let rows;
      if (type !== "templates") rows = await queryTooling(query);
      else {
        rows = []; let next = `/services/data/${API_VERSION}/query/?q=${encodeURIComponent(query)}`;
        const seen = new Set();
        while (next) {
          if (seen.has(next)) throw new Error("Repeated change-check page");
          seen.add(next); const page = await requestJson(next);
          if (!Array.isArray(page.records) || (!page.done && !page.nextRecordsUrl)) throw new Error("Incomplete change check");
          rows.push(...page.records); next = page.done ? null : page.nextRecordsUrl;
        }
      }
      const old = new Map(cached.map(r => [r.id.slice(0,15),r]));
      if (rows.length !== cached.length) return true;
      if (!refreshedAt[type] || rows.some(r => !Number.isFinite(Date.parse(r.LastModifiedDate)))) throw new Error("Modification timestamps unavailable");
      return rows.some(r => { const prior = old.get(r.Id.slice(0,15)); return !prior || prior.name !== r.Name || (type === "templates" && prior.apiName !== (r.DeveloperName || r.Name)) || Date.parse(r.LastModifiedDate) > refreshedAt[type]; });
    }
    const live = await fetchSnapshot(type);
    // Compare indexed fields, ignoring ordering and UI-specific navigation URLs.
    const signature = records => records.map(r => JSON.stringify([r.id?.slice(0,15),r.name,r.apiName,r.description,r.body,r.status,r.extra,r.detail,r.objectKey])).sort();
    const before = signature(cached), after = signature(live);
    return before.length !== after.length || before.some((v,i) => v !== after[i]);
  }

  let initPromise;
  async function initialize() {
    if (!state.initialized) await (initPromise ||= loadCache().catch(error => { initPromise = null; throw error; }));
    return Object.keys(state.cache).length > 0;
  }

  function search(type, term, mode = "both") {
    const needle = safeText(term).toLowerCase();
    if (!needle) return [];
    const records = state.cache[type] || [];
    return records.filter(r => {
      const nameMatch = `${r.name} ${r.apiName} ${type === "customTabs" ? r.description : ""}`.toLowerCase().includes(needle);
      const contentMatch = `${r.description} ${r.body} ${r.extra}`.toLowerCase().includes(needle);
      return mode === "names" ? nameMatch : mode === "contents" ? contentMatch : nameMatch || contentMatch;
    }).slice(0, 200);
  }

  async function ensureType(type, onProgress = () => {}) {
    assertSession();
    if (!state.initialized) await initialize();
    const scopeResult=await chrome.runtime.sendMessage({type:"SFSH_CACHE_SCOPE"});
    assertSession();
    if(!scopeResult?.ok)throw new Error(scopeResult?.error || "Metadata session validation unavailable. Try Refresh.");
    if(scopeResult.scope!==cacheScope){state.cache={};throw new Error("Salesforce session changed or unavailable. Reload Salesforce to continue.");}
    if (!Array.isArray(state.cache[type])) {
      await refreshType(type, onProgress);
    }
    assertSession();
    return state.cache[type] || [];
  }

  // Explicit listing routes, never the generic Classic Setup shell.
  // Only Lightning App Builder has no Classic destination.
  // Prefer native Classic Setup menu links when present in the current page.
  const creationRoutes = {
    apex: ["Apex Class", "ApexClasses", "/01p?setupid=ApexClasses"],
    triggers: ["Apex Trigger", "ApexTriggers", "/setup/build/allTriggers.apexp?retURL=%2Fui%2Fsetup%2FSetup%3Fsetupid%3DDevToolsIntegrate&setupid=ApexTriggers"],
    labels: ["Custom Label", "ExternalStrings", "/101?setupid=ExternalStrings"],
    customMetadata: ["Custom Metadata Type", "CustomMetadata", "/_ui/platform/ui/schema/wizard/entity/CustomMetadataTypeListPage?retURL=%2Fui%2Fsetup%2FSetup%3Fsetupid%3DDevToolsIntegrate&setupid=CustomMetadata"],
    customObjects: ["Custom Object", "ObjectManager", "/p/setup/custent/CustomObjectsPage?retURL=%2Fui%2Fsetup%2FSetup%3Fsetupid%3DDevTools&setupid=CustomObjects"],
    customSettings: ["Custom Setting", "CustomSettings", "/setup/ui/listCustomSettings.apexp?setupid=CustomSettings"],
    customTabs: ["Custom Tab", "CustomTabs", "/setup/ui/customtabs.jsp?setupid=CustomTabs&retURL=%2Fui%2Fsetup%2FSetup%3Fsetupid%3DDevTools"],
    templates: ["Email Template", "CommunicationTemplatesEmail", "/00X?setupid=CommunicationTemplatesEmail"],
    flexiPages: ["Lightning Page", "FlexiPageList", null],
    flows: ["Flow", "Flows", "/300?setupid=Flows"],
    permissionSetGroups: ["Permission Set Group", "PermSetGroups", "/_ui/perms/ui/setup/PermSetGroupsPage?setupid=PermSetGroups&retURL=%2Fui%2Fsetup%2FSetup%3Fsetupid%3DUsers"],
    permissionSets: ["Permission Set", "PermissionSetListView", "/0PS?setupid=PermSets"],
    profiles: ["Profile", "EnhancedProfiles", "/00e?setupid=EnhancedProfiles"],
    publicGroups: ["Public Group", "PublicGroups", "/p/own/OrgPublicGroupsPage/d?retURL=%2Fui%2Fsetup%2FSetup%3Fsetupid%3DUsers&setupid=PublicGroups"],
    queues: ["Queue", "Queues", "/p/own/OrgQueuesPage/d?retURL=%2Fui%2Fsetup%2FSetup%3Fsetupid%3DUsers&setupid=Queues"],
    visualforce: ["Visualforce Page", "ApexPages", "/066?setupid=ApexPages"]
  };
  function creationShortcut(type) {
    if (!Object.hasOwn(creationRoutes, type)) return null;
    const [label, section, classicPath] = creationRoutes[type];
    const lightning = isLightningInterface();
    const path = `/lightning/setup/${section}/home`;
    const host = location.hostname.replace(/\.my\.salesforce(?:-setup)?\.com$/, ".lightning.force.com");
    let nativePath = classicPath;
    if (!lightning && classicPath && !["triggers","customMetadata","customObjects","customTabs","permissionSetGroups","publicGroups","queues"].includes(type)) {
      const setupId = new URL(classicPath, orgBase()).searchParams.get("setupid");
      for (const link of document.querySelectorAll("a[href]")) {
        try {
          const u = new URL(link.getAttribute("href"), orgBase());
          if (u.origin === orgBase() && u.searchParams.get("setupid") === setupId && !u.pathname.startsWith("/lightning/") && !/\/ui\/setup\/Setup$/i.test(u.pathname) && !u.searchParams.has("id") && !/\/[a-zA-Z0-9]{15,18}$/.test(u.pathname) && !/edit|new|delete/i.test(u.pathname)) {
            nativePath = u.pathname + u.search; break;
          }
        } catch (_) {}
      }
    }
    const url = !lightning && nativePath ? absoluteUrl(nativePath) : !lightning ? `https://${host}${path}` : absoluteUrl(path);
    return {label, url};
  }

  function navigationUrl(record) {
    const lightning = isLightningInterface();
    if (["flows","customFields","customTabs","recordTypes","validationRules"].includes(record.type)) {
      if (!/^[a-zA-Z0-9]{15}(?:[a-zA-Z0-9]{3})?$/.test(record.id)) return "";
      const id = record.id.slice(0,15);
      if (record.type === "flows") {
        const host = location.hostname.replace(/\.my\.salesforce(?:-setup)?\.com$/, ".lightning.force.com");
        return `https://${host}/builder_platform_interaction/flowBuilder.app?flowId=${id}`;
      }
      if (record.type === "customTabs") {
        const path = record.url || `/${id}`;
        return absoluteUrl(lightning ? `/lightning/setup/CustomTabs/page?address=${encodeURIComponent(path)}` : path);
      }
      const section = {customFields:"FieldsAndRelationships",recordTypes:"RecordTypes",validationRules:"ValidationRules"}[record.type];
      const key = record.objectKey;
      if (!key) return "";
      if (record.type === "recordTypes" && !lightning) {
        const custom = /^01I[a-zA-Z0-9]{12}(?:[a-zA-Z0-9]{3})?$/.test(key);
        const object = record.extra || key;
        if (!custom && /__(c|mdt|x|e)$/.test(object)) return "";
        const params = new URLSearchParams({id, type:custom ? key.slice(0,15) : object, setupid:custom ? "CustomObjects" : object + "Records"});
        return absoluteUrl(`/setup/ui/recordtypefields.jsp?${params}`);
      }
      return absoluteUrl(lightning ? `/lightning/setup/ObjectManager/${encodeURIComponent(key)}/${section}/${id}/view` : `/${id}`);
    }
    if (record.type === "flexiPages" || record.type === "pageLayouts") {
      if (!/^[a-zA-Z0-9]{15}(?:[a-zA-Z0-9]{3})?$/.test(record.id || "")) return "";
      const id = record.id.slice(0, 15);
      if (record.type === "flexiPages") {
        const host = location.hostname.replace(/\.my\.salesforce(?:-setup)?\.com$/, ".lightning.force.com");
        return `https://${host}/visualEditor/appBuilder.app?pageId=${id}`;
      }
      const object = record.extra;
      if (!object) return "";
      const custom = /^01I[a-zA-Z0-9]{12}(?:[a-zA-Z0-9]{3})?$/.test(object);
      const objectType = custom ? object.slice(0,15) : object;
      const params = new URLSearchParams({type: objectType, lid: id});
      if (custom) params.set("retURL", `/${objectType}`);
      else {
        params.set("retURL", `/ui/setup/layout/PageLayouts?type=${encodeURIComponent(objectType)}&setupid=${encodeURIComponent(objectType + "Layouts")}`);
        params.set("setupid", objectType + "Layouts");
      }
      const path = `/layouteditor/layoutEditor.apexp?${params}`;
      return absoluteUrl(lightning ? `/lightning/setup/ObjectManager/${encodeURIComponent(record.extra)}/PageLayouts/${id}/view` : path);
    }
    if (["customMetadataRecords", "customSettingsRecords"].includes(record.type)) {
      if (!/^[a-zA-Z0-9]{3}$/.test(record.extra || "")) return "";
      const metadata = record.type === "customMetadataRecords";
      const section = metadata ? "CustomMetadata" : "CustomSettings";
      const params = new URLSearchParams({id: record.extra, setupid: section});
      if (!metadata && /^01I[a-zA-Z0-9]{12}(?:[a-zA-Z0-9]{3})?$/.test(record.id || "")) params.set("retURL", `/setup/ui/viewCustomSettings.apexp?id=${record.id.slice(0,15)}`);
      const path = metadata ? `/${record.extra}?setupid=CustomMetadata` : `/setup/ui/listCustomSettingsData.apexp?${params}`;
      return absoluteUrl(lightning ? `/lightning/setup/${section}/page?address=${encodeURIComponent(path)}` : path);
    }
    if (["queues", "publicGroups"].includes(record.type)) {
      if (!/^[a-zA-Z0-9]{15}(?:[a-zA-Z0-9]{3})?$/.test(record.id || "")) return "";
      const id = record.id.slice(0, 15);
      const path = record.type === "queues" ? `/p/own/Queue/d?id=${id}&setupid=Queues` : record.type === "publicGroups" ? `/setup/own/groupdetail.jsp?id=${id}&setupid=PublicGroups` : `/setup/ui/listCustomSettingsData.apexp?setupid=CustomSettings&id=${id}`;
      const section = record.type === "queues" ? "Queues" : record.type === "publicGroups" ? "PublicGroups" : "CustomSettings";
      return absoluteUrl(lightning ? `/lightning/setup/${section}/page?address=${encodeURIComponent(path)}` : path);
    }
    const routes = {templates: "CommunicationTemplatesEmail", profiles: "Profiles", permissionSets: "PermSets", permissionSetGroups: "PermSetGroups", customSettings: "CustomSettings", queues: "Queues", publicGroups: "PublicGroups", visualforce: "ApexPages"};
    if (record.type === "customObjects" || Object.hasOwn(routes, record.type)) {
      if (!/^[a-zA-Z0-9]{15}(?:[a-zA-Z0-9]{3})?$/.test(record.id || "")) return "";
      if (!lightning) return absoluteUrl(`/${record.id}`);
      if (record.type === "customObjects") return absoluteUrl(`/lightning/setup/ObjectManager/${record.id}/Details/view`);
      return absoluteUrl(`/lightning/setup/${routes[record.type]}/page?address=${encodeURIComponent(`/${record.id}`)}`);
    }
    if (record.type === "customMetadata") {
      if (!/^01I[a-zA-Z0-9]{12}(?:[a-zA-Z0-9]{3})?$/.test(record.id || "")) return "";
      const lightning = isLightningInterface();
      return absoluteUrl(lightning ? `/lightning/setup/CustomMetadata/page?address=${encodeURIComponent(`/${record.id}`)}` : `/${record.id}`);
    }
    // Open the selected Apex metadata record, not the Apex Classes home page.
    if ((record.type === "apex" || record.type === "triggers") && record.id) {
      const isLightning = isLightningInterface();
      if (isLightning) {
        const setupPage = record.type === "triggers" ? "ApexTriggers" : "ApexClasses";
        return absoluteUrl(`/lightning/setup/${setupPage}/page?address=${encodeURIComponent(`/${record.id}`)}`);
      }
      return absoluteUrl(`/${record.id}`);
    }
    if (record.type === "labels") {
      let path = "";
      if (record.url) { try { const u = new URL(record.url, orgBase()); path = u.pathname + u.search; if (u.pathname.startsWith("/lightning/")) path = u.searchParams.get("address") || ""; } catch (_) {} }
      if (!path && /^[a-zA-Z0-9]{15}(?:[a-zA-Z0-9]{3})?$/.test(record.id || "")) path = `/${record.id}`;
      if (!path.startsWith("/") || path.startsWith("//") || path.startsWith("/lightning/")) return "";
      return absoluteUrl(lightning ? `/lightning/setup/ExternalStrings/page?address=${encodeURIComponent(path)}` : path);
    }
    if (record.url) return absoluteUrl(record.url);
    if (record.id) return absoluteUrl(`/${record.id}`);
    const setup = {
      labels: "/lightning/setup/ExternalStrings/home",
      templates: "/lightning/setup/CommunicationTemplatesEmail/home",
      customMetadata: "/lightning/setup/CustomMetadata/home",
      customSettings: "/lightning/setup/CustomSettings/home",
      apex: "/lightning/setup/ApexClasses/home",
      triggers: "/lightning/setup/ApexTriggers/home"
    };
    return absoluteUrl(setup[record.type] || "/lightning/setup/SetupOneHome/home");
  }

  function validateNavigation(value, depth=0) {
    if(!value||value.length>8192||depth>3||/[\\\x00-\x20]/.test(value)) return "";
    try {const u=new URL(value,orgBase()); const source=salesforceOrg(location.href), target=salesforceOrg(u.href);
      if(!source||!target||source.org!==target.org||u.hash) return "";
      if(!/^\/(?:[a-zA-Z0-9]{3}|[a-zA-Z0-9]{15}(?:[a-zA-Z0-9]{3})?|lightning\/setup\/[a-zA-Z0-9_/%.-]+|(?:setup|p|_ui|ui)\/[a-zA-Z0-9_/.%-]+|layouteditor\/layoutEditor\.apexp|visualEditor\/appBuilder\.app|builder_platform_interaction\/flowBuilder\.app)$/.test(u.pathname)||/%(?:2e|2f|5c)/i.test(u.pathname)) return "";
      if(new Set([...u.searchParams.keys()].map(k=>k.toLowerCase())).size!==[...u.searchParams].length)return "";
      for(const [k,v] of u.searchParams) {if(/^(address|retURL)$/i.test(k)){if(!v.startsWith('/')||v.startsWith('//')||!validateNavigation(v,depth+1))return "";} else if(!/^(id|type|setupid|lid|pageId|flowId)$/i.test(k)||! /^[a-zA-Z0-9_]+$/.test(v)) return "";}
      return u.href;
    }catch{return "";}
  }
  async function clearMetadataCache(){await initialize(); if(pending.size||apexBodyTask)throw new Error("Wait for indexing to finish before clearing cache."); const r=await chrome.runtime.sendMessage({type:"SFSH_CACHE_CLEAR",scope:cacheScope}); if(!r?.ok)throw new Error(r?.error||"Cache clear failed");}
  window.SFSH = {
    TYPES, invalidateCache: scope=>{if(scope===null||scope!==cacheScope){invalidated=true;sessionController.abort();state.cache={};cacheScope=null;return true;}return false;}, initialize, ensureType, refreshType, checkChanges, search, navigationUrl: r=>validateNavigation(navigationUrl(r)), creationShortcut: t=>{const r=creationShortcut(t); if(!r)return null; const url=validateNavigation(r.url);return url?{...r,url}:null;}, clearMetadataCache,
    getApexProgress: () => apexProgress,
    getTypeProgress: () => ({...progressByType}),
    getCacheStatus: () => ({
      types: Object.fromEntries(Object.entries(state.cache).map(([k,v]) => [k, v.length])),
      lastRefresh: state.lastRefresh
    })
  };
})();