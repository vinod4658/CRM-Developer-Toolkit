(() => {
  "use strict";

  const PANEL_ID = "sfsh-panel";
  let debounceTimer = null;
  let requestSequence = 0;
  let sessionUnavailable = false;
  let selectedType = "apex";
  let searchMode = "both";
  const checks = new Map(), changeStates = new Map(), manual = new Set();

  const $ = (selector, root = document) => root.querySelector(selector);

  function create(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  }

  const paths = {sun:'<circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l2 2m10 10 2 2M5 19l2-2M17 7l2-2"/>',moon:'<path d="M20 15A9 9 0 0 1 9 4a9 9 0 1 0 11 11Z"/>',close:'<path d="m6 6 12 12M18 6 6 18"/>',search:'<circle cx="10" cy="10" r="6"/><path d="m15 15 6 6"/>',refresh:'<path d="M20 8a8 8 0 1 0 0 8M20 3v5h-5"/>',arrow:'<path d="M7 17 17 7M7 7h10v10"/>',code:'<path d="m8 6-6 6 6 6m8-12 6 6-6 6m-2-16-4 20"/>',users:'<circle cx="12" cy="8" r="4"/><path d="M4 21v-2a8 8 0 0 1 16 0v2"/>',tag:'<path d="M3 3h9l9 9-9 9-9-9Z"/><circle cx="8" cy="8" r="1"/>',file:'<path d="M5 3h9l5 5v13H5Z M14 3v6h5M8 13h8m-8 4h8"/>',layers:'<path d="m12 3 10 6-10 6L2 9Zm-10 12 10 6 10-6"/>',shield:'<path d="m12 3 8 3v6c0 5-8 9-8 9s-8-4-8-9V6Z"/>',mail:'<rect x="3" y="5" width="18" height="14" rx="2"/><path d="m3 6 9 7 9-7"/>'};
  const glyph = name => `<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths[name] || paths.file}</svg>`;
  function staticMarkup(target, markup) {
    const stack=[target]; const svgNS="http://www.w3.org/2000/svg";
    for(const token of markup.match(/<[^>]+>|[^<]+/g)||[]) {
      if(token.startsWith("</")){if(stack.length>1)stack.pop();continue;}
      if(!token.startsWith("<")){stack.at(-1).append(document.createTextNode(token));continue;}
      const m=/^<([a-zA-Z][\w-]*)/.exec(token);if(!m)throw new Error("Invalid static markup");
      const tag=m[1];if(!["header","img","div","button","span","select","input","svg","circle","path","rect"].includes(tag))throw new Error("Invalid static tag");
      const el=tag==="svg"||stack.at(-1).namespaceURI===svgNS?document.createElementNS(svgNS,tag):document.createElement(tag);
      for(const a of token.slice(m[0].length).matchAll(/([\w-]+)(?:="([^"]*)")?/g)){if(a[1].startsWith("on"))throw new Error("Invalid attribute");el.setAttribute(a[1],a[2]??"");}
      stack.at(-1).append(el);if(!token.endsWith("/>")&&! ["img","input"].includes(tag))stack.push(el);
    }
  }
  function setMarkup(target,markup){target.replaceChildren();staticMarkup(target,markup);}
  const typeIcon = type => ({apex:'code',triggers:'code',labels:'tag',profiles:'users',publicGroups:'users',queues:'users',permissionSets:'shield',permissionSetGroups:'shield',templates:'mail',customObjects:'layers',customMetadata:'layers',customMetadataRecords:'layers',customSettings:'layers',customSettingsRecords:'layers',flexiPages:'layers',pageLayouts:'layers',visualforce:'code',customFields:'file',customTabs:'layers',flows:'layers',recordTypes:'tag',validationRules:'shield'}[type] || 'file');
  const authPage = () => /^\/(?:secur\/(?:logout|login)(?:\.jsp)?|login(?:\.jsp)?)(?:\/|$)/i.test(location.pathname);
  function stopForSession(error) {
    const message = String(error?.message || error || "");
    if (!sessionUnavailable && !/^(?:Salesforce session changed(?: or unavailable)?[.;] Reload Salesforce to continue\.|Salesforce session changed; reload the page\.|Salesforce session expired|No Salesforce session\.?|Salesforce rejected the browser session for API access \(INVALID_SESSION_ID\).*)$/i.test(message)) return false;
    sessionUnavailable = true;
    ++requestSequence;
    clearTimeout(debounceTimer);
    checks.clear(); changeStates.clear();
    window.SFSH.invalidateCache(null);
    $("#sfsh-results")?.replaceChildren();
    setStatus("Salesforce session unavailable. Reload Salesforce to continue.", "error");
    return true;
  }
  function injectPanel() {
    if (authPage() || sessionUnavailable) return;
    if (document.getElementById(PANEL_ID)) return;
    document.getElementById("sfsh-dock-stack")?.remove();
    document.getElementById("sfsh-dock-tab")?.remove();

    // Only mount on Salesforce application hosts, independently of Setup.
    if (!/(?:\.my\.salesforce-setup\.com|\.my\.salesforce\.com|\.lightning\.force\.com|\.salesforce\.com)$/i.test(location.hostname) || /^(login|test|help|developer|www)\.salesforce\.com$/i.test(location.hostname)) return;

    const panel = create("section");
    panel.id = PANEL_ID;
    setMarkup(panel, `
      <header class="sfsh-header"><img class="sfsh-logo" alt=""/><div class="sfsh-heading">CRM Developer Toolkit</div><button type="button" id="sfsh-settings" aria-label="Settings" title="Settings" aria-expanded="false">⚙</button><button type="button" id="sfsh-theme" aria-label="Switch to dark mode">${glyph('moon')}</button><button type="button" id="sfsh-dock-toggle" title="Close search panel" aria-label="Close search panel">${glyph('close')}</button></header>
      <div class="sfsh-body">
      <div class="sfsh-select-row">
        <div class="sfsh-select-wrap"><span id="sfsh-type-icon">${glyph("code")}</span><select id="sfsh-category" aria-label="Select metadata type"></select></div>
        <button type="button" id="sfsh-refresh" title="Refresh metadata" aria-label="Refresh metadata">${glyph("refresh")}<span class="sfsh-change-badge" title="Changes detected, Please click refresh icon to refresh metadata" hidden>!</span></button>
      </div>
      <div class="sfsh-search-wrap">${glyph("search")}<input id="sfsh-search" type="search" autocomplete="off" aria-label="Search metadata" placeholder="Enter search text..."></div>
      <div id="sfsh-settings-menu" hidden><button type="button" id="sfsh-clear-cache">Clear Metadata Cache</button></div><div id="sfsh-status" class="sfsh-status" role="status"></div>
      <div class="sfsh-progress-row"><div id="sfsh-progress" class="sfsh-progress" role="progressbar" aria-label="Metadata indexing" aria-valuemin="0" aria-valuemax="100"><span></span></div><span id="sfsh-percent">0%</span></div>
      <div id="sfsh-results" role="list"></div></div>
    `);

    panel.classList.add("sfsh-sidebar-widget", "sfsh-docked");
    panel.hidden = true;
    document.body.appendChild(panel);
    $(".sfsh-logo", panel).src = chrome.runtime.getURL("icons/icon48.png");
    const themeButton = $("#sfsh-theme", panel);
    const pref = sfshPreferenceKeys(location.href);
    if (!pref) { panel.remove(); return; }
    let themeChanged = false;
    function applyTheme(dark) {
      panel.classList.toggle("sfsh-dark", dark);
      setMarkup(themeButton, glyph(dark ? "sun" : "moon"));
      themeButton.title = dark ? "Switch to light mode" : "Switch to dark mode";
      themeButton.setAttribute("aria-label", themeButton.title);
    }
    chrome.storage.local.get(pref.theme).then(saved => { if (!themeChanged) applyTheme(saved[pref.theme] === "dark"); }).catch(()=>console.warn("[SFSH] Preference unavailable"));
    themeButton.addEventListener("click", () => { themeChanged = true; const dark = !panel.classList.contains("sfsh-dark"); applyTheme(dark); chrome.storage.local.set({[pref.theme]:dark ? "dark" : "light"}).catch(()=>console.warn("[SFSH] Preference unavailable")); });
    const tab = create("button");
    tab.title = "CRM Developer Toolkit";
    tab.setAttribute("aria-label", "Metadata Search");
    setMarkup(tab, '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" aria-hidden="true"><circle cx="10" cy="10" r="6"/><path d="m15 15 6 6"/></svg>');
    tab.id = "sfsh-dock-tab";
    tab.type = "button";
    tab.setAttribute("aria-controls", PANEL_ID);
    tab.setAttribute("aria-expanded", "false");
    const stack = create("div");
    stack.id = "sfsh-dock-stack";
    stack.appendChild(tab);
    document.body.appendChild(stack);
    function setOpened(opened, restoreFocus = true) {
      panel.hidden = !opened;
      tab.setAttribute("aria-expanded", String(opened));
      if (opened) { $("#sfsh-search", panel).focus(); updateProgress(); if (window.SFSH.getCacheStatus().types[selectedType] === undefined && !window.SFSH.getTypeProgress()[selectedType]?.loading && !sessionUnavailable) runSearch(); checkSelected(); }
      else if (restoreFocus) tab.focus();
    }
    let position = 0.4, drag = null, suppressClick = false, positionChanged = false;
    function place() {
      const top = Math.round(position * Math.max(0, innerHeight - stack.offsetHeight));
      stack.style.top = `${top}px`;
      panel.style.top = `${Math.min(top, Math.max(0, innerHeight - Math.min(360, innerHeight)))}px`;
      panel.style.maxHeight = `calc(100vh - ${parseInt(panel.style.top, 10) + 8}px)`;
    }
    chrome.storage.local.get(pref.position).then(saved => {
      if (!drag && !positionChanged && Number.isFinite(saved[pref.position])) { position = Math.max(0, Math.min(1, saved[pref.position])); place(); }
    }).catch(()=>console.warn("[SFSH] Preference unavailable"));
    window.addEventListener("resize", place);
    const dockResize = new ResizeObserver(place);
    dockResize.observe(stack);
    tab.addEventListener("pointerdown", e => {
      if (e.button !== 0) return;
      drag = { y: e.clientY, top: tab.getBoundingClientRect().top, moved: false };
      suppressClick = false;
      tab.setPointerCapture(e.pointerId);
    });
    tab.addEventListener("pointermove", e => {
      if (!drag) return;
      const delta = e.clientY - drag.y;
      if (Math.abs(delta) > 4) drag.moved = true;
      if (!drag.moved) return;
      position = Math.max(0, Math.min(1, (drag.top + delta) / Math.max(1, innerHeight - stack.offsetHeight)));
      place();
    });
    function finishDrag() {
      if (!drag) return;
      suppressClick = drag.moved;
      if (drag.moved) { positionChanged = true; chrome.storage.local.set({[pref.position]: position}).catch(()=>console.warn("[SFSH] Preference unavailable")); }
      drag = null;
    }
    tab.addEventListener("pointerup", finishDrag);
    tab.addEventListener("pointercancel", finishDrag);
    tab.addEventListener("click", e => {
      if (suppressClick && e.detail !== 0) { suppressClick = false; return; }
      setOpened(panel.hidden); place();
    });
    // Capture trusted outside clicks without interfering with Salesforce handlers.
    // Keep the entire dock stack (including coverage controls) exempt.
    function dismissOutside(event) {
      if (!event.isTrusted || panel.hidden || !panel.isConnected) return;
      const path = event.composedPath();
      if (path.includes(panel) || path.includes(stack)) return;
      setOpened(false, false);
    }
    window.addEventListener("pointerdown", dismissOutside, true);
    window.addEventListener("click", dismissOutside, true);
    chrome.runtime.onMessage.addListener((m, sender) => {
      if (sender.id === chrome.runtime.id && m?.type === "SFSH_DISMISS_PANEL" && !panel.hidden && panel.isConnected) setOpened(false, false);
    });
    chrome.storage.onChanged.addListener((changes, area) => {
      if (area !== "local" || !panel.isConnected) return;
      if (Object.hasOwn(changes, pref.theme)) { themeChanged = true; applyTheme(changes[pref.theme].newValue === "dark"); }
      if (Object.hasOwn(changes, pref.position) && !drag) {
        positionChanged = true;
        const value = changes[pref.position].newValue;
        position = Number.isFinite(value) ? Math.max(0, Math.min(1, value)) : 0.4; place();
      }
    });
    place();
    $("#sfsh-dock-toggle", panel).addEventListener("click", () => setOpened(false));
    panel.addEventListener("keydown", event => {
      if (event.key === "Escape") { event.stopPropagation(); setOpened(false); }
    });

    const category = $("#sfsh-category", panel);
    for (const [value, info] of Object.entries(window.SFSH.TYPES).sort((a,b) => a[1].label.localeCompare(b[1].label))) {
      const option = create("option", "", info.label);
      option.value = value;
      category.appendChild(option);
    }

    category.value = selectedType;
    if (category) {
      category.addEventListener("change", () => {
        selectedType = category.value;
        setMarkup($("#sfsh-type-icon", panel), glyph(typeIcon(selectedType)));
        clearTimeout(debounceTimer);
        searchInput.value = "";
        runSearch();
        checkSelected();
      });
    }
    const searchInput = $("#sfsh-search", panel);
    if (searchInput) {
      searchInput.addEventListener("input", () => {
        clearTimeout(debounceTimer);
        ++requestSequence;
        $("#sfsh-results")?.replaceChildren();
        debounceTimer = setTimeout(runSearch, 180);
      });
    }
    const settings = $("#sfsh-settings",panel), menu = $("#sfsh-settings-menu",panel);
    settings.addEventListener("click", e => { if (!e.isTrusted) return; menu.hidden = !menu.hidden; settings.setAttribute("aria-expanded", String(!menu.hidden)); });
    chrome.runtime.onMessage.addListener(m => { if (m?.type === "SFSH_CACHE_INVALIDATED" && window.SFSH.invalidateCache(m.scope)) { stopForSession("Salesforce session changed; reload the page."); } });
    $("#sfsh-clear-cache",panel).addEventListener("click",async e=>{if(!e.isTrusted||!confirm("Clear metadata cache for this session and reload?"))return;try{await window.SFSH.clearMetadataCache();location.reload();}catch(err){setStatus(err.message,"error");}});
    const refreshButton = $("#sfsh-refresh", panel);
    if (refreshButton) refreshButton.addEventListener("click", refreshCurrentType);

    window.addEventListener("sfsh-apex-progress", () => {
      updateProgress();
      if (selectedType === "apex" && window.SFSH.getApexProgress()?.phase !== "names") renderApex();
    });
    window.addEventListener("sfsh-type-progress", updateProgress);
    runSearch();
  }

  function renderApex() {
    if (sessionUnavailable) return false;
    const p = window.SFSH.getApexProgress();
    if (!p || p.phase === "names") return false;
    const term = $("#sfsh-search")?.value.trim() || "";
    const results = window.SFSH.search("apex", term, searchMode);
    if (term) renderResults(results); else $("#sfsh-results")?.replaceChildren();
    const prefix = `${p.total} class names indexed${term ? ` · ${results.length} results` : ""}`;
    setStatus(p.phase === "body" ? `${prefix} · Source code: ${p.count}/${p.total}` : p.phase === "error" ? `${prefix} · Source search incomplete: ${p.error}` : `${prefix} · Source code indexed`, p.phase === "error" ? "error" : "", p.phase === "body");
    return true;
  }

  function updateProgress() {
    if (sessionUnavailable) return;
    const cache = window.SFSH.getCacheStatus().types;
    const updates = window.SFSH.getTypeProgress();
    const apex = window.SFSH.getApexProgress();
    const category = $("#sfsh-category");
    if (!category) return;
    for (const option of category.options) {
      const type = option.value, u = updates[type];
      const count = type === "apex" && apex ? (apex.phase === "names" ? apex.count : apex.total) : u?.records ?? cache[type];
      option.textContent = window.SFSH.TYPES[type].label + (count === undefined ? "" : ` [${count}]`);
    }
    const u = updates[selectedType];
    let percent = 0, unknown = false, error = u?.error;
    if (selectedType === "apex" && apex && !error) {
      error = apex.phase === "error" ? apex.error : null;
      if (apex.phase === "done") percent = 100;
      else if (apex.phase === "names") { unknown = !apex.total; percent = apex.total ? Math.min(49, Math.floor(50 * apex.count / apex.total)) : 0; }
      else percent = Math.min(99, 50 + Math.floor(50 * apex.count / Math.max(1, apex.total)));
    } else if (u?.loading) {
      unknown = !Number.isFinite(u.total) || u.total <= 0;
      percent = unknown ? 0 : Math.min(99, Math.floor(100 * (u.records || 0) / u.total));
    } else if (!error && cache[selectedType] !== undefined) percent = 100;
    const bar = $("#sfsh-progress");
    bar.classList.toggle("indeterminate", unknown && !error);
    bar.classList.toggle("complete", percent === 100 && !error);
    bar.classList.toggle("failed", Boolean(error));
    bar.firstElementChild.style.width = unknown ? "38%" : `${percent}%`;
    if (unknown || error) bar.removeAttribute("aria-valuenow"); else bar.setAttribute("aria-valuenow", String(percent));
    $("#sfsh-percent").textContent = error ? "!" : unknown ? "—" : `${percent}%`;
    const button = $("#sfsh-refresh");
    const indexing = Boolean(manual.has(selectedType) || u?.loading || (selectedType === "apex" && apex && ["names","body"].includes(apex.phase)));
    const change = changeStates.get(selectedType);
    button.disabled = indexing;
    button.classList.toggle("sfsh-spinning", indexing || change === "checking");
    button.querySelector(".sfsh-change-badge").hidden = indexing || change !== "changed";
    button.title = indexing ? "Indexing metadata. Please wait..." : change === "checking" ? "Checking for metadata changes. Click to refresh manually." : change === "error" ? "Unable to check for changes. Click to refresh manually." : change === "changed" ? "Changes detected, Please click refresh icon to refresh metadata" : "Refresh metadata";
    button.setAttribute("aria-label", button.title);
    bar.title = error || (unknown ? "Indexing: total not available" : `${percent}% indexed`);
  }

  function setStatus(message, kind = "", loading = false) {
    const status = $("#sfsh-status");
    if (!status) return;
    status.textContent = kind === "error" ? message : "";
    status.className = kind === "error" ? "sfsh-status error" : "sfsh-status";
    updateProgress();
  }

  function reportProgress() { updateProgress(); }

  function renderResults(results) {
    const container = $("#sfsh-results");
    container.replaceChildren();

    if (!results.length) {
      container.appendChild(create("div", "sfsh-result-count", "0 matching results"));
      container.appendChild(create("div", "sfsh-empty", "No matching metadata found."));
      const type = selectedType;
      const term = $("#sfsh-search")?.value.trim();
      const progress = window.SFSH.getTypeProgress()[type];
      const apex = window.SFSH.getApexProgress();
      const ready = window.SFSH.getCacheStatus().types[type] !== undefined && !progress?.loading && !progress?.error && (type !== "apex" || !apex || apex.phase === "done") && !$("#sfsh-refresh")?.disabled && !["checking","changed","error"].includes(changeStates.get(type));
      const shortcut = window.SFSH.creationShortcut(type);
      if (term && ready && shortcut) {
        const button = create("button", "sfsh-create-new");
        button.type = "button";
        const plus = create("span", "sfsh-create-plus", "+");
        const arrow = create("span"); setMarkup(arrow, glyph("arrow"));
        button.append(plus, create("span", "", `Create New ${shortcut.label}`), arrow);
        button.addEventListener("click", event => {
          if (!event.isTrusted) return;
          if (selectedType === type && $("#sfsh-search")?.value.trim() === term) window.open(shortcut.url, "_blank", "noopener");
        });
        button.title = "Opens Salesforce Setup. Select New to continue.";
        container.append(button);
      }
      return;
    }

    const summary = create("div", "sfsh-result-count", `${results.length} matching result${results.length === 1 ? "" : "s"}`);
    container.appendChild(summary);
    for (const record of results) {
      const row = create("button", "sfsh-result");
      row.type = "button";
      row.setAttribute("role", "listitem");
      const name = create("span", "sfsh-result-name", record.name || record.apiName || "(unnamed)");
      const term = $("#sfsh-search")?.value.trim() || "";
      const label = name.textContent;
      const at = term ? label.toLowerCase().indexOf(term.toLowerCase()) : -1;
      if (at >= 0) { name.replaceChildren(document.createTextNode(label.slice(0, at)), create("mark", "sfsh-match", label.slice(at, at + term.length)), document.createTextNode(label.slice(at + term.length))); }
      const leading = create("span", "sfsh-result-icon"); setMarkup(leading, glyph(typeIcon(selectedType)));
      const trailing = create("span", "sfsh-result-arrow"); setMarkup(trailing, glyph("arrow"));
      const textGroup = create("span", "sfsh-result-text");
      textGroup.append(name);
      if (record.detail) textGroup.append(create("span", "sfsh-result-detail", record.detail));
      row.append(leading, textGroup, trailing);
      row.addEventListener("click", event => {
        if (!event.isTrusted) return;
        const target = window.SFSH.navigationUrl(record);
        if (target) window.open(target, "_blank", "noopener");
        else setStatus("No valid Setup record ID found. Refresh metadata and try again.", "error");
      });
      container.appendChild(row);
    }
  }

  async function runSearch() {
    if (authPage() || sessionUnavailable) return;
    const sequence = ++requestSequence;
    const term = $("#sfsh-search")?.value.trim() || "";
    const type = selectedType;
    $("#sfsh-results")?.replaceChildren();

    setStatus("Preparing metadata search…", "", true);
    try {
      await window.SFSH.ensureType(type, update => { if (sequence === requestSequence) reportProgress(update); });
      if (sequence !== requestSequence) return;
      updateProgress();
      if (type === "apex" && renderApex()) return;
      if (!term) { setStatus(`${window.SFSH.getCacheStatus().types[type] || 0} records indexed · Start typing`); return; }
      setStatus("Searching…", "", true);
      const results = window.SFSH.search(type, term, searchMode);
      renderResults(results);
      const status = window.SFSH.getCacheStatus();
      const count = results.length;
      setStatus(`${count} result${count === 1 ? "" : "s"} · ${status.types[selectedType] || 0} records indexed`);
    } catch (error) {
      if (sequence !== requestSequence || stopForSession(error)) return;
      $("#sfsh-results")?.replaceChildren();
      setStatus(error.message || "Unable to load metadata. Check Salesforce access and try Refresh.", "error");
      if (!authPage()) console.error("[SFSH] Operation failed");
    }
  }

  async function checkSelected() {
    if (authPage() || sessionUnavailable) return;
    const type = selectedType;
    try { await window.SFSH.initialize(); } catch (error) { if (!stopForSession(error)) setStatus("Metadata initialization unavailable. Try Refresh.", "error"); return; }
    if (sessionUnavailable || selectedType !== type || $("#sfsh-panel")?.hidden || manual.has(type) || checks.has(type)) return;
    const progress = window.SFSH.getTypeProgress()[type];
    const apex = window.SFSH.getApexProgress();
    if (window.SFSH.getCacheStatus().types[type] === undefined || progress?.loading || (type === "apex" && apex && apex.phase !== "done")) return;
    const token = {}; checks.set(type, token); changeStates.set(type,"checking"); updateProgress();
    if ($("#sfsh-search")?.value.trim()) runSearch();
    try {
      const changed = await window.SFSH.checkChanges(type);
      if (checks.get(type) === token) changeStates.set(type, changed === null ? "error" : changed ? "changed" : "same");
    } catch (error) {
      if (stopForSession(error)) return;
      if (checks.get(type) === token) changeStates.set(type,"error");
      console.warn("[SFSH] Change check unavailable");
    } finally {
      if (checks.get(type) === token) {
        checks.delete(type); updateProgress();
        if (selectedType === type && $("#sfsh-search")?.value.trim()) runSearch();
      }
    }
  }

  async function refreshCurrentType() {
    if (authPage() || sessionUnavailable) return;
    const button = $("#sfsh-refresh");
    const type = selectedType;
    const sequence = ++requestSequence;
    clearTimeout(debounceTimer);
    $("#sfsh-search").value = "";
    $("#sfsh-results").replaceChildren();
    if (manual.has(type) || button.disabled) return;
    const previousChange = changeStates.get(type);
    checks.delete(type); manual.add(type); changeStates.delete(type);
    button.disabled = true;
    setStatus(`Refreshing ${window.SFSH.TYPES[selectedType].label}…`, "", true);
    try {
      const count = await window.SFSH.refreshType(type, update => { if (sequence === requestSequence) reportProgress(update); });
      changeStates.set(type,"same");
      if (sequence !== requestSequence) return;
      setStatus(`Refresh complete. ${count} records indexed.`, "success");
      await runSearch();
    } catch (error) {
      if (stopForSession(error)) return;
      changeStates.set(type,previousChange === "changed" ? "changed" : "error");
      if (sequence === requestSequence) setStatus(error.message || "Refresh failed.", "error");
      if (!authPage()) console.error("[SFSH] Operation failed");
    } finally {
      manual.delete(type); updateProgress();
      if (selectedType === type && $("#sfsh-search")?.value.trim()) runSearch();
    }
  }

  function start() {
    if (!document.body) return;
    injectPanel();

    // Salesforce Setup is a single-page app in Lightning. Re-check when the
    // application DOM is rendered or replaced.
    if (!window.__SFSHObserver) {
      window.__SFSHObserver = new MutationObserver(() => {
        if (!document.getElementById(PANEL_ID)) injectPanel();
      });
      window.__SFSHObserver.observe(document.body, { childList: true, subtree: true });
    }
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", start, { once: true });
  } else {
    start();
  }
})();