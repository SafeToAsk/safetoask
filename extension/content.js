(() => {
  let cfg = { enabled: false, mode: 'warn', until: 0, learning: 'nudge' };
  const on = () => cfg.enabled && (!cfg.until || Date.now() < cfg.until);
  let bypass = null; // { text, until }
  let overlay = null, pill = null;

  const site = location.hostname.replace(/^www\./, '');

  const KEYS = ['enabled', 'mode', 'until', 'learning'];
  chrome.storage.local.get(KEYS, v => { cfg = { ...cfg, ...v }; paintPill(); });
  chrome.storage.onChanged.addListener(ch => {
    for (const k of KEYS) if (ch[k]) cfg[k] = ch[k].newValue;
    paintPill();
  });
  setInterval(paintPill, 30000); // ends a timed session on its own

  // Each site's own message box first, then a generic fallback.
  const SITE_BOX = {
    'chatgpt.com': '#prompt-textarea, #mobile-composer-prompt, textarea[name="prompt-textarea"], form div.ProseMirror[contenteditable="true"], form textarea',
    'chat.openai.com': '#prompt-textarea, form div.ProseMirror[contenteditable="true"], form textarea',
    'gemini.google.com': 'rich-textarea div.ql-editor[contenteditable="true"], div.ql-editor[contenteditable="true"]',
    'claude.ai': 'div.ProseMirror[contenteditable="true"]',
    'copilot.microsoft.com': 'textarea#userInput, textarea',
    'copilot.com': 'textarea#userInput, textarea',
    'meta.ai': 'input[aria-label="Ask Meta AI"], div[contenteditable="true"][role="textbox"], textarea',
    // Google: the AI Mode box, and the home page search box that can start an AI Mode chat.
    'google.com': 'textarea[placeholder="Ask anything"], textarea[name="q"]'
  };
  // On Google, homework nudges apply in AI Mode only. Privacy checks apply to every search.
  const aiMode = () => site !== 'google.com' || /[?&]udm=50\b/.test(location.search) ||
    !!(document.activeElement && document.activeElement.matches && document.activeElement.matches('textarea[placeholder="Ask anything"]'));
  // A one-line <input> counts only where it is the site's own message box, never a search field.
  const isComposer = el => !!el && (el.tagName === 'TEXTAREA' || el.isContentEditable ||
    (el.tagName === 'INPUT' && !!SITE_BOX[site] && el.matches(SITE_BOX[site])));
  const isField = el => el.tagName === 'TEXTAREA' || el.tagName === 'INPUT';
  const visible = el => !!el && el.getClientRects().length > 0;
  function composer() {
    const a = document.activeElement;
    if (isComposer(a)) return a.closest('[contenteditable="true"]') || a;
    const own = SITE_BOX[site];
    if (own) { const hit = [...document.querySelectorAll(own)].find(visible); if (hit) return hit; }
    return [...document.querySelectorAll('div[contenteditable="true"], textarea')].find(el => visible(el) && !/clipboard/.test(el.className));
  }
  const textOf = el => (el ? (isField(el) ? el.value : el.innerText) : '').trim();
  const SEND = 'button[data-testid="send-button"], button[aria-label*="Send" i], button[data-testid*="send" i]';
  // The send button closest to the message box, so "Send feedback" and the like are ignored.
  function sendButton() {
    const box = composer();
    let scope = box;
    for (let i = 0; scope && i < 8; i++, scope = scope.parentElement) {
      const b = [...scope.querySelectorAll(SEND)].find(visible);
      if (b) return b;
    }
    return document.querySelector(SEND);
  }
  const isSendButton = b => b === sendButton();

  // Visible to the child on purpose: monitoring is never hidden.
  function paintPill() {
    if (!on()) { pill && pill.remove(); pill = null; return; }
    if (!pill) {
      pill = document.createElement('div');
      pill.className = 'apg-pill';
      pill.setAttribute('role', 'status');
      document.documentElement.appendChild(pill);
    }
    pill.textContent = cfg.until
      ? 'Privacy check on until ' + new Date(cfg.until).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })
      : 'Privacy check on';
    pill.title = 'A parent turned on SafeToAsk. It warns you before personal details are sent' +
      (cfg.learning === 'off' ? '.' : ', and nudges you to learn instead of having the AI do your homework.');
  }

  function check(e, text, startsAiChat = false) {
    if (!on() || !text) return;
    const skip = bypass && bypass.text === text && Date.now() < bypass.until ? bypass.skip : [];
    bypass = null;
    const stop = () => { e.preventDefault(); e.stopImmediatePropagation(); };

    // 1. Personal details come first: safety before schoolwork.
    const hits = skip.includes('pii') ? [] : PII.find(text);
    if (hits.length) {
      stop();
      const blocked = cfg.mode === 'block' && hits.some(h => h.s >= 3);
      const id = logEvent(hits, blocked ? 'blocked' : 'warned');
      show(hits, text, blocked, id, skip);
      return;
    }

    // 2. Homework the AI would do for them.
    if (cfg.learning === 'off' || skip.includes('hw') || !(aiMode() || startsAiChat)) return;
    const why = PII.homework(text);
    if (!why) return;
    stop();
    const strict = cfg.learning === 'strict';
    const id = logEvent([], strict ? 'homework: held' : 'homework: nudged', 'homework', why);
    showHomework(text, why, strict, id, skip);
  }

  function sendNow(text, skip) {
    bypass = { text, until: Date.now() + 15000, skip };
    const sb = sendButton();
    if (sb) return sb.click();
    // Search forms like Google's home page have no send button: submit the form instead.
    const box = composer();
    if (box && box.form) box.form.requestSubmit();
  }

  window.addEventListener('keydown', e => {
    if (e.key !== 'Enter' || e.shiftKey || e.isComposing || overlay) return;
    if (!isComposer(e.target)) return;
    check(e, textOf(composer()));
  }, true);

  // Search forms (Google's home page) can also send with a submit button.
  window.addEventListener('submit', e => {
    if (overlay) return;
    const box = SITE_BOX[site] && e.target.querySelector && e.target.querySelector(SITE_BOX[site]);
    if (box) check(e, textOf(box));
  }, true);

  // Google's home page "AI Mode" button sends the search box text straight into an AI Mode chat.
  const googleAiButton = b => site === 'google.com' && /\bAI Mode\b/i.test(b.textContent || '') &&
    !!(b.closest('form') && b.closest('form').querySelector(SITE_BOX[site]));

  window.addEventListener('click', e => {
    const b = e.target.closest && e.target.closest('button');
    if (!b || overlay) return;
    if (googleAiButton(b)) {
      const box = b.closest('form').querySelector(SITE_BOX[site]);
      return check(e, textOf(box), true);
    }
    const label = (b.getAttribute('aria-label') || '') + ' ' + (b.getAttribute('data-testid') || '');
    if (!/send/i.test(label) || !isSendButton(b)) return;
    check(e, textOf(composer()));
  }, true);

  function logEvent(hits, action, kind = 'pii', why = []) {
    const id = Date.now() + '-' + Math.random().toString(36).slice(2, 6);
    const entry = {
      id, t: Date.now(), site, action, kind,
      score: PII.score(hits),
      items: kind === 'homework'
        ? why.map(w => ({ k: 'Homework request', m: w, s: 2 }))
        : hits.map(h => ({ k: h.k, m: PII.mask(h.v), s: h.s }))
    };
    chrome.storage.local.get({ log: [] }, ({ log }) => {
      log.unshift(entry);
      chrome.storage.local.set({ log: log.slice(0, 300) });
    });
    return id;
  }
  function setAction(id, action) {
    chrome.storage.local.get({ log: [] }, ({ log }) => {
      const e = log.find(x => x.id === id);
      if (e) { e.action = action; chrome.storage.local.set({ log }); }
    });
  }

  function redacted(text, hits) {
    let o = '', p = 0;
    for (const h of hits) { o += text.slice(p, h.st) + '[' + h.k.toUpperCase() + ']'; p = h.en; }
    return o + text.slice(p);
  }

  function replaceText(el, value) {
    el.focus();
    if (isField(el)) {
      const proto = el.tagName === 'INPUT' ? HTMLInputElement.prototype : HTMLTextAreaElement.prototype;
      const set = Object.getOwnPropertyDescriptor(proto, 'value').set;
      set.call(el, value);
      el.dispatchEvent(new Event('input', { bubbles: true }));
    } else {
      document.execCommand('selectAll', false);
      document.execCommand('insertText', false, value);
    }
  }

  function close() { overlay && overlay.remove(); overlay = null; }

  function frame() {
    close();
    overlay = document.createElement('div');
    overlay.className = 'apg-wrap';
    const box = document.createElement('div');
    box.className = 'apg-box';
    box.setAttribute('role', 'alertdialog');
    box.setAttribute('aria-modal', 'true');
    overlay.appendChild(box);
    const row = document.createElement('div');
    row.className = 'apg-row';
    const btn = (label, cls, fn) => { const b = document.createElement('button'); b.type = 'button'; b.textContent = label; b.className = cls; b.addEventListener('click', fn); row.appendChild(b); return b; };
    const add = (tag, text, cls) => { const n = document.createElement(tag); n.textContent = text; if (cls) n.className = cls; box.appendChild(n); return n; };
    return { box, row, btn, add };
  }

  function showHomework(text, why, strict, id, skip) {
    const { box, row, btn, add } = frame();
    box.classList.add('apg-learn');
    add('h2', 'Want to learn it instead?');
    add('p', 'This looks like asking the AI to do your schoolwork for you. You’ll remember more if it helps you work it out.');
    const ul = document.createElement('ul');
    why.forEach(w => { const li = document.createElement('li'); li.textContent = w; ul.appendChild(li); });
    box.appendChild(ul);
    add('p', 'Tip: try "Explain how to…", "Give me a hint for…" or "Check my answer to…"', 'apg-tip');

    const first = btn('Get help learning instead', 'apg-go', () => {
      setAction(id, 'homework: switched to learning');
      close();
      const el = composer();
      if (el) replaceText(el, text + PII.TUTOR);
    });
    btn('Reword my message', '', () => { setAction(id, 'homework: reworded'); close(); const el = composer(); el && el.focus(); });
    if (!strict) {
      btn('Send as is', 'apg-quiet', () => { setAction(id, 'homework: sent as is'); close(); sendNow(text, [...skip, 'hw']); });
    }
    box.appendChild(row);
    add('p', strict
      ? 'A parent turned on learning mode. The AI can help you understand, not do the work for you.'
      : 'A parent can see that this came up, not your full message.', 'apg-note');
    overlay.addEventListener('keydown', e => { if (e.key === 'Escape') { setAction(id, 'homework: reworded'); close(); } });
    document.documentElement.appendChild(overlay);
    first.focus();
  }

  function show(hits, text, blocked, id, skip = []) {
    close();
    const groups = PII.GROUPS.map(g => ({ ...g, h: hits.filter(h => g.k.includes(h.k)) })).filter(g => g.h.length);
    overlay = document.createElement('div');
    overlay.className = 'apg-wrap';
    const box = document.createElement('div');
    box.className = 'apg-box';
    box.setAttribute('role', 'alertdialog');
    box.setAttribute('aria-modal', 'true');

    const h = document.createElement('h2');
    h.textContent = blocked ? 'This message can’t be sent yet' : 'Hold on. This message has personal details.';
    box.appendChild(h);

    const ul = document.createElement('ul');
    for (const g of groups) {
      const li = document.createElement('li');
      const b = document.createElement('b');
      b.textContent = g.n + ': ';
      li.appendChild(b);
      li.appendChild(document.createTextNode([...new Set(g.h.map(x => x.k.toLowerCase()))].join(', ') + '. ' + g.tip));
      ul.appendChild(li);
    }
    box.appendChild(ul);

    const row = document.createElement('div');
    row.className = 'apg-row';
    const btn = (label, cls, fn) => { const b = document.createElement('button'); b.type = 'button'; b.textContent = label; b.className = cls; b.addEventListener('click', fn); row.appendChild(b); return b; };

    const first = btn('Remove details for me', 'apg-go', () => {
      setAction(id, 'redacted');
      close();
      const el = composer();
      if (el) replaceText(el, redacted(text, hits));
    });
    btn('Edit my message', '', () => { setAction(id, 'edited'); close(); const el = composer(); el && el.focus(); });
    if (!blocked) {
      btn('Send anyway', 'apg-quiet', () => {
        setAction(id, 'sent anyway');
        close();
        sendNow(text, [...skip, 'pii']);
      });
    }
    box.appendChild(row);

    const note = document.createElement('p');
    note.className = 'apg-note';
    note.textContent = blocked
      ? 'A parent set this to block passwords, addresses and other high-risk details.'
      : 'A parent can see that a warning happened, not your full message.';
    box.appendChild(note);

    overlay.appendChild(box);
    overlay.addEventListener('keydown', e => { if (e.key === 'Escape') { setAction(id, 'edited'); close(); } });
    document.documentElement.appendChild(overlay);
    first.focus();
  }
})();
