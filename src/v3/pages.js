
/* ------------------------------------------------------------------ inner pages (scripts/render-v3-pages.mjs) */
// Appended to src/v3/site.js in the inner-page bundle: d, w, $, $$, LANG, RM, WIDE come from site.js.
// footer: link columns are <details open> (no-JS / desktop: everything visible); phones get closed accordions
function footAcc() {
  const sync = () => $$('[data-foot]').forEach(x => { x.open = WIDE.matches; });
  sync(); WIDE.addEventListener('change', sync);
}
footAcc();

// AI constructor (/services/constructor/): the pre-redesign tool, restored. 3 generations a day (localStorage), the
// concept is shown in a sandboxed iframe (no scripts, no same-origin), «Order» prefills the lead form below.
function constructorTool() {
  const root = $('[data-cx]'); if (!root) return;
  const API = 'https://api.infiniteunion.com.ua/generate', KEY = 'iu_gen_rate', MAX = 3;
  const T = {
    empty: 'Опишіть ваш проєкт', limit: 'Ліміт на сьогодні вичерпано. Повертайтесь завтра!', err: 'Помилка генерації. Спробуйте ще раз.', ok: 'Сайт згенеровано',
    steps: [['АНАЛІЗУЄМО ЗАПИТ...', 'Розуміємо вашу нішу і цільову аудиторію'], ['ПІДБИРАЄМО СТИЛЬ...', 'Кольорова палітра, типографіка, настрій'], ['БУДУЄМО СТРУКТУРУ...', 'Hero, секції, CTA, навігація'], ['ГЕНЕРУЄМО КОД...', 'HTML, CSS, адаптив'], ['ФІНАЛЬНІ ШТРИХИ...', 'Деталі та перевірка']],
    styles: { dark: 'темний преміальний стиль, темний фон, білий текст, акцентний колір на вибір', light: 'світлий мінімалістичний стиль, білий або світло-сірий фон, чорний текст, чисті лінії', bold: 'яскравий сміливий стиль, насичені кольори, великий текст, динамічні елементи', corporate: 'корпоративний стиль, синьо-сірі тони, структурований layout, довіра і надійність', creative: 'творчий артистичний стиль, нестандартна типографіка, унікальна композиція' },
    types: { landing: 'односторінковий лендінг з hero секцією, перевагами, CTA і формою', business: 'сайт-візитка з про нас, послугами, командою і контактами', portfolio: 'портфоліо з галереєю робіт, про автора і контактами', shop: 'інтернет-магазин з каталогом, кошиком і формою замовлення', service: 'сервісний сайт з описом послуг, цінами і записом' },
  };
  const q = s => $(s, root);
  const prompt = q('[data-cx-prompt]'), style = q('[data-cx-style]'), type = q('[data-cx-type]'), btn = q('[data-cx-go]');
  const empty = q('[data-cx-empty]'), load = q('[data-cx-load]'), frame = q('iframe'), bar = q('[data-cx-prog]'), lt = q('[data-cx-lt]'), ls = q('[data-cx-ls]');
  const order = q('[data-cx-order]'), url = q('[data-cx-url]'), dots = $$('[data-cx-dots] i', root), status = q('[data-cx-status]');
  const today = () => new Date().toDateString();
  const rate = () => { try { const r = JSON.parse(localStorage.getItem(KEY) || '{}'); return r.date === today() ? r : { date: today(), count: 0 }; } catch (_) { return { date: today(), count: 0 }; } };
  const paint = () => { const c = rate().count; dots.forEach((x, i) => x.classList.toggle('on', i < c)); };
  const say = m => { if (status) status.textContent = m; };
  paint();
  $$('[data-cx-ex]', root).forEach(b => b.addEventListener('click', () => {
    prompt.value = b.textContent.trim();
    $$('[data-cx-ex]', root).forEach(x => x.setAttribute('aria-pressed', x === b ? 'true' : 'false'));
    prompt.focus();
  }));
  let last = '';
  async function go() {
    const p = prompt.value.trim();
    if (!p) { say(T.empty); prompt.focus(); return; }
    const r = rate(); if (r.count >= MAX) { say(T.limit); return; }
    last = p; btn.disabled = true; btn.setAttribute('aria-busy', 'true'); say('');
    empty.hidden = true; load.hidden = false; frame.hidden = true; order.hidden = true;
    let i = 0;
    const tick = () => { const s = T.steps[Math.min(i, T.steps.length - 1)]; lt.textContent = s[0]; ls.textContent = s[1]; bar.style.transform = `scaleX(${Math.min(.92, (i + 1) / (T.steps.length + 1))})`; i++; };
    tick(); const iv = setInterval(tick, 1600);
    const system = `Ти — провідний веб-дизайнер і frontend-розробник. Створи повноцінний HTML сайт (одна сторінка) на основі опису клієнта.\nВИМОГИ:\n- Поверни ТІЛЬКИ валідний HTML код, без пояснень і markdown\n- Вбудований CSS у тезі style всередині head, без JavaScript\n- Стиль: ${T.styles[style.value] || T.styles.dark}\n- Тип: ${T.types[type.value] || T.types.landing}\n- Реалістичний контент відповідно до ніші клієнта, mobile-responsive (flexbox/grid), hover-ефекти\n- НЕ використовуй зображення з інтернету (тільки CSS-градієнти або SVG)\n- Текст сайту пиши мовою клієнта\n- Додай у footer дрібний підпис: "Концепт створено Infinite Union AI"`;
    const ctrl = new AbortController(), to = setTimeout(() => ctrl.abort(), 120000);
    try {
      const res = await fetch(API, { method: 'POST', headers: { 'Content-Type': 'application/json' }, signal: ctrl.signal, body: JSON.stringify({ system, prompt: `Створи сайт для: ${p}` }) });
      if (!res.ok) throw new Error('HTTP ' + res.status);
      const data = await res.json();
      const txt = data && data.content && data.content[0] && data.content[0].text;
      if (!txt) throw new Error('empty');
      frame.srcdoc = txt.replace(/^```(?:html)?[\r\n]*/i, '').replace(/[\r\n]*```\s*$/i, '').trim();
      frame.hidden = false; order.hidden = false; url.textContent = p.slice(0, 60);
      r.count++; try { localStorage.setItem(KEY, JSON.stringify(r)); } catch (_) { /* private mode */ }
      paint(); say(T.ok);
      (w.dataLayer = w.dataLayer || []).push({ event: 'constructor_generate' });
    } catch (e) {
      empty.hidden = false; say(T.err);
    } finally {
      clearTimeout(to); clearInterval(iv); load.hidden = true; bar.style.transform = 'scaleX(0)';
      btn.disabled = false; btn.removeAttribute('aria-busy');
    }
  }
  btn.addEventListener('click', go);
  prompt.addEventListener('keydown', e => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) go(); });
  // «Order a site from this concept»: the request goes through the normal lead form (name + contact are required there)
  order.querySelector('button').addEventListener('click', () => {
    const f = $('#contact form[data-lead]'); if (!f) return;
    const cp = f.querySelector('[name="cp"]'), opt = s => (s.options[s.selectedIndex] || {}).text || '';
    if (cp) cp.value = `[AI-конструктор] ${last || prompt.value.trim()} | Стиль: ${opt(style)} | Тип: ${opt(type)}`;
    const sel = f.querySelector('select[name="ctype"]'); if (sel) sel.selectedIndex = 1;
    $('#contact').scrollIntoView({ behavior: RM ? 'auto' : 'smooth', block: 'start' });
    setTimeout(() => { const n = f.querySelector('[name="cn"]'); if (n) n.focus({ preventScroll: true }); }, RM ? 0 : 600);
  });
}
constructorTool();
