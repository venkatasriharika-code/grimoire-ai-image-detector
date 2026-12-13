const sitePages = [['home','Home'], ['check','Check a photo'], ['leak','Dataset checker'], ['audit','Results'], ['about','About']];
const siteScreen = name => document.querySelector(`[data-screen="${name}"]`);
const menu = document.querySelector('.product-nav');
const menuBar = document.createElement('header');
menuBar.className = 'floating-menu';
const rail = menu.closest('.rail');
menuBar.append(menu);
const grimoireWordmark = document.createElement('a');
grimoireWordmark.className = 'grimoire-wordmark';
grimoireWordmark.href = '#home';
grimoireWordmark.setAttribute('aria-label', 'Grimoire home');
grimoireWordmark.innerHTML = '<span class="grimoire-name">Grim<svg class="wordmark-loupe" viewBox="0 0 24 24" aria-hidden="true"><circle cx="9.5" cy="9.5" r="6.2"/><path d="m14.2 14.2 8 8"/></svg>ire</span>';
menuBar.prepend(grimoireWordmark);
rail.replaceWith(menuBar);
menu.setAttribute('aria-label', 'Main navigation');
const menuLabels = ['Home', 'Check', 'Dataset', 'Results', 'About'];
const menuIcons = ['M3 11L12 3l9 8v10H3z', 'M5 4h14v16H5z M8 15l3-4 2 2 2-3 2 5', 'M3 6h18v5H3z M3 14h18v5H3z', 'M5 20v-6 M12 20V9 M19 20V4', 'M12 11v7 M12 6v1 M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20'];
menu.replaceChildren(...sitePages.map(([id, label], index) => {
  const link = document.createElement('a');
  link.href = '#' + id;
  link.dataset.route = id;
  link.setAttribute('aria-label', label);
  link.innerHTML = `<svg aria-hidden="true" viewBox="0 0 24 24"><path d="${menuIcons[index]}"/></svg><span>${menuLabels[index]}</span>`;
  return link;
}));

siteScreen('verify').remove();
const aboutHowItWorks = siteScreen('learn');
aboutHowItWorks.classList.remove('screen','active');
aboutHowItWorks.removeAttribute('data-screen');
aboutHowItWorks.classList.add('about-how-it-works');
aboutHowItWorks.querySelector('.screen-header .kicker')?.remove();
const aboutHowHeading = aboutHowItWorks.querySelector('.screen-header h2');
if (aboutHowHeading) aboutHowHeading.innerHTML = 'How it <em>works</em>';
siteScreen('about').append(aboutHowItWorks);

// Keep Forward it in the Check page flow instead of hiding it in a disclosure.
const forwardSource = siteScreen('forward');
const forwardInline = document.createElement('section');
forwardInline.id = 'forward';
forwardInline.className = 'forward-inline';
forwardInline.append(...forwardSource.children);
forwardSource.remove();
forwardInline.querySelector('.screen-header .kicker')?.remove();
forwardInline.querySelector('.screen-header h2').innerHTML = 'What does a <em>re-send</em> change?';
forwardInline.querySelector('.screen-intro').textContent = 'Compare the original photo with a re-sent version.';
forwardInline.querySelector('#resends').max = '20';
forwardInline.querySelector('.forward-preview > p')?.remove();
const forwardDrop = document.createElement('div');
forwardDrop.className = 'photo-drop forward-drop';
const forwardInput = forwardInline.querySelector('#forwardInput');
const forwardChoose = forwardInline.querySelector('#forwardChoose');
const forwardPrompt = document.createElement('span');
forwardPrompt.textContent = 'or drag your photo here';
forwardChoose.textContent = 'Choose a photo';
forwardDrop.append(forwardInput, forwardChoose, forwardPrompt);
const forwardControls = forwardInline.querySelector('.drop-card');
forwardControls.prepend(forwardDrop);
forwardInput.addEventListener('change', () => {
  const preview = forwardInline.querySelector('#beforeAfter');
  if (preview.dataset.url) URL.revokeObjectURL(preview.dataset.url);
  delete preview.dataset.url;
  preview.replaceChildren();
  preview.classList.remove('animate-result', 'is-processing');
  forwardProgress.hidden = true;
  forwardProgress.dataset.phase = 'idle';
  forwardMeter.value = 0;
});
forwardDrop.addEventListener('dragover', event => {
  event.preventDefault();
  forwardDrop.classList.add('is-dragover');
});
forwardDrop.addEventListener('dragleave', event => {
  if (!forwardDrop.contains(event.relatedTarget)) forwardDrop.classList.remove('is-dragover');
});
forwardDrop.addEventListener('drop', event => {
  event.preventDefault();
  forwardDrop.classList.remove('is-dragover');
  const file = event.dataTransfer.files?.[0];
  if (!file) return;
  if (!['image/jpeg','image/png','image/webp'].includes(file.type) || file.size > 8 * 1024 * 1024) {
    forwardInline.querySelector('#forwardInfo').textContent = 'Choose a JPG, PNG or WebP photo under 8 MB.';
    return;
  }
  const transfer = new DataTransfer();
  transfer.items.add(file);
  forwardInput.files = transfer.files;
  forwardInput.dispatchEvent(new Event('change', {bubbles:true}));
});
siteScreen('check').append(forwardInline);

