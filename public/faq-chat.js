// FAQ chat assistant, browser side. Kept as a plain file in public/ so it
// loads as an external script: the site's Content-Security-Policy
// (vercel.json, script-src 'self') blocks inline scripts, and Astro
// would inline a script this small.
(() => {
  const form = document.querySelector('[data-chat-form]');
  const log = document.querySelector('[data-chat-log]');
  const history = [];

  function add(role, text) {
    if (!log) return null;
    const p = document.createElement('p');
    p.className = `faq-chat__msg faq-chat__msg--${role === 'user' ? 'user' : role === 'error' ? 'error' : 'bot'}`;
    p.textContent = text; // textContent, never innerHTML: replies can't inject markup
    log.appendChild(p);
    log.scrollTop = log.scrollHeight;
    return p;
  }

  form?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const input = form.querySelector('input');
    const button = form.querySelector('button');
    const text = input?.value.trim();
    if (!input || !button || !text) return;

    add('user', text);
    history.push({ role: 'user', text });
    input.value = '';
    button.disabled = true;
    const typing = add('assistant', '…');

    try {
      const r = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ messages: history }),
      });
      const data = await r.json().catch(() => ({}));
      typing?.remove();
      if (r.ok && data.reply) {
        add('assistant', data.reply);
        history.push({ role: 'assistant', text: data.reply });
      } else {
        add('error', data.error || 'Something went wrong. Please email bookings@saltandsuntours.com.na.');
        history.pop();
      }
    } catch {
      typing?.remove();
      add('error', 'No connection just now. Please try again, or email bookings@saltandsuntours.com.na.');
      history.pop();
    } finally {
      button.disabled = false;
      input.focus();
    }
  });
})();
