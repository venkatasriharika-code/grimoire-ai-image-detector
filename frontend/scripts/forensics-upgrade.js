(() => {
  const API_BASE=location.port==='8765'?'http://127.0.0.1:8000':'';
  const home=document.querySelector('[data-screen="home"]');
  if(home){
    const h=home.querySelector('.screen-copy h1'); if(h) h.innerHTML='<span>Digital evidence.</span><em>Made inspectable.</em>';
    const p=home.querySelector('.screen-copy>p:not(.kicker)'); if(p) p.textContent='A case workspace for file identity, provenance, transformation history, model signals, and analyst review.';
    if(!home.querySelector('.forensic-dashboard')){
      const dash=document.createElement('div');dash.className='forensic-dashboard';dash.innerHTML='<article class="forensic-tile"><small><i class="tile-dot"></i>IDENTITY</small><b>Hash + metadata</b><span>Preserve what arrived</span></article><article class="forensic-tile"><small><i class="tile-dot"></i>PROVENANCE</small><b>Watermark + C2PA</b><span>Check signed history</span></article><article class="forensic-tile"><small><i class="tile-dot"></i>INTEGRITY</small><b>Forward stress</b><span>Compare transformations</span></article><article class="forensic-tile"><small><i class="tile-dot"></i>REPORT</small><b>Evidence record</b><span>Export a local case note</span></article>';
      home.querySelector('.screen-copy').appendChild(dash);
    }
    if(!home.querySelector('.case-board')){
      const board=document.createElement('section'); board.className='case-board'; board.innerHTML='<div class="case-board-head"><span>CASE INTAKE / 0001</span><b>FORENSIC WORKSPACE</b><i>LOCAL PROCESSING</i></div><div class="case-track"><div class="case-step active"><strong>01</strong><b>INTAKE</b><span>Preserve original</span></div><div class="case-connector"></div><div class="case-step"><strong>02</strong><b>IDENTITY</b><span>Hash + metadata</span></div><div class="case-connector"></div><div class="case-step"><strong>03</strong><b>TRANSFORM</b><span>Forward stress</span></div><div class="case-connector"></div><div class="case-step"><strong>04</strong><b>REVIEW</b><span>Human evidence</span></div></div>';
      home.querySelector('.tool-tiles').before(board);
    }
    if(!home.querySelector('.case-history')){
      const history=document.createElement('section');history.className='case-history';history.innerHTML='<div><small>CASE DATABASE</small><b>Recent evidence records</b></div><span id="caseDbStatus">Connecting to FastAPI…</span><div id="caseDbRows"></div>';home.querySelector('.tool-tiles').before(history);
      fetch(`${API_BASE}/api/cases?limit=3`).then(r=>{if(!r.ok)throw Error();return r.json()}).then(data=>{const rows=document.querySelector('#caseDbRows'),status=document.querySelector('#caseDbStatus');if(status)status.textContent=`${data.cases.length} saved case${data.cases.length===1?'':'s'}`;if(rows)rows.innerHTML=data.cases.map(c=>`<div><span>#${c.id} · ${c.filename}</span><b>${c.verdict||'Decision recorded'}</b><small>${c.width}×${c.height} · ${new Date(c.created_at).toLocaleString()}</small></div>`).join('')||'<p>No cases yet. Upload an image to open the first record.</p>'}).catch(()=>{const status=document.querySelector('#caseDbStatus'),rows=document.querySelector('#caseDbRows');if(status)status.textContent='FastAPI database offline';if(rows)rows.innerHTML='<p>Start the backend to load saved case records.</p>'});
    }
  }
  const verify=document.querySelector('[data-screen="verify"]');
  if(verify && !verify.querySelector('.verify-intro')){
    const navLabel=document.querySelector('[data-route="verify"] span'); if(navLabel) navLabel.textContent='Human verification';
    const kicker=verify.querySelector('.kicker'); if(kicker) kicker.textContent='04 / HUMAN VERIFICATION';
    const heading=verify.querySelector('h2'); if(heading) heading.innerHTML='Build the evidence<br><em>chain.</em>';
    const intro=document.createElement('div');intro.className='verify-intro';intro.innerHTML='<b>Human verification layer.</b> Use these checks alongside the local evidence record. They open in their own services; this site does not upload your file to them automatically.';verify.querySelector('.screen-header').after(intro);
    const grid=verify.querySelector('.info-grid');
    [['Google SynthID','Checks supported AI-watermark signals from participating tools. A missing signal is inconclusive.','Open SynthID information','https://deepmind.google/technologies/synthid/'],['Content Credentials','Inspect C2PA-signed provenance when credentials survive the workflow.','Open Content Credentials Verify','https://contentcredentials.org/verify'],['Reverse image search','Compare earlier appearances, crops, dates, and surrounding context.','Open TinEye','https://tineye.com/'],['Visual source check','Search the image or a crop in Google Lens and compare the earliest credible source.','Open Google Lens','https://lens.google.com/']].forEach(([name,desc,link,url])=>{const card=document.createElement('article');card.className='info-card verify-card';card.innerHTML=`<span>EXTERNAL CHECK</span><i class="external-tag">OPENS IN NEW TAB</i><h3>${name}</h3><p>${desc}</p><a href="${url}" target="_blank" rel="noreferrer">${link} ↗</a>`;grid.appendChild(card)});
  }
  ['leak','learn','audit','about'].forEach(route=>{const labels={leak:'Dataset audit',learn:'How it works',audit:'Evidence report',about:'Project'};const el=document.querySelector(`[data-route="${route}"] span`);if(el)el.textContent=labels[route]});
  const leak=document.querySelector('[data-screen="leak"]');
  if(leak){
    const h=leak.querySelector('h2');
    if(h) h.innerHTML='Can file properties<br><em>reveal the labels?</em>';
    const p=leak.querySelector('.screen-intro');
    if(p) p.textContent='Checks whether file type, size, or dimensions reveal the Real/AI labels—without analyzing pixels.';
    if(!leak.querySelector('.leak-demo')){
      const demo=document.createElement('div');
      demo.className='leak-demo';
      demo.innerHTML='<div class="metadata-flow" aria-label="Metadata-only dataset check"><div class="metadata-flow-step"><span>01</span><b>File type</b><small>JPEG · PNG · WebP</small></div><i aria-hidden="true">→</i><div class="metadata-flow-step"><span>02</span><b>File size</b><small>Bytes per image</small></div><i aria-hidden="true">→</i><div class="metadata-flow-step"><span>03</span><b>Dimensions</b><small>Width × height</small></div><i aria-hidden="true">→</i><div class="metadata-flow-step metadata-flow-result"><span>04</span><b>Can metadata predict the labels?</b><small>Five-fold held-out screen</small></div></div><div class="leak-explain"><span>WHY IT HELPS</span><b>Find a shortcut before trusting a benchmark.</b><p>When file properties reveal the labels, headline image scores may partly reflect how files were saved. This screen tests only that possibility; it does not judge image content or prove a dataset is clean.</p></div>';
      leak.querySelector('.zones').before(demo);
    }
    const groups=leak.querySelectorAll('.zone');
    groups.forEach(group=>{const copy=group.querySelector('p');if(copy)copy.textContent='Choose up to 500 images; at least 20 are needed.';});
  }
  const check=document.querySelector('[data-screen="check"]');
  if(check&&!check.classList.contains('case-screen')){const intro=check.querySelector('.screen-intro');if(intro)intro.textContent='Upload a file to open a case, calculate its identity signals, and run the four-variant FastAPI stress test.';const result=check.querySelector('.result-card');if(result && !result.dataset.integrated){result.dataset.integrated='1';result.innerHTML='<div class="demo-label">INTEGRATED FASTAPI CASE</div><div class="demo-prob">—</div><p>Choose an image to open a case record and run the stress test.</p><div class="stress-placeholder">Four transformations · SHA-256 · provenance signals · SQLite case history</div>';}}
  if(check && !check.classList.contains('case-screen') && !check.querySelector('.backend-status')){const status=document.createElement('div');status.className='backend-status';status.innerHTML='<span class="backend-dot"></span><b>FastAPI inference</b><em>checking connection…</em>';check.querySelector('.screen-header').after(status);fetch(`${API_BASE}/api/health`).then(r=>r.json()).then(d=>{status.classList.add('online');status.querySelector('em').textContent=d.model_loaded?'connected · CPU inference':'connected · model loading required'}).catch(()=>{status.classList.add('offline');status.querySelector('em').textContent='offline · start backend on port 8000'})}
  const input=document.querySelector('#checkInput'); if(!input)return;
  const panel=document.querySelector('#checkDrop'); if(!panel || panel.querySelector('.evidence-panel'))return;
  const ep=document.createElement('section');ep.className='evidence-panel';ep.innerHTML='<h3>Evidence record</h3><p>Everything below is calculated in your browser. The file is not uploaded by this panel.</p><div class="evidence-grid"><div class="evidence-item"><small>STATUS</small><b id="evStatus">Waiting for a file</b></div><div class="evidence-item"><small>SHA-256</small><b id="evHash">—</b></div><div class="evidence-item"><small>FORMAT / SIZE</small><b id="evFormat">—</b></div><div class="evidence-item"><small>DIMENSIONS</small><b id="evDimensions">—</b></div><div class="evidence-item"><small>FORENSIC NOTE</small><b id="evNote">—</b></div></div><div class="evidence-actions"><button class="forensic-btn" id="evExport" disabled>Export evidence JSON</button><a class="forensic-btn" href="#verify">Open human checks</a></div></section>';panel.after(ep);
  let current=null;
  const hex=buf=>[...new Uint8Array(buf)].map(x=>x.toString(16).padStart(2,'0')).join('');
  const set=(id,v)=>{const e=document.querySelector(id);if(e)e.textContent=v};
  input.addEventListener('change',async()=>{const f=input.files?.[0];if(!f)return;set('#evStatus','Hashing locally…');set('#evFormat',`${f.type||'unknown'} · ${(f.size/1024).toFixed(1)} KB`);set('#evDimensions','Reading image…');set('#evNote','Preserve the original file before editing or forwarding.');const digest=await crypto.subtle.digest('SHA-256',await f.arrayBuffer());const hash=hex(digest);const img=new Image();img.onload=()=>{set('#evDimensions',`${img.naturalWidth} × ${img.naturalHeight}`);URL.revokeObjectURL(img.src)};img.src=URL.createObjectURL(f);set('#evHash',hash);set('#evStatus','Local record ready');current={name:f.name,type:f.type,size:f.size,sha256:hash,created_at:new Date().toISOString(),source:'browser-local'};document.querySelector('#evExport').disabled=false;});
  document.querySelector('#evExport').addEventListener('click',()=>{if(!current)return;const blob=new Blob([JSON.stringify(current,null,2)],{type:'application/json'});const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download=`evidence-${current.sha256.slice(0,12)}.json`;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),500)});
})();
