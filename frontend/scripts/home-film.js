const home = document.querySelector('.screen[data-screen="home"]');
if (!home) throw new Error('Home screen is missing');

const portraitUrl = 'https://images.unsplash.com/photo-1701096351544-7de3c7fa0272?auto=format&fit=crop&fm=jpg&q=82&w=1200&h=1800';
const film = document.createElement('section');
film.className = 'gfilm gfilm-scroll-gated';
film.setAttribute('aria-label', 'How a portrait moves through an image check');
film.innerHTML = `
  <div class="gfilm-stage">
    <header class="gfilm-heading">
      <span>ONE IMAGE · FROM FILE TO REVIEW</span>
      <h2>How it <em>works?</em></h2>
      <p>Follow one portrait through the stages of a check.</p>
    </header>
    <div class="gfilm-world">
      <svg class="gfilm-route" viewBox="0 0 1000 500" preserveAspectRatio="none" aria-hidden="true">
        <path class="gfilm-route-base" d="M150 278 C310 278 360 155 500 155 S700 278 850 278"/>
        <path class="gfilm-route-flow" d="M150 278 C310 278 360 155 500 155 S700 278 850 278"/>
        <g class="gfilm-route-nodes"><circle cx="150" cy="278" r="7"/><circle cx="500" cy="155" r="7"/><circle cx="850" cy="278" r="7"/></g>
        <g class="gfilm-route-labels"><text x="150" y="310">FILE</text><text x="500" y="132">IMAGE</text><text x="850" y="310">REVIEW</text></g>
      </svg>
      <figure class="gfilm-photo">
        <img class="gfilm-photo-main" src="${portraitUrl}" alt="Color portrait photograph of a woman, used as an illustrative example">
        <img class="gfilm-channel gfilm-channel-red" src="${portraitUrl}" alt="" aria-hidden="true">
        <img class="gfilm-channel gfilm-channel-blue" src="${portraitUrl}" alt="" aria-hidden="true">
        <span class="gfilm-scan" aria-hidden="true"></span>
        <span class="gfilm-block-grid" aria-hidden="true"></span>
        <span class="gfilm-viewfinder" aria-hidden="true"><i></i><i></i><i></i><i></i></span>
        <figcaption>Portrait photo · illustrative only</figcaption>
      </figure>
      <div class="gfilm-patch" aria-hidden="true"><img src="${portraitUrl}" alt=""><span>224 × 224<br>centre crop</span></div>
      <div class="gfilm-detail gfilm-file-card" aria-hidden="true">
        <span>FILE READ</span><strong>Format</strong><i>Dimensions</i><i>File details</i>
      </div>
      <div class="gfilm-detail gfilm-origin-card" aria-hidden="true">
        <span>ORIGIN CHECK</span><strong>Provenance</strong><i>Available records are inspected</i><small>Missing records prove nothing</small>
      </div>
      <div class="gfilm-feature-stack" aria-hidden="true">
        <span class="gfilm-feature-label">FROZEN CLIP FEATURES</span>
        <i><b></b></i><i><b></b></i><i><b></b></i><i><b></b></i>
        <div class="gfilm-feature-ribbon"><b></b><b></b><b></b><b></b></div>
        <div class="gfilm-feature-stats"><div><strong>4</strong><span>layers</span><small>12 · 16 · 20 · 24</small></div><div><strong>4,096</strong><span>joined features</span></div></div>
      </div>
      <div class="gfilm-verdict" aria-hidden="true">
        <span>RESULT · ILLUSTRATION</span>
        <strong>Read with context.</strong>
        <small>No live score is shown in this film.</small>
      </div>
    </div>
    <div class="gfilm-story" aria-live="polite">
      <span class="gfilm-step">01 / 04</span>
      <div><h3>Read the file</h3><p>The image is opened and its basic file details are read.</p></div>
      <div class="gfilm-meter" aria-hidden="true"><i></i></div>
    </div>
    <footer class="gfilm-footer">
      <div class="gfilm-footer-copy"><span>YOUR TURN</span><h3>Put a photo through the same check.</h3><p>Illustration, not model output. A score is a signal for review, not proof.</p></div>
      <a href="#check">Check a photo <span aria-hidden="true">↗</span></a>
    </footer>
  </div>`;
home.append(film);

