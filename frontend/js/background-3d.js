// js/background-3d.js — full-viewport interactive 3D background.
// A rotating wireframe "network globe" with orbiting rings, a deep starfield
// flowing toward the camera, soft nebula light, cursor-reactive nodes and
// scroll-driven motion. Plain Canvas 2D with perspective projection.

const BlikBackground = (() => {
  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  let canvas, ctx, W = 0, H = 0, dpr = 1;
  let colors = [[0, 255, 65], [0, 255, 255], [255, 0, 255]];
  let sphere = [], edges = [], rings = [], stars = [];
  let rotY = 0, t = 0, raf = 0;
  const mouse = { nx: 0, ny: 0, ex: 0, ey: 0, px: -9999, py: -9999 };
  const scroll = { y: 0, last: 0, vel: 0, progress: 0, eased: 0 };

  // ---------- helpers ----------
  function hexToRgb(hex, fallback) {
    if (!hex) return fallback;
    let h = hex.trim().replace('#', '');
    if (h.length === 3) h = h.split('').map(c => c + c).join('');
    if (!/^[0-9a-f]{6}$/i.test(h)) return fallback;
    const n = parseInt(h, 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  }
  const rgba = (c, a) => 'rgba(' + c[0] + ',' + c[1] + ',' + c[2] + ',' + a.toFixed(3) + ')';
  const rnd = (a, b) => a + Math.random() * (b - a);

  function setPalette() {
    const cs = getComputedStyle(document.documentElement);
    colors = [
      hexToRgb(cs.getPropertyValue('--green'), [0, 255, 65]),
      hexToRgb(cs.getPropertyValue('--cyan'), [0, 255, 255]),
      hexToRgb(cs.getPropertyValue('--magenta'), [255, 0, 255]),
    ];
    if (reduceMotion && ctx && W) frame();
  }

  // ---------- scene ----------
  function build() {
    const small = W < 760;
    const N = small ? 150 : 280;
    const golden = Math.PI * (3 - Math.sqrt(5));

    sphere = [];
    for (let i = 0; i < N; i++) {
      const y = 1 - (i / (N - 1)) * 2;
      const r = Math.sqrt(1 - y * y);
      const th = golden * i;
      const j = 1 + (Math.random() - 0.5) * 0.1;
      sphere.push({
        x: Math.cos(th) * r * j, y: y * j, z: Math.sin(th) * r * j,
        c: i % 9 === 0 ? 2 : (i % 3 === 0 ? 1 : 0),
        ph: Math.random() * Math.PI * 2,
        sx: 0, sy: 0, d: 0, p: 1,
      });
    }

    // Rotation keeps distances constant, so edges are computed once.
    edges = [];
    const seen = new Set();
    for (let i = 0; i < N; i++) {
      const a = sphere[i];
      const near = [];
      for (let k = 0; k < N; k++) {
        if (k === i) continue;
        const b = sphere[k];
        const dx = a.x - b.x, dy = a.y - b.y, dz = a.z - b.z;
        near.push([dx * dx + dy * dy + dz * dz, k]);
      }
      near.sort((m, n) => m[0] - n[0]);
      for (let q = 0; q < 3; q++) {
        const k = near[q][1];
        const key = i < k ? i + '-' + k : k + '-' + i;
        if (!seen.has(key)) { seen.add(key); edges.push([i, k]); }
      }
    }

    // Orbit rings (tilted, each with its own speed).
    rings = [
      { r: 1.42, tilt: 1.15, yaw: 0.3, speed: 0.0042, n: small ? 70 : 120, c: 1 },
      { r: 1.7, tilt: -0.55, yaw: 1.1, speed: -0.0028, n: small ? 80 : 140, c: 2 },
    ].map(ring => {
      ring.pts = [];
      for (let i = 0; i < ring.n; i++) ring.pts.push({ a: (i / ring.n) * Math.PI * 2, s: Math.random() < 0.06 });
      ring.off = 0;
      return ring;
    });

    // Starfield filling the whole viewport at many depths.
    stars = [];
    const S = small ? 110 : 240;
    for (let i = 0; i < S; i++) stars.push(newStar(true));
  }

  function newStar(anyDepth) {
    return {
      x: rnd(-1, 1) * W * 0.62,
      y: rnd(-1, 1) * H * 0.62,
      z: anyDepth ? rnd(0.15, 2) : rnd(1.6, 2),
      c: Math.random() < 0.7 ? 1 : (Math.random() < 0.5 ? 0 : 2),
    };
  }

  // ---------- projection ----------
  function project(x, y, z, ry, rx, cx, cy, R) {
    const cY = Math.cos(ry), sY = Math.sin(ry), cX = Math.cos(rx), sX = Math.sin(rx);
    const x1 = x * cY + z * sY;
    const z1 = -x * sY + z * cY;
    const y1 = y * cX - z1 * sX;
    const z2 = y * sX + z1 * cX;
    const fov = 2.8;
    const p = fov / (fov + z2);
    return [cx + x1 * R * p, cy + y1 * R * p, z2, p];
  }

  // ---------- render ----------
  function frame() {
    t += 1;
    ctx.clearRect(0, 0, W, H);

    // Ease inputs
    mouse.ex += (mouse.nx - mouse.ex) * 0.05;
    mouse.ey += (mouse.ny - mouse.ey) * 0.05;
    scroll.eased += (scroll.progress - scroll.eased) * 0.06;
    scroll.vel *= 0.92;

    // Nebula light
    const g1x = W * (0.25 + 0.08 * Math.sin(t * 0.0012)), g1y = H * (0.3 + 0.06 * Math.cos(t * 0.001));
    const g1 = ctx.createRadialGradient(g1x, g1y, 0, g1x, g1y, Math.max(W, H) * 0.6);
    g1.addColorStop(0, rgba(colors[1], 0.11));
    g1.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g1; ctx.fillRect(0, 0, W, H);
    const g2x = W * (0.78 - 0.07 * Math.cos(t * 0.0011)), g2y = H * (0.75 + 0.05 * Math.sin(t * 0.0013));
    const g2 = ctx.createRadialGradient(g2x, g2y, 0, g2x, g2y, Math.max(W, H) * 0.55);
    g2.addColorStop(0, rgba(colors[2], 0.08));
    g2.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g2; ctx.fillRect(0, 0, W, H);

    // Starfield
    const scx = W / 2 - mouse.ex * 40, scy = H / 2 - mouse.ey * 30;
    const starSpeed = 0.0022 + Math.min(Math.abs(scroll.vel), 60) * 0.0004;
    for (let i = 0; i < stars.length; i++) {
      const s = stars[i];
      if (!reduceMotion) s.z -= starSpeed;
      if (s.z < 0.12) { stars[i] = newStar(false); continue; }
      const sx = scx + s.x / s.z, sy = scy + s.y / s.z;
      if (sx < -10 || sx > W + 10 || sy < -10 || sy > H + 10) { stars[i] = newStar(false); continue; }
      const near = 1 - s.z / 2;
      const r = 0.35 + near * 1.7;
      ctx.fillStyle = rgba(colors[s.c], 0.15 + near * 0.7);
      ctx.beginPath(); ctx.arc(sx, sy, r, 0, 6.283); ctx.fill();
      // Short streak while scrolling fast
      if (Math.abs(scroll.vel) > 8 && near > 0.5) {
        ctx.strokeStyle = rgba(colors[s.c], near * 0.35);
        ctx.lineWidth = r;
        ctx.beginPath(); ctx.moveTo(sx, sy);
        ctx.lineTo(scx + s.x / (s.z + 0.06), scy + s.y / (s.z + 0.06)); ctx.stroke();
      }
    }

    // Globe placement drifts left/right as you scroll through the page
    const wide = W >= 1000;
    const R = Math.min(W, H) * (wide ? 0.34 : 0.38) * (1 + 0.06 * Math.sin(scroll.eased * Math.PI * 2));
    const baseX = wide ? 0.5 + 0.2 * Math.cos(scroll.eased * Math.PI * 2.4) : 0.5;
    const cx = W * baseX + mouse.ex * 26;
    const cy = H * (wide ? 0.52 : 0.45) + mouse.ey * 20;

    if (!reduceMotion) rotY += 0.0018 + Math.min(Math.abs(scroll.vel), 80) * 0.00012;
    const ry = rotY + mouse.ex * 0.6 + scroll.eased * Math.PI * 1.5;
    const rx = 0.32 + mouse.ey * 0.35;

    for (let i = 0; i < sphere.length; i++) {
      const n = sphere[i];
      const pr = project(n.x, n.y, n.z, ry, rx, cx, cy, R);
      n.sx = pr[0]; n.sy = pr[1]; n.d = (1 - pr[2]) / 2; n.p = pr[3];
    }

    // Edges, bucketed by depth to keep draw calls low
    const buckets = [[], [], [], []];
    for (let e = 0; e < edges.length; e++) {
      const a = sphere[edges[e][0]], b = sphere[edges[e][1]];
      const d = (a.d + b.d) / 2;
      buckets[Math.min(3, Math.floor(d * 4))].push(a, b);
    }
    ctx.lineWidth = 1;
    for (let k = 0; k < 4; k++) {
      const list = buckets[k];
      if (!list.length) continue;
      ctx.strokeStyle = rgba(colors[1], 0.05 + k * 0.075);
      ctx.beginPath();
      for (let q = 0; q < list.length; q += 2) {
        ctx.moveTo(list[q].sx, list[q].sy);
        ctx.lineTo(list[q + 1].sx, list[q + 1].sy);
      }
      ctx.stroke();
    }

    // Cursor link: connect pointer to nearby nodes
    const HOVER = 170;
    if (mouse.px > -999) {
      for (let i = 0; i < sphere.length; i++) {
        const n = sphere[i];
        const dx = n.sx - mouse.px, dy = n.sy - mouse.py;
        const dist = Math.sqrt(dx * dx + dy * dy);
        if (dist < HOVER && n.d > 0.35) {
          ctx.strokeStyle = rgba(colors[n.c], (1 - dist / HOVER) * 0.55);
          ctx.beginPath(); ctx.moveTo(mouse.px, mouse.py); ctx.lineTo(n.sx, n.sy); ctx.stroke();
        }
      }
    }

    // Nodes
    for (let i = 0; i < sphere.length; i++) {
      const n = sphere[i];
      let r = (0.6 + n.d * 2.1) * n.p;
      let a = 0.2 + n.d * 0.75;
      a *= 0.75 + 0.25 * Math.sin(t * 0.03 + n.ph);
      if (mouse.px > -999) {
        const dx = n.sx - mouse.px, dy = n.sy - mouse.py;
        const dist = Math.sqrt(dx * dx + dy * dy);
        if (dist < HOVER) { const k = 1 - dist / HOVER; r += k * 2.4; a = Math.min(1, a + k * 0.6); }
      }
      ctx.fillStyle = rgba(colors[n.c], a);
      ctx.beginPath(); ctx.arc(n.sx, n.sy, r, 0, 6.283); ctx.fill();
      if (n.d > 0.85 && n.c !== 0) {
        ctx.fillStyle = rgba(colors[n.c], a * 0.18);
        ctx.beginPath(); ctx.arc(n.sx, n.sy, r * 3.2, 0, 6.283); ctx.fill();
      }
    }

    // Orbit rings
    for (let k = 0; k < rings.length; k++) {
      const ring = rings[k];
      if (!reduceMotion) ring.off += ring.speed;
      const cT = Math.cos(ring.tilt), sT = Math.sin(ring.tilt);
      const cW = Math.cos(ring.yaw), sW = Math.sin(ring.yaw);
      for (let i = 0; i < ring.pts.length; i++) {
        const pt = ring.pts[i];
        const ang = pt.a + ring.off;
        let x = Math.cos(ang) * ring.r, y = 0, z = Math.sin(ang) * ring.r;
        const y2 = y * cT - z * sT, z2 = y * sT + z * cT; y = y2; z = z2;
        const x3 = x * cW - y * sW, y3 = x * sW + y * cW; x = x3; y = y3;
        const pr = project(x, y, z, ry * 0.6, rx, cx, cy, R);
        const d = (1 - pr[2] / ring.r) / 2;
        const rr = pt.s ? 1.8 + d * 2.2 : 0.5 + d * 1.1;
        const aa = pt.s ? 0.5 + d * 0.5 : 0.1 + d * 0.45;
        ctx.fillStyle = rgba(colors[ring.c], aa);
        ctx.beginPath(); ctx.arc(pr[0], pr[1], rr, 0, 6.283); ctx.fill();
      }
    }

    // Core glow
    const core = ctx.createRadialGradient(cx, cy, 0, cx, cy, R * 1.1);
    core.addColorStop(0, rgba(colors[0], 0.07));
    core.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = core; ctx.fillRect(cx - R * 1.2, cy - R * 1.2, R * 2.4, R * 2.4);
  }

  function loop() {
    frame();
    raf = requestAnimationFrame(loop);
  }

  // ---------- lifecycle ----------
  function resize() {
    dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    W = window.innerWidth; H = window.innerHeight;
    canvas.width = Math.floor(W * dpr); canvas.height = Math.floor(H * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    build();
    if (reduceMotion) frame();
  }

  function onScroll() {
    scroll.y = window.scrollY;
    scroll.vel += (scroll.y - scroll.last) * 0.35;
    scroll.last = scroll.y;
    const max = Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
    scroll.progress = scroll.y / max;
    if (reduceMotion) { scroll.eased = scroll.progress; frame(); }
  }

  function init(canvasId) {
    canvas = document.getElementById(canvasId);
    if (!canvas || !canvas.getContext) return;
    ctx = canvas.getContext('2d');
    setPalette();
    let rt;
    window.addEventListener('resize', () => { clearTimeout(rt); rt = setTimeout(resize, 120); });
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('pointermove', e => {
      if (e.pointerType === 'touch') return;
      mouse.px = e.clientX; mouse.py = e.clientY;
      mouse.nx = (e.clientX / W) * 2 - 1; mouse.ny = (e.clientY / H) * 2 - 1;
    }, { passive: true });
    document.addEventListener('pointerleave', () => { mouse.px = mouse.py = -9999; mouse.nx = mouse.ny = 0; });
    window.addEventListener('blur', () => { mouse.px = mouse.py = -9999; });
    resize();
    onScroll();
    scroll.eased = scroll.progress;
    if (reduceMotion) { frame(); return; }
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) { cancelAnimationFrame(raf); raf = 0; }
      else if (!raf) loop();
    });
    loop();
  }

  return { init, setPalette, reduceMotion };
})();
