const hero = document.querySelector('.shot-deck'), host = hero.querySelector('#loupe');
const shots = [...hero.querySelectorAll('.inspection-card')], dbg = document.createElement('pre'); dbg.hidden = true; hero.append(dbg);
const rand = (a, b) => a + Math.random() * (b - a);
const clamp = (v, a = -1, b = 1) => Math.min(b, Math.max(a, v));
const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const now = () => performance.now() / 1000;

/* ---------- eyelid shape (x right, y up; nose side is -x) ---------- */
const base = s => .015 + .055 * s;
const lower = s => { const q = s - .15 * (1 - s * s); return base(s) - .383 * Math.max(0, 1 - q * q) ** .9; };
const upper = (s, blink, pitch) => {
  const q = s + .15 * (1 - s * s), k = Math.max(0, 1 - q * q);
  const open = base(s) + .45 * k ** .85 - pitch * .3 * k;
  return open + (lower(s) - .006 * k - open) * blink;
};

/* ---------- state and input ---------- */
const S = { yaw: 0, pitch: 0, pupil: .9, blink: 0, target: 'monitor', fps: 60 };
let mouse = null, movedAt = -9, over = -1, hover = false;
let mon = 0, monUntil = 0, blinkAt = now() + rand(3.5, 6.5), blinkStart = -9;
let micro = [0, 0], microAt = 0, breath = 0, breathAt = 0, introStart = -1;
const move = e => { const p = e.touches?.[0] ?? e; mouse = [p.clientX, p.clientY]; movedAt = now(); };
addEventListener('pointermove', move, { passive: true });
addEventListener('touchmove', move, { passive: true });
addEventListener('pointerdown', () => { if (introStart >= 0) endIntro(); else blinkStart = now(); });
addEventListener('keydown', e => {
  if (introStart >= 0) endIntro();
  if (e.key.toLowerCase() === 'd' && !e.target.matches('input,textarea')) dbg.hidden = !dbg.hidden;
});
shots.forEach((el, i) => {
  el.addEventListener('pointerenter', e => { if (e.pointerType === 'mouse') over = i; });
  el.addEventListener('pointerleave', () => over = -1);
});
const btn = hero.querySelector('.shot-primary');
btn.addEventListener('pointerenter', () => hover = true);
btn.addEventListener('pointerleave', () => hover = false);

function endIntro() { introStart = -1; hero.classList.remove('intro'); }
try {
  if (!sessionStorage.getItem('eyeIntro') && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
    introStart = now(); hero.classList.add('intro'); sessionStorage.setItem('eyeIntro', '1');
  }
} catch {}