const audit = siteScreen('audit');
audit.innerHTML = '<header class="screen-header"><div><p class="kicker">04 / RESULTS</p><h2>Results</h2></div><p class="screen-intro">Accuracy is 95% on test images from generators included in the training data. Balanced accuracy is 75% and 76% on two unseen image sets.</p></header>';
const groups = [
  ['Familiar-source test', [['Accuracy',95]], 'Test images came from AI generators also represented in training data.'],
  ['Unseen image set 1', [['Balanced accuracy',75]], 'AI recall 81% · Real recall 70%.'],
  ['Unseen image set 2', [['Balanced accuracy',76]], 'AI recall 69% · Real recall 83%.']
];
for (const [title, rows, note] of groups) {
  const card = document.createElement('article');
  card.className = 'result-card';
  card.innerHTML = `<h3>${title}</h3>${rows.map(([label, value]) => `<div class="result-row"><span>${label}</span><div class="result-track" aria-hidden="true"><b style="--value:${value}%"></b></div><strong>${value}%</strong></div>`).join('')}${note ? `<p>${note}</p>` : ''}`;
  audit.append(card);
}

const aboutCopy=siteScreen('about').querySelector('.about-grid > div');
aboutCopy.replaceChildren(
  Object.assign(document.createElement('p'),{textContent:'Grimoire brings photo analysis, file details, and re-send stress tests into one digital-forensics workspace.'}),
  Object.assign(document.createElement('p'),{textContent:'A frozen CLIP-based model returns a score for review.'})
);
const aboutCard=siteScreen('about').querySelector('.about-card');
if(aboutCard){
  const socialIcons={
    GitHub:'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 .297c-6.63 0-12 5.373-12 12 0 5.303 3.438 9.8 8.205 11.385.6.113.82-.258.82-.577 0-.285-.01-1.04-.015-2.04-3.338.724-4.042-1.61-4.042-1.61-.546-1.387-1.333-1.756-1.333-1.756-1.09-.745.083-.729.083-.729 1.205.084 1.84 1.237 1.84 1.237 1.07 1.834 2.807 1.304 3.492.997.108-.775.418-1.305.762-1.605-2.665-.3-5.467-1.334-5.467-5.931 0-1.311.469-2.381 1.236-3.221-.124-.303-.536-1.524.117-3.176 0 0 1.008-.322 3.301 1.23a11.5 11.5 0 0 1 6.006 0c2.291-1.552 3.297-1.23 3.297-1.23.655 1.653.243 2.874.12 3.176.77.84 1.234 1.91 1.234 3.221 0 4.609-2.807 5.628-5.479 5.922.43.372.823 1.102.823 2.222 0 1.604-.014 2.896-.014 3.286 0 .322.216.694.825.576C20.565 22.092 24 17.592 24 12.297c0-6.627-5.373-12-12-12"/></svg>',
    LinkedIn:'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20.447 20.452h-3.554v-5.569c0-1.328-.027-3.037-1.852-3.037-1.853 0-2.136 1.445-2.136 2.939v5.667H9.35V9h3.414v1.561h.049c.476-.9 1.637-1.85 3.37-1.85 3.601 0 4.267 2.37 4.267 5.455v6.286zM5.337 7.433a2.062 2.062 0 1 1 0-4.124 2.062 2.062 0 0 1 0 4.124zM7.119 20.452H3.554V9h3.565v11.452zM22.225 0H1.771C.792 0 0 .774 0 1.729v20.542C0 23.227.792 24 1.771 24h20.451C23.2 24 24 23.227 24 22.271V1.729C24 .774 23.2 0 22.222 0h.003z"/></svg>'
  };
  const linkedinUrl='https://www.linkedin.com/in/venkata-sriharika-prathipati-b9491b300';
  const existing=[...aboutCard.querySelectorAll(':scope > a')];
  const urls={GitHub:'https://github.com/venkatasriharika-code/grimoire-forensics',LinkedIn:linkedinUrl};
  const links=document.createElement('nav');
  links.className='about-socials';
  links.setAttribute('aria-label','Professional profiles');
  for(const label of ['GitHub','LinkedIn']){
    const anchor=document.createElement('a');
    anchor.href=urls[label];
    anchor.className='about-social-link brand-'+label.toLowerCase();
    anchor.target='_blank';
    anchor.rel='noopener noreferrer';
    anchor.setAttribute('aria-label',label+' profile');
    anchor.innerHTML=`${socialIcons[label]}<span>${label}</span><b aria-hidden="true">↗</b>`;
    links.append(anchor);
  }
  existing.forEach(a=>a.remove());
  const blurb=aboutCard.querySelector('p');
  if(blurb) blurb.textContent='Project notes, notebooks, and supporting materials.';
  aboutCard.querySelector('h3')?.after(links);
}
const aboutStepsGrid=siteScreen('about').querySelector('.about-how-it-works .learn-grid');
if(aboutStepsGrid){
  const aboutSteps=[
    ['01','Read the file','Capture its format, dimensions, size, and available details.'],
    ['02','Review file details','Inspect the metadata available with the image.'],
    ['03','Stress the image','Compare it after resizing and repeated JPEG re-sends.'],
    ['04','Review the result','A frozen classifier returns a score for human review.'],
    ['05','Audit the dataset','Check whether file properties reveal the class labels.']
  ];
  aboutStepsGrid.innerHTML=aboutSteps.map(([number,title,description])=>`<article class="learn-card"><b>${number}</b><h3>${title}</h3><p>${description}</p></article>`).join('');
}
siteScreen('check').querySelector('.case-preview .case-panel-head span').textContent='IMAGE PREVIEW';
siteScreen('check').querySelector('.case-score .case-panel-head span').textContent='RESULT';
siteScreen('check').querySelector('.case-warning')?.remove();
siteScreen('about').querySelector('.screen-header .kicker').textContent = '05 / ABOUT';
siteScreen('leak').querySelector('.screen-header .kicker').textContent = '03 / DATASET CHECKER';
const check = siteScreen('check');
const originPanel = check.querySelector('.case-metadata');
const fileDetails = document.createElement('details');
fileDetails.className = 'case-file-details';
const fileSummary = document.createElement('summary');
fileSummary.textContent = 'Origin and file details';
originPanel.before(fileDetails);
fileDetails.append(fileSummary, originPanel);
const datasetDemo = siteScreen('leak').querySelector('.leak-demo');
if (datasetDemo) datasetDemo.classList.add('dataset-explanation');
check.querySelector('.screen-header .kicker').textContent = '02 / CHECK A PHOTO';
check.querySelector('.screen-header h2').innerHTML = '<em>Check</em> a photo';
check.querySelector('.screen-intro').textContent = 'Made for photos. Charts, posters and screenshots are unreliable.';
check.querySelector('.permanent-warning')?.remove();
check.querySelector('.case-stability')?.remove();
check.querySelector('.screen-intro').textContent = 'Made for photos. Charts, posters and screenshots are unreliable. Upload one photo for a combined check.';
const drop = document.createElement('div');
drop.className = 'photo-drop';
const upload = check.querySelector('.case-upload');
drop.append(upload.querySelector('#uploadButton'), document.createTextNode(' or drag a photo here'));
const uploadDetails = upload.querySelector(':scope > span');
if (uploadDetails) uploadDetails.textContent = 'JPG, PNG or WebP · max 8 MB';
upload.prepend(drop);
const input = check.querySelector('#imageInput');
drop.addEventListener('dragover', event => event.preventDefault());
drop.addEventListener('drop', event => {
  event.preventDefault();
  if (!event.dataTransfer.files.length) return;
  const files = new DataTransfer();
  files.items.add(event.dataTransfer.files[0]);
  input.files = files.files;
  input.dispatchEvent(new Event('change'));
});

