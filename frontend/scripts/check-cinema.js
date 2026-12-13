(() => {
  const $ = s => document.querySelector(s);
  const img = $('#caseImagePreview'), state = $('#caseState');
  if (!img || !state) return;
  const calm = matchMedia('(prefers-reduced-motion: reduce)');

  const d = document.createElement('dialog');
  d.className = 'cine';
  d.setAttribute('aria-label', 'Photo check');
  d.innerHTML = '<div class="cine-frame"><img alt="Photo being checked"><i></i></div><div class="cine-text" aria-live="polite"><h2></h2><p class="cine-score"></p><ol></ol></div><button type="button"></button>';
  document.body.append(d);
  const frame = d.querySelector('.cine-frame'), photo = d.querySelector('img'), title = d.querySelector('h2'),
    score = d.querySelector('.cine-score'), list = d.querySelector('ol'), button = d.querySelector('button');
  let started = 0, timer;

  // Move the photo between the page and the centre of the screen.
  function fly(from, back) {
    const to = frame.getBoundingClientRect();
    if (calm.matches || !from.width || !to.width) return null;
    const away = `translate(${from.left + from.width / 2 - to.left - to.width / 2}px,${from.top + from.height / 2 - to.top - to.height / 2}px) scale(${Math.min(.6, from.width / to.width, from.height / to.height)})`;
    const keys = [{transform: away, opacity: .4}, {transform: 'none', opacity: 1}];
    return frame.animate(back ? keys.reverse() : keys, {duration: 800, easing: 'cubic-bezier(.7,0,.2,1)'});
  }
  function mirrorSteps() {
    list.replaceChildren(...[...document.querySelectorAll('#analysisSteps li')].map(li => li.cloneNode(true)));
  }
  function open() {
    clearTimeout(timer);
    started = performance.now();
    d.dataset.mode = 'scan';
    title.textContent = 'Looking closely…';
    score.textContent = '';
    button.hidden = true;
    button.setAttribute('aria-hidden', 'true');
    photo.src = img.src;
    mirrorSteps();
    if (!d.open) d.showModal();
    const from = $('.photo-drop').getBoundingClientRect();
    photo.decode().then(() => fly(from)).catch(() => {});
  }
  function reveal() {
    const failed = state.textContent === 'RETRY';
    const verdict = $('#caseVerdict').textContent;
    const normalizedVerdict = verdict.trim().toLowerCase();
    const mode = failed ? 'fail' : /unsure|needs review|uncertain|incomplete/.test(normalizedVerdict) ? 'unsure' : /ai-generated|looks ai|likely ai/.test(normalizedVerdict) ? 'ai' : /real photo|looks real|no strong ai signs/.test(normalizedVerdict) ? 'real' : 'unsure';
    d.dataset.mode = mode;
    title.textContent = failed ? 'Check not completed' : verdict;
    score.textContent = '';
    button.textContent = 'See details';
    button.hidden = false;
    button.removeAttribute('aria-hidden');
    mirrorSteps();
  }
  function close() {
    clearTimeout(timer);
    const done = () => { if (d.open) d.close(); };
    const animation = d.dataset.mode === 'scan' ? null : fly(img.getBoundingClientRect(), true);
    if (animation) animation.onfinish = done; else done();
  }
  button.onclick = close;
  d.addEventListener('close', () => clearTimeout(timer));
  addEventListener('hashchange', () => { if (d.open) d.close(); });

  // Follow the existing detector code without changing it.
  new MutationObserver(() => { if (img.getAttribute('src')) open(); })
    .observe(img, {attributes: true, attributeFilter: ['src']});
  new MutationObserver(() => {
    if (!d.open || !['DONE', 'RETRY', 'SAVED RESULT'].includes(state.textContent.trim())) return;
    clearTimeout(timer);
    timer = setTimeout(reveal, Math.max(0, 5000 - (performance.now() - started)));
  }).observe(state, {childList: true, characterData: true, subtree: true});
  new MutationObserver(() => { if (d.open) mirrorSteps(); })
    .observe($('#analysisSteps'), {subtree: true, attributes: true});
})();
