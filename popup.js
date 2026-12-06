'use strict';
function convertId(value) {
  if (!/^[A-Za-z0-9]{15}$/.test(value)) return '';
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ012345';
  let suffix = '';
  for (let group = 0; group < 3; group++) {
    let mask = 0;
    for (let bit = 0; bit < 5; bit++) {
      if (/[A-Z]/.test(value[group * 5 + bit])) mask |= 1 << bit;
    }
    suffix += alphabet[mask];
  }
  return value + suffix;
}
document.getElementById("version").textContent = "v" + chrome.runtime.getManifest().version;
const source = document.getElementById('source');
const result = document.getElementById('result');
const validation = document.getElementById('validation');
const status = document.getElementById('status');
const copy = document.getElementById('copy');
function update() {
  const value = source.value.trim();
  result.value = convertId(value);
  copy.disabled = !result.value;
  validation.classList.toggle('invalid', Boolean(value && !result.value));
  source.setAttribute('aria-invalid', String(Boolean(value && !result.value)));
  validation.textContent = value && !result.value ? `${value.length}/15 · Enter exactly 15 alphanumeric characters.` : `${value.length}/15 characters`;
  status.textContent = '';
}
source.addEventListener('input', update);
document.getElementById('clear').addEventListener('click', () => { source.value = ''; update(); source.focus(); });
copy.addEventListener('click', async event => {
  if (!event.isTrusted) return;
  const value = convertId(source.value.trim());
  if (!value) return;
  try { await navigator.clipboard.writeText(value); if (result.value === value) status.textContent = 'Copied to clipboard.'; }
  catch { if (result.value === value) { result.select(); status.textContent = 'Copy unavailable. Press Ctrl+C to copy the selected ID.'; } }
});
chrome.tabs.query({active:true,currentWindow:true}).then(async ([tab]) => {
  const pref = sfshPreferenceKeys(tab?.url);
  if (!pref) return;
  const saved = await chrome.storage.local.get(pref.theme);
  document.documentElement.classList.toggle('dark', saved[pref.theme] === 'dark');
}).catch(() => {});
update();
