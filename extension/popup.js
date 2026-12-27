const $ = id => document.getElementById(id);
// chrome.* with callbacks works in every Chromium browser and in Firefox.
const store = {
  get: keys => new Promise(res => chrome.storage.local.get(keys, v => res(v || {}))),
  set: obj => new Promise(res => chrome.storage.local.set(obj, () => res()))
};

// Some browsers (Firefox, and Chrome when a user restricts site access) need the
// parent to allow the extension on the AI sites before it can check anything.
const SITES = chrome.runtime.getManifest().host_permissions || [];
function checkAccess() {
  if (!chrome.permissions || !SITES.length) return;
  chrome.permissions.contains({ origins: SITES }, ok => { $('access').hidden = !!ok; });
}
document.addEventListener('DOMContentLoaded', () => {
  $('grant').addEventListener('click', () => {
    chrome.permissions.request({ origins: SITES }, ok => { $('access').hidden = !!ok; });
  });
  checkAccess();
});
const show = id => ['setup', 'locked', 'parent'].forEach(s => ($(s).hidden = s !== id));

async function hash(pin) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode('apg:' + pin));
  return [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, '0')).join('');
}

const isOn = c => c.enabled && (!c.until || Date.now() < c.until);
function statusText(c) {
  if (!isOn(c)) return 'Guard is off';
  if (!c.until) return 'Guard is on until a parent turns it off';
  return 'Guard is on until ' + new Date(c.until).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
}
function paintStatus(c) {
  for (const p of ['l', 'p']) {
    $(p + 'Dot').classList.toggle('on', isOn(c));
    $(p + 'Text').textContent = statusText(c);
  }
}

async function init() {
  const c = await store.get(['pinHash', 'enabled', 'until', 'mode', 'learning']);
  paintStatus(c);
  if (c.mode) $('mode').value = c.mode;
  $('learning').value = c.learning || 'nudge';
  show(c.pinHash ? 'locked' : 'setup');
  (c.pinHash ? $('pin') : $('p1')).focus();
}

$('savePin').addEventListener('click', async () => {
  if (!$('agree').checked) return ($('setupErr').textContent = 'Please read and agree to the disclosure first.');
  const a = $('p1').value, b = $('p2').value;
  if (!/^\d{4,8}$/.test(a)) return ($('setupErr').textContent = 'Use 4 to 8 digits.');
  if (a !== b) return ($('setupErr').textContent = 'PINs don’t match.');
  await store.set({ pinHash: await hash(a), consentAt: Date.now() });
  openParent();
});

let tries = 0;
async function unlock() {
  const { pinHash, lockUntil = 0 } = await store.get(['pinHash', 'lockUntil']);
  if (Date.now() < lockUntil) return ($('pinErr').textContent = 'Too many tries. Wait a minute.');
  if ((await hash($('pin').value)) === pinHash) { tries = 0; $('pin').value = ''; return openParent(); }
  $('pinErr').textContent = 'Wrong PIN.';
  if (++tries >= 5) { tries = 0; await store.set({ lockUntil: Date.now() + 60000 }); }
}
$('unlock').addEventListener('click', unlock);
$('pin').addEventListener('keydown', e => e.key === 'Enter' && unlock());

async function openParent() {
  show('parent');
  const c = await store.get(['enabled', 'until', 'mode', 'log']);
  paintStatus(c);
  renderLog(c.log || []);
}

$('start').addEventListener('click', async () => {
  const d = $('dur').value;
  let until = 0;
  if (d === 'midnight') { const m = new Date(); m.setHours(24, 0, 0, 0); until = m.getTime(); }
  else if (+d) until = Date.now() + +d * 60000;
  await store.set({ enabled: true, until, mode: $('mode').value, learning: $('learning').value });
  paintStatus({ enabled: true, until });
});
$('stop').addEventListener('click', async () => {
  await store.set({ enabled: false, until: 0 });
  paintStatus({ enabled: false });
});
$('mode').addEventListener('change', () => store.set({ mode: $('mode').value }));
$('learning').addEventListener('change', () => store.set({ learning: $('learning').value }));
$('clear').addEventListener('click', async () => { await store.set({ log: [] }); renderLog([]); });
$('lock').addEventListener('click', init);

function renderLog(log) {
  const all = log.filter(e => Date.now() - e.t < 7 * 864e5);
  const hw = all.filter(e => e.kind === 'homework');
  const week = all.filter(e => e.kind !== 'homework');
  $('hAsk').textContent = hw.length;
  $('hLearn').textContent = hw.filter(e => /learning|reworded/.test(e.action)).length;
  $('hSent').textContent = hw.filter(e => e.action === 'homework: sent as is').length;
  $('sWarn').textContent = week.length;
  $('sFix').textContent = week.filter(e => e.action === 'edited' || e.action === 'redacted' || e.action === 'blocked').length;
  $('sSent').textContent = week.filter(e => e.action === 'sent anyway').length;

  const counts = {};
  week.forEach(e => e.items.forEach(i => { const g = PII.groupOf(i.k); if (g) counts[g.n] = (counts[g.n] || 0) + 1; }));
  const max = Math.max(1, ...Object.values(counts));
  const gEl = $('groups');
  gEl.textContent = '';
  Object.entries(counts).sort((a, b) => b[1] - a[1]).forEach(([n, v]) => {
    const r = document.createElement('div'); r.className = 'bar';
    const s = document.createElement('span'); s.textContent = n;
    const i = document.createElement('i'); i.style.width = (v / max * 100) + '%';
    const em = document.createElement('em'); em.textContent = v;
    r.append(s, i, em); gEl.appendChild(r);
  });

  const lEl = $('log');
  lEl.textContent = '';
  if (!log.length) { lEl.textContent = 'No warnings yet.'; return; }
  log.slice(0, 50).forEach(e => {
    const d = document.createElement('div');
    const top = document.createElement('div');
    top.textContent = e.items.map(i => i.k + ' (' + i.m + ')').join(', ');
    const tag = document.createElement('span');
    tag.className = 'tag' + (/sent anyway|sent as is/.test(e.action) ? ' hot' : '');
    tag.textContent = e.action;
    top.appendChild(tag);
    const meta = document.createElement('small');
    meta.textContent = e.site + ' · ' + new Date(e.t).toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
    d.append(top, meta);
    lEl.appendChild(d);
  });
}

init();