const $ = selector => film.querySelector(selector);
const headingKicker = $('.gfilm-heading > span');
const headingTitle = $('.gfilm-heading h2');
const headingSubtitle = $('.gfilm-heading p');
const photo = $('.gfilm-photo');
const photoMain = $('.gfilm-photo-main');
const channelRed = $('.gfilm-channel-red');
const channelBlue = $('.gfilm-channel-blue');
const scan = $('.gfilm-scan');
const blockGrid = $('.gfilm-block-grid');
const viewfinder = $('.gfilm-viewfinder');
const patch = $('.gfilm-patch');
const fileCard = $('.gfilm-file-card');
const originCard = $('.gfilm-origin-card');
const featureStack = $('.gfilm-feature-stack');
const verdictCard = $('.gfilm-verdict');
const stepLabel = $('.gfilm-step');
const stepTitle = $('.gfilm-story h3');
const stepText = $('.gfilm-story p');
const meter = $('.gfilm-meter i');
const routeFlow = $('.gfilm-route-flow');
const footer = $('.gfilm-footer');
const originEye = home.querySelector('#loupe');
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
const scenes = [
  ['Read the file', 'The image format, dimensions and file details are read.'],
  ['Check its origin', 'Available origin records are inspected. If there is no record, that proves nothing.'],
  ['Analyse the picture', 'A 224 × 224 crop feeds frozen CLIP features from four layers. This is an illustration, not a live run.'],
  ['Read the result', 'The result needs context. This film does not invent or display a detector score.'],
];
const clamp = n => Math.max(0, Math.min(1, n));
const smooth = (a, b, x) => { const t=clamp((x-a)/(b-a)); return t*t*(3-2*t); };
let framePending = false;
let displayedProgress = 0;
let displayedReveal = 0;
let lastFrameTime = 0;
let matchStart = {x:0,y:0,scale:.4};

