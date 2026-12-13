const home = document.querySelector('.screen[data-screen="home"]');
if (!home) throw new Error('Home screen is missing');
const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
const mobile = matchMedia('(max-width:800px)').matches;
home.classList.add('shot-deck');
home.innerHTML = `<div class="shot is-active" data-shot="0" aria-label="Grimoire home"><div class="shot-bg" style="background-image:url('/assets/shot-deck-assets/bg.webp')"></div><div class="shot-light a"></div><div class="shot-light b"></div><div class="loupe-shaft"></div><div id="loupe" class="loupe-wrap" aria-label="Animated eye inspecting four photographs"></div><div class="inspection-images" aria-label="Four photographs under inspection"><div class="inspection-ray" aria-hidden="true"></div><figure class="inspection-card card-a"><img src="/assets/shot-deck-assets/mountains-thumb.webp" alt="Mountain photograph"><span>01</span></figure><figure class="inspection-card card-b"><img src="/assets/shot-deck-assets/street-thumb.webp" alt="Street photograph"><span>02</span></figure><figure class="inspection-card card-c"><img src="/assets/shot-deck-assets/leaf-thumb.webp" alt="Leaf photograph"><span>03</span></figure><figure class="inspection-card card-d"><img src="/assets/shot-deck-assets/food-thumb.webp" alt="Food photograph"><span>04</span></figure></div><div class="shot-dust"></div><div class="shot-grain"></div><div class="shot-vignette"></div><div class="shot-one-copy"><h1 class="shot-one-title"><span class="mask"><span>Looks real.</span></span><span class="mask"><span>Looks fake.</span></span><span class="mask"><span>Looks certain.</span></span></h1><p>A closer look at the signals behind an image.</p><div class="shot-one-actions"><a class="shot-primary" href="#check">Check a photo</a></div></div><a class="shot-skip" href="#check">Skip to tools</a></div>`;
const titleLines=home.querySelectorAll('.shot-one-title .mask>span');
const description=home.querySelector('.shot-one-copy p');
const actions=home.querySelector('.shot-one-actions');
if(reduced||!window.gsap){
  titleLines.forEach(line=>{line.style.transform='none';line.style.filter='none'});
  description.style.opacity='1';actions.style.opacity='1';
}else{
  gsap.to(titleLines,{y:'0%',filter:'blur(0px)',duration:.8,ease:'power3.out',stagger:.12});
  gsap.to(description,{opacity:1,filter:'blur(0px)',duration:.65,delay:.25});
  gsap.to(actions,{opacity:1,duration:.6,delay:.4});
}
const cards=[...home.querySelectorAll('.inspection-card')], wrap=home.querySelector('.loupe-wrap'), ray=home.querySelector('.inspection-ray');
let scanIndex=-1;
function scanNext(){if(document.hidden||!home.classList.contains('active')||reduced)return;scanIndex=(scanIndex+1)%cards.length;cards.forEach((c,i)=>c.classList.toggle('is-inspected',i===scanIndex));const a=home.getBoundingClientRect(),e=wrap.getBoundingClientRect(),c=cards[scanIndex].getBoundingClientRect(),x1=e.left+e.width/2-a.left,y1=e.top+e.height/2-a.top,x2=c.left+c.width/2-a.left,y2=c.top+c.height/2-a.top;ray.style.left=`${x1}px`;ray.style.top=`${y1}px`;ray.style.width=`${Math.hypot(x2-x1,y2-y1)}px`;ray.style.transform=`rotate(${Math.atan2(y2-y1,x2-x1)}rad)`;ray.classList.remove('pulse');void ray.offsetWidth;ray.classList.add('pulse')}
setInterval(scanNext,1900);
const dust=home.querySelector('.shot-dust');if(!reduced){for(let i=0;i<(mobile?20:60);i++){const dot=document.createElement('i');dot.style.setProperty('--x',`${Math.random()*100}%`);dot.style.setProperty('--y',`${Math.random()*100}%`);dot.style.setProperty('--s',`${1+Math.random()*2}px`);dot.style.setProperty('--o',`${.1+Math.random()*.55}`);dot.style.setProperty('--d',`${7+Math.random()*10}s`);dust.appendChild(dot)}}
window.__shotDeck={current:0,metrics:{fallback:'one persistent home'}};