function update(dt) {
  const t = now(), r = host.getBoundingClientRect();
  const ex = r.left + r.width / 2, ey = r.top + r.height / 2;
  const px = mouse ? clamp(mouse[0] / innerWidth * 2 - 1) : 0, py = mouse ? clamp(mouse[1] / innerHeight * 2 - 1) : 0;
  shots.forEach(el => { el.style.setProperty('--px', `${-px * innerWidth * .015}px`); el.style.setProperty('--py', `${-py * innerHeight * .015}px`); });

  let age = introStart < 0 ? 99 : t - introStart;
  if (introStart >= 0 && age > 3.2) { endIntro(); age = 99; }

  let point = null, watched = -1, fast = false;
  if (age < 3.2) { if (age > 1.8) watched = Math.min(3, Math.floor((age - 1.8) / .35)); }
  else if (over >= 0) watched = over;
  else if (mouse && t - movedAt < 2.5) { point = mouse; S.target = 'cursor'; }
  else {
    if (t > monUntil) { mon = (mon + 1) % 4; monUntil = t + rand(1.2, 2); }
    watched = mon;
  }
  if (watched >= 0) {
    const b = shots[watched].getBoundingClientRect();
    point = [b.left + b.width / 2, b.top + b.height / 2]; fast = true; S.target = 'photo ' + (watched + 1);
  }
  shots.forEach((el, i) => el.classList.toggle('watched', i === watched && age > 3.2));

  if (t > microAt) { micro = [rand(-.012, .012), rand(-.008, .008)]; microAt = t + rand(.8, 2); }
  const yaw = point ? clamp((point[0] - ex) / (r.width * .5)) * .55 : 0;
  const pitch = point ? clamp((point[1] - ey) / (r.height * .5)) * .3 : 0;
  const k = 1 - Math.exp(-dt / (fast ? .04 : .07));
  S.yaw += (yaw + micro[0] - S.yaw) * k; S.pitch += (pitch + micro[1] - S.pitch) * k;

  if (t > blinkAt) { blinkStart = t; blinkAt = t + rand(3.5, 6.5); }
  const b = t - blinkStart;
  S.blink = b < 0 ? 0 : b < .11 ? smooth(0, .11, b) : 1 - smooth(.11, .26, b);
  if (age < 3.2) S.blink = 1 - smooth(.8, 1.7, age);

  if (t > breathAt) { breath = rand(-.03, .03); breathAt = t + rand(.6, 1.4); }
  const goal = age < 1.9 ? 1.4 : .9 + (hover ? .5 : 0) + breath;
  S.pupil += (clamp(goal, .8, 1.6) - S.pupil) * (1 - Math.exp(-dt / .25));
  S.light = age < 3.2 ? smooth(0, 1.2, age) : 1;
  if (!dbg.hidden) dbg.textContent = `target ${S.target}\nyaw ${S.yaw.toFixed(3)}\npitch ${S.pitch.toFixed(3)}\npupil ${S.pupil.toFixed(2)}\nblink ${S.blink.toFixed(2)}\nfps ${S.fps.toFixed(0)}`;
}

/* ---------- loop, paused when off screen or hidden ---------- */
let draw = () => {}, raf = 0, last = 0, visible = true, slow = 0, frames = 0, acc = 0, started = now(), degrade = null;
function frame(ms) {
  raf = requestAnimationFrame(frame);
  const real = (ms - last) / 1000 || .016, dt = Math.min(real, .05); last = ms;
  frames++; acc += real;
  if (acc >= .5) {
    S.fps = frames / acc;
    slow = S.fps < 40 && now() - started > 3 ? slow + acc : 0;
    // Keep the selected renderer for the page session.
    frames = acc = 0;
  }
  update(dt); draw();
}
function run(on) {
  cancelAnimationFrame(raf); raf = 0;
  if (on) { last = performance.now(); frames = acc = slow = 0; raf = requestAnimationFrame(frame); }
}
new IntersectionObserver(([e]) => { visible = e.isIntersecting; run(visible && !document.hidden); }).observe(hero);
document.addEventListener('visibilitychange', () => run(visible && !document.hidden));

/* ---------- SVG fallback ---------- */
function useSVG() {
  degrade = null;
  host.innerHTML = `<svg viewBox="-1.7 -1.4 3.4 2.8">
  <defs><radialGradient id="eh-iris"><stop offset=".3" stop-color="#8a7a2a"/><stop offset=".75" stop-color="#2f4a2a"/><stop offset="1" stop-color="#0c1710"/></radialGradient></defs>
  <ellipse rx="1" ry=".75" fill="#e6ddd4"/>
  <g class="ir"><circle r=".36" fill="url(#eh-iris)"/><path class="fib" stroke="#a9a648" stroke-width=".006" opacity=".5"/><circle class="pu" fill="#050302"/><rect x="-.22" y="-.22" width=".12" height=".1" rx=".02" fill="#fff" opacity=".85"/></g>
  <path class="skin" fill="#07070a" fill-rule="evenodd"/><path class="lash" stroke="#1c100c" stroke-width=".014" fill="none" stroke-linecap="round"/></svg>`;
  const q = c => host.querySelector('.' + c);
  q('fib').setAttribute('d', Array.from({ length: 120 }, (_, i) => { const a = i / 120 * 6.283, r = rand(.25, .38); return `M${Math.cos(a) * .17} ${Math.sin(a) * .17}L${Math.cos(a) * r} ${Math.sin(a) * r}`; }).join(''));
  draw = () => {
    host.style.opacity = S.light;
    q('ir').setAttribute('transform', `translate(${Math.sin(S.yaw) * .87} ${Math.sin(S.pitch) * .87})`);
    q('pu').setAttribute('r', .13 * S.pupil);
    const up = [], lo = []; let lash = '';
    for (let i = 0; i <= 40; i++) { const s = i / 20 - 1; up.push(`${s * .95} ${-upper(s, S.blink, S.pitch)}`); lo.push(`${s * .95} ${-lower(s)}`); }
    for (let i = 1; i < 40; i++) { const s = i / 20 - 1; if (s < -.55) continue; const y = -upper(s, S.blink, S.pitch), d = 1 - 2 * S.blink; lash += `M${s * .95} ${y}q${s * .04} ${-.07 * d} ${s * .12} ${-.13 * d}`; }
    q('skin').setAttribute('d', `M-1.65 0a1.65 1.3 0 1 0 3.3 0a1.65 1.3 0 1 0-3.3 0ZM${up.join('L')}L${lo.reverse().join('L')}Z`);
    q('lash').setAttribute('d', lash);
  };
}