function measureMatch(){
  if(!originEye)return;
  const source=originEye.getBoundingClientRect();
  const stage=film.querySelector('.gfilm-stage').getBoundingClientRect();
  const target=photo.getBoundingClientRect();
  if(!source.width||!target.width)return;
  matchStart={
    x:source.left+source.width/2-(target.left-stage.left+stage.left+target.width/2),
    y:source.top+source.height/2-(target.top-stage.top+stage.top+target.height/2),
    scale:Math.max(.2,Math.min(.5,Math.min(source.width/target.width,source.height/target.height)*.42))
  };
}
function setCard(el,progress,x,y,scale,blur=0){
  el.style.opacity=String(clamp(progress));
  const centered=el===patch;
  const tx=centered?`calc(-50% + ${x}px)`:x+'px';
  const ty=centered?`calc(-50% + ${y}px)`:y+'px';
  el.style.transform=`translate3d(${tx},${ty},0) scale(${scale})`;
  el.style.filter=blur?`blur(${blur}px)`:'none';
}
function draw(now=performance.now()){
  framePending=false;
  const range=Math.max(1,film.offsetHeight-home.clientHeight);
  const distance=home.getBoundingClientRect().top-film.getBoundingClientRect().top;
  const targetProgress=clamp(distance/range);
  const elapsed=lastFrameTime?Math.min(50,now-lastFrameTime):16.7;
  lastFrameTime=now;
  const blend=reducedMotion?1:1-Math.exp(-elapsed/90);
  displayedProgress+=(targetProgress-displayedProgress)*blend;
  const targetReveal=smooth(30,170,home.scrollTop);
  displayedReveal+=(targetReveal-displayedReveal)*blend;
  if(Math.abs(targetProgress-displayedProgress)<.0007)displayedProgress=targetProgress;
  if(Math.abs(targetReveal-displayedReveal)<.001)displayedReveal=targetReveal;
  const p=displayedProgress;
  const reveal=displayedReveal;
  const headingLevels=[smooth(0,.58,reveal),smooth(.12,.82,reveal),smooth(.42,1,reveal)];
  [headingKicker,headingTitle,headingSubtitle].forEach((el,index)=>{
    const amount=headingLevels[index];
    el.style.opacity=String(amount);
    el.style.visibility=amount>.005?'visible':'hidden';
    el.style.transform=`translate3d(0,${(1-amount)*12}px,0)`;
    el.style.filter=reducedMotion?'none':`blur(${(1-amount)*4}px)`;
  });
  const n=Math.min(3,Math.floor(p*4));
  const [heading,description]=scenes[n];
  if(stepTitle.textContent!==heading)stepTitle.textContent=heading;
  if(stepText.textContent!==description)stepText.textContent=description;
  stepLabel.textContent=`0${n+1} / 04`;
  meter.style.transform=`scaleX(${p})`;
  film.style.setProperty('--film-progress',p.toFixed(4));

  const entry=smooth(0,.15,p);
  const travel=smooth(.16,.42,p);
  const split=smooth(.31,.43,p)*(1-smooth(.56,.67,p));
  const compression=smooth(.40,.54,p)*(1-smooth(.61,.73,p));
  const crop=smooth(.56,.70,p)*(1-smooth(.77,.88,p));
  const features=smooth(.68,.84,p)*(1-smooth(.88,.96,p));
  const verdict=smooth(.84,.98,p);
  const isSmall=matchMedia('(max-width:800px)').matches;
  const startX=matchStart.x || (isSmall?window.innerWidth*.27:window.innerWidth*.31);
  const startY=matchStart.y || (isSmall?window.innerHeight*.20:window.innerHeight*.24);
  const scale=matchStart.scale || .35;
  const moveX=startX*(1-entry)-window.innerWidth*.18*travel;
  const moveY=startY*(1-entry)+window.innerHeight*.04*travel;
  const enterScale=scale+(1-scale)*entry;
  const settleScale=1-.23*travel;
  photo.style.transform=`translate3d(calc(-50% + ${moveX}px),calc(-50% + ${moveY}px),0) scale(${enterScale*settleScale})`;
  photo.style.filter=`saturate(${.82+.18*entry}) brightness(${.88+.12*entry}) blur(${(1-entry)*1.2}px)`;
  channelRed.style.opacity=String(split*.72);
  channelBlue.style.opacity=String(split*.72);
  channelRed.style.transform=`translate3d(${-24*split}px,${3*split}px,0)`;
  channelBlue.style.transform=`translate3d(${24*split}px,${-3*split}px,0)`;
  blockGrid.style.opacity=String(compression*.82);
  blockGrid.style.transform=`scale(${1+compression*.06})`;
  scan.style.opacity=String(clamp(smooth(.05,.14,p)*(1-smooth(.87,.96,p))));
  scan.style.top=`${5+Math.min(1,p/.8)*90}%`;
  viewfinder.style.opacity=String(crop);
  viewfinder.style.transform=`translate3d(${(1-crop)*-14}px,${(1-crop)*5}px,0) scale(${1+crop*.08})`;

  const patchX=isSmall?window.innerWidth*.24:window.innerWidth*.23;
  const patchY=isSmall?window.innerHeight*.16:window.innerHeight*.09;
  setCard(patch,crop,patchX*crop,patchY*crop,.18+.82*crop,1.5*(1-crop));
  setCard(fileCard,smooth(.08,.18,p)*(1-smooth(.24,.30,p)),-window.innerWidth*.31*(1-smooth(.08,.18,p)),0,1,.5);
  setCard(originCard,smooth(.32,.40,p)*(1-smooth(.50,.58,p)),window.innerWidth*.30*(1-smooth(.32,.40,p)),0,1,.5);
  setCard(featureStack,features,window.innerWidth*.25*(1-features),0,.9+.1*features,2*(1-features));
  featureStack.querySelectorAll('i b').forEach((bar,index)=>{bar.style.transform=`scaleY(${features*(.36+((index*17+29)%53)/100)})`});
  featureStack.querySelectorAll('.gfilm-feature-ribbon b').forEach((bar,index)=>{bar.style.transform=`scaleX(${features*(.5+((index*13+17)%43)/100)})`});
  setCard(verdictCard,verdict,window.innerWidth*.16*(1-verdict),window.innerHeight*.08*(1-verdict),.92+.08*verdict,3*(1-verdict));
  const cta=smooth(.88,.97,p);
  footer.style.opacity=String(cta);
  footer.style.transform=`translate3d(0,${(1-cta)*18}px,0)`;
  footer.style.pointerEvents=cta>.96?'auto':'none';
  routeFlow.style.strokeDashoffset=String(1000*(1-p));
  if(Math.abs(targetProgress-displayedProgress)>.0007||Math.abs(targetReveal-displayedReveal)>.001){framePending=true;requestAnimationFrame(draw)}
}
function requestDraw(){if(framePending)return;framePending=true;requestAnimationFrame(draw)}
requestAnimationFrame(()=>{measureMatch();requestDraw()});
home.addEventListener('scroll',requestDraw,{passive:true});
addEventListener('resize',()=>{measureMatch();requestDraw()});
