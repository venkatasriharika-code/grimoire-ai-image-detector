(() => {
  const input=document.querySelector('#imageInput'), choose=document.querySelector('#uploadButton'), dashboard=document.querySelector('#caseDashboard');
  if(!input||!choose||!dashboard)return;
  const batchInput=document.querySelector('#batchInput');let currentFile=null,currentResult=null,previewUrl=null,sampleSequence=0;
  const api='/api/stress', notFound='Not found (this proves nothing)';
  let runtimePromise=null,gradioClientPromise=null;
  async function inferFile(file){
    if(!runtimePromise)runtimePromise=fetch('/api/health').then(r=>r.ok?r.json():Promise.reject(Error('Health check failed')));
    const runtime=await runtimePromise;
    if(runtime.inference_transport==='gradio-client'){
      const imageData=await new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(reader.result);reader.onerror=()=>reject(Error('Could not read image'));reader.readAsDataURL(file)});
      if(!gradioClientPromise)gradioClientPromise=(async()=>{const {Client}=await import('https://cdn.jsdelivr.net/npm/@gradio/client@2.8.0/dist/index.min.js');return Client.connect('venkatasriharika/detector-audit-lab')})();
      const client=await gradioClientPromise;
      const response=await client.predict('/stress',{image_data:imageData});
      const result=Array.isArray(response?.data)?response.data[0]:response?.data;
      if(!result||typeof result.verdict!=='string')throw Error('The image check did not complete. Please retry.');return result;
    }
    const body=new FormData();body.append('file',file);
    const response=await fetch(api,{method:'POST',body});
    if(!response.ok){let detail='Inference service unavailable';try{detail=(await response.json()).detail||detail}catch{};throw Error(detail)}
    const result=await response.json();
    if(!result.verdict&&result.variants?.[0]?.verdict)result.verdict=result.variants[0].verdict;
    return result;
  }
  choose.addEventListener('click',()=>input.click());
  // Report service readiness before the first upload so connection and model
  // weight problems are distinguishable in the visible case dashboard.
  fetch('/api/health').then(async r=>{if(!r.ok)throw Error('API health check failed');return r.json()}).then(h=>{
    const state=document.querySelector('#caseState');
    const ready=Boolean(h.model_loaded);
    if(state&&state.textContent==='READY')state.textContent=ready?'READY':'WAITING';
    if(!ready){const verdictEl=document.querySelector('#caseVerdict');if(verdictEl)verdictEl.textContent='The image check is starting up. Try again in a moment.'}
  }).catch(()=>{const state=document.querySelector('#caseState');if(state&&state.textContent==='READY')state.textContent='API OFFLINE';const verdictEl=document.querySelector('#caseVerdict');if(verdictEl&&verdictEl.textContent==='Upload a photo to score it.')verdictEl.textContent='Scoring backend is not connected. Start the FastAPI server to score images.'});
  input.addEventListener('change',()=>{const f=input.files?.[0];if(f)analyze(f)});
  const preview = dashboard.querySelector('#caseImagePreview');
  const previewFrame = document.createElement('div');
  previewFrame.className = 'photo-preview-frame';
  preview.before(previewFrame);
  previewFrame.append(preview);
  const originCard = dashboard.querySelector('.case-metadata');
  const originStatus = originCard.querySelector('.case-subtle');
  originCard.querySelector('.case-panel-head span').textContent = 'ORIGIN CHECK';
  const steps=document.createElement('ol');steps.id='analysisSteps';steps.className='analysis-steps';steps.setAttribute('aria-label','Analysis steps');
  for(const label of ['Reading file','Checking origin','Analysing','Done']){const item=document.createElement('li');item.textContent=label;steps.append(item)}
  const setStep=(active,failed=false)=>{[...steps.children].forEach((item,index)=>{item.classList.toggle('is-done',index<active);item.classList.toggle('is-active',index===active&&!failed);item.classList.toggle('is-failed',index===active&&failed)})};
  const verdictCard=document.querySelector('.case-score');verdictCard.querySelector('#caseVerdict').after(steps);
  const timing=document.createElement('p');timing.id='caseTiming';timing.className='case-subtle';steps.after(timing);
  let originRequest = Promise.resolve(null);
  const examples = [
    {filename:'punch-plush.png', answer:'Real photo'},
    {filename:'tung-tung-sahur.png', answer:'AI-generated image'}
  ];
  const exampleControls = document.createElement('div');
  exampleControls.className = 'case-examples';
  exampleControls.id = 'savedCheckExamples';
  const exampleLabel = document.createElement('span');
  exampleLabel.innerHTML = 'Try it <em>yourself!</em>';
  const exampleStatus = document.createElement('span');
  exampleStatus.setAttribute('role', 'status');
  exampleControls.append(exampleLabel);
  input.addEventListener('change', () => { exampleStatus.textContent = ''; });
  for (const {filename, answer} of examples) {
    const card = document.createElement('article');
    card.className = 'case-example-card';
    const thumbnail = document.createElement('img');
    thumbnail.src = '/parity_samples/' + encodeURIComponent(filename);
    thumbnail.alt = 'Sample image';
    thumbnail.loading = 'lazy';
    const go = document.createElement('button');
    go.type = 'button';
    go.className = 'case-example-go';
    go.textContent = 'GO';
    go.setAttribute('aria-label', 'Go: try this sample image');
    go.addEventListener('click', () => {
      runExample(filename, answer);
    });
    card.append(thumbnail, go);
    exampleControls.append(card);
  }
  exampleControls.append(exampleStatus);
  document.querySelector('.case-upload').append(exampleControls);
  const dropZone=document.querySelector('.case-upload');
  const hasFiles=event=>Array.from(event.dataTransfer?.types||[]).includes('Files');
  dropZone.addEventListener('dragenter',event=>{if(!hasFiles(event))return;event.preventDefault();dropZone.classList.add('is-dragover')});
  dropZone.addEventListener('dragover',event=>{if(!hasFiles(event))return;event.preventDefault();event.dataTransfer.dropEffect='copy';dropZone.classList.add('is-dragover')});
  dropZone.addEventListener('dragleave',event=>{if(!dropZone.contains(event.relatedTarget))dropZone.classList.remove('is-dragover')});
  dropZone.addEventListener('drop',event=>{
    if(!hasFiles(event))return;
    event.preventDefault();dropZone.classList.remove('is-dragover');
    const file=event.dataTransfer.files?.[0];if(!file)return;
    if(!['image/jpeg','image/png','image/webp'].includes(file.type)){exampleStatus.textContent='Choose a JPG, PNG or WebP photo.';return}
    if(file.size>8*1024*1024){exampleStatus.textContent='Choose a photo under 8 MB.';return}
    exampleStatus.textContent='';
    analyze(file);
  });
  async function readOrigin(file) {
    const body = new FormData();
    body.append('file', file);
    try {
      const response = await fetch('/api/origin', {method:'POST', body});
      if (!response.ok) throw Error('Origin check failed');
      const origin = await response.json();
      if (currentFile === file) {
        originStatus.textContent = origin.status === 'found'
          ? ['Content Credentials found', origin.title, origin.issuer, origin.validation].filter(Boolean).join(' · ')
          : origin.status === 'absent' ? 'No origin record found. This proves nothing.'
          : 'Content Credentials could not be read locally.';
        renderMetadata(origin.metadata);
      }
      return origin;
    } catch {
      if (currentFile === file) originStatus.textContent = 'Origin check unavailable.';
      return null;
    }
  }
  const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
  async function runExample(filename, answer) {
    const run = ++sampleSequence;
    currentFile = null;
    currentResult = null;
    originRequest = Promise.resolve(null);
    document.querySelector('#downloadCaseReport')?.remove();
    dashboard.hidden = false;
    dashboard.classList.add('processing');
    dashboard.dataset.mode = 'example';
    originCard.hidden = true;
    const image = document.querySelector('#caseImagePreview');
    if (previewUrl) { URL.revokeObjectURL(previewUrl); previewUrl = null; }
    image.src = '/parity_samples/' + encodeURIComponent(filename);
    image.alt = 'Example image being scanned';
    document.querySelector('#caseFilename').textContent = filename;
    document.querySelector('#caseDimensions').textContent = 'Loading image…';
    document.querySelector('#caseState').textContent = 'SCANNING';
    document.querySelector('#caseVerdict').textContent = 'Analysing…';
    document.querySelector('#caseTiming').textContent = '';
    document.querySelector('#metadataGrid').replaceChildren();
    originStatus.textContent = '';
    setStep(0);
    try {
      if (run !== sampleSequence) return;
      document.querySelector('#caseDimensions').textContent = image.naturalWidth ? `${image.naturalWidth} × ${image.naturalHeight} · example` : 'Example image';
      for (const step of [1, 2, 2]) {
        await pause(1250);
        if (run !== sampleSequence) return;
        setStep(step);
      }
      await pause(1250);
      if (run !== sampleSequence) return;
      setStep(3);
      document.querySelector('#caseState').textContent = 'DONE';
      document.querySelector('#caseVerdict').textContent = answer;
      image.alt = answer;
    } catch {
      if (run !== sampleSequence) return;
      document.querySelector('#caseState').textContent = 'RETRY';
      document.querySelector('#caseVerdict').textContent = 'This example image could not be loaded.';
      setStep(2, true);
    } finally {
      if (run === sampleSequence) dashboard.classList.remove('processing');
    }
  }
  function ensureDownloadButton(){
    if(document.querySelector('#downloadCaseReport'))return;
    const b=document.createElement('button');b.id='downloadCaseReport';b.className='upload-button';b.type='button';b.textContent='Download report';document.querySelector('.case-upload').append(b);b.onclick=downloadReport;
  }
  async function analyze(file){
    sampleSequence++;
    dashboard.dataset.mode = 'upload';
    originCard.hidden = false;
    currentFile=file;currentResult=null;document.querySelector("#downloadCaseReport")?.remove();originStatus.textContent="Reading original file…";originRequest=Promise.resolve(null);dashboard.hidden=false;dashboard.classList.add("processing");setStep(0);document.querySelector('#caseTiming').textContent='';
    if(previewUrl)URL.revokeObjectURL(previewUrl);previewUrl=URL.createObjectURL(file);
    document.querySelector('#caseImagePreview').src=previewUrl;document.querySelector('#caseFilename').textContent=file.name;
    document.querySelector('#caseDimensions').textContent=`${(file.size/1024).toFixed(1)} KB · reading dimensions…`;
    document.querySelector('#caseState').textContent='PROCESSING';document.querySelector('#caseVerdict').textContent='Preparing the case…';
    document.querySelector('#caseTiming').textContent='';
    const dim=await readDimensions(file);document.querySelector('#caseDimensions').textContent=`${file.type.split('/').pop()?.toUpperCase()||'Unknown'} · ${dim.width} × ${dim.height} · ${(file.size/1024).toFixed(1)} KB`;setStep(1);
    document.querySelector('#caseVerdict').textContent='Checking origin record…';originStatus.textContent='Checking the original file…';originRequest=readOrigin(file);
    await originRequest;
    if(currentFile!==file)return;
      setStep(2);document.querySelector('#caseVerdict').textContent='Analysing…';
      ensureDownloadButton()
    try{
      if(file.size>8*1024*1024)throw Error('This image is larger than the 8 MB limit. Choose a smaller JPG, PNG or WebP.');
      if(!['image/jpeg','image/png','image/webp'].includes(file.type))throw Error('Choose a JPG, PNG or WebP image.');
      const data=await inferFile(file);if(currentFile!==file)return;currentResult={...data,fileName:file.name,format:file.type,bytes:file.size,dimensions:dim};
      if(!['Looks AI to this model','Unsure','No strong AI signs found. It could still be AI.'].includes(data.verdict)||data.checks_completed!==1)throw Error('The image check did not complete. Please retry.');
      document.querySelector('#caseState').textContent='DONE';document.querySelector('#caseVerdict').textContent=data.verdict;
      document.querySelector('#caseTiming').textContent=`Check completed in ${Number(data.elapsed_seconds).toFixed(2)} seconds.`;setStep(3);
      renderMetadata(data.metadata||{});document.querySelector('#caseDimensions').textContent=`${data.metadata?.format||file.type.split('/').pop()?.toUpperCase()||'Unknown'} · ${dim.width} × ${dim.height} · ${(file.size/1024).toFixed(1)} KB`;

    }catch(err){if(currentFile!==file)return;let detail=String(err?.message||'The image check failed.').replace(/^Error:\s*/,'').slice(0,240);const timing=document.querySelector('#caseTiming');timing.replaceChildren();if(/zerogpu|zero.?gpu|gpu.{0,40}(limit|quota)|quota|exceeded.{0,40}runs/i.test(detail))detail='Hugging Face GPU run limit reached. This photo was not analysed.';document.querySelector('#caseState').textContent='RETRY';document.querySelector('#caseVerdict').textContent=detail;setStep(2,true);if(!await originRequest)renderMetadata({format:file.type||null,dimensions:dim});}finally{if(currentFile===file)dashboard.classList.remove("processing");}
  }
  function renderMetadata(meta){const fields=[['Format',meta.format||currentFile?.type?.split('/').pop()?.toUpperCase()],['Dimensions',meta.dimensions?`${meta.dimensions.width} × ${meta.dimensions.height}`:''],['File size',currentFile?`${(currentFile.size/1024).toFixed(1)} KB`:'' ],['Camera',meta.camera],['Date taken',meta.date_taken],['GPS',meta.gps]];document.querySelector('#metadataGrid').replaceChildren(...fields.map(([label,value])=>{const item=document.createElement('div');const name=document.createElement('span');const detail=document.createElement('b');name.textContent=label;detail.textContent=value||notFound;item.append(name,detail);return item}))}
  function readDimensions(file){return new Promise(resolve=>{const u=URL.createObjectURL(file),im=new Image();im.onload=()=>{resolve({width:im.naturalWidth,height:im.naturalHeight});URL.revokeObjectURL(u)};im.onerror=()=>{resolve({width:0,height:0});URL.revokeObjectURL(u)};im.src=u})}
  async function downloadReport(){
    const file=currentFile;if(!file)return;const origin=await originRequest;if(currentFile!==file)return;const result=currentResult;
    const r={project:'Grimoire',result_type:result?.saved_result?'Saved result':'Live check',saved_result:Boolean(result?.saved_result),file:file.name,verdict:result?.verdict||'Not available',origin:origin?.status||'not available',metadata:origin?.metadata||result?.metadata};
    const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([JSON.stringify(r,null,2)],{type:'application/json'}));a.download='grimoire-report.json';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000)
  }
  batchInput.addEventListener('change',async()=>{const files=[...(batchInput.files||[])].slice(0,10);if(!files.length)return;const panel=document.querySelector('#batchPanel'),status=document.querySelector('#batchStatus'),rows=document.querySelector('#batchRows');panel.hidden=false;status.textContent=`Processing ${files.length} images`;rows.innerHTML='';for(const f of files){const tr=document.createElement('div');tr.className='batch-row';tr.innerHTML=`<span>${f.name}</span><b>Processing…</b>`;rows.append(tr);try{const d=await inferFile(f);tr.querySelector('b').textContent=d.verdict||'Not available'}catch(err){tr.querySelector('b').textContent=String(err?.message||'Retry needed').slice(0,100)}}status.textContent=`${files.length} processed · files are not stored by this page`});
})();



