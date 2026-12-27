// Shared PII detection. Runs entirely on the device.
var PII = (() => {
  const R = [
    { k: 'Password or key', s: 3, re: /\b(?:password|passcode|pwd|pin)\b[^\n]{0,20}?\b(?:is|:)\s*(\S{4,})/gi, g: 1 },
    { k: 'API key', s: 3, re: /\b(?:sk-[A-Za-z0-9_-]{16,}|AKIA[0-9A-Z]{16}|ghp_[A-Za-z0-9]{30,})\b/g },
    { k: 'SSN', s: 3, re: /\b(?!000|666)\d{3}-(?!00)\d{2}-(?!0000)\d{4}\b/g },
    { k: 'Card number', s: 3, re: /\b(?:\d[ -]?){13,19}\b/g, luhn: 1 },
    { k: 'Email', s: 2, re: /\b[\w.+-]+@[\w-]+\.[\w.-]+\b/g },
    { k: 'Phone', s: 2, re: /(?:\+?1[ .-]?)?\(?\b\d{3}\)?[ .-]?\d{3}[ .-]\d{4}\b/g },
    { k: 'Street address', s: 3, re: /\b\d{1,5}\s+(?:[A-Z][a-z]+\s){1,3}(?:Street|St|Avenue|Ave|Road|Rd|Lane|Ln|Drive|Dr|Court|Ct|Boulevard|Blvd|Way|Place|Pl|Terrace)\b\.?/g },
    { k: 'ZIP code', s: 1, re: /\b[A-Z]{2}\s+\d{5}(?:-\d{4})?\b/g },
    { k: 'ZIP code', s: 1, re: /\b[A-Z][a-z]+,?\s+(\d{5}(?:-\d{4})?)\b/g, g: 1 },
    { k: 'School', s: 2, re: /\b(?:[A-Z][\w'.-]+\s){1,4}(?:Elementary|Middle|High|Academy|Prep)(?:\sSchool)?\b/g },
    { k: 'Full name', s: 2, re: /\b[Mm]y name is\s+([A-Z][a-z]+(?:\s[A-Z][a-z]+)?)/g, g: 1 },
    { k: 'Full name', s: 2, re: /\b(?:I am|I'm|I\u2019m|[Tt]his is|[Cc]all me)\s+([A-Z][a-z]+\s[A-Z][a-z]+)\b/g, g: 1 },
    { k: 'Age', s: 2, re: /\b(?:I'?m|I am)\s+(\d{1,2})(?:\s*(?:years old|yrs|yo))?\b(?!\s*(?:%|percent|minutes|lbs))/gi, g: 1, age: 1 },
    { k: 'Birth date', s: 2, re: /\b(?:born on|birthday is|DOB:?)\s*([A-Z]?[a-z]*\.?\s?\d{1,2}(?:[\/,-]\s?\d{1,4}){1,2}|[A-Z][a-z]+ \d{1,2}(?:, \d{4})?)/gi, g: 1 },
    { k: 'IP address', s: 1, re: /\b(?:\d{1,3}\.){3}\d{1,3}\b/g },
    { k: 'Location', s: 1, re: /\bI live in\s+([A-Z][\w]+(?:[ ,]+[A-Z][\w]+){0,2})/g, g: 1 }
  ];

  const GROUPS = [
    { n: 'Passwords and secrets', k: ['Password or key', 'API key', 'SSN', 'Card number'], tip: 'Never share passwords or ID numbers. Change any you shared.' },
    { n: 'Where you live or study', k: ['Street address', 'ZIP code', 'Location', 'IP address', 'School'], tip: 'Try "a school in my town" instead of the real name or address.' },
    { n: 'Who you are', k: ['Full name', 'Age', 'Birth date'], tip: 'Use a first name or nickname. Skip your age and birthday.' },
    { n: 'How to reach you', k: ['Email', 'Phone'], tip: 'Keep emails and phone numbers out of chats.' }
  ];

  const luhn = n => {
    n = n.replace(/\D/g, '');
    if (n.length < 13) return false;
    let s = 0, a = false;
    for (let i = n.length - 1; i >= 0; i--) { let d = +n[i]; if (a) { d *= 2; if (d > 9) d -= 9; } s += d; a = !a; }
    return s % 10 === 0;
  };

  function find(t) {
    const hits = [];
    for (const r of R) {
      r.re.lastIndex = 0;
      let m;
      while ((m = r.re.exec(t))) {
        const v = r.g ? m[r.g] : m[0];
        if (!v) continue;
        const st = m.index + (r.g ? m[0].indexOf(v) : 0);
        if (r.luhn && !luhn(v)) continue;
        if (r.age && (+v < 5 || +v > 99)) continue;
        const s = r.age && +v < 18 ? 3 : r.s;
        hits.push({ k: r.k, v, st, en: st + v.length, s });
      }
    }
    hits.sort((a, b) => a.st - b.st || b.en - a.en);
    const out = []; let end = -1;
    for (const h of hits) if (h.st >= end) { out.push(h); end = h.en; }
    return out;
  }

  const score = hits => Math.min(100, hits.reduce((a, h) => a + h.s * 8, 0));
  const groupOf = k => GROUPS.find(g => g.k.includes(k));
  // Masked preview for the parent log: never store the full value.
  const mask = v => v.length <= 3 ? '***' : v.slice(0, 2) + '*'.repeat(Math.min(8, v.length - 3)) + v.slice(-1);

  // Homework detection: asks for the AI to do the work, not to teach it.
  const HW_MARK = 'Study mode:';
  const TUTOR = '\n\n(' + HW_MARK + ' I’m a student. Please don’t give me the final answer or write it for me. Help me learn with guiding questions and hints, and check my work step by step.)';
  const WORK = '(essay|homework|assignment|worksheet|questions?|problems?|lab report|book report|report|paragraphs?|summary|math|equations?|quiz|test|exam|project|response|discussion post)';
  const HW = [
    { why: 'Asks the AI to write or finish the work', re: new RegExp('\\b(write|do|finish|complete|make|type|create)\\b[^.?!\\n]{0,40}\\b' + WORK + '\\b', 'i') },
    { why: 'Asks the AI to answer or solve it', re: new RegExp('\\b(answer|solve)\\b[^.?!\\n]{0,40}\\b' + WORK + '\\b', 'i') },
    { why: 'Asks for the answers', re: /\b(give me|tell me|just give|what (is|are)|send me)\b[^.?!\n]{0,20}\banswers?\b/i },
    { why: 'Asks for a set word count, like an assignment', re: /\b\d{2,4}[- ]words?\b/i },
    { why: 'Mentions a class or due date', re: /\b(due (tomorrow|tonight|today|monday|tuesday|wednesday|thursday|friday)|for (my )?(english|history|science|math|social studies)? ?(class|teacher|homework))\b/i }
  ];
  const LEARN = /\b(explain|understand|hint|teach me|walk me through|check my|where did i go wrong|is this right|help me (learn|understand|study|practice|brainstorm|outline|figure)|quiz me|step by step so i)\b/i;
  function homework(t) {
    if (!t || t.includes(HW_MARK)) return null;
    const why = HW.filter(h => h.re.test(t)).map(h => h.why);
    const listed = (t.match(/^\s*(\d{1,2}[.)]|[a-dA-D][.)]|Q\d+[:.])\s+\S/gm) || []).length;
    if (listed >= 3) why.push('Pastes a list of questions');
    if (!why.length) return null;
    // Learning words soften a single weak signal, but not a direct "do it for me".
    const strong = why.some(w => /write or finish|answer or solve|Asks for the answers|list of questions/.test(w));
    if (LEARN.test(t) && !strong) return null;
    if (LEARN.test(t) && why.length < 2 && !/write or finish|Asks for the answers/.test(why[0])) return null;
    return why;
  }

  return { find, score, GROUPS, groupOf, mask, homework, TUTOR };
})();