/* ---------- 3D eye ---------- */
async function use3D() {
  const THREE = await import('three');
  const { RoomEnvironment } = await import('three/addons/environments/RoomEnvironment.js');
  const R = new THREE.WebGLRenderer({ antialias: true, alpha: true });
  R.setPixelRatio(Math.min(devicePixelRatio, 2));
  R.toneMapping = THREE.ACESFilmicToneMapping;
  R.outputColorSpace = THREE.SRGBColorSpace;
  R.shadowMap.enabled = true; R.shadowMap.type = THREE.PCFSoftShadowMap;
  host.append(R.domElement);
  const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(30);
  scene.environment = new THREE.PMREMGenerator(R).fromScene(new RoomEnvironment(), .04).texture;
  scene.environmentIntensity = .35;
  const light = (c, i, x, y, z) => { const l = new THREE.DirectionalLight(c, i); l.position.set(x, y, z); scene.add(l); return l; };
  const key = light('#ffb877', 2.6, -3.5, 2, 2.5);
  key.castShadow = true; key.shadow.mapSize.set(1024, 1024); key.shadow.radius = 6; key.shadow.bias = -.001; key.shadow.normalBias = .02;
  Object.assign(key.shadow.camera, { left: -2, right: 2, top: 2, bottom: -2 });
  light('#1f8f86', .9, 3.5, 0, 1); light('#ff4b2b', .4, 3, 1, -1.5);
  const resize = () => {
    const w = host.clientWidth, h = host.clientHeight;
    R.setSize(w, h, false); cam.aspect = w / h;
    cam.position.z = 1 + Math.max(2.6, 3.4 / cam.aspect) / (2 * Math.tan(Math.PI / 12));
    cam.updateProjectionMatrix();
  };
  new ResizeObserver(resize).observe(host); resize();

  /* textures */
  const canvas = (n, paint) => { const c = document.createElement('canvas'); c.width = c.height = n; paint(c.getContext('2d'), n); return c; };
  const tex = (c, color = true) => { const t = new THREE.CanvasTexture(c); if (color) t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t; };
  const normals = (src, strength) => canvas(src.width, (g, n) => {
    const a = src.getContext('2d').getImageData(0, 0, n, n).data, out = g.createImageData(n, n);
    const h = (x, y) => a[(((y + n) % n) * n + (x + n) % n) * 4] / 255;
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
      const dx = (h(x - 1, y) - h(x + 1, y)) * strength, dy = (h(x, y + 1) - h(x, y - 1)) * strength, l = Math.hypot(dx, dy, 1), i = (y * n + x) * 4;
      out.data.set([(dx / l + 1) * 127.5, (dy / l + 1) * 127.5, (1 / l + 1) * 127.5, 255], i);
    }
    g.putImageData(out, 0, 0);
  });
  const stroke = (g, pts, color, w) => { g.strokeStyle = color; g.lineWidth = w; g.beginPath(); pts.forEach((p, i) => i ? g.lineTo(...p) : g.moveTo(...p)); g.stroke(); };
  const dot = (g, x, y, r, c) => { g.fillStyle = c; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); };

  const scleraC = canvas(1024, (g, n) => {
    g.fillStyle = '#e4d9cf'; g.fillRect(0, 0, n, n);
    for (const side of [-1, 1]) { const gr = g.createRadialGradient(512 + side * 480, 512, 0, 512 + side * 480, 512, 330); gr.addColorStop(0, '#c8736a99'); gr.addColorStop(1, '#c8736a00'); g.fillStyle = gr; g.fillRect(0, 0, n, n); }
    const vein = (x, y, a, w, len) => {
      const pts = [[x, y]];
      for (let i = 0; i < len; i++) { a += rand(-.45, .45); x += Math.cos(a) * 9; y += Math.sin(a) * 9; pts.push([x, y]); if (w > .8 && Math.random() < .12) vein(x, y, a + rand(-1, 1), w * .55, len >> 1); }
      stroke(g, pts, `rgba(165,45,50,${.2 + w * .1})`, w);
    };
    for (let i = 0; i < 44; i++) { const side = i % 2 ? 1 : -1; vein(512 + side * rand(400, 500), 512 + rand(-220, 220), side > 0 ? Math.PI : 0, rand(.8, 2.4), rand(10, 24) | 0); }
    const l = g.createRadialGradient(512, 512, 186, 512, 512, 235); l.addColorStop(0, '#3a2a22'); l.addColorStop(.3, '#77665dcc'); l.addColorStop(1, '#77665d00');
    g.fillStyle = l; g.beginPath(); g.arc(512, 512, 235, 0, 7); g.fill();
  });
  const irisH = canvas(1024, () => {});
  const irisC = canvas(1024, g => {
    const h = irisH.getContext('2d'); h.fillStyle = '#808080'; h.fillRect(0, 0, 1024, 1024);
    const gr = g.createRadialGradient(512, 512, 150, 512, 512, 512);
    [[0, '#8a6a22'], [.35, '#56601f'], [.75, '#263f27'], [1, '#0c1710']].forEach(s => gr.addColorStop(...s));
    g.fillStyle = gr; g.fillRect(0, 0, 1024, 1024);
    const P = (a, r) => [512 + Math.cos(a) * r, 512 + Math.sin(a) * r];
    for (let i = 0; i < 900; i++) {
      const a = i / 900 * 6.283 + rand(-.01, .01), r0 = rand(165, 290), r1 = rand(370, 500), w = rand(1.5, 4), pts = [];
      for (let j = 0; j <= 6; j++) pts.push(P(a + rand(-.012, .012), r0 + (r1 - r0) * j / 6));
      stroke(g, pts, `hsla(${i % 3 ? rand(75, 125) : rand(38, 58)},${rand(35, 65)}%,${rand(10, 46)}%,.55)`, w);
      stroke(h.canvas.getContext('2d'), pts, `rgba(${i % 2 ? '255,255,255' : '0,0,0'},.45)`, w);
    }
    for (let i = 0; i < 70; i++) dot(g, ...P(rand(0, 7), rand(250, 410)), rand(4, 13), '#07100877');
    const wave = Array.from({ length: 181 }, (_, i) => { const a = i / 180 * 6.283; return P(a, 265 + Math.sin(a * 17) * 14 + Math.sin(a * 41) * 8); });
    stroke(g, wave, '#a8902f88', 14); stroke(h, wave, '#fff9', 14);
    const l = g.createRadialGradient(512, 512, 420, 512, 512, 512); l.addColorStop(0, '#07100a00'); l.addColorStop(.8, '#0b140ee6'); l.addColorStop(1, '#2a2a22');
    g.fillStyle = l; g.fillRect(0, 0, 1024, 1024);
  });
  const creaseH = canvas(1024, (g, n) => {
    g.fillStyle = '#808080'; g.fillRect(0, 0, n, n);
    for (let i = 0; i < 26000; i++) dot(g, rand(0, n), rand(0, n), rand(.8, 2.2), Math.random() < .6 ? '#0002' : '#fff2');
    for (let i = 0; i < 650; i++) {
      let x = rand(-80, n), y = rand(0, n) ** 1; const pts = [[x, y]];
      for (let j = 0; j < 8; j++) pts.push([x += rand(8, 24), y += rand(-3, 3)]);
      stroke(g, pts, Math.random() < .7 ? '#0004' : '#fff3', rand(.8, 2.6));
    }
  });
  const creaseC = canvas(1024, (g, n) => {
    g.fillStyle = '#b57560'; g.fillRect(0, 0, n, n);
    for (let i = 0; i < 5000; i++) dot(g, rand(0, n), rand(0, n), rand(3, 20), `hsla(${rand(2, 28)},48%,${rand(36, 66)}%,.08)`);
    g.globalAlpha = .45; g.globalCompositeOperation = 'overlay'; g.drawImage(creaseH, 0, 0);
  });

  /* eyeball */
  const IK = .76, IR = .505 * IK, IZ = .923; // iris size, radius, rim depth
  const Phys = o => new THREE.MeshPhysicalMaterial(o);
  const ball = new THREE.Group(), lids = new THREE.Group(); scene.add(lids, ball);
  const mesh = (g, m, parent, cast, receive) => { const x = new THREE.Mesh(g, m); x.castShadow = !!cast; x.receiveShadow = !!receive; parent.add(x); return x; };
  const sg = new THREE.SphereGeometry(1, 96, 96, 0, Math.PI * 2, .394, Math.PI - .394).rotateX(Math.PI / 2);
  for (let i = 0; i < sg.attributes.position.count; i++) sg.attributes.uv.setXY(i, sg.attributes.position.getX(i) / 2 + .5, sg.attributes.position.getY(i) / 2 + .5);
  mesh(sg, Phys({ map: tex(scleraC), roughness: .3, clearcoat: .6 }), ball, false, true);
  const ig = new THREE.RingGeometry(.001, IR, 128, 24), ip = ig.attributes.position;
  for (let i = 0; i < ip.count; i++) ip.setZ(i, IZ - .07 * Math.max(0, 1 - (Math.hypot(ip.getX(i), ip.getY(i)) / IR) ** 2));
  ig.computeVertexNormals();
  mesh(ig, Phys({ map: tex(irisC), normalMap: tex(normals(irisH, 3), false), roughness: .55 }), ball, false, true);
  const pupil = mesh(new THREE.CircleGeometry(.17 * IK, 64), new THREE.MeshBasicMaterial({ transparent: false, map: tex(canvas(128, g => { g.fillStyle = '#1a0d06'; g.fillRect(0, 0, 128, 128); g.filter = 'blur(3px)'; dot(g, 64, 64, 59, '#030201'); })) }), ball);
  pupil.position.z = .878;
  const cornea = mesh(new THREE.SphereGeometry(.66, 96, 48, 0, Math.PI * 2, 0, .859).rotateX(Math.PI / 2),
    Phys({ transmission: 1, ior: 1.376, thickness: .2, roughness: .02, clearcoat: 1 }), ball);
  cornea.scale.setScalar(IK); cornea.position.z = IZ - .431 * IK;
  const glint = mesh(new THREE.PlaneGeometry(.09, .075), new THREE.MeshBasicMaterial({ transparent: true, opacity: .75, blending: THREE.AdditiveBlending, depthWrite: false,
    map: tex(canvas(128, g => { g.filter = 'blur(6px)'; dot(g, 64, 64, 34, '#fff'); })) }), scene);

  /* lids: grids rebuilt as the margin moves */
  const LR = 1.135;
  const depth = (x, y, rad = LR) => { const d = Math.hypot(x, y), e = Math.min(d, .6), t = Math.max(0, d - .6), m = e / Math.sqrt(rad * rad - e * e), u = Math.min(t, .8);
    return Math.sqrt(rad * rad - e * e) - m * u + (m - .3) * u * u / 1.6 - .3 * (t - u); }; // slope eases, so no visible ring
  function grid(nx, ny, mat, flip, point, cast) {
    const g = new THREE.BufferGeometry(), count = (nx + 1) * (ny + 1), idx = [];
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(count * 3), 3));
    g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(count * 2), 2));
    g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(count * 4), 4));
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
      const a = j * (nx + 1) + i, b = a + 1, c = a + nx + 1, d = c + 1;
      flip ? idx.push(a, c, b, b, c, d) : idx.push(a, b, c, b, d, c);
    }
    g.setIndex(idx);
    const m = mesh(g, mat, lids, cast, false); m.frustumCulled = false; if (mat === skin) m.renderOrder = -1;
    return () => {
      const { position, uv, color } = g.attributes;
      for (let j = 0, k = 0; j <= ny; j++) for (let i = 0; i <= nx; i++, k++) {
        const [x, y, z, c, st] = point(i / nx * 2 - 1, j / ny);
        position.setXYZ(k, x, y, z); st ? uv.setXY(k, ...st) : uv.setXY(k, x / 3.4 + .5, y / 2.6 + .5); color.setXYZW(k, ...c);
      }
      position.needsUpdate = color.needsUpdate = uv.needsUpdate = true; g.computeVertexNormals();
    };
  }
  const skin = new THREE.MeshBasicMaterial({ colorWrite: false, side: THREE.DoubleSide });
  const lidSkin = Phys({ map: tex(creaseC), normalMap: tex(normals(creaseH, 2.2), false), roughness: .48, sheen: .25, sheenColor: '#ffc0a0', vertexColors: true, transparent: true, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  const flat = o => Phys({ vertexColors: true, side: THREE.DoubleSide, roughness: .3, ...o });
  const margin = (s, up) => up ? upper(s, S.blink, S.pitch) : lower(s);
  const rebuild = [];
  for (const up of [true, false]) {
    const dir = up ? 1 : -1;
    const lid = (s, t) => {
      const a = (s + 1) / 2 * Math.PI, u = t ** 1.6, x0 = s * .95, y0 = margin(s, up);
      const x = x0 + (-1.65 * Math.cos(a) - x0) * u, y = y0 + (base(s) + dir * 1.25 * Math.sin(a) - y0) * u;
      const h = Math.abs(y - y0), mid = Math.max(0, 1 - (s / .85) ** 2);
      const fold = up ? Math.exp(-(((h - .14 - .03 * mid) / .022) ** 2)) * mid : 0;
      const bulge = Math.exp(-(((h - .07) / .05) ** 2)) * mid * .035;
      const z = depth(x, y) + bulge * smooth(0, .03, h) - fold * .035 * (1 - S.blink * .5);
      const c = 1 - fold * .5 - (1 - smooth(0, .025, h)) * .2 - .3 * smooth(.04, up ? .25 : .11, h);
      // only a thin lid edge and one short crease: no surrounding skin
      const k = Math.sqrt(Math.max(0, 1 - (x / 1.02) ** 2)); // band narrows to a point at both corners
      const alpha = (1 - smooth(.6, 1, h / ((up ? .24 : .1) * k + .001))) * smooth(0, .3, k);
      return [x, y, z, [c, c * (1 - fold * .12), c * (1 - fold * .1), alpha], [(s + 1) / 2 * 1.5, u * 1.3]];
    };
    rebuild.push(grid(128, 72, skin, !up, lid, true));
    rebuild.push(grid(96, 2, flat({}), up, (s, t) => {
      const x = s * .95, y = margin(s, up), z = depth(x, y, LR - .035 * t);
      return [x, y, z, [.002, .002, .002, 1]];
    }));
  }
  rebuild.push(grid(64, 6, new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide }), true, (s, t) => {
    const x = s * .93, y = Math.max(lower(s), margin(s, true) - .14 * t);
    return [x, y, depth(x, y, 1.004), [.04, .012, .008, .5 * (1 - t) * (1 - s * s * .5) * (1 - s ** 6)]];
  }));

  const tear = new THREE.CatmullRomCurve3(Array.from({ length: 40 }, (_, i) => { const s = i / 39 * 1.79 - .86, y = lower(s) + .008; return new THREE.Vector3(s * .95, y, depth(s * .95, y, 1.115)); }));
  mesh(new THREE.TubeGeometry(tear, 120, .006, 6), Phys({ color: '#fff', roughness: .03, transparent: true, opacity: .3 }), lids);
  // caruncle: fills the inner corner from lid to lid, with a soft mound in it; follows the blink
  rebuild.push(grid(48, 32, Phys({ vertexColors: true, transparent: true, emissive: '#2c100d', roughness: .32, clearcoat: .7, clearcoatRoughness: .2, side: THREE.DoubleSide }), false, (s, t) => {
    const u = (s + 1) / 2, x = -.956 + u * (.155 - .045 * (2 * t - 1) ** 2), q = Math.max(-1, x / .95);
    const lo = lower(q), y = lo + (Math.max(lo, margin(q, true)) - lo) * t;
    const round = Math.pow(Math.max(0, 1 - (2 * t - 1) ** 4), .5), dome = Math.sin(Math.PI * Math.min(1, u * .94 + .06)) ** .6 * (.45 + .55 * round);
    const grain = Math.sin(u * 31) * Math.sin(t * 29 + u * 11);
    const c = new THREE.Color('#a94a4d').lerp(new THREE.Color('#de8c86'), clamp(dome * .8 + grain * .1, 0, 1))
      .lerp(new THREE.Color('#6e2a2c'), smooth(.86, 1, u) * .7); // shaded right edge gives the outline
    return [x, y, depth(x, y, 1.02 + .05 * dome + .0015 * grain * dome), [c.r, c.g, c.b, 1 - smooth(.97, 1, u)]];
  }));

  /* lashes: one tapered curved tube, instanced */
  const lashShape = (radius, ...pts) => {
    const curve = new THREE.CubicBezierCurve3(new THREE.Vector3(), ...pts.map(p => new THREE.Vector3(...p)));
    const g = new THREE.TubeGeometry(curve, 24, radius, 5), p = g.attributes.position, v = new THREE.Vector3();
    for (let i = 0; i <= 24; i++) { const c = curve.getPointAt(i / 24); for (let j = 0; j <= 5; j++) { const k = i * 6 + j; v.fromBufferAttribute(p, k).sub(c).multiplyScalar(Math.max(.04, (1 - i / 24) ** .8)).add(c); p.setXYZ(k, v.x, v.y, v.z); } }
    g.computeVertexNormals();
    return g;
  };
  // curl runs from -1 (nose side) to 1 (outer side) in small steps, so no bare wedge opens where it changes
  const BENDS = [-1, -2 / 3, -1 / 3, 0, 1 / 3, 2 / 3, 1];
  const upperGeo = BENDS.map(b => lashShape(.0085, [0, -.07, .11], [.05 * b, -.09, .25], [.21 * b, .11, .27]));
  const lowerGeo = BENDS.map(b => lashShape(.0068, [.085 * b, -.006, .07], [.18 * b, .045, .14], [.17 * b, .16, .15]));
  const bendAt = s => Math.round((clamp((s + .25) / .35) + 1) * 3); // index into BENDS
  // flat near-black strands, no highlights
  const lashMat = new THREE.MeshBasicMaterial({ color: '#0a0605', toneMapped: false, side: THREE.DoubleSide });
  const dummy = new THREE.Object3D(); dummy.rotation.order = 'ZXY';
  const UPPER_LASH_MIN_S = -.55; // upper lashes start here (nose side is negative)
  const lashes = [[150, true], [60, false]].flatMap(([n, up]) => {
    let clump = 0;
    const all = Array.from({ length: n }, (_, i) => {
      if (up) {
        if (i % 4 === 0) clump = rand(-.1, .1);
        return { s: (i + rand(-.4, .4)) / (n - 1) * 1.84 - .92, len: rand(1, 1.55), a: clump - (i % 4 - 1.5) * .07 + rand(-.03, .03), lift: rand(-.15, .15) };
      }
      if (i % 3 === 0) clump = rand(-.035, .035);
      const u = (i + rand(-.15, .15)) / (n - 1), wave = .5 + .5 * Math.sin(i * 2.1); // gentle, regular length rhythm
      return { s: up ? -.82 + u * 1.76 : -.8 + u * 1.76, len: up ? .78 + .22 * wave : .95 + .25 * wave, a: clump - (i % 3 - 1) * (up ? .045 : .03), lift: 0 };
    });
    if (!up) for (let k = 0; k < 7; k++) { // 7 extra lower lashes toward the caruncle, same recipe as the neighbours
      const i = n + k, u = (i + rand(-.15, .15)) / (n - 1), wave = .5 + .5 * Math.sin(i * 2.1);
      all.push({ s: -.8 - (k + 1) * .02 + rand(-.004, .004), len: .95 + .25 * wave, a: clump - (i % 3 - 1) * .03, lift: 0 });
    }
    for (let i = all.length - 1; i >= 0; i--) if (up && all[i].s < UPPER_LASH_MIN_S) all.splice(i, 1); // no upper lashes over the caruncle
    return BENDS.map((_, bend) => {
      const data = all.filter(d => (up ? bendAt(d.s) : 6 - bendAt(d.s)) === bend)
        .sort(() => Math.random() - .5); // random order, so halving the count thins evenly
      const geo = up ? upperGeo[bend] : lowerGeo[bend];
      const m = new THREE.InstancedMesh(geo, lashMat, data.length); m.castShadow = up; m.frustumCulled = false; lids.add(m);
      return { m, data, up };
    });
  });
  function placeLashes() {
    for (const { m, data, up } of lashes) {
      data.forEach((d, i) => {
        const x = d.s * .95, y = margin(d.s, up);
        dummy.position.set(x, y, depth(x, y));
        dummy.rotation.set((up ? S.blink * .6 : 0) + d.lift, 0, (up ? -1 : 1) * (d.s * 1.15 + d.a) + (up ? 0 : Math.PI));
        const grow = up ? 1 : .4 + .6 * smooth(-.84, .1, d.s);
        const size = d.len * grow * (up ? (1 - .45 * Math.max(0, -d.s) ** 2) * (1 + .38 * smooth(0, .85, d.s)) : 1 + .35 * smooth(.3, .9, d.s));
        dummy.scale.set(size, size * (up ? 1 + .6 * Math.max(0, d.s) : 1), size);
        dummy.updateMatrix(); m.setMatrixAt(i, dummy.matrix);
      });
      m.instanceMatrix.needsUpdate = true;
    }
  }

  let level = 0, shown = '';
  degrade = () => {
    level++;
    if (level === 1) { R.setPixelRatio(1); resize(); }
    else if (level === 2) lashes.forEach(l => l.m.count >>= 1);
    else if (level === 3) { R.shadowMap.enabled = false; key.castShadow = false; }
    else { R.dispose(); useSVG(); }
  };
  R.domElement.addEventListener('webglcontextlost', () => useSVG());
  draw = () => {
    const state = S.blink.toFixed(3) + S.pitch.toFixed(3);
    if (state !== shown) { shown = state; rebuild.forEach(f => f()); placeLashes(); }
    ball.rotation.set(S.pitch, S.yaw, 0);
    pupil.scale.setScalar(S.pupil);
    glint.position.set((-.16 + S.yaw * .12) * IK, (.15 - S.pitch * .12) * IK, 1.108);
    R.toneMappingExposure = S.light;
    R.render(scene, cam);
  };
}

use3D().catch(err => { console.warn('3D eye unavailable, using SVG', err); useSVG(); });