const forward = document.querySelector('#forwardInput');
const simulate = document.querySelector('#simulate');
const forwardInfo = document.querySelector('#forwardInfo');
const forwardProgress = document.createElement('div');
forwardProgress.className = 'forward-run-status';
forwardProgress.hidden = true;
forwardProgress.setAttribute('role', 'status');
forwardProgress.setAttribute('aria-live', 'polite');
forwardProgress.innerHTML = `<div class="forward-run-steps"><span data-step="read">Read image</span><span data-step="recompress">Recompress <b data-round-count></b></span><span data-step="compare">Compare</span></div><progress max="20" value="0" aria-label="Completed recompression passes"></progress><p data-run-message></p>`;
simulate.after(forwardProgress);
const forwardSteps = [...forwardProgress.querySelectorAll('[data-step]')];
const forwardRoundCount = forwardProgress.querySelector('[data-round-count]');
const forwardRunMessage = forwardProgress.querySelector('[data-run-message]');
const forwardMeter = forwardProgress.querySelector('progress');
const setForwardStep = (current, completed = []) => {
  for (const step of forwardSteps) {
    const name = step.dataset.step;
    step.dataset.state = completed.includes(name) ? 'complete' : name === current ? 'current' : 'pending';
  }
};
simulate.onclick = async () => {
  const file = forward.files[0];
  if (!file) {
    forwardInfo.textContent = 'Choose a photo first.';
    return;
  }
  const url = URL.createObjectURL(file);
  const before = new Image();
  before.src = url;
  const preview = document.querySelector('#beforeAfter');
  const rounds = Number(document.querySelector('#resends').value);
  simulate.disabled = true;
  forwardProgress.hidden = false;
  forwardProgress.dataset.phase = 'read';
  forwardMeter.max = rounds;
  forwardMeter.value = 0;
  forwardRoundCount.textContent = `0 / ${rounds}`;
  forwardRunMessage.textContent = 'Opening the selected image';
  setForwardStep('read');
  preview.classList.remove('animate-result');
  preview.classList.add('is-processing');
  try {
    await before.decode();
    const canvas = document.createElement('canvas');
    const scale = Math.min(1, 1600 / Math.max(before.width, before.height));
    canvas.width = Math.max(1, Math.round(before.width * scale));
    canvas.height = Math.max(1, Math.round(before.height * scale));
    const ctx = canvas.getContext('2d', {alpha:false});
    ctx.drawImage(before, 0, 0, canvas.width, canvas.height);
    const after = new Image();
    forwardProgress.dataset.phase = 'recompress';
    forwardRunMessage.textContent = 'Recompressing the image';
    setForwardStep('recompress', ['read']);
    for (let i = 0; i < rounds; i++) {
      after.src = canvas.toDataURL('image/jpeg', .65);
      await after.decode();
      if (i + 1 < rounds) ctx.drawImage(after, 0, 0);
      forwardMeter.value = i + 1;
      forwardRoundCount.textContent = `${i + 1} / ${rounds}`;
      forwardRunMessage.textContent = `Completed re-send ${i + 1} of ${rounds}`;
      await new Promise(requestAnimationFrame);
    }
    const figure = (label, image, forwarded = false) => {
      const fig = document.createElement('figure');
      const caption = document.createElement('figcaption');
      caption.textContent = image.alt = label;
      fig.append(image, caption);
      if (forwarded) {
        const scan = document.createElement('span');
        scan.className = 'forward-scan';
        scan.setAttribute('aria-hidden', 'true');
        fig.append(scan);
      }
      return fig;
    };
    forwardProgress.dataset.phase = 'compare';
    forwardRunMessage.textContent = 'Preparing the side-by-side comparison';
    setForwardStep('compare', ['read', 'recompress']);
    if (preview.dataset.url) URL.revokeObjectURL(preview.dataset.url);
    preview.replaceChildren(figure('Original', before), figure(`After ${rounds} re-sends`, after, true));
    preview.dataset.url = url;
    forwardProgress.dataset.phase = 'complete';
    forwardRunMessage.textContent = `Comparison ready · ${rounds} completed re-sends`;
    setForwardStep(null, ['read', 'recompress', 'compare']);
    const afterFigure = preview.children[1];
    afterFigure.style.setProperty('--scan-distance', `${Math.max(0, after.getBoundingClientRect().height - 2)}px`);
    void preview.offsetWidth;
    preview.classList.remove('is-processing');
    preview.classList.add('animate-result');
  } catch {
    URL.revokeObjectURL(url);
    preview.classList.remove('is-processing');
    forwardProgress.dataset.phase = 'error';
    forwardRunMessage.textContent = 'Could not prepare this image comparison';
    forwardInfo.textContent = 'Could not open this image.';
  } finally {
    simulate.disabled = false;
  }
};
function applySiteRoute() {
  const hash = location.hash.slice(1);
  const aliases = {demo:'check', forward:'check', verify:'about', learn:'about'};
  const id = aliases[hash] || (sitePages.some(([page]) => page === hash) ? hash : 'home');
  menu.style.setProperty('--active-tab', sitePages.findIndex(([page]) => page === id));
  for (const [page] of sitePages) {
    const screen = siteScreen(page);
    screen.classList.toggle('active', page === id);
    if (page === id) screen.classList.remove('is-leaving');
  }
  for (const link of menu.children) {
    const active = link.dataset.route === id;
    link.classList.toggle('active', active);
    if (active) link.setAttribute('aria-current','page');
    else link.removeAttribute('aria-current');
  }
  document.querySelector('.screens').scrollTop = 0;
  if (hash === 'forward') requestAnimationFrame(() => document.getElementById('forward')?.scrollIntoView({block:'start'}));
}
history.scrollRestoration = 'manual';
applySiteRoute();
requestAnimationFrame(() => {
  if (!location.hash || location.hash === '#home') document.querySelector('.screens').scrollTop = 0;
});

