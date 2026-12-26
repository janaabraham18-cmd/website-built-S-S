// Felix, the FAQ page's chat assistant, browser side. Kept as a plain file in
// public/ so it loads as an external script: the site's Content-Security-Policy
// (vercel.json, script-src 'self') blocks inline scripts, and Astro
// would inline a script this small.
(() => {
  const form = document.querySelector('[data-chat-form]');
  const log = document.querySelector('[data-chat-log]');
  const starters = document.querySelector('[data-chat-starters]');
  if (!form || !log) return;

  const input = form.querySelector('input');
  const button = form.querySelector('button');
  const history = [];

  // Email addresses, our phone numbers and this site's own pages.
  const LINKS = /([\w.+-]+@[\w-]+(?:\.[\w-]+)+)|(\+264[\d ]{8,13}\d)|(?<![\w/.])(\/(?:booking|contact|tours|adventures|journeys|gallery)\b)/g;

  // Private counts for the owner, never shown on the site. Each one is a page
  // view of a made-up path in Vercel Web Analytics, because custom events need
  // a paid plan. Leave these paths out when totalling real page views. Only
  // the fact that something happened is sent, never what the visitor wrote.
  function count(what) {
    const path = `/faq/felix-${what}`;
    window.va?.('pageview', { route: path, path });
  }

  // Builds text and link nodes, never innerHTML: replies can't inject markup.
  function fill(el, text) {
    let end = 0;
    for (const m of text.matchAll(LINKS)) {
      const a = document.createElement('a');
      a.textContent = m[0];
      a.href = m[1] ? `mailto:${m[0]}` : m[2] ? `tel:${m[0].replace(/ /g, '')}` : m[0];
      el.append(text.slice(end, m.index), a);
      end = m.index + m[0].length;
    }
    el.append(text.slice(end));
  }

  function add(kind, text) {
    const p = document.createElement('p');
    p.className = `felix__msg felix__msg--${kind}`;
    if (kind === 'user') p.textContent = text;
    else fill(p, text);
    log.append(p);
    log.scrollTop = log.scrollHeight;
  }

  function showTyping() {
    const el = document.createElement('div');
    el.className = 'felix__msg felix__msg--bot felix__msg--typing';
    for (let i = 0; i < 3; i += 1) {
      const dot = document.createElement('span');
      dot.className = 'felix__dot';
      el.append(dot);
    }
    const label = document.createElement('span');
    label.className = 'visually-hidden';
    label.textContent = 'Felix is typing';
    el.append(label);
    log.append(el);
    log.scrollTop = log.scrollHeight;
    return el;
  }

  async function send(text) {
    starters?.remove();
    add('user', text);
    history.push({ role: 'user', text });
    button.disabled = true;
    const typing = showTyping();

    try {
      const r = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ messages: history }),
      });
      const data = await r.json().catch(() => ({}));
      typing.remove();
      if (r.ok && data.reply) {
        add('bot', data.reply);
        count('answered');
        history.push({ role: 'assistant', text: data.reply });
      } else {
        add('error', data.error || 'Something went wrong. Please email bookings@saltandsuntours.com.na.');
        history.pop();
      }
    } catch {
      typing.remove();
      add('error', 'No connection just now. Please try again, or email bookings@saltandsuntours.com.na.');
      history.pop();
    } finally {
      button.disabled = false;
      // On touch screens this would pop the keyboard up over the reply.
      if (window.matchMedia('(hover: hover)').matches) input.focus({ preventScroll: true });
    }
  }

  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const text = input.value.trim();
    if (!text || button.disabled) return;
    input.value = '';
    send(text);
  });

  log.addEventListener('click', (e) => {
    if (e.target.closest('a[href="/booking"]')) count('booking-click');
  });

  starters?.addEventListener('click', (e) => {
    const starter = e.target.closest('button');
    if (starter) send(starter.textContent.trim());
  });
})();
