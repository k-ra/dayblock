/* Preview only: a small switcher in the bottom bar, and the view it asks for. */
(() => {
  const VIEW = 'dayblock.preview-view';
  let view = ''; try { view = sessionStorage.getItem(VIEW) || ''; } catch (_) { /* first view */ }
  const nav = document.createElement('nav');
  nav.setAttribute('aria-label', 'Preview views'); nav.className = 'preview-views';
  nav.append(Object.assign(document.createElement('span'), { textContent: 'preview' }));
  for (const [id, name] of [['entrance', 'entrance'], ['hello', 'welcome back'], ['midday', 'midday'], ['evening', 'evening']]) {
    const b = Object.assign(document.createElement('button'), { type: 'button', textContent: name });
    b.setAttribute('aria-pressed', String(id === (view || 'entrance')));
    b.onclick = () => { try { sessionStorage.setItem(VIEW, id); } catch (_) { /* reload anyway */ } location.reload(); };
    nav.append(b);
  }
  document.body.append(nav);
  document.head.append(Object.assign(document.createElement('style'), { textContent: `
    .preview-views { position: fixed; z-index: 99; left: 50%; transform: translateX(-50%); bottom: 11px; display: flex; gap: 2px; align-items: center; font-size: 11px; color: #928f86; padding: 0 4px 0 12px; border-radius: 99px; border: 1px dashed #cfcbc0; }
    .preview-views button { padding: 0 8px; min-height: 28px; color: #6b6963; } .preview-views button[aria-pressed="true"] { color: #2b2b2b; font-weight: 500; }
    .preview-views > span { display: none; } .preview-views { padding: 0 4px; border-color: rgba(70, 72, 50, .4); }
    @media (min-width: 701px) and (max-width: 1100px) { .preview-views { gap: 0; } .preview-views button { padding: 0 5px; } }
    @media (max-width: 700px) { .preview-views { right: auto; left: 50%; transform: translateX(-50%); bottom: 62px; background: #f7f5f0ee; white-space: nowrap; } }` }));
  if (view !== 'midday' && view !== 'evening') return;
  document.getElementById('onboarding').click();
  document.querySelector('.bar .first')?.click();
  document.querySelector('[aria-label="Open day book"]')?.click();
  document.querySelector('.divider-tabs [aria-label^="day"]')?.click();
})();