const motionPreference = matchMedia('(prefers-reduced-motion: reduce)');
let screenTransition;

addEventListener('hashchange', () => {
  const oldScreen = document.querySelector('.screens > .screen.active');
  const rawTarget = location.hash.slice(1) || 'home';
  const aliases = {demo:'check', forward:'check', verify:'about', learn:'about'};
  const target = aliases[rawTarget] || rawTarget;
  screenTransition?.progress(1);
  if (motionPreference.matches && window.gsap && oldScreen && oldScreen.dataset.screen !== target
      && sitePages.some(([page]) => page === target)) {
    applySiteRoute();
    const reducedIncoming = siteScreen(target);
    gsap.fromTo(reducedIncoming, {opacity:0}, {opacity:1, duration:.18, clearProps:'opacity'});
    return;
  }
  if (!window.gsap || !oldScreen || oldScreen.dataset.screen === target
      || !sitePages.some(([page]) => page === target)) {
    applySiteRoute();
    return;
  }

  if (window.GrimoireFocusTransition?.transition) {
    screenTransition = window.GrimoireFocusTransition.transition({
      oldScreen, target, applySiteRoute, siteScreen, motionPreference,
    });
    return;
  }

  applySiteRoute();
  const incoming = siteScreen(target);
  screenTransition = gsap.fromTo(incoming, {opacity:.9}, {
    opacity:1, duration:.16, clearProps:'opacity',
    onComplete:() => { screenTransition = null; },
  });
});

const grimoireFooter = document.createElement('footer');
grimoireFooter.className = 'grimoire-footer';
grimoireFooter.innerHTML = '<span>Venkata Sriharika</span><span>Grimoire</span>';
siteScreen('about').append(grimoireFooter);
