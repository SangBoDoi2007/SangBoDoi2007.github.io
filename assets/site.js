/* Cryo — trang chủ.
   Chuyển động chạy bằng đúng các lò xo trong ui/theme/Motion.kt của app (hệ số tắt / độ cứng), giải bằng tích phân
   bước nhỏ nên đổi đích giữa chừng vẫn giữ vận tốc, như Compose. Mọi mô phỏng chỉ chạy trong trang, không gọi mạng. */
(() => {
  'use strict';
  const d = document, root = d.documentElement;
  const $ = (s, el = d) => el.querySelector(s);
  const $$ = (s, el = d) => Array.from(el.querySelectorAll(s));
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const lerp = (a, b, t) => a + (b - a) * t;
  const lang = () => (root.lang === 'en' ? 'en' : 'vi');
  const num = (n, dp) => { const s = n.toFixed(dp); return lang() === 'vi' ? s.replace('.', ',') : s; };
  /* Dấu phiên bản của chính tệp này (index.html nạp site.js?v=<băm nội dung>; mọi địa chỉ 'assets/…' trong mã cũng mang dấu
     — tools/bust.py, để tải lại trang sau một lần đẩy bản mới là lấy bản mới). Bảng ?perf in ra để biết kết quả thuộc bản nào. */
  const BUILD = (() => { try { return new URL(d.currentScript.src).searchParams.get('v') || ''; } catch (e) { return ''; } })();
  /* Bảng đo khung hình ẩn (assets/perf.js): chỉ tải khi địa chỉ có "perf" (…/?perf hoặc …/#perf). */
  if (/[?&#]perf\b/.test(location.search + location.hash)) { const ps = d.createElement('script'); ps.src = 'assets/perf.js?v=f762dd8f'; ps.async = true; d.head.appendChild(ps); }
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches || root.classList.contains('no-motion');
  if (reduced) root.classList.add('no-motion');
  const refreshers = [];

  /* ---------- Lò xo ---------- */
  const SPEC = {
    spatial: { z: 0.6, k: 420 }, quick: { z: 0.45, k: 1400 }, effects: { z: 1, k: 1600 }, sheet: { z: 0.72, k: 300 },
    fraction: { z: 0.55, k: 400 }, exit: { z: 1, k: 700 }, fade: { z: 1, k: 260 }, gentle: { z: 0.85, k: 90 }, smooth: { z: 1, k: 140 },
    /* Nhịp của cả một màn bay vào (cấp trang, không phải cấp thành phần): chậm và êm hơn spatial một chút. */
    stage: { z: 0.7, k: 210 },
    /* Lò xo chuẩn của M3 Expressive (MotionScheme.expressive): dùng cho thành phần cấp trang và con trỏ. */
    m3FastSpatial: { z: 0.6, k: 800 }, m3Spatial: { z: 0.8, k: 380 }, m3SlowSpatial: { z: 0.8, k: 200 },
    m3FastEffects: { z: 1, k: 3800 }, m3Effects: { z: 1, k: 1600 }, m3SlowEffects: { z: 1, k: 800 },
  };
  const live = new Set(), dirty = new Set();
  let raf = 0, last = 0;
  class Spring {
    constructor(v, eps, owner) { this.x = v; this.v = 0; this.t = v; this.z = 1; this.k = 1600; this.eps = eps || 0.001; this.owner = owner || null; }
    to(t, s) {
      s = s || SPEC.effects; this.z = s.z; this.k = s.k;
      /* Đã đứng yên đúng đích → không làm gì. Trước đây vẫn đưa vào vòng rAF một khung rồi gọi chủ ghi lại DOM: bộ nghe
         cuộn gọi .to(cùng đích) ở mọi sự kiện cuộn là vẽ lại phần tử đó suốt cả trang (đo #305: đường sóng Shizuku vẽ lại
         556 lần khi cuộn qua trang dù đang khuất). */
      if (t === this.t && this.x === t && this.v === 0 && !live.has(this)) return this;
      this.t = t;
      if (reduced) { this.x = t; this.v = 0; this.touch(); return this; }
      live.add(this); kick(); return this;
    }
    set(v) { this.x = this.t = v; this.v = 0; live.delete(this); this.touch(); return this; }
    touch() { if (this.owner) { dirty.add(this.owner); if (!raf) flush(); } }
  }
  function flush() { dirty.forEach((o) => o.apply()); dirty.clear(); }
  function kick() { if (!raf) { last = performance.now(); raf = requestAnimationFrame(loop); } }
  function loop(now) {
    const dt = Math.min(0.05, (now - last) / 1000); last = now;
    live.forEach((s) => {
      const c = 2 * s.z * Math.sqrt(s.k);
      let r = dt;
      while (r > 1e-6) { const h = Math.min(1 / 240, r); const a = -s.k * (s.x - s.t) - c * s.v; s.v += a * h; s.x += s.v * h; r -= h; }
      if (Math.abs(s.x - s.t) < s.eps && Math.abs(s.v) < s.eps * 20) { s.x = s.t; s.v = 0; live.delete(s); }
      if (s.owner) dirty.add(s.owner);
    });
    flush();
    raf = live.size ? requestAnimationFrame(loop) : 0;
  }
  function owner(fn) { return { apply: fn }; }

  /* Biến đổi của một phần tử: x, y (px), s (tỉ lệ), r (độ), o (độ mờ), chạy theo lò xo — hai đường:
     - LUỒNG CHÍNH (máy có chuột, và chữ tiêu đề ở mọi máy): lò xo tính lại mỗi khung (rAF) và ghi thẳng vào style. Luồng
       chính máy tính chạy đủ tần số màn, mỗi khung đúng đường cong, và chữ nằm cùng nhịp với chữ cái đổi trục phông bên
       trong nó. User #303 (máy tính 165 Hz, bản 40c8f7e đưa cả máy tính lên compositor): "chữ hiển thị lên bị rung", "không
       mượt như trước" — từ bay trên compositor còn chữ cái đổi dáng/xô dòng theo nhịp luồng chính → lệch một khung = rung;
       đường cong lấy mẫu thưa (30/giây ở đuôi) → đoạn hãm thành từng nấc trên màn 165 Hz.
     - COMPOSITOR (màn cảm ứng, khối không phải chữ tiêu đề): Chrome Android cho luồng chính NỬA tần số màn khi màn ≥ ~108 Hz
       (ThrottleMainFrameTo60Hz, bật mặc định; user tắt cờ thì "mượt hẳn"), còn cuộn + hoạt ảnh compositor đủ tần số. Mỗi
       go(): giải lò xo dạng đóng từ vị trí + vận tốc hiện tại, lấy mẫu 120/giây (như vẽ mỗi khung ở 120 Hz: giữa hai mẫu
       lệch đường cong thật tối đa ~0,3 px lúc lò xo cứng vừa bắt đầu) rồi bỏ mẫu nằm gần như thẳng hàng với hai mẫu giữ lại
       kề nó (lệch < 0,05 px) → keyframes Web Animations, compositor nội suy ở đúng tần số màn. Ngắt giữa chừng: đọc trạng thái từ quỹ đạo đang
       chạy (currentTime). Mỗi go() là một animation mới — không dùng cho thứ đổi đích mỗi pointermove.
     Cả hai: đứng yên đúng gốc thì bỏ transform (transform giữ lại biến mỗi khối thành một lớp compositor mãi mãi — đo #303:
     80–120 lớp); opacity vẫn ghi inline vì CSS ẩn sẵn khối (.js .slot [data-b] { opacity: 0 }). */
  const MO = new WeakMap(), CH = ['x', 'y', 's', 'r', 'o'], EPS = { x: 0.2, y: 0.2, s: 0.0005, r: 0.02, o: 0.002 };
  const WAAPI = typeof Element !== 'undefined' && typeof Element.prototype.animate === 'function';
  /* Máy có chuột — MỘT luật cho cả trang: fx.js đọc lại FINE qua window.CryoMotion. Đọc một lần lúc tải (như mọi hiệu
     ứng theo loại con trỏ của trang). */
  const FINE = matchMedia('(hover: hover) and (pointer: fine)').matches;
  /* …/?mo=main: ép mọi thứ về đường luồng chính (như bản trước 40c8f7e) — để so hai đường ngay trên điện thoại thật. */
  const COMP = WAAPI && !FINE && !/[?&]mo=main\b/.test(location.search);
  /* Lò xo khối lượng 1, độ cứng k, tỉ số tắt dần z; c = { x0, v0, to, z, k } → [vị trí, vận tốc] sau t giây. */
  function springAt(c, t) {
    const w = Math.sqrt(c.k), z = c.z, u0 = c.x0 - c.to, v0 = c.v0;
    let u, v;
    if (z < 0.999) {
      const wd = w * Math.sqrt(1 - z * z), e = Math.exp(-z * w * t), B = (v0 + z * w * u0) / wd, co = Math.cos(wd * t), si = Math.sin(wd * t);
      u = e * (u0 * co + B * si); v = e * (-z * w * (u0 * co + B * si) + wd * (B * co - u0 * si));
    } else if (z <= 1.001) {
      const e = Math.exp(-w * t), B = v0 + w * u0;
      u = e * (u0 + B * t); v = e * (B - w * (u0 + B * t));
    } else {
      const q = Math.sqrt(z * z - 1), r1 = -w * (z - q), r2 = -w * (z + q), c2 = (v0 - r1 * u0) / (r2 - r1), c1 = u0 - c2;
      u = c1 * Math.exp(r1 * t) + c2 * Math.exp(r2 * t); v = r1 * c1 * Math.exp(r1 * t) + r2 * c2 * Math.exp(r2 * t);
    }
    return [c.to + u, v];
  }
  /* Thời điểm lò xo coi như dừng (cùng ngưỡng với Spring: lệch < eps và vận tốc < 20·eps), tối đa 4 s. Nảy (z < 1): lấy
     theo đường bao |lệch| ≤ A·e^(−zωt), |vận tốc| ≤ A·ω·e^(−zωt) — một phép log thay vì dò từng bước. */
  function settleOf(c, eps) {
    const w = Math.sqrt(c.k), z = c.z, u0 = c.x0 - c.to;
    if (z < 0.999) {
      const A = Math.hypot(u0, (c.v0 + z * w * u0) / (w * Math.sqrt(1 - z * z))), need = Math.max(A / eps, (A * w) / (eps * 20));
      return need <= 1 ? 0 : Math.min(4, Math.log(need) / (z * w));
    }
    for (let t = 0; t < 4; t += 1 / 60) { const [x, v] = springAt(c, t); if (Math.abs(x - c.to) < eps && Math.abs(v) < eps * 20) return t; }
    return 4;
  }
  const tf = (x, y, s, r) => 'translate(' + x.toFixed(2) + 'px,' + y.toFixed(2) + 'px) scale(' + s.toFixed(4) + ') rotate(' + r.toFixed(2) + 'deg)';
  function moMain(el) {
    const m = { apply() {
      const o = clamp(m.o.x, 0, 1);
      const rest = m.x.x === 0 && m.y.x === 0 && m.s.x === 1 && m.r.x === 0 && (o === 0 || o === 1);
      el.style.transform = rest ? '' : 'translate3d(' + m.x.x.toFixed(2) + 'px,' + m.y.x.toFixed(2) + 'px,0) scale(' + m.s.x.toFixed(4) + ') rotate(' + m.r.x.toFixed(2) + 'deg)';
      el.style.opacity = o.toFixed(3);
    } };
    m.x = new Spring(0, 0.2, m); m.y = new Spring(0, 0.2, m); m.s = new Spring(1, 0.0005, m);
    m.r = new Spring(0, 0.02, m); m.o = new Spring(1, 0.002, m);
    m.plan = (next) => { for (const k in next) { const n = next[k]; if ('val' in n) m[k].set(n.val); else m[k].to(n.to, n); } };
    Object.defineProperty(m, 'moving', { get: () => CH.some((k) => live.has(m[k])) });
    return m;
  }
  function moComp(el) {
    /* c[k]: { val } đứng yên, hoặc { x0, v0, to, z, k, end } đang chạy — thời gian tính từ lúc animation hiện tại bắt đầu. */
    const c = { x: { val: 0 }, y: { val: 0 }, s: { val: 1 }, r: { val: 0 }, o: { val: 1 } };
    let anim = null, t0 = 0;
    const elapsed = () => {
      const ct = anim && anim.currentTime;
      return Math.max(0, typeof ct === 'number' ? ct / 1000 : (performance.now() - t0) / 1000);
    };
    /* [vị trí, vận tốc] của một kênh lúc này. */
    const now = (k) => {
      const q = c[k];
      if (!('to' in q)) return [q.val, 0];
      const t = elapsed();
      return t >= q.end ? [q.to, 0] : springAt(q, t);
    };
    const write = () => {
      const x = c.x.val, y = c.y.val, sc = c.s.val, r = c.r.val, o = Math.min(1, Math.max(0, c.o.val));
      const rest = x === 0 && y === 0 && sc === 1 && r === 0 && (o === 0 || o === 1);
      el.style.transform = rest ? '' : tf(x, y, sc, r);
      el.style.opacity = o.toFixed(3);
    };
    const stop = () => { if (anim) { const a = anim; anim = null; a.onfinish = null; a.cancel(); } };
    const settle = () => CH.forEach((k) => { if ('to' in c[k]) c[k] = { val: c[k].to }; });
    const TOL = { x: 0.05, y: 0.05, s: 0.0002, r: 0.01, o: 0.002 };
    const m = {
      get moving() { return !!anim; },
      /* next[k] = { to, z, k } (lò xo mới) | { val } (đặt thẳng); kênh không có trong next chạy tiếp quỹ đạo cũ. */
      plan(next) {
        const cur = {};
        CH.forEach((k) => { cur[k] = now(k); });
        stop();
        CH.forEach((k) => {
          const [x, v] = cur[k], n = next[k], old = c[k];
          if (n && 'val' in n) c[k] = { val: n.val };
          else if (n || 'to' in old) {
            const sp = n || old, q = { x0: x, v0: v, to: sp.to, z: sp.z, k: sp.k };
            q.end = Math.abs(x - q.to) < EPS[k] && Math.abs(v) < EPS[k] * 20 ? 0 : settleOf(q, EPS[k]);
            c[k] = q.end ? q : { val: q.to };
          } else c[k] = { val: x };
        });
        const moving = CH.filter((k) => 'to' in c[k]);
        if (!moving.length) { settle(); write(); return; }
        /* Thuộc tính không chạy thì ghi thẳng vào style (keyframes chỉ mang thuộc tính đang chạy). */
        const T = Math.max(...moving.map((k) => c[k].end));
        const mT = moving.some((k) => k !== 'o'), mO = moving.includes('o');
        const at = (k, t) => ('to' in c[k] ? (t >= c[k].end ? c[k].to : springAt(c[k], t)[0]) : c[k].val);
        if (!mT) { const x = c.x.val, y = c.y.val, sc = c.s.val, r = c.r.val; el.style.transform = x === 0 && y === 0 && sc === 1 && r === 0 ? '' : tf(x, y, sc, r); }
        if (!mO) el.style.opacity = Math.min(1, Math.max(0, c.o.val)).toFixed(3);
        /* Lấy mẫu 120/giây; bỏ mẫu mà đoạn thẳng nối hai mẫu giữ lại hai bên đi sát nó (mọi kênh lệch < TOL) — chỗ lò xo
           cong giữ đủ dày, đuôi gần như đứng yên thì thưa; cửa sổ tối đa 24 mẫu (200 ms) cho chi phí có trần. */
        /* Chỉ kênh đang chạy mới được lấy mẫu và so; kênh đứng yên lấy giá trị cố định. */
        const n = Math.max(1, Math.ceil(T * 120)), ts = [], V = [], tol = moving.map((k) => TOL[k]);
        for (let i = 0; i <= n; i++) { const t = i === n ? T : (T * i) / n; ts.push(t); V.push(moving.map((k) => at(k, t))); }
        const keep = [0];
        let a = 0;
        for (let j = 2; j <= n; j++) {
          let ok = j - a <= 24;
          for (let i = a + 1; i < j && ok; i++) {
            const f = (ts[i] - ts[a]) / (ts[j] - ts[a]);
            for (let q = 0; q < tol.length; q++) if (Math.abs(V[a][q] + (V[j][q] - V[a][q]) * f - V[i][q]) > tol[q]) { ok = false; break; }
          }
          if (!ok) { keep.push(j - 1); a = j - 1; }
        }
        keep.push(n);
        const val = (i, k) => { const q = moving.indexOf(k); return q < 0 ? c[k].val : V[i][q]; };
        const frames = keep.map((i) => {
          const f = { offset: ts[i] / T };
          if (mT) f.transform = tf(val(i, 'x'), val(i, 'y'), val(i, 's'), val(i, 'r'));
          if (mO) f.opacity = Math.min(1, Math.max(0, val(i, 'o'))).toFixed(3);
          return f;
        });
        t0 = performance.now();
        let an;
        try { an = el.animate(frames, { duration: T * 1000, easing: 'linear', fill: 'forwards' }); } catch (e) { settle(); write(); return; }
        anim = an;
        an.onfinish = () => { if (anim !== an) return; anim = null; settle(); write(); an.cancel(); };
      },
    };
    /* Giao diện cũ của từng kênh (m.x.x vị trí lúc này, m.x.t đích, to/set) cho chỗ đọc trạng thái: flip, setGone. */
    CH.forEach((k) => {
      m[k] = {
        get x() { return now(k)[0]; },
        get t() { return 'to' in c[k] ? c[k].to : c[k].val; },
        to(t, sp) { go(el, { [k]: t }, sp || SPEC.effects, sp || SPEC.effects); return this; }, // mặc định như Spring.to
        set(v) { put(el, { [k]: v }); return this; },
      };
    });
    return m;
  }
  /* Phần tử mà NỘI DUNG bên trong đổi mỗi khung ở luồng chính thì phải chuyển động cùng nhịp luồng chính: chữ tiêu đề
     (.kw do fx.js tách — chữ cái bên trong đổi trục phông) và mọi phần tử gắn data-mo="main". Đường được chọn MỘT lần ở
     lần gọi đầu cho phần tử đó (fx.js gắn lớp .kw lúc tách, trước mọi go/put). */
  function mo(el) {
    let m = MO.get(el);
    if (!m) { m = COMP && !el.matches('.kw, [data-mo="main"]') ? moComp(el) : moMain(el); MO.set(el, m); }
    return m;
  }
  function go(el, p, s, os) {
    const next = {};
    for (const k in p) {
      if (reduced) { next[k] = { val: p[k] }; continue; }
      const sp = k === 'o' ? (os || SPEC.fade) : (s || SPEC.spatial);
      next[k] = { to: p[k], z: sp.z, k: sp.k };
    }
    mo(el).plan(next);
  }
  function put(el, p) { const next = {}; for (const k in p) next[k] = { val: p[k] }; mo(el).plan(next); }

  /* ---------- Hình khối M3 Expressive ----------
     Xấp xỉ bằng hàm bán kính: siêu elip bậc p (2 = tròn, 4 = vuông bo) × gợn n cánh biên độ a, kéo dãn ngang sx.
     Mọi hình lấy mẫu ở cùng các góc nên nội suy điểm-với-điểm là ra phép biến hình liền mạch. */
  const SHAPES = {
    circle: { n: 0, a: 0, p: 2, sx: 1 }, oval: { n: 0, a: 0, p: 2, sx: 1.34 },
    squircle: { n: 0, a: 0, p: 4.2, sx: 1 }, pill: { n: 0, a: 0, p: 3.4, sx: 1.6 },
    cookie4: { n: 4, a: 0.11, p: 2, sx: 1 }, cookie9: { n: 9, a: 0.075, p: 2, sx: 1 },
    clover: { n: 4, a: 0.2, p: 2, sx: 1 }, flower: { n: 8, a: 0.13, p: 2, sx: 1 },
    sunny: { n: 8, a: 0.055, p: 2, sx: 1 }, burst: { n: 10, a: 0.09, p: 2, sx: 1 }, pentagon: { n: 5, a: 0.075, p: 2, sx: 1 },
  };
  /* Trả [x0, y0, x1, y1, …] trong khung đơn vị (điểm xa tâm nhất có bán kính 1). */
  function shapePts(def, P) {
    const out = new Float32Array(P * 2);
    let max = 0;
    for (let i = 0; i < P; i++) {
      const t = (i / P) * Math.PI * 2, c = Math.cos(t), s = Math.sin(t), p = def.p || 2;
      const r = Math.pow(Math.pow(Math.abs(c), p) + Math.pow(Math.abs(s), p), -1 / p) * (1 + def.a * Math.cos(def.n * t));
      const x = r * c * (def.sx || 1), y = r * s;
      out[i * 2] = x; out[i * 2 + 1] = y;
      max = Math.max(max, Math.hypot(x, y));
    }
    for (let i = 0; i < out.length; i++) out[i] /= max;
    return out;
  }
  /* Nội suy hai hình (t có thể vượt 1 khi lò xo nảy) thành chuỗi d của SVG, tâm (cx, cy), bán kính R. */
  function morphPath(A, B, t, cx, cy, R) {
    let p = '';
    for (let i = 0; i < A.length; i += 2) p += (i ? 'L' : 'M') + (cx + lerp(A[i], B[i], t) * R).toFixed(2) + ' ' + (cy + lerp(A[i + 1], B[i + 1], t) * R).toFixed(2);
    return p + 'Z';
  }

  /* Chỉ báo đang tải M3 Expressive: một khối đổi dáng liên tục qua bảy hình, vừa đổi vừa xoay. */
  const LOAD_SEQ = ['burst', 'cookie9', 'pentagon', 'pill', 'sunny', 'cookie4', 'oval'].map((k) => shapePts(SHAPES[k], 96));
  function loader(host) {
    const path = host && $('path', host);
    if (!path) return { show() {}, hide() {} };
    let i = 0, timer = 0, on = false;
    const o = owner(() => {
      const A = LOAD_SEQ[i % LOAD_SEQ.length], B = LOAD_SEQ[(i + 1) % LOAD_SEQ.length];
      path.setAttribute('d', morphPath(A, B, u.x, 0, 0, 1));
      host.style.transform = 'rotate(' + rot.x.toFixed(1) + 'deg) scale(' + Math.max(0, vis.x).toFixed(3) + ')';
    });
    const u = new Spring(0, 0.001, o), rot = new Spring(0, 0.05, o), vis = new Spring(0, 0.001, o);
    function step() {
      i++; u.set(0); u.to(1, SPEC.m3FastSpatial); rot.to(rot.t + 140, SPEC.m3Spatial);
      timer = setTimeout(step, 650);
    }
    return {
      show() { if (on) return; on = true; host.classList.add('on'); vis.to(1, SPEC.m3FastSpatial); if (!reduced) step(); else u.set(0); },
      hide() { on = false; clearTimeout(timer); vis.to(0, SPEC.m3FastEffects); setTimeout(() => { if (!on) host.classList.remove('on'); }, 260); },
    };
  }

  /* ---------- Ngôn ngữ ---------- */
  const TITLES = { vi: 'Cryo: Chế độ game & Launcher — ASTVN Studios', en: 'Cryo: Game Mode & Launcher — ASTVN Studios' };
  function setLang(l) {
    root.lang = l;
    try { localStorage.setItem('cryo-lang', l); } catch (e) { /* trình duyệt chặn lưu: bỏ qua */ }
    $$('[data-lang]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.lang === l)));
    d.title = TITLES[l];
    refreshers.forEach((f) => f());
  }
  $$('[data-lang]').forEach((b) => b.addEventListener('click', () => setLang(b.dataset.lang)));
  $$('[data-lang]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.lang === lang())));
  d.title = TITLES[lang()];

  /* ---------- Màu theo hình nền ---------- */
  const themeMeta = $('meta[name="theme-color"]');
  /* Canvas tô màu chủ đề bằng mã (pixel hoá thẻ Render scale) đọc lại màu khi đổi bảng màu. */
  const schemeHooks = [];
  function applyScheme(s) {
    if (s === 'ice') root.removeAttribute('data-scheme'); else root.setAttribute('data-scheme', s);
    $$('.swatches button').forEach((b) => b.setAttribute('aria-checked', String(b.dataset.scheme === s)));
    if (themeMeta) themeMeta.content = getComputedStyle(root).getPropertyValue('--surface').trim() || '#121318';
    schemeHooks.forEach((f) => f());
  }
  $$('.swatches button').forEach((b) => b.addEventListener('click', () => {
    const s = b.dataset.scheme;
    try { localStorage.setItem('cryo-scheme', s); } catch (e) { /* bỏ qua */ }
    if (!d.startViewTransition || reduced) { applyScheme(s); return; }
    const r = b.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2;
    root.style.setProperty('--vt-x', x + 'px');
    root.style.setProperty('--vt-y', y + 'px');
    root.style.setProperty('--vt-r', Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y)) + 'px');
    d.startViewTransition(() => applyScheme(s));
  }));
  applyScheme(root.getAttribute('data-scheme') || 'ice');

  /* ---------- Hai hiệu ứng chép từ app (#311): pixel hoá thẻ Render scale, hào quang biểu tượng game ----------
     User: "tái hiện được mấy cái hiệu ứng này như trong app được không" (gửi ảnh thẻ Không gian chơi game + thẻ Tỉ lệ dựng
     hình của app cạnh bản web). Dựng bằng mã chứ không quay video: video không theo được 5 bảng màu, hai thứ tiếng, và thẻ
     thật của app có ô số FPS (luật trang Play: không số FPS trên ảnh/mô phỏng). */

  /* Nhịp nền tiết kiệm (mặc định 24 fps, cấu hình được): bỏ qua lúc tab ẩn hoặc đang cuộn để luồng chính rảnh tuyệt đối. */
  function ambient(paint, fps) {
    const stepMs = 1000 / (fps || 24);
    let raf = 0, due = 0, on = false;
    const tick = (now) => {
      raf = on ? requestAnimationFrame(tick) : 0;
      if (!on || d.hidden || now < due) return;
      if (now - view.t < 110) return;
      due = Math.max(due + stepMs, now - 8);
      paint(now / 1000);
    };
    return {
      get on() { return on; },
      run(v) { v = !!v && !reduced; if (v === on) return; on = v; if (on && !raf) { due = 0; raf = requestAnimationFrame(tick); } },
    };
  }
  /* Đường cong cubic-bezier của CSS / Compose CubicBezierEasing (chia đôi tìm t theo x). */
  function bezier(x1, y1, x2, y2) {
    const B = (p1, p2, t) => 3 * (1 - t) * (1 - t) * t * p1 + 3 * (1 - t) * t * t * p2 + t * t * t;
    return (x) => {
      if (x <= 0) return 0; if (x >= 1) return 1;
      let lo = 0, hi = 1;
      for (let i = 0; i < 24; i++) { const m = (lo + hi) / 2; if (B(x1, x2, m) < x) lo = m; else hi = m; }
      return B(y1, y2, (lo + hi) / 2);
    };
  }
  const smooth = (e0, e1, x) => { const t = clamp((x - e0) / (e1 - e0), 0, 1); return t * t * (3 - 2 * t); };
  /* Màu: lerp(Color, Color) của Compose nội suy trong OKLab — làm y như thế để dải màu khớp app. */
  const hexRgb = (s) => { const m = /^#([0-9a-f]{6})$/i.exec((s || '').trim()); if (!m) return null; const n = parseInt(m[1], 16); return [n >> 16 & 255, n >> 8 & 255, n & 255]; };
  const toLin = (c) => { c /= 255; return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); };
  const toGam = (c) => 255 * (c <= 0.0031308 ? 12.92 * c : 1.055 * Math.pow(c, 1 / 2.4) - 0.055);
  function rgbLab(c) {
    const r = toLin(c[0]), g = toLin(c[1]), b = toLin(c[2]);
    const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
    const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
    const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
    return [0.2104542553 * l + 0.7936177850 * m - 0.0040720468 * s, 1.9779984951 * l - 2.4285922050 * m + 0.4505937099 * s,
      0.0259040371 * l + 0.7827717662 * m - 0.8086757660 * s];
  }
  function labRgb(L) {
    const l = (L[0] + 0.3963377774 * L[1] + 0.2158037573 * L[2]) ** 3;
    const m = (L[0] - 0.1055613458 * L[1] - 0.0638541728 * L[2]) ** 3;
    const s = (L[0] - 0.0894841775 * L[1] - 1.2914855480 * L[2]) ** 3;
    return [4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s, -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
      -0.0041960863 * l - 0.7034186147 * m + 1.7076147010 * s].map((v) => Math.round(clamp(toGam(clamp(v, 0, 1)), 0, 255)));
  }
  const mixC = (a, b, t) => { const A = rgbLab(a), B = rgbLab(b); return labRgb(A.map((v, i) => v + (B[i] - v) * t)); };
  const rgbCss = (c) => 'rgb(' + c[0] + ',' + c[1] + ',' + c[2] + ')';
  const lumOf = (c) => 0.2126 * toLin(c[0]) + 0.7152 * toLin(c[1]) + 0.0722 * toLin(c[2]);
  const WHITE = [255, 255, 255];
  /* Vị trí bố cục của el (offset*, không tính transform đang bay vào) cộng dồn tới tổ tiên `stop` (null = cả trang). */
  const offsetIn = (el, stop) => { let x = 0, y = 0; for (let n = el; n && n !== stop; n = n.offsetParent) { x += n.offsetLeft; y += n.offsetTop; } return { x, y }; };
  /* Phông web tải xong sau khi canvas đã đo chữ/biểu tượng (bề rộng chữ đổi mà hộp không đổi cỡ → ResizeObserver im). */
  const afterFonts = (f) => { if (d.fonts && d.fonts.ready) d.fonts.ready.then(f, () => {}); };

  /* ---- Pixel hoá thẻ "Tỉ lệ dựng hình" ⇐ ui/dashboard/ScalePixelPreview.kt (PixelStreamField, user chốt #310) ----
     Cùng hằng số, cùng hàm băm và nhiễu → cùng bức tranh: MỌI ô cùng cạnh = 4 dp / mức đang chọn, số hàng nguyên khít bề
     cao; THÂN màu chủ đề primary ↔ inversePrimary mềm như mây, tự biến đổi tại chỗ (nhiễu Perlin 3D, thời gian là chiều
     thứ ba) và trôi ra giữa, mỗi ô lấy màu đúng một điểm ở tâm; MÉP là sóng dạt bờ (3 lớp lệch nhịp, bọt, vệt ướt, hạt rắc
     bám lưỡi sóng); ô sau chữ mờ đi; màn xuất hiện một lần. 30 khung/giây chỉ khi thẻ ≥ 50% trên màn; giảm chuyển động →
     đứng yên ở giây 3,1 như app. */
  const PX = { FINE: 4, GAP: 1.2, UNIT: 40, SEA: .34, WMIN: .04, WVAR: .22, LAG: .6, SPREAD: .7, PERIODS: [4.3, 5.4, 6.2], RISE: .3,
    FOAM: .025, SREACH: .22, SHZ: 2.5, SSHARE: .85, GRAIN: .15, GHZ: 1.6, PSCALE: 1.5, CEDGE: .12, CFULL: .22, LOW: -.37,
    OUT: .5, STRETCH: .7, EVOLVE: .22, DIM: .65, TFADE: 10, REST: 3.1, LUT: 256 };
  /* Băm 3 số nguyên → [0, 1) đúng từng bit như bản Kotlin (Int tràn = Math.imul). */
  const pxHash = (a, b, s) => {
    let h = (Math.imul(a, 374761393) + Math.imul(b, 668265263) + Math.imul(s, 1274126177)) | 0;
    h = Math.imul(h ^ (h >>> 13), 1274126177); h ^= h >>> 16;
    return (h & 0xFFFFFF) / 16777216;
  };
  const fade5 = (t) => t * t * t * (t * (t * 6 - 15) + 10);
  function grad3(ix, iy, iz, s, dx, dy, dz) {
    switch ((pxHash(ix, iy, s + Math.imul(iz, 7919)) * 12) | 0) {
      case 0: return dx + dy; case 1: return -dx + dy; case 2: return dx - dy; case 3: return -dx - dy;
      case 4: return dx + dz; case 5: return -dx + dz; case 6: return dx - dz; case 7: return -dx - dz;
      case 8: return dy + dz; case 9: return -dy + dz; case 10: return dy - dz; default: return -dy - dz;
    }
  }
  function noise3(x, y, z, s) {
    const ix = Math.floor(x), iy = Math.floor(y), iz = Math.floor(z), fx = x - ix, fy = y - iy, fz = z - iz;
    const u = fade5(fx), v = fade5(fy), w = fade5(fz);
    const x00 = lerp(grad3(ix, iy, iz, s, fx, fy, fz), grad3(ix + 1, iy, iz, s, fx - 1, fy, fz), u);
    const x10 = lerp(grad3(ix, iy + 1, iz, s, fx, fy - 1, fz), grad3(ix + 1, iy + 1, iz, s, fx - 1, fy - 1, fz), u);
    const x01 = lerp(grad3(ix, iy, iz + 1, s, fx, fy, fz - 1), grad3(ix + 1, iy, iz + 1, s, fx - 1, fy, fz - 1), u);
    const x11 = lerp(grad3(ix, iy + 1, iz + 1, s, fx, fy - 1, fz - 1), grad3(ix + 1, iy + 1, iz + 1, s, fx - 1, fy - 1, fz - 1), u);
    return lerp(lerp(x00, x10, v), lerp(x01, x11, v), w);
  }
  function fbm3(x, y, z, s) {
    let sum = 0, amp = 0.65;
    for (let o = 0; o < 2; o++) {
      sum += amp * noise3(x, y, z, s + o);
      const nx = 1.7 * x - 1.1 * y; y = 1.1 * x + 1.7 * y; x = nx; z *= 1.9; amp *= 0.5;
    }
    return sum * 1.15;
  }
  const dot2 = (i, j, s, dx, dy) => { const a = pxHash(i, j, s) * 6.2831855; return Math.cos(a) * dx + Math.sin(a) * dy; };
  function noise2(x, y, s) {
    const ix = Math.floor(x), iy = Math.floor(y), fx = x - ix, fy = y - iy, sx = fade5(fx), sy = fade5(fy);
    const a = dot2(ix, iy, s, fx, fy), b = dot2(ix + 1, iy, s, fx - 1, fy), c = dot2(ix, iy + 1, s, fx, fy - 1), e = dot2(ix + 1, iy + 1, s, fx - 1, fy - 1);
    const top = a + (b - a) * sx, bot = c + (e - c) * sx;
    return top + (bot - top) * sy;
  }
  /* pixelPaintTones của app + bảng tra màu dựng MỘT lần (lerp OKLab mỗi ô là thứ đắt — app đo #310: luồng chính 14 → 40%). */
  function pixelTones(p, ip, cont) {
    const L = (t) => mixC(p, ip, t);
    const T = lumOf(cont) > 0.4
      ? { stops: [p, L(0.25), L(0.45)], cloud: L(0.85), glint: mixC(ip, WHITE, 0.45), scout: L(0.35) }
      : { stops: [L(0.8), L(0.62), L(0.42)], cloud: mixC(p, WHITE, 0.35), glint: mixC(WHITE, cont, 0.15), scout: mixC(p, WHITE, 0.3) };
    const ramp = (v) => {
      const x = v * (T.stops.length - 1), i = Math.min(Math.floor(x), T.stops.length - 2);
      return mixC(T.stops[i], T.stops[i + 1], smooth(0, 1, x - i));
    };
    T.lut = []; T.str = [];
    for (let i = 0; i < PX.LUT; i++) {
      const n = PX.LOW + (PX.CFULL - PX.LOW) * i / (PX.LUT - 1);
      const c = mixC(ramp(clamp((n - PX.LOW) / (PX.CFULL - PX.LOW), 0, 1)), T.cloud, smooth(PX.CEDGE, PX.CFULL, n));
      T.lut.push(c); T.str.push(rgbCss(c));
    }
    T.wetS = rgbCss(mixC(T.stops[1], T.glint, 0.25)); T.scoutS = rgbCss(T.scout); T.foam = new Map();
    return T;
  }
  function pixelField(box, levelOf) {
    const cv = d.createElement('canvas'); cv.className = 'res-pix'; cv.setAttribute('aria-hidden', 'true');
    box.prepend(cv);
    const c = cv.getContext('2d'), kids = Array.from(box.children).filter((k) => k !== cv), ease = bezier(0.25, 0.6, 0.2, 1);
    let W = 0, H = 0, dpr = 1, dpx = 1, textEnd = 0, tones = null, t = PX.REST, last = 0, enter = reduced ? 1 : 0, t0 = -1;
    const colors = () => {
      const cs = getComputedStyle(box), p = hexRgb(cs.getPropertyValue('--primary')), cont = hexRgb(cs.getPropertyValue('--primary-c'));
      const ip = hexRgb(cs.getPropertyValue('--inv-primary')) || (p && cont ? mixC(p, cont, 0.6) : null);
      tones = p && cont && ip ? pixelTones(p, ip, cont) : null;
    };
    const measure = () => {
      dpr = Math.min(1.5, devicePixelRatio || 1);
      W = Math.round(box.clientWidth * dpr); H = Math.round(box.clientHeight * dpr);
      if (cv.width !== W || cv.height !== H) { cv.width = W; cv.height = H; }
      /* 1 dp của app = cỡ chữ nhãn (.9em, như titleSmall 14 sp của thẻ thật) / 14. */
      dpx = parseFloat(getComputedStyle(box).fontSize) * 0.9 / 14 * dpr;
      textEnd = kids.reduce((m, k) => Math.max(m, k.offsetLeft + k.offsetWidth), 0) * dpr;
    };
    function draw() {
      if (!W || !H || !tones) return;
      c.clearRect(0, 0, W, H);
      const rows = Math.max(1, Math.round(H / (PX.FINE / clamp(levelOf(), 0.3, 1) * dpx)));
      const cell = H / rows, unit = PX.UNIT * dpx, gap = Math.min(PX.GAP * dpx, cell * 0.25), paintUnit = unit * PX.PSCALE;
      const cols = Math.floor(W * (PX.SEA + PX.WMIN + PX.WVAR + 0.1) / cell) + 1, tFade = PX.TFADE * dpx, T = tones;
      for (let r = 0; r < rows; r++) {
        const y = r * cell, cy = y + cell / 2, yy = cy / unit;
        /* Sóng dạt bờ ở độ cao này: đợt vươn xa nhất lúc này + đợt đang rút (vệt ướt). */
        let reach = 0, wet = 0, wetFade = 0;
        for (let k = 0; k < 3; k++) {
          const lag = PX.LAG * noise2(yy * 0.5 + k * 13, k * 7.3, 70 + k);
          const cycle = t / PX.PERIODS[k] + k * 0.37 + lag, wave = Math.floor(cycle), p = cycle - wave;
          const swell = noise2(yy * 0.7 + wave * 3.1, wave * 1.7 + k * 5, 80 + k);
          const amp = clamp(PX.WMIN + PX.WVAR * (0.5 + PX.SPREAD * swell), 0, PX.WMIN + PX.WVAR);
          const shape = p < PX.RISE ? 1 - (1 - p / PX.RISE) ** 2 : 1 - smooth(PX.RISE, 1, p);
          if (amp * shape > reach) reach = amp * shape;
          if (p >= PX.RISE && amp > wet) { wet = amp; wetFade = 1 - (p - PX.RISE) / (1 - PX.RISE); }
        }
        reach += 0.06 * noise3(yy * 0.9, 3, t * 0.55, 90) + 0.035 * noise3(yy * 2.4, 5, t * 1.2, 91);
        for (let col = 0; col < cols; col++) {
          const fromEdge = col * cell, cx = fromEdge + cell / 2, dice = pxHash(col, r, 31);
          const edge = enter * (PX.SEA + reach) - cx / W - 0.035 * dice, wetEdge = enter * (PX.SEA + wet) - cx / W;
          if (-edge > PX.SREACH && (wetEdge <= 0 || wetFade <= 0)) continue;
          const k = t * PX.GHZ + dice * 7, ki = Math.floor(k), a = pxHash(col, r, ki);
          const grain = a + (pxHash(col, r, ki + 1) - a) * smooth(0, 1, k - ki) - 0.5;
          let fill, alpha;
          if (edge > 0) {
            const n = fbm3(cx / paintUnit * PX.STRETCH - t * PX.OUT, cy / paintUnit, t * PX.EVOLVE, 61) + PX.GRAIN * 0.5 * grain;
            const i = clamp(Math.round((n - PX.LOW) / (PX.CFULL - PX.LOW) * (PX.LUT - 1)), 0, PX.LUT - 1);
            /* Bọt trắng ở rìa sóng: dải sát mép + vài bọt lấm tấm ngay sau đó. */
            const foam = (1 - smooth(0, PX.FOAM, edge)) + (edge < PX.FOAM * 2.5 && grain > 0.3 ? 0.5 : 0);
            if (foam > 0) {
              /* Màu bọt: nấc 1/32 của độ pha, nhớ theo (màu thân, nấc) — trộn OKLab + dựng chuỗi mỗi ô mỗi khung là thứ đắt. */
              const q = Math.round(Math.min(0.75 * foam, 0.85) * 32), key = i * 33 + q;
              fill = T.foam.get(key);
              if (!fill) { fill = rgbCss(mixC(T.lut[i], T.glint, q / 32)); T.foam.set(key, fill); }
            } else fill = T.str[i];
            alpha = 0.6 + 0.35 * smooth(0, 0.06, edge);
          } else {
            /* Hạt rắc trước lưỡi sóng (bám cả lúc rút) đè lên vệt ướt chỗ sóng vừa rút. */
            let scout = 0;
            if (-edge <= PX.SREACH) {
              const sk = t * PX.SHZ * (0.55 + pxHash(col, r, 57) * 1.1) + dice * 11, si = Math.floor(sk), near = 1 + edge / PX.SREACH;
              if (pxHash(col, r, si + 77) <= PX.SSHARE * near * near) {
                scout = enter * (0.45 + 0.55 * pxHash(col, r, si + 131)) * Math.sin((sk - si) * Math.PI) * (0.35 + 0.65 * near);
              }
            }
            const wa = wetEdge > 0 && wetFade > 0 ? 0.32 * wetFade * clamp(0.6 + 0.8 * grain, 0, 1) : 0;
            if (scout >= wa) { fill = T.scoutS; alpha = scout; } else { fill = T.wetS; alpha = wa; }
          }
          if (textEnd > 0) alpha *= 1 - PX.DIM * smooth(-tFade, tFade, textEnd - (W - cx));
          if (alpha < 0.02) continue;
          c.globalAlpha = Math.min(1, alpha); c.fillStyle = fill;
          c.fillRect(W - fromEdge - cell + gap / 2, y + gap / 2, cell - gap, cell - gap);
        }
      }
      c.globalAlpha = 1;
    }
    const loop = ambient((now) => {
      if (last) t += Math.min(0.1, now - last);
      last = now;
      if (enter < 1) { if (t0 < 0) t0 = now; enter = ease((now - t0) / 1.5); }
      draw();
    }, FINE ? 20 : 15);
    const run = (v) => { loop.run(v); if (!loop.on) last = 0; };
    colors(); measure();
    if ('IntersectionObserver' in window) {
      new IntersectionObserver((es) => { run(es[es.length - 1].intersectionRatio >= 0.5); }, { threshold: [0, 0.5] }).observe(box);
    } else run(true);
    if ('ResizeObserver' in window) new ResizeObserver(() => { measure(); if (!loop.on) draw(); }).observe(box);
    afterFonts(() => { measure(); if (!loop.on) draw(); });
    schemeHooks.push(() => { colors(); if (!loop.on) draw(); });
    refreshers.push(() => { measure(); if (!loop.on) draw(); });
    draw();
    return { redraw() { if (!loop.on) draw(); } };
  }

  /* ---- Hào quang biểu tượng game ở thẻ Không gian chơi game ⇐ ui/components/IconAura.kt ----
     Bản web theo đường vẽ MÁY CŨ của app (AuroraLobes, Android < 13): sáu khối màu mềm quanh biểu tượng, mỗi khối một
     gradient tròn kéo dài theo hướng toả, chuyển động đúng AuraMotion.place với bộ số APP (#276: tốc độ 1,45, lượn .5,
     nghiêng 1,5, cỡ 1,0, nhiễu mượt ngẫu nhiên không lặp — AuraNoise), thở 0,8–1,0 (pulse), bừng ra từ biểu tượng lúc hiện
     (750 ms, nở 80 → 100%). Chồng SrcOver như AuroraLobes (bản đầu cộng sáng 'lighter' → lõi quanh biểu tượng cháy trắng)
     trên thẻ gần đen. Polar Run một màu → sáu khối xanh đều quanh biểu tượng (IconGlow: "xanh vòng quanh"), ba sắc; nền tối
     màu ĐẬM để chữ trắng đè lên vẫn đọc được (bản đầu L .63 làm chìm tên game). Kim tuyến chữ thập: 48 hạt rải
     tới 4,47 cạnh biểu tượng, trôi ra, loé (bộ user chốt #278). Bản shader AGSL đầy đủ (chảy ra, viền, nhoè) không chép. */
  const AU = { SPEED: 1.45, SWAY: 0.5, LEAN: 1.5, DIST: 0.78, DSW: 0.3, SIZE: 1.0014, SSW: 0.22, STRETCH: 1.35, WIDTH: 0.85,
    FLICKER: 0.15, PERIOD: 3.2, PSPREAD: 2, PPER: 3.2, GAIN: 0.62, DOWN: 4, REACH: 4.47, SPARKS: 48 };
  const auV = (i) => { let h = Math.imul(i, 0x27d4eb2d); h ^= h >>> 15; h = Math.imul(h, 0x2c1b3c6d); h ^= h >>> 12; return (h & 0xFFFF) / 32767.5 - 1; };
  /* AuraNoise: Catmull-Rom qua giá trị băm ở mỗi mốc nguyên, nén tanh về −1..1; [giá trị, đạo hàm]. */
  const auRaw = (x) => {
    const i = Math.floor(x), f = x - i, a = auV(i - 1), b = auV(i), c = auV(i + 1), e = auV(i + 2);
    const k1 = c - a, k2 = 2 * a - 5 * b + 4 * c - e, k3 = -a + 3 * b - 3 * c + e;
    return [0.5 * (2 * b + f * (k1 + f * (k2 + f * k3))), 0.5 * (k1 + f * (2 * k2 + 3 * f * k3))];
  };
  const AU_NORM = Math.tanh(2);
  const auWave = (x) => Math.tanh(1.6 * auRaw(x)[0]) / AU_NORM;
  const auSlope = (x) => { const r = auRaw(x), th = Math.tanh(1.6 * r[0]); return 1.6 * (1 - th * th) / AU_NORM * r[1] / (2 * Math.PI); };
  function hubAura(space) {
    const icon = space && $('.hs-game img', space);
    if (!icon) return;
    const gl = d.createElement('canvas'), sp = d.createElement('canvas');
    gl.className = 'hs-aura'; sp.className = 'hs-spark';
    gl.setAttribute('aria-hidden', 'true'); sp.setAttribute('aria-hidden', 'true');
    space.prepend(gl, sp);
    const g = gl.getContext('2d'), s = sp.getContext('2d'), ignite = bezier(0.16, 1, 0.3, 1);
    /* Hạt giống cố định → mỗi lần mở trang cùng một bộ nhịp (như Random(11) của IconGlow). */
    let seed = 11;
    const rnd = () => { seed = (seed + 0x6D2B79F5) | 0; let x = Math.imul(seed ^ (seed >>> 15), 1 | seed); x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x; return ((x ^ (x >>> 14)) >>> 0) / 4294967296; };
    const blobs = [];
    for (let j = 0; j < 6; j++) {
      const shade = ((j % 3) - 1) * 0.5, col = labRgb([0.5 + 0.08 * shade, -0.025, -0.165]);
      const grad = g.createRadialGradient(0, 0, 0, 0, 0, 1), rgba = (a) => 'rgba(' + col.join(',') + ',' + a + ')';
      grad.addColorStop(0, rgba(1)); grad.addColorStop(0.4, rgba(0.6)); grad.addColorStop(0.75, rgba(0.18)); grad.addColorStop(1, rgba(0));
      blobs.push({ anchor: -Math.PI / 2 + (j - 2.5) * Math.PI / 3, grad,
        phase: [0, 1, 2, 3].map(() => rnd() * 2 * Math.PI), period: [0, 1, 2, 3].map(() => AU.PERIOD + AU.PSPREAD * rnd()) });
    }
    const glow = g.createRadialGradient(0, 0, 0, 0, 0, 1);
    glow.addColorStop(0, 'rgba(40,90,210,.5)'); glow.addColorStop(0.45, 'rgba(32,70,180,.22)'); glow.addColorStop(1, 'rgba(25,55,150,0)');
    const sparks = Array.from({ length: AU.SPARKS }, () => ({ a: rnd() * 2 * Math.PI, d: rnd(), v: 0.05 + rnd() * 0.08, ph: rnd() * 2 * Math.PI, hz: 0.5 + rnd() * 0.7, sz: 0.025 + rnd() * 0.035 }));
    let w = 0, h = 0, cx = 0, cy = 0, ic = 0, sd = 1, t = 2, last = 0, shown = reduced ? 1 : 0, t0 = -1;
    const measure = () => {
      w = space.clientWidth; h = space.clientHeight;
      const { x, y } = offsetIn(icon, space);
      ic = icon.offsetWidth; cx = x + ic / 2; cy = y + icon.offsetHeight / 2;
      const aw = Math.max(1, Math.ceil(w / AU.DOWN)), ah = Math.max(1, Math.ceil(h / AU.DOWN));
      if (gl.width !== aw || gl.height !== ah) { gl.width = aw; gl.height = ah; }
      /* Hạt mảnh, mềm: 1,25× là đủ nét; đủ dpr của điện thoại (2,6) thì mỗi khung tải lên gấp ~4 lần số điểm ảnh. */
      sd = Math.min(1.25, devicePixelRatio || 1);
      const sw = Math.round(w * sd), sh = Math.round(h * sd);
      if (sp.width !== sw || sp.height !== sh) { sp.width = sw; sp.height = sh; }
    };
    const P = [0, 0, 0, 0], D = [0, 0, 0];
    function place(b) {
      const x = (k) => t * AU.SPEED / b.period[k] + b.phase[k] * 5.3 + k * 17.1;
      const d0 = auSlope(x(0)), swing = auWave(x(0)), lean = d0 / Math.sqrt(1 + d0 * d0);
      const th = b.anchor + AU.SWAY * swing, dist = ic * (AU.DIST + AU.DSW * auWave(x(1)));
      const sigma = ic * (AU.SIZE + AU.SSW * auWave(x(2))), axis = th + AU.LEAN * lean;
      P[0] = dist * Math.cos(th); P[1] = dist * Math.sin(th); P[2] = Math.cos(axis); P[3] = Math.sin(axis);
      D[0] = sigma * AU.STRETCH; D[1] = sigma * AU.WIDTH; D[2] = (1 - AU.FLICKER) + AU.FLICKER * auWave(x(3));
    }
    function draw() {
      if (!w || !ic) return;
      const k = 1 / AU.DOWN, bloom = 0.8 + 0.2 * shown, pulse = 0.8 + 0.2 * (auWave(t * AU.SPEED / AU.PPER + 101.3) + 1) / 2;
      g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, gl.width, gl.height);
      /* Quầng nền thẻ (CARD_GLOW của bản chốt): ánh sáng chung toả xa, thở cùng nhịp. */
      g.setTransform(k * bloom * ic * 4.4, 0, 0, k * bloom * ic * 4.4, cx * k, cy * k);
      g.globalAlpha = clamp(shown * pulse, 0, 1); g.fillStyle = glow;
      g.beginPath(); g.arc(0, 0, 1, 0, 2 * Math.PI); g.fill();
      for (const b of blobs) {
        place(b);
        g.setTransform(k * bloom, 0, 0, k * bloom, cx * k, cy * k);
        g.translate(P[0], P[1]); g.rotate(Math.atan2(P[3], P[2])); g.scale(D[0] * 2.2, D[1] * 2.2);
        g.globalAlpha = clamp(shown * D[2] * pulse * AU.GAIN, 0, 1); g.fillStyle = b.grad;
        g.beginPath(); g.arc(0, 0, 1, 0, 2 * Math.PI); g.fill();
      }
      g.globalAlpha = 1;
      /* Kim tuyến: chữ thập mảnh, rải 0,7–4,47 cạnh biểu tượng, trôi ra rồi sinh lại gần, mỗi hạt loé theo nhịp riêng. */
      s.setTransform(sd, 0, 0, sd, 0, 0); s.clearRect(0, 0, w, h);
      s.lineCap = 'round'; s.lineWidth = 0.9;
      for (const q of sparks) {
        const span = AU.REACH - 0.7, dd = 0.7 + ((q.d * span + q.v * t * 1.5) % span);
        const tw = Math.max(0, Math.sin(t * q.hz * 2 * Math.PI * 1.25 + q.ph)), a = shown * smooth(0.7, 1.2, dd) * (1 - smooth(3.6, AU.REACH, dd)) * tw * tw * tw;
        if (a < 0.03) continue;
        const x = cx + Math.cos(q.a) * dd * ic, y = cy + Math.sin(q.a) * dd * ic, r = q.sz * ic * (0.45 + 0.55 * tw);
        if (x < 0 || y < 0 || x > w || y > h) continue;
        s.strokeStyle = 'rgba(225,235,255,' + (0.85 * a).toFixed(3) + ')';
        s.beginPath(); s.moveTo(x - r, y); s.lineTo(x + r, y); s.moveTo(x, y - r); s.lineTo(x, y + r); s.stroke();
      }
    }
    const loop = ambient((now) => {
      if (last) t += Math.min(0.1, now - last);
      last = now;
      if (shown < 1) { if (t0 < 0) t0 = now; shown = ignite((now - t0) / 0.75); }
      draw();
    }, FINE ? 24 : 18);
    measure(); gl.classList.add('on');
    if ('IntersectionObserver' in window) {
      new IntersectionObserver((es) => { loop.run(es[es.length - 1].isIntersecting); if (!loop.on) last = 0; }).observe(space);
    } else loop.run(true);
    if ('ResizeObserver' in window) new ResizeObserver(() => { measure(); if (!loop.on) draw(); }).observe(space);
    /* Đổi tiếng / phông tải xong có thể dời biểu tượng mà thẻ không đổi cỡ. */
    const again = () => { measure(); if (!loop.on) draw(); };
    afterFonts(again); refreshers.push(again);
    draw();
  }
  hubAura($('.hub-space'));

  /* ---------- Đầu trang & cuộn ---------- */
  const top = $('.top');
  /* Vị trí cuộn đọc MỘT lần mỗi sự kiện ở đây (bộ nghe đăng ký đầu tiên); fx.js dùng lại view.y. Mỗi lần đọc scrollY
     sau khi vừa ghi kiểu đều ép trình duyệt tính lại kiểu + bố cục — nhiều bộ nghe đọc xen kẽ là ép nhiều lần mỗi khung. */
  const view = { y: scrollY, t: 0, p: 0 };
  const onScroll = () => { view.y = scrollY; view.t = performance.now(); top.classList.toggle('scrolled', view.y > 24); };

  /* Việc không gấp (#303): chờ màn mở đầu chạy xong (afterIntro), rồi làm từng phần trong lúc rảnh, không chen vào lúc
     người xem đang cuộn (idleEach). Lúc tải trang luồng chính chỉ lo đúng những gì đang ở trên màn hình. */
  let introDone = false;
  const introQ = [];
  function afterIntro(fn) { if (introDone) fn(); else introQ.push(fn); }
  /* Việc đã hoãn chạy từng phần lúc rảnh, không dồn một mạch đúng lúc màn mở đầu vừa xong (đo #303: ~300 ms ở CPU ×4). */
  function finishIntro() { if (introDone) return; introDone = true; idleEach(introQ.splice(0), (f) => f(), 0, true); }
  /* Không có requestIdleCallback (Safari): hẹn giờ, rồi chờ một khung vẽ xong và chạy ngay sau nó (setTimeout 0 trong rAF)
     — chỗ xa khung kế nhất; hạn = 8 ms tính từ đầu khung đó (đủ cho màn 120 Hz), để vẫn làm từng phần, không chen giữa khung.
     Chờ quá 4 s (tính từ lần hẹn đầu của cùng một hàng việc) thì báo didTimeout như requestIdleCallback, để việc bắt buộc
     vẫn có ngày chạy. */
  const idleSince = new WeakMap();
  const idleCb = window.requestIdleCallback
    ? (f) => requestIdleCallback(f, { timeout: 4000 })
    : (f) => {
      if (!idleSince.has(f)) idleSince.set(f, performance.now());
      setTimeout(() => requestAnimationFrame((t0) => setTimeout(() => {
        const end = t0 + 8, late = performance.now() - idleSince.get(f) > 4000;
        if (late) idleSince.delete(f);
        f({ timeRemaining: () => Math.max(0, end - performance.now()), didTimeout: late });
      }, 0)), 120);
    };
  const IDLE_MIN = 3;
  function idleEach(list, fn, max, must) {
    const q = list.slice();
    const step = (dl) => {
      /* Đang cuộn (hoặc vừa cuộn < 0,4 s) thì LUÔN hoãn, kể cả khi requestIdleCallback hết hạn chờ: việc ở đây chỉ là dựng
         sẵn — phần nào thật sự cần thì đã được dựng lúc tới gần. Máy tính cuộn qua Lenis trên luồng chính nên một việc
         chen vào lúc cuộn là cú cuộn khựng ngay (#303: bản trước cho chạy sau 6 s cuộn liên tục). */
      if (performance.now() - view.t < 400) { idleCb(step); return; }
      /* Việc dựng sẵn (không bắt buộc) cũng không chen vào lúc đang rê chuột: con trỏ, chữ phình đang chạy theo tay. */
      if (!must && performance.now() - view.p < 250) { idleCb(step); return; }
      /* Chỉ làm khi CÒN rảnh thật (≥ IDLE_MIN ms tới khung sau), cả với việc đầu tiên của lượt và cả khi requestIdleCallback
         gọi vì hết hạn chờ (lúc đó timeRemaining() = 0). Trang có hoạt ảnh liên tục (ánh nền, chữ thở, con trỏ) thì gần như
         không bao giờ "rảnh hẳn": bản trước cứ 4 s hết hạn là chen một việc vào giữa hai khung — ở 165 Hz (6 ms/khung) một
         lần dựng phông + bố cục là trễ khung (user #303 máy tính: "lần đầu tải lên khựng, di chuột khựng"; vết: 62 lần dựng
         sẵn phông tên chương ép bố cục trong mấy giây đầu, cả lúc đang rê chuột). Không bao giờ rảnh thì thôi không dựng sẵn.
         Việc nặng hơn phần rảnh còn lại (ghim ô chữ ~12 lượt bố cục) vẫn có thể lố một khung — nhưng chỉ lúc người xem không
         cuộn, không rê chuột (hai điều kiện trên), thay vì đúng dưới tay họ như khi làm lúc cần.
         Riêng hàng việc BẮT BUỘC (must: việc hoãn tới sau màn mở đầu, như tách chữ tiêu đề ở gần) vẫn làm một việc mỗi
         lần hết hạn chờ, để chắc chắn có ngày xong. */
      let n = 0;
      while (q.length && n < (max || Infinity) && (dl.timeRemaining() >= (n ? 8 : IDLE_MIN) || (must && !n && dl.didTimeout))) {
        /* Một việc hỏng không được kéo theo cả hàng đợi: báo lỗi ra ngoài rồi làm tiếp. */
        try { fn(q.shift()); } catch (err) { setTimeout(() => { throw err; }); }
        n++;
      }
      if (q.length) idleCb(step);
    };
    if (q.length) idleCb(step);
  }
  addEventListener('scroll', onScroll, { passive: true }); onScroll();
  addEventListener('pointermove', () => { view.p = performance.now(); }, { passive: true });

  /* Cuộn mặc định là cuộn GỐC của trình duyệt (#305) — chạy trên luồng compositor, mượt đúng tần số quét của màn (165 Hz…)
     kể cả lúc luồng chính đang bận vẽ hiệu ứng. Lenis dời trang TỪ LUỒNG CHÍNH mỗi khung: đo trên màn 165 Hz (bản 0e24c0a,
     cuộn cả trang 1400 px/s), khung nào cũng phải tính lại kiểu + xếp lớp + đẩy khung → luồng chính bận ~70–90% suốt lúc
     cuộn, khung nào quá 6 ms là cả trang khựng (và khựng khác nhau theo tốc độ cuộn — user #305). Thí nghiệm chỉ tắt
     Lenis (bản a2431c4): luồng chính 8,6 → 3,5 s, GPU 7,5 → 4,9 s. ?lenis=1 = cảm giác cũ để so.
     Lenis (cuộn mượt cho con lăn chuột) nằm ngay trong trang (assets/lenis.min.js, MIT) và chỉ tải khi có chuột: trên màn
     chạm nó không làm gì (Lenis không làm mượt cú vuốt). Trước #303 nó tải từ unpkg bằng thẻ defer ĐỨNG ĐẦU chuỗi script:
     cả trang (site.js, fx.js…) phải chờ một máy chủ bên ngoài trả lời rồi mới chạy — mạng điện thoại chậm là trang đứng
     trơ, quá 3,5 s thì hiện thô không hiệu ứng. */
  let lenis = null, wakeLenis = () => {};
  function startLenis() {
    if (!window.Lenis || lenis) return;
    lenis = new window.Lenis({ lerp: 0.12, wheelMultiplier: 0.95 });
    window.CryoLenis = lenis;
    /* Nhịp rAF của Lenis chỉ chạy khi đang cuộn: chạy mãi thì trang đứng yên vẫn đòi 60 khung/giây (đo: ~8% một nhân).
       Đánh thức thì xoá mốc thời gian cũ (lenis.time) để khung đầu không coi cả quãng nghỉ là một bước. */
    let lr = 0, still = 0;
    const tick = (t) => { lenis.raf(t); still = lenis.isScrolling ? 0 : still + 1; lr = still > 30 ? 0 : requestAnimationFrame(tick); };
    wakeLenis = () => { still = 0; if (!lr) { lenis.time = 0; lr = requestAnimationFrame(tick); } };
    ['wheel', 'touchstart', 'keydown', 'pointerdown', 'scroll'].forEach((ev) => addEventListener(ev, wakeLenis, { passive: true }));
    wakeLenis();
  }
  if (!reduced && /[?&]lenis=1(&|$)/.test(location.search) && matchMedia('(pointer: fine)').matches) {
    if (window.Lenis) startLenis();
    else { const ls = d.createElement('script'); ls.src = 'assets/lenis.min.js?v=e0e556f9'; ls.async = true; ls.onload = startLenis; d.head.appendChild(ls); }
  }
  $$('a[href^="#"]').forEach((a) => a.addEventListener('click', (e) => {
    const id = a.getAttribute('href');
    if (id === '#main' || id.length < 2) return;
    const t = $(id); if (!t) return;
    e.preventDefault();
    if (lenis) { lenis.scrollTo(t, { offset: -84 }); wakeLenis(); } else t.scrollIntoView({ behavior: reduced ? 'auto' : 'smooth' });
    history.replaceState(null, '', id);
  }));

  /* ---------- Thành phần dùng chung ---------- */
  function setSwitch(sw, on, silent) {
    sw.setAttribute('aria-checked', String(on));
    const row = sw.closest('.a-row'); const ic = row && $('.a-ic', row);
    if (ic) ic.classList.toggle('on', on);
    if (!silent) sw.dispatchEvent(new CustomEvent('sw', { detail: on }));
  }
  $$('.a-sw').forEach((sw) => sw.addEventListener('click', () => setSwitch(sw, sw.getAttribute('aria-checked') !== 'true')));

  function segInit(seg, attr, onPick) {
    const btns = $$('button', seg);
    seg.style.setProperty('--n', btns.length);
    const pick = (b, silent) => {
      btns.forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
      seg.style.setProperty('--i', btns.indexOf(b));
      if (!silent) onPick(b.dataset[attr]);
    };
    btns.forEach((b) => b.addEventListener('click', () => pick(b)));
    const cur = btns.find((b) => b.getAttribute('aria-pressed') === 'true') || btns[0];
    pick(cur, true);
  }

  /* ---------- Game chạy thật trên các màn game (Polar Run, assets/polar.js) ----------
     Một nhịp rAF chung cho mọi canvas game đang chạy — máy có chuột: đủ tần số màn tới ~220 Hz (#303: màn 165 Hz mà game
     khoá ~60 là vẽ mỗi 3 khung một lần, kém mượt hẳn so với cả trang; màn 240/360 Hz vẽ cách khung, ~120); màn chạm: tối đa
     ~60 khung/giây (Chrome Android vốn chạy JS ở 60 trên màn 120 Hz) — chỉ chạy khi có màn đang hiện (start/stop của
     từng mô phỏng) — hết màn chạy thì nhịp dừng hẳn. Không có polar.js hoặc bật giảm chuyển động: giữ ảnh tĩnh như cũ. */
  const PR = window.PolarRun;
  const games = new Set();
  let gRaf = 0, gLast = 0;
  function gameTick(now) {
    gRaf = games.size ? requestAnimationFrame(gameTick) : 0;
    if (d.hidden || (window.CryoPerf && window.CryoPerf.noGame)) { gLast = 0; return; }
    if (now - view.t < 90) { gLast = now; return; }
    if (gLast && now - gLast < (FINE ? 15 : 32)) return;
    const dt = gLast ? Math.min(0.1, (now - gLast) / 1000) : 0;
    gLast = now;
    games.forEach((g) => g.step(dt));
  }
  /* Đồng hồ của một màn game: chạy theo thời gian thật khi màn đang hiện, dừng thì giữ nguyên chỗ (mở lại chạy tiếp).
     Bắt đầu ở 12,5 s — đúng khung của ảnh chụp trang Play. Chạy = mô phỏng đang bật (run) VÀ canvas đang nằm trong khung
     nhìn: trên máy tính sân khấu dính giữ màn cuối cùng "đang bật" cả khi đã cuộn xuống cuối trang — đo #302: không chặn
     thì cuối trang vẫn vẽ game ~165 khung/giây. */
  const seenGame = 'IntersectionObserver' in window
    ? new IntersectionObserver((es) => es.forEach((e) => { const c = e.target.cryoClock; if (c) { c.vis = e.isIntersecting; c.sync(); } }))
    : null;
  function gameClock(paint, el) {
    const g = { t: 12.5, step(dt) { g.t += dt; paint(g.t); } };
    const c = { want: false, vis: !seenGame || !el, sync() {
      if (c.want && c.vis) { games.add(g); if (!gRaf) { gLast = 0; gRaf = requestAnimationFrame(gameTick); } } else games.delete(g);
    } };
    if (seenGame && el) { el.cryoClock = c; seenGame.observe(el); }
    return {
      get t() { return g.t; },
      run(on) { if (!PR || reduced) return; c.want = on; c.sync(); },
    };
  }
  /* Canvas game phủ lên ảnh tĩnh của màn; hiện ra từ khung vẽ đầu tiên. live() = có cần vẽ không (màn AFK phủ đen thì
     game vẫn chạy — đồng hồ vẫn tăng — nhưng không tốn công vẽ thứ không ai thấy). */
  function liveCanvas(scr, live) {
    const img = $('.game-img', scr);
    if (!PR || !img) return { run() {}, t: 0 };
    const cv = d.createElement('canvas'); cv.className = 'game-cv game-live'; cv.setAttribute('aria-hidden', 'true');
    img.after(cv);
    const ctx = cv.getContext('2d');
    /* Cỡ canvas nhớ sẵn, chỉ đọc lại khi đổi cỡ: đọc clientWidth mỗi khung (ngay sau khi lò xo vừa ghi kiểu) là ép trình
       duyệt tính lại kiểu + bố cục giữa khung (#305). */
    let cw = -1, ch = -1;
    if ('ResizeObserver' in window) new ResizeObserver(() => { cw = -1; }).observe(cv);
    else addEventListener('resize', () => { cw = -1; }, { passive: true });
    return gameClock((t) => {
      if (live && !live()) return;
      if (cw < 0) { cw = cv.clientWidth; ch = cv.clientHeight; }
      const dpr = Math.min(1.5, devicePixelRatio || 1), w = Math.round(cw * dpr), h = Math.round(ch * dpr);
      if (!w || !h) return;
      if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; }
      if (PR.draw(ctx, w, h, t)) cv.classList.add('on');
    }, cv);
  }
  /* Màn hình AFK của app (GameAfkBlackScreenOverlay): đen, độ sáng về 0, dòng nhắc giữa màn; chạm hai lần để mở lại,
     chạm một lần để ẩn/hiện dòng nhắc. Chữ đúng afk_hud_title / afk_hud_content của app. */
  const AFK = {
    vi: ['MÀN HÌNH AFK · GAME VẪN CHẠY', '• Chạm hai lần vào bất kỳ đâu để mở lại màn hình', '• ĐỪNG bấm nút nguồn: máy sẽ ngủ và game bị dừng', '• Chạm một lần để ẩn hoặc hiện dòng này'],
    en: ['AFK SCREEN · GAME STILL RUNNING', '• Double-tap anywhere to bring the screen back', '• Do NOT press the power button: the phone sleeps and the game stops', '• Tap once to show or hide this note'],
  };
  function afkLayer(scr, onWake) {
    let el = $('.afk', scr);
    if (!el) { el = d.createElement('div'); el.className = 'afk'; el.setAttribute('aria-hidden', 'true'); scr.appendChild(el); }
    const fill = () => { const t = AFK[lang()]; el.innerHTML = '<div class="afk-hud"><b>' + t[0] + '</b><span>' + t.slice(1).join('<br>') + '</span></div>'; };
    fill(); refreshers.push(fill);
    let last = 0, one = 0;
    const wake = () => { clearTimeout(one); scr.classList.remove('afk-on'); el.classList.remove('bare'); if (onWake) onWake(); };
    el.addEventListener('pointerup', () => {
      const t = performance.now();
      if (t - last < 320) { last = 0; wake(); return; }
      last = t; clearTimeout(one);
      one = setTimeout(() => el.classList.toggle('bare'), 330);
    });
    return { show() { scr.classList.add('afk-on'); }, hide: wake };
  }

  /* ---------- Mô phỏng 1: độ phân giải kết xuất ---------- */
  /* Ảnh tĩnh của màn game: vẽ khi chưa (hoặc không) có game chạy thật. Trước #303 tạo ngay lúc tải và drawImage bắt luồng
     chính giải mã ảnh 1600×720 giữa lúc trang đang dựng; nay chỉ tạo khi mô phỏng được dựng (tới gần) và giải mã trước
     bằng decode() — cùng địa chỉ với <img class="game-img"> nên không tải thêm. */
  let polar = null;
  const stillImage = (onReady) => {
    if (!polar) { polar = new Image(); polar.decoding = 'async'; polar.src = 'assets/polar.webp?v=8a157078'; }
    const go = () => (polar.decode ? polar.decode() : Promise.resolve()).catch(() => {}).then(onReady);
    if (polar.complete && polar.naturalWidth) go(); else polar.addEventListener('load', go, { once: true });
  };

  function resDemo(sc) {
    const scr = $('.scr', sc), cv = $('.game-cv', sc), ctx = cv.getContext('2d');
    const lc = $('.loupe canvas', sc), lctx = lc.getContext('2d'), pillT = $('.g-pill-t', sc), pill = $('.g-pill', sc);
    const input = $('input[type="range"]', sc), slider = $('.a-slider', sc), card = $('.res-card', sc);
    const numEl = $('.res-num', sc), dimEl = $('.res-dim', sc), presets = $('.res-presets', sc), bubble = $('.sl-val b', sc);
    const pBtns = $$('button', presets), sw = $('[data-sw="res-on"]', sc);
    const off = d.createElement('canvas'), octx = off.getContext('2d');
    let val = 70, on = true, mode = 'buffer', shown = false, touched = false, pix = null;

    /* Thanh trượt M3 Expressive: rãnh sau tay cầm tính từ --p trong CSS, chấm dừng ẩn khi tay cầm chạm cuối.
       Rãnh đã chọn vẽ bằng SVG: đứng yên là dải dày phẳng như M3; ĐANG GIỮ/KÉO thì dải mảnh lại và uốn thành sóng sin đều
       trôi liên tục (kiểu thanh trượt sóng của Google), thả tay thì êm về phẳng. User #302 bỏ bản "con giun" lò xo: "chỉ
       uốn lượn gấp cong như của google khi kéo và giữ". Vòng rAF chỉ chạy lúc đang giữ hoặc sóng chưa tắt hẳn. */
    const NS = 'http://www.w3.org/2000/svg';
    const wsvg = d.createElementNS(NS, 'svg'), wpath = d.createElementNS(NS, 'path'), wcap = d.createElementNS(NS, 'circle');
    wsvg.setAttribute('class', 'sl-wave'); wsvg.setAttribute('aria-hidden', 'true'); wsvg.append(wpath, wcap);
    slider.insertBefore(wsvg, slider.firstChild);
    slider.classList.add('wv');
    let slW = 0, slH = 0, em = 16, phase = 0, waveRaf = 0, waveT = 0, held = false;
    const measureSl = () => {
      slW = slider.clientWidth; slH = slider.clientHeight; em = parseFloat(getComputedStyle(slider).fontSize) || 16;
      wsvg.setAttribute('viewBox', '0 0 ' + slW + ' ' + slH);
    };
    /* Đầu phải của rãnh đã chọn (px), đúng công thức của .sl-act trong CSS. */
    const trackEnd = (p) => { const hw = (slider.classList.contains('drag') ? 0.125 : 0.25) * em; return Math.max(0, p * (slW - hw) - 0.375 * em); };
    function drawTrack() {
      if (!slW) measureSl();
      const L = trackEnd(clamp(thumb.x, 0, 1)), cy = slH / 2, a = clamp(amp.x, 0, 1);
      if (L < 0.5) { wpath.setAttribute('d', ''); wcap.setAttribute('r', '0'); return; }
      /* Sóng: bước sóng 2,4em, biên độ 0,3em, nét từ 1em (phẳng) xuống 0,42em; hai đầu thu biên độ về 0 trong nửa bước sóng
         để đầu dải tròn trịa và chỗ chạm tay cầm nằm đúng giữa. */
      const lam = 2.4 * em, A = 0.3 * em * a, th = lerp(em, 0.42 * em, a);
      const x0 = Math.min(th / 2, L / 2);
      const y = a < 0.001 ? () => 0
        : (x) => A * Math.max(0, Math.min(1, (x - x0) / (0.5 * lam), (L - x) / (0.5 * lam))) * Math.sin((x / lam) * Math.PI * 2 - phase);
      let p = 'M' + x0.toFixed(1) + ' ' + (cy + y(x0)).toFixed(2);
      if (a < 0.001) p += 'L' + L.toFixed(1) + ' ' + cy.toFixed(2);
      else for (let x = x0 + 2; ; x += 2) { const xx = Math.min(x, L); p += 'L' + xx.toFixed(1) + ' ' + (cy + y(xx)).toFixed(2); if (xx >= L) break; }
      wpath.setAttribute('d', p); wpath.setAttribute('stroke-width', th.toFixed(2));
      wcap.setAttribute('cx', x0.toFixed(1)); wcap.setAttribute('cy', (cy + y(x0)).toFixed(2)); wcap.setAttribute('r', (Math.min(th, L) / 2).toFixed(2));
    }
    /* Sóng trôi sang phải một bước sóng mỗi 0,9 s khi đang giữ; lúc tắt dần vẫn trôi cho tới khi phẳng hẳn. */
    const waveLoop = (now) => {
      const dt = waveT ? Math.min(0.05, (now - waveT) / 1000) : 0; waveT = now;
      phase += dt * Math.PI * 2 / 0.9;
      drawTrack();
      waveRaf = held || amp.x > 0.002 ? requestAnimationFrame(waveLoop) : 0;
      if (!waveRaf) { waveT = 0; drawTrack(); }
    };
    const sl = owner(() => {
      /* Lò xo nảy qua hai đầu thì tay cầm cũng không được vọt ra ngoài rãnh. */
      const p = clamp(thumb.x, 0, 1);
      slider.style.setProperty('--p', p.toFixed(4));
      slider.classList.toggle('at-end', p > 0.985);
      if (!waveRaf) drawTrack();
      if (pix) pix.redraw();
    });
    const thumb = new Spring(0.571, 0.0005, sl);
    /* Ô pixel to/nhỏ theo VỊ TRÍ thanh trượt (draft của app), không đợi thả tay. */
    pix = pixelField(card.querySelector('.res-box'), () => 0.3 + 0.7 * clamp(thumb.x, 0, 1));
    const amp = new Spring(0, 0.002, owner(() => { if (!waveRaf) drawTrack(); }));
    const hold = (on) => {
      held = on && !reduced;
      amp.to(held ? 1 : 0, SPEC.m3SlowEffects);
      if (held && !waveRaf) { waveT = 0; waveRaf = requestAnimationFrame(waveLoop); }
    };
    const snap = () => { measureSl(); drawTrack(); };
    if ('ResizeObserver' in window) new ResizeObserver(() => { if (slider.clientWidth && slider.clientWidth !== slW) snap(); }).observe(slider);
    /* Đồng hồ game đang chạy thì nó vẽ mỗi khung rồi — lò xo tỉ lệ không vẽ thêm lần nữa. */
    let clockOn = false;
    const eff = new Spring(0.7, 0.0008, owner(() => { if (!clockOn) draw(); }));

    /* Kính lúp kiểu chú thích (#311). User: ô kính đặt cứng giữa trời "hay zoom vào hư vô nhiều quá có thấy gì đâu". Nay
       vòng nhỏ đánh dấu CHỖ SOI — mặc định bám theo người chạy (thứ nhiều nét viền nhất màn) — còn kính lớn đứng ở khoảng
       trống bên cạnh, nối bằng hai tiếp tuyến, nên chỗ đang soi vẫn thấy ở màn thật (kính đặt ngay trên nó thì che mất).
       Đổi chỗ soi: chuột bấm/kéo ở đâu trên màn game cũng được; màn chạm thì kéo vòng hoặc kéo kính (phần còn lại của màn
       vẫn cuộn trang như cũ), chạm một cái là vòng trượt tới đó. Thả gần người chạy thì vòng bám theo lại.
       tX/tY: lúc bám = độ lệch so với người chạy (tắt dần về 0 khi vừa bám → vòng trượt êm vào), lúc đứng yên = toạ độ.
       Mọi toạ độ là tỉ lệ của màn game (0..1). */
    const ZOOM = 2.6, loupe = lc.parentNode, STILL = { x: 0.27, y: 0.73, y0: 0.73 };
    const hit = d.createElement('div'); hit.className = 'lp-hit'; hit.setAttribute('aria-hidden', 'true');
    loupe.before(hit); scr.classList.add('lp-zone');
    const lpo = owner(() => { if (!clockOn) draw(); });
    const tX = new Spring(0, 0.0005, lpo), tY = new Spring(0, 0.0005, lpo), lX = new Spring(0, 0.0005, lpo), lY = new Spring(0, 0.0005, lpo);
    let follow = true, manual = false, placed = false, sideX = 1, sideY = -1, grab = null, ptype = 'mouse', run = STILL;
    let lpKey = '', hitKey = '', hitSz = 0, drawing = false;
    const tgt = () => (follow ? { x: run.x + tX.x, y: run.y + tY.x } : { x: tX.x, y: tY.x });
    /* Kính đứng bên phía còn nhiều chỗ của vòng, ưu tiên lệch LÊN (trời trống; nửa dưới màn có thể bị thẻ điều khiển đè —
       điện thoại: thẻ phủ ~16% đáy màn, máy tính: góc dưới phải), chỉ xuống khi vòng ở sát mép trên. Ngưỡng có khoảng trễ để
       kéo vòng qua lại không làm kính nhảy qua nhảy lại. Cách ngang ≥ R + r nên kính không bao giờ đè lên vòng. */
    function place(b, g) {
      const R = g.lpw / 2, rx = R / g.sw, ry = R / g.sh;
      if (b.x < 0.45) sideX = 1; else if (b.x > 0.55) sideX = -1;
      if (b.y > 0.48) sideY = -1; else if (b.y < 0.38) sideY = 1;
      const x = clamp(b.x + sideX * R * (1.35 + 1 / ZOOM) / g.sw, rx + 0.02, 1 - rx - 0.02);
      let maxY = 1 - ry - 0.03;
      if (g.cardT < 1 && x + rx > g.cardL) maxY = Math.max(ry + 0.03, Math.min(maxY, g.cardT - ry - 0.03));
      const y = clamp(b.y + sideY * 0.3, ry + 0.03, maxY);
      if (!placed) { placed = true; lX.set(x); lY.set(y); } else { lX.to(x, SPEC.m3Spatial); lY.to(y, SPEC.m3Spatial); }
    }
    const frac = (e) => { const r = scr.getBoundingClientRect(); return { x: (e.clientX - r.left) / (r.width || 1), y: (e.clientY - r.top) / (r.height || 1) }; };
    const inside = (p) => ({ x: clamp(p.x, 0.02, 0.98), y: clamp(p.y, 0.03, 0.97) });
    const unfollow = () => { if (!follow) return; const t = tgt(); follow = false; tX.set(t.x); tY.set(t.y); };
    const aim = (p, spec) => { unfollow(); p = inside(p); if (spec) { tX.to(p.x, spec); tY.to(p.y, spec); } else { tX.set(p.x); tY.set(p.y); } };
    /* Thả trong ~1,2 ô quanh người chạy (ô = 1/7,6 bề cao màn, như polar.js) → bám lại. */
    function latch() {
      if (follow) return;
      const g = geo(), dx = (tX.t - run.x) * g.sw / g.sh, dy = tY.t - run.y;
      if (Math.hypot(dx, dy) > 1.2 / 7.6) return;
      follow = true;
      tX.set(tX.x - run.x); tY.set(tY.x - run.y); tX.to(0, SPEC.m3Spatial); tY.to(0, SPEC.m3Spatial);
    }
    const down = (e, kind) => {
      if (e.button > 0 || grab) return;
      /* Không chặn mặc định thì Chrome coi là kéo-thả gốc và huỷ con trỏ ngay nhịp di chuyển đầu. */
      e.preventDefault();
      grab = { id: e.pointerId, kind, el: e.currentTarget, x0: e.clientX, y0: e.clientY, moved: false };
      if (kind === 'lens') { const t = tgt(), p = frac(e); grab.dx = lX.x - t.x; grab.dy = lY.x - t.y; grab.ox = p.x - lX.x; grab.oy = p.y - lY.x; }
      else { manual = false; aim(frac(e), SPEC.m3FastSpatial); }
      try { e.currentTarget.setPointerCapture(e.pointerId); } catch (_) {}
      scr.classList.add('lp-drag');
    };
    scr.addEventListener('pointerdown', (e) => { ptype = e.pointerType; }, true);
    loupe.addEventListener('pointerdown', (e) => { e.stopPropagation(); down(e, 'lens'); });
    hit.addEventListener('pointerdown', (e) => { e.stopPropagation(); down(e, 'ring'); });
    scr.addEventListener('pointerdown', (e) => { if (e.pointerType !== 'touch') down(e, 'ring'); });
    loupe.addEventListener('dragstart', (e) => e.preventDefault());
    scr.addEventListener('pointermove', (e) => {
      if (!grab || e.pointerId !== grab.id) return;
      if (!grab.moved && grab.kind === 'lens' && Math.hypot(e.clientX - grab.x0, e.clientY - grab.y0) < 6) return;
      grab.moved = true;
      const p = frac(e);
      if (grab.kind !== 'lens') { aim(p, SPEC.m3FastSpatial); return; }
      /* Kéo kính: kính dính theo tay, vòng đi cùng như một khối; thả ra kính ở nguyên chỗ đó (tới khi kéo vòng lần sau). */
      const g = geo(), rx = g.lpw / 2 / g.sw, ry = g.lpw / 2 / g.sh;
      const x = clamp(p.x - grab.ox, rx + 0.01, 1 - rx - 0.01), y = clamp(p.y - grab.oy, ry + 0.01, 1 - ry - 0.01);
      manual = true; lX.set(x); lY.set(y);
      aim({ x: x - grab.dx, y: y - grab.dy });
    });
    const up = (e) => {
      if (!grab || e.pointerId !== grab.id) return;
      const g0 = grab; grab = null; scr.classList.remove('lp-drag');
      try { if (g0.el.hasPointerCapture(g0.id)) g0.el.releasePointerCapture(g0.id); } catch (_) {}
      if (g0.kind !== 'lens' || g0.moved) latch();
    };
    scr.addEventListener('pointerup', up); scr.addEventListener('pointercancel', up);
    /* Màn chạm: chạm một cái (không phải vuốt cuộn trang — vuốt thì trình duyệt không bắn click) → vòng trượt tới đó. */
    scr.addEventListener('click', (e) => {
      if (ptype !== 'touch' || e.target.closest('.loupe, .lp-hit')) return;
      manual = false; aim(frac(e), SPEC.m3Spatial); latch();
    });
    /* Vẽ vòng soi + hai tiếp tuyến lên canvas game (W × H điểm ảnh), đặt kính và chỗ nắm cho ngón tay. */
    function lens(T, g, W, H) {
      if (!manual && !(grab && grab.kind === 'lens')) place(follow ? { x: run.x, y: run.y0 } : { x: tX.t, y: tY.t }, g);
      const k = W / (g.cw || 1), R = g.lpw / 2;
      const key = (lX.x * g.sw - R).toFixed(1) + 'px ' + (lY.x * g.sh - R).toFixed(1) + 'px';
      if (key !== lpKey) { lpKey = key; loupe.style.translate = key; }
      if (!scr.classList.contains('lp-on')) scr.classList.add('lp-on');
      const hs = Math.round(Math.max(44, 2 * R / ZOOM + 16));
      if (hs !== hitSz) { hitSz = hs; hit.style.width = hit.style.height = hs + 'px'; }
      const hk = (T.x * g.sw - hs / 2).toFixed(1) + 'px ' + (T.y * g.sh - hs / 2).toFixed(1) + 'px';
      if (hk !== hitKey) { hitKey = hk; hit.style.translate = hk; }
      /* Tiếp tuyến ngoài của hai đường tròn (vòng r1, mép ngoài viền trắng của kính r2): điểm chạm ở góc θ ± acos((r1−r2)/d)
         trên cả hai. Vòng lọt hẳn vào trong kính (kính kéo tay đè lên) thì không có tiếp tuyến — chỉ vẽ vòng. */
      const r1 = (R / ZOOM) * k, r2 = (R + 0.25 * g.em) * k, x1 = T.x * W, y1 = T.y * H, x2 = lX.x * W, y2 = lY.x * H;
      const dx = x2 - x1, dy = y2 - y1, dd = Math.hypot(dx, dy);
      ctx.save();
      ctx.beginPath();
      if (dd > r2 - r1 + 0.5) {
        const th = Math.atan2(dy, dx), al = Math.acos(clamp((r1 - r2) / dd, -1, 1));
        for (const s of [1, -1]) {
          const ph = th + s * al, c = Math.cos(ph), n = Math.sin(ph);
          ctx.moveTo(x1 + r1 * c, y1 + r1 * n); ctx.lineTo(x2 + r2 * c, y2 + r2 * n);
        }
      }
      ctx.moveTo(x1 + r1, y1); ctx.arc(x1, y1, r1, 0, Math.PI * 2);
      /* Nét trắng có viền tối mờ: đọc được cả trên trời xanh lẫn trên tuyết trắng. */
      ctx.lineJoin = ctx.lineCap = 'round';
      ctx.strokeStyle = 'rgba(16,24,52,.3)'; ctx.lineWidth = 3.4 * k; ctx.stroke();
      ctx.strokeStyle = 'rgba(255,255,255,.96)'; ctx.lineWidth = 1.6 * k; ctx.stroke();
      ctx.restore();
    }
    const dims = (v) => Math.round(1260 * v / 100) + ' × ' + Math.round(2800 * v / 100);
    const pillText = () => (mode === 'buffer'
      ? (lang() === 'vi' ? 'Bộ đệm game: ' : 'Game buffer: ') + val + '%'
      : (lang() === 'vi' ? 'Toàn màn hình (ADB): ' : 'Fullscreen (ADB): ') + val + '%');

    /* Kích thước/vị trí đọc từ bố cục MỘT lần rồi nhớ; đổi cỡ (ResizeObserver), đổi mức, đổi cách hạ thì đọc lại. Game vẽ
       mỗi khung: đọc clientWidth/offsetLeft ngay sau khi lò xo vừa ghi kiểu là ép tính lại kiểu + bố cục giữa khung (#305). */
    const G = { ok: false };
    const geo = () => {
      if (G.ok) return G;
      /* Chỗ thẻ điều khiển đè lên màn game (tỉ lệ màn): đọc theo bố cục (offset*), không theo khung đang bay vào. */
      const ps = offsetIn(scr, null), pc = offsetIn(card, null), sw1 = scr.clientWidth || 1, sh1 = scr.clientHeight || 1;
      Object.assign(G, { ok: true, cw: cv.clientWidth, ch: cv.clientHeight, lw: lc.clientWidth, lpw: loupe.offsetWidth,
        em: parseFloat(getComputedStyle(scr).fontSize) || 10, cardL: (pc.x - ps.x) / sw1, cardT: (pc.y - ps.y) / sh1,
        sw: scr.clientWidth || 1, sh: scr.clientHeight || 1, px: pill.offsetLeft, py: pill.offsetTop, pw: pill.offsetWidth, ph: pill.offsetHeight });
      return G;
    };
    if ('ResizeObserver' in window) {
      const ro = new ResizeObserver(() => { G.ok = false; });
      [cv, lc, scr, pill, card].forEach((el) => ro.observe(el));
    }
    /* Thẻ có thể đổi CHỖ so với màn game (qua mốc bố cục) mà không đổi cỡ → ResizeObserver im; phông tải xong dời chữ pill. */
    addEventListener('resize', () => { G.ok = false; }, { passive: true });
    afterFonts(() => { G.ok = false; });
    function sizeCanvas() {
      const dpr = Math.min(1.5, devicePixelRatio || 1), g = geo();
      const w = Math.max(1, Math.round(g.cw * dpr)), h = Math.max(1, Math.round(g.ch * dpr));
      if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; }
      const lw = Math.max(1, Math.round(g.lw * dpr));
      if (lc.width !== lw) { lc.width = lc.height = lw; }
    }
    function drawPill(c, lw, cssW) {
      /* Ở Toàn màn hình, cả cửa sổ nổi cũng bị vẽ ở độ phân giải thấp, nên vẽ nó vào cùng khung thấp. */
      const k = lw / cssW, fs = (cssW / 52) * 1.05 * k, padX = fs, txt = pill.dataset.t || '', g = geo();
      c.font = '560 ' + fs + 'px "Google Sans Flex", Roboto, sans-serif';
      /* Đặt đúng chỗ cửa sổ thật đang nằm (vẫn đo được dù đang ẩn). */
      const x = g.px * k, y = g.py * k, w = g.pw * k, h = g.ph * k;
      c.fillStyle = 'rgba(18,19,24,.86)';
      c.beginPath(); c.roundRect ? c.roundRect(x, y, w, h, h / 2) : c.rect(x, y, w, h); c.fill();
      c.fillStyle = '#3fd08f'; c.beginPath(); c.arc(x + padX + fs * 0.3, y + h / 2, fs * 0.3, 0, Math.PI * 2); c.fill();
      c.fillStyle = '#e3e1e9'; c.textBaseline = 'middle'; c.fillText(txt, x + padX + fs * 1.15, y + h / 2 + fs * 0.04);
    }
    /* Game chạy thật: mỗi khung vẽ Polar Run thẳng vào khung THẤP (lw × lh) rồi phóng lên — đúng cách bộ đệm game được
       hạ: game dựng hình ở ít điểm ảnh hơn, hệ thống phóng lên đầy màn. Chưa có polar.js thì dùng ảnh tĩnh như cũ. */
    const clock = gameClock(() => draw(), cv);
    if (PR) PR.onReady(() => draw());
    /* Đặt kính lần đầu (lX.set) hay lò xo ở chế độ giảm chuyển động (to() = nhảy thẳng tới đích) gọi chủ của lò xo ngay
       trong lúc đang vẽ → không vẽ lồng một khung nữa (vòng soi sẽ bị tô hai lần). `drawing` khai ở khối kính lúp: PR.onReady
       gọi draw() ngay dòng trên khi atlas đã tải. */
    function draw() {
      if (drawing) return;
      drawing = true;
      try { frame(); } finally { drawing = false; }
    }
    function frame() {
      const live = PR && PR.ready() && !reduced;
      if ((!live && (!polar || !polar.complete || !polar.naturalWidth)) || !geo().cw) return;
      sizeCanvas();
      const W = cv.width, H = cv.height, s = clamp(eff.x, 0.2, 1);
      const lw = Math.max(16, Math.round(W * s)), lh = Math.max(8, Math.round(H * s));
      if (off.width !== lw || off.height !== lh) { off.width = lw; off.height = lh; }
      octx.imageSmoothingEnabled = true; octx.imageSmoothingQuality = 'high';
      if (live) PR.draw(octx, lw, lh, clock.t); else octx.drawImage(polar, 0, 0, lw, lh);
      const g = geo();
      if (mode === 'full' && on) drawPill(octx, lw, g.cw);
      ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'low';
      ctx.drawImage(off, 0, 0, W, H);
      /* Kính lúp: phóng 2,6 lần vùng trong vòng soi, không làm mịn, để thấy từng điểm ảnh thật. Kính tròn (aspect-ratio 1)
         nên cao = rộng. Người chạy tính trên khung thấp (lw × lh) — đúng khung game được vẽ vào. */
      run = live && PR.runner ? PR.runner(lw, lh, clock.t) : STILL;
      const T = tgt();
      lens(T, g, W, H);
      const L = lc.width, half = g.lpw / 2 / g.sw / ZOOM;
      const sx = (T.x - half) * lw, sy = (T.y - half * (W / H)) * lh, sw = half * 2 * lw, sh = half * 2 * (W / H) * lh;
      lctx.imageSmoothingEnabled = false;
      lctx.clearRect(0, 0, L, L);
      lctx.drawImage(off, sx, sy, sw, sh, 0, 0, L, L);
    }
    function setVal(v, fromInput) {
      val = clamp(Math.round(v / 5) * 5, 30, 100);
      if (!fromInput) input.value = val;
      numEl.textContent = val;
      if (bubble) bubble.textContent = val;
      dimEl.textContent = dims(val);
      pill.dataset.t = pillText(); pillT.textContent = pill.dataset.t;
      pill.style.display = on ? '' : 'none'; G.ok = false;
      thumb.to((val - 30) / 70, SPEC.fraction);
      eff.to(on ? val / 100 : 1, SPEC.smooth);
      const i = pBtns.findIndex((b) => +b.dataset.v === val);
      pBtns.forEach((b, j) => b.classList.toggle('sel', j === i));
      presets.classList.toggle('none', i < 0);
      if (i >= 0) presets.style.setProperty('--i', i);
    }
    input.addEventListener('input', () => { touched = true; setVal(+input.value, true); });
    input.addEventListener('pointerdown', () => { slider.classList.add('drag'); hold(true); });
    const lift = () => { if (!held && !slider.classList.contains('drag')) return; slider.classList.remove('drag'); hold(false); };
    addEventListener('pointerup', lift); addEventListener('pointercancel', lift);
    pBtns.forEach((b) => b.addEventListener('click', () => { touched = true; setVal(+b.dataset.v); }));
    sw.addEventListener('sw', (e) => { on = e.detail; card.classList.toggle('off', !on); setVal(val); });
    segInit($('.seg-demo', sc), 'mode', (m) => { mode = m; scr.classList.toggle('full', m === 'full'); setVal(val); draw(); });
    if ('ResizeObserver' in window) new ResizeObserver(draw).observe(cv);
    /* Ảnh tĩnh vẽ trước trong lúc atlas game chưa sẵn (hoặc tải hỏng); có game thì game thay ngay khung sau. */
    stillImage(draw);
    /* Vẽ lại tường minh: chữ của cửa sổ nổi được vẽ CẢ vào canvas (Toàn màn hình) — lò xo đứng yên thì setVal không tự
       gọi draw() nữa (Spring.to bỏ qua đích không đổi). */
    refreshers.push(() => { setVal(val); draw(); });
    setVal(70);
    return {
      start() {
        clock.run(true); clockOn = !!PR && !reduced;
        draw();
        if (shown || reduced) return;
        shown = true;
        /* Lần đầu: từ 100% hạ xuống 70% để thấy điểm ảnh thưa đi. */
        eff.set(1); thumb.set(1); snap(); numEl.textContent = '100'; dimEl.textContent = dims(100);
        pBtns.forEach((b, j) => b.classList.toggle('sel', j === 4)); presets.style.setProperty('--i', 4);
        setTimeout(() => { if (!touched) setVal(70); }, 700);
      },
      stop() { clock.run(false); clockOn = false; },
    };
  }

  /* ---------- Mô phỏng 2: đóng băng & Focus Mode ---------- */
  function fzDemo(sc) {
    const grid = $('.home-grid', sc);
    const apps = $$('.app', sc).filter((a) => !a.classList.contains('pin') && !a.dataset.app);
    const game = $('.app.game', sc), btn = $('.fz-go', sc), note = $('.fz-note', sc), lvs = $$('.fz-lv', sc);
    let lv = 2, frozen = false, auto = true, gone = false, timers = [];
    $$('.app', sc).forEach((a) => {
      if (a.dataset.app) return;
      const b = d.createElement('span'); b.className = 'badge';
      b.innerHTML = '<span class="ms">' + (a.classList.contains('pin') ? 'keep' : 'ac_unit') + '</span>';
      a.appendChild(b);
    });
    const texts = {
      vi: { frozen: (n, l) => 'Đã đóng băng ' + n + ' app ở mức L' + l + '. 3 app có ghim được chừa ra.', thawed: (n) => 'Đã rã đông ' + n + ' app.', bf: 'Đang đóng băng app nền…', bt: 'Đang rã đông…' },
      en: { frozen: (n, l) => n + ' apps frozen at L' + l + '. The 3 pinned apps are skipped.', thawed: (n) => n + ' apps unfrozen.', bf: 'Freezing background apps…', bt: 'Unfreezing…' },
    };
    const load = loader($('.m3-load', sc));
    let noteState = null;
    const renderNote = () => {
      const t = texts[lang()];
      note.textContent = !noteState ? '' : noteState === 'f' ? t.frozen(apps.length, lv) : noteState === 't' ? t.thawed(apps.length) : t[noteState];
    };
    refreshers.push(renderNote);

    function rects(list) { return new Map(list.map((a) => [a, a.getBoundingClientRect()])); }
    function scaleOf() { const r = grid.getBoundingClientRect(); return r.width / (grid.offsetWidth || r.width) || 1; }
    function flip(before) {
      const s = scaleOf();
      before.forEach((r0, a) => {
        if (a.hidden) return;
        const r1 = a.getBoundingClientRect(), m = mo(a);
        const dx = (r0.left - r1.left) / s + m.x.x, dy = (r0.top - r1.top) / s + m.y.x;
        if (Math.abs(dx) < 0.5 && Math.abs(dy) < 0.5) return;
        put(a, { x: dx, y: dy }); go(a, { x: 0, y: 0 }, SPEC.spatial);
      });
    }
    function setGone(g) {
      /* Không dựa vào cờ: timer ẩn có thể đã bị apply() huỷ giữa chừng, nên xét trạng thái thật của biểu tượng. */
      const settled = g ? apps.every((a) => a.hidden) : apps.every((a) => !a.hidden && mo(a).o.t === 1);
      gone = g;
      if (settled) return;
      const all = $$('.app', grid);
      if (g) {
        apps.forEach((a, i) => timers.push(setTimeout(() => go(a, { s: 0.2, o: 0 }, SPEC.exit, SPEC.effects), i * 30)));
        timers.push(setTimeout(() => {
          const before = rects(all.filter((a) => !apps.includes(a)));
          apps.forEach((a) => { a.hidden = true; });
          flip(before);
        }, apps.length * 30 + 220));
      } else {
        const keep = all.filter((a) => !apps.includes(a));
        const before = rects(keep);
        apps.forEach((a) => { a.hidden = false; put(a, { s: 0.3, o: 0, x: 0, y: 0 }); });
        flip(before);
        apps.forEach((a, i) => timers.push(setTimeout(() => go(a, { s: 1, o: 1 }, SPEC.spatial), 80 + i * 35)));
      }
    }
    function apply(busy) {
      timers.forEach(clearTimeout); timers = [];
      btn.setAttribute('aria-pressed', String(frozen));
      game.classList.toggle('live', frozen);
      const icon = lv === 3 ? 'lock' : 'ac_unit';
      apps.forEach((a, i) => {
        const delay = frozen ? i * 45 : (apps.length - i) * 25;
        timers.push(setTimeout(() => {
          a.classList.remove('f1', 'f2', 'f3');
          if (frozen && lv < 4) a.classList.add('f' + lv);
          const ms = $('.badge .ms', a); if (ms) ms.textContent = icon;
        }, delay));
      });
      setGone(frozen && lv === 4);
      const fin = frozen ? 'f' : (noteState ? 't' : null);
      if (busy && fin) {
        /* Trong lúc các biểu tượng lần lượt đổi trạng thái: chỉ báo đang tải M3, xong mới báo kết quả. */
        noteState = frozen ? 'bf' : 'bt'; renderNote(); load.show();
        timers.push(setTimeout(() => { load.hide(); noteState = fin; renderNote(); }, reduced ? 0 : apps.length * 45 + 420));
      } else { load.hide(); noteState = fin; renderNote(); }
    }
    lvs.forEach((b) => b.addEventListener('click', () => {
      lv = +b.dataset.lv;
      lvs.forEach((x) => x.setAttribute('aria-checked', String(x === b)));
      if (frozen) apply(false); else renderNote();
    }));
    btn.addEventListener('click', () => { auto = false; frozen = !frozen; apply(true); });
    let autoT = 0;
    return {
      start() { if (auto && !frozen) autoT = setTimeout(() => { if (auto && !frozen) { frozen = true; apply(true); } }, reduced ? 0 : 1100); },
      stop() { clearTimeout(autoT); },
    };
  }

  /* ---------- Mô phỏng 3: cửa sổ theo dõi ---------- */
  /* Cửa sổ nổi dựng lại theo ui/widget/FloatingWidgetOverlay.kt của app (#302, user: "đầy đủ chi tiết như app thật"):
     thu gọn = các chỉ số ghim (số đậm 16sp + đơn vị 10sp màu chủ đề, cách nhau "·"); chạm hàng đầu → mở rộng: trạng thái hạ
     độ phân giải + tên game, biểu đồ 1 phút (chạm tiêu đề để đổi CPU / GPU / nhiệt pin), bảng CPU · GPU · RAM · PIN, nút
     TẮT MH và ⚡ TỐI ƯU. Cửa sổ nhảy thẳng tới cỡ mới, khối chi tiết mờ dần vào 160 ms, biểu đồ chỉ vẽ lại theo nhịp đọc —
     đúng như app. Số định dạng như app: chữ số dấu chấm (Locale.US), nhiệt và phần trăm làm tròn, RAM là phần ĐÃ DÙNG.
     KHÔNG có số FPS (luật trang Play — lần gửi 74–77 bị từ chối vì số FPS trên ảnh): ghim chỉ số không gồm FPS, còn hàng
     đầu lúc mở rộng (app chỉ đặt FPS ở đó) hiện đúng thứ app hiện khi chưa có số FPS: chữ "Cryo"; không Shizuku thì
     "FPS cần Shizuku". */
  const OVT = {
    vi: { col: 'Thu gọn', hint: 'cần Shizuku', focus: '❄ Focus · 10 app L2', buf: 'Bộ đệm game: 70%', nat: 'Gốc (100%)', wifi: 'Wi-Fi độ trễ thấp:', wifiOn: 'đang bật', bat: 'PIN',
      pct: (a, b) => 'TB ' + a + '% · cao nhất ' + b + '%', deg: (a, b) => 'TB ' + a + '° · cao nhất ' + b + '°', start: '1 phút trước', now: 'bây giờ',
      afk: 'TẮT MH', opt: '⚡ TỐI ƯU', done: '✓ XONG', noshz: 'Chưa kích hoạt Shizuku', expand: 'Mở rộng cửa sổ theo dõi', collapse: 'Thu gọn cửa sổ theo dõi' },
    en: { col: 'Collapse', hint: 'needs Shizuku', focus: '❄ Focus · 10 apps L2', buf: 'Game buffer: 70%', nat: 'Full resolution (100%)', wifi: 'Low-latency Wi-Fi:', wifiOn: 'on', bat: 'BAT',
      pct: (a, b) => 'avg ' + a + '% · peak ' + b + '%', deg: (a, b) => 'avg ' + a + '° · peak ' + b + '°', start: '1 min ago', now: 'now',
      afk: 'SCREEN OFF', opt: '⚡ OPTIMIZE', done: '✓ DONE', noshz: 'Shizuku Not Active', expand: 'Expand the floating monitor', collapse: 'Collapse the floating monitor' },
  };
  const SVG = {
    up: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 15l6-6 6 6" stroke-width="2.4"/></svg>',
    sync: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M21 12a9 9 0 0 1-14.64 6.36L3 15M3 12a9 9 0 0 1 14.64-6.36L21 9M21 4v5h-5M3 20v-5h5" stroke-width="2"/></svg>',
    off: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M17 2H7a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V4a2 2 0 0 0-2-2zM9 9l6 6M15 9l-6 6" stroke-width="2"/></svg>',
    grip: '<svg viewBox="0 0 11 11" aria-hidden="true"><path d="M5.5 10.45L10.45 5.5M1.3 10.45L10.45 1.3" stroke-width="1.5"/></svg>',
  };
  function monDemo(sc) {
    const scr = $('.scr', sc), ov = $('.ov', sc), card = $('.mon-card', sc);
    const mRam = $('.m-ram', card), mUsed = $('.m-used', card), mCpu = $('.m-cpu', card), mBat = $('.m-bat', card);
    const ringSvg = $('.ring', card);
    const N = 40;
    const game = liveCanvas(scr, () => !scr.classList.contains('afk-on'));
    /* Vẽ vòng RAM dạng sóng + biểu đồ mini bằng <canvas> ở 24 fps: 0 bố cục lại, 0 tính lại kiểu mỗi khung
       (bản SVG cũ gọi setAttribute('d') + .ch-dot.style.top ~180 lần/giây → kín 100% CPU trên điện thoại). */
    let mc = { prim: '#b7c4ff', prim16: 'rgba(183,196,255,.16)', prim35: 'rgba(183,196,255,.35)', sec: '#424659', onv: '#c6c5d0', outl: '#90909a', font: 'sans-serif' };
    const rgbaHex = (hx, a) => { const n = parseInt((hx || '').replace('#', ''), 16) || 0; return 'rgba(' + (n >> 16 & 255) + ',' + (n >> 8 & 255) + ',' + (n & 255) + ',' + a + ')'; };
    const readMonColors = () => {
      const cs = getComputedStyle(root);
      const prim = cs.getPropertyValue('--primary').trim() || '#b7c4ff';
      mc = {
        prim, prim16: rgbaHex(prim, 0.16), prim35: rgbaHex(prim, 0.35),
        sec: cs.getPropertyValue('--secondary-c').trim() || '#424659',
        onv: cs.getPropertyValue('--on-surface-v').trim() || '#c6c5d0',
        outl: cs.getPropertyValue('--outline').trim() || '#90909a',
        font: getComputedStyle(d.body).fontFamily || 'sans-serif',
      };
    };
    readMonColors();
    const ringCv = d.createElement('canvas'); ringCv.className = 'ring-cv'; ringCv.setAttribute('aria-hidden', 'true');
    if (ringSvg) { ringSvg.style.display = 'none'; ringSvg.after(ringCv); }
    const ringCtx = ringCv.getContext('2d');
    let ringSz = 0;
    let wave = 0;
    const ringP = new Spring(0.51, 0.0005, owner(() => { if (!running || reduced) drawRing(); }));
    function drawRing() {
      const css = ringCv.clientWidth || 120, dpr = Math.min(2, devicePixelRatio || 1), px = Math.round(css * dpr);
      if (px && px !== ringSz) { ringSz = px; ringCv.width = ringCv.height = px; }
      if (!ringSz) return;
      const c = ringCtx, sc1 = ringSz / 120;
      c.setTransform(sc1, 0, 0, sc1, 0, 0);
      c.clearRect(0, 0, 120, 120);
      const p = clamp(ringP.x, 0, 1), R = 46, A = 2.2, K = 14, gap = 15 / R, a0 = -Math.PI / 2, a1 = a0 + p * Math.PI * 2;
      c.lineWidth = 8; c.lineCap = 'round'; c.lineJoin = 'round';
      const b0 = a1 + gap, b1 = a0 + Math.PI * 2 - gap;
      if (b1 - b0 >= 0.02) {
        c.strokeStyle = mc.sec;
        c.beginPath(); c.arc(60, 60, R, b0, b1, false); c.stroke();
      }
      const n = Math.max(8, Math.ceil(p * 72));
      c.strokeStyle = mc.prim;
      c.beginPath();
      for (let i = 0; i <= n; i++) {
        const t = a0 + (a1 - a0) * (i / n);
        const taper = Math.min(1, (t - a0) / 0.35, (a1 - t) / 0.35);
        const r = R + A * Math.max(0, taper) * Math.sin(K * (t - a0) - wave);
        const x = 60 + r * Math.cos(t), y = 60 + r * Math.sin(t);
        if (i) c.lineTo(x, y); else c.moveTo(x, y);
      }
      c.stroke();
    }
    /* Số đo giả lập (chạy quanh mức của Polar Run trên máy đo): ghz/mhz/nhiệt chip đi theo tải. */
    const st = { cpu: 18, gpu: 41, ram: 5.6, bat: 35.9, ghz: 1.82, mhz: 443, ct: 46, gt: 43 };
    const mk = (tile, v0, lo, hi, jit) => {
      const el = $('[data-tile="' + tile + '"]', card), box = $('.chart', el);
      const svg = $('svg', box), dot = $('.ch-dot', box);
      if (svg) svg.style.display = 'none';
      if (dot) dot.style.display = 'none';
      const cv = d.createElement('canvas'); cv.className = 'ch-cv'; cv.setAttribute('aria-hidden', 'true');
      box.appendChild(cv);
      const hist = []; let v = v0;
      for (let i = 0; i < N; i++) { v = clamp(v + (Math.random() - 0.5) * jit, lo, hi); hist.push(v); }
      const head = new Spring(v0, 0.001, null);
      return { el, box, cv, ctx: cv.getContext('2d'), w: 0, h: 0, min: +box.dataset.min, max: +box.dataset.max, hist, head };
    };
    const charts = { cpu: mk('cpu', 18, 8, 42, 9), bat: mk('bat', 35.9, 35.3, 36.4, 0.12),
      gpu: mk('gpu', 41, 26, 66, 12), ct: mk('ct', 46, 42, 52, 0.8), gt: mk('gt', 43, 40, 48, 0.6) };
    ['gpu', 'ct', 'gt'].forEach((k) => { charts[k].more = true; });
    const mGpu = $('.m-gpu', card), mCt = $('.m-ct', card), mGt = $('.m-gt', card);
    /* "Chi tiết" / "Thu gọn" như app: phần xổ ra cao theo lò xo (mở nảy, đóng êm); máy tính co sân khấu cho vừa. */
    const mx = $('.mon-x', card), mxi = $('.mon-xi', card), tog = $('.mon-tog', card);
    let more = false;
    const hx = new Spring(0, 0.3, owner(() => { mx.style.height = Math.max(0, hx.x).toFixed(1) + 'px'; }));
    const TOG = { vi: ['Chi tiết', 'Thu gọn'], en: ['Details', 'Show less'] };
    const togText = () => { tog.innerHTML = '<span lang="vi">' + TOG.vi[+more] + '</span><span lang="en">' + TOG.en[+more] + '</span>'; };
    tog.addEventListener('click', () => {
      more = !more; card.classList.toggle('more', more); tog.setAttribute('aria-expanded', String(more)); togText();
      const H = mxi.offsetHeight, gap = parseFloat(getComputedStyle(mxi).rowGap) || 0;
      hx.to(more ? H : 0, more ? { z: 0.62, k: 380 } : SPEC.exit);
      refit(sc, more ? H + gap - mx.offsetHeight : -mx.offsetHeight - gap);
      if (more) for (const k in charts) drawChart(charts[k]);
    });
    /* Đổi ngôn ngữ / đổi cỡ lúc đang mở: chữ xuống dòng khác → chiều cao theo nội dung mới (khi lò xo đã đứng). */
    if ('ResizeObserver' in window) new ResizeObserver(() => {
      if (more && Math.abs(hx.x - hx.t) < 0.5 && Math.abs(hx.v) < 1 && Math.abs(mxi.offsetHeight - hx.t) > 0.5) hx.set(mxi.offsetHeight);
    }).observe(mxi);
    /* Lịch sử 1 phút cho biểu đồ của cửa sổ nổi (app: TelemetryTrail) — cùng số với thẻ bên cạnh, thêm GPU. */
    const trail = { cpu: charts.cpu.hist.slice(), gpu: [], bat: charts.bat.hist.slice() };
    { let v = 41; for (let i = 0; i < N; i++) { v = clamp(v + (Math.random() - 0.5) * 12, 26, 66); trail.gpu.push(v); } }
    let phase = 0, lastT = 0, loopId = 0, tickId = 0, running = false;
    const dx = 100 / (N - 1);

    /* ---- Cửa sổ nổi ---- */
    let open = false, shz = true, metric = 'cpu', optBusy = 0, toastT = 0;
    const r0 = (v) => Math.round(v);
    function pillHtml(t) {
      const m = (v, u) => '<span class="ov-m"><span class="ov-v">' + v + '</span><span class="ov-u"> ' + u + '</span></span>';
      const used = (11 - st.ram).toFixed(1), out = [];
      if (shz) out.push(m(r0(st.cpu) + '%', 'CPU'), m(r0(st.gpu) + '%', 'GPU'));
      /* Đơn vị nhiệt pin trên pill là chữ "PIN" viết cứng trong app (pillEntry), cả khi app chạy tiếng Anh. */
      out.push(m(used, 'GB'), m(r0(st.bat) + '°', 'PIN'));
      return out.join('<span class="ov-sep" aria-hidden="true">·</span>');
    }
    function renderOv() {
      const t = OVT[lang()];
      head.innerHTML = '<span class="ov-dot"></span>' + (open
        ? (shz ? '<span class="ov-name">Cryo</span>' : '<span class="ov-hint"><span class="ov-u">FPS</span><span> ' + t.hint + '</span></span>') +
          '<i class="ov-fill"></i><span class="ov-col">' + SVG.up + t.col + '</span>'
        : pillHtml(t)) + '<i class="ov-end"></i>';
      head.setAttribute('aria-expanded', String(open));
      head.setAttribute('aria-label', open ? t.collapse : t.expand);
      chip.textContent = shz ? t.focus : '';
      if (!open) return;
      ds.innerHTML = '<span class="ov-sdot" style="background:' + (shz ? '#10b981' : 'var(--on-surface-v)') + '"></span><span style="color:' +
        (shz ? '#10b981' : 'var(--on-surface-v)') + '">' + (shz ? t.buf : t.nat) + '</span>';
      wf.innerHTML = shz ? '<span>' + t.wifi + '</span><b>' + t.wifiOn + '</b>' : '';
      // Bảng: hàng nào có mặt theo khả năng đọc của máy, không theo giá trị.
      const used = 11 - st.ram, rows = [];
      if (shz) {
        rows.push(['CPU', r0(st.cpu) + '%', st.ghz.toFixed(2) + ' GHz', r0(st.ct) + '°']);
        rows.push(['GPU', r0(st.gpu) + '%', st.mhz + ' MHz', r0(st.gt) + '°']);
      }
      rows.push(['RAM', r0(used / 11 * 100) + '%', used.toFixed(1) + ' GB', '']);
      rows.push([t.bat, r0(st.bat) + '°', '', '']);
      const cols = shz ? 4 : 3;
      tb.style.gridTemplateColumns = '1fr' + ' minmax(calc(34 * var(--dp)), max-content)'.repeat(cols - 1);
      tb.innerHTML = rows.map((r, i) => r.slice(0, cols).map((v, k) => '<span class="' + (k ? '' : 'l') + (i ? ' r' : '') + '">' + v + '</span>').join('')).join('');
      afkB.innerHTML = SVG.off + t.afk;
      if (!optBusy) optB.textContent = t.opt;
      drawPlot();
    }
    /* Biểu đồ 1 phút (TrendChart): lưới 0/50/100 (nhiệt pin 20–50), vạch giữa, nhãn "1 phút trước … bây giờ", vùng tô
       nhạt dần, chấm ở đầu mới nhất. Vẽ lại theo nhịp đọc, không chạy theo khung hình. */
    function drawPlot() {
      const t = OVT[lang()], avail = shz ? ['cpu', 'gpu', 'bat'] : ['bat'];
      if (avail.indexOf(metric) < 0) metric = avail[0];
      const s = trail[metric], lo0 = Math.min.apply(null, s), hi0 = Math.max.apply(null, s), avg = r0(s.reduce((a, b) => a + b, 0) / s.length);
      const temp = metric === 'bat';
      const range = temp ? [lo0 - 2 < 20 ? Math.floor((lo0 - 2) / 5) * 5 : 20, hi0 + 2 > 50 ? Math.ceil((hi0 + 2) / 5) * 5 : 50] : [0, 100];
      const ticks = temp ? [range[0], (range[0] + range[1]) / 2, range[1]] : [0, 50, 100];
      cht.innerHTML = '<span>' + (temp ? t.bat + ' °C' : metric.toUpperCase()) + '</span>' + (avail.length > 1 ? SVG.sync : '') +
        '<b class="' + ((temp ? hi0 >= 42 : hi0 >= 90) ? 'warn' : '') + '">' + (temp ? t.deg(avg, r0(hi0)) : t.pct(avg, r0(hi0))) + '</b>';
      cht.disabled = avail.length < 2;
      const dpr = Math.min(2, devicePixelRatio || 1), W = plot.clientWidth, H = plot.clientHeight;
      if (!W || !H) return;
      if (plot.width !== Math.round(W * dpr)) { plot.width = Math.round(W * dpr); plot.height = Math.round(H * dpr); }
      /* Canvas cao đúng 54 dp (40 dp vẽ + trục) → unit = số điểm ảnh CSS của 1 dp. Màu đọc từ biến chủ đề (mã hex). */
      const c = plot.getContext('2d'), unit = H / 54;
      c.setTransform(dpr, 0, 0, dpr, 0, 0); c.clearRect(0, 0, W, H);
      const prim = mc.prim, onv = mc.onv, outl = mc.outl;
      const rgba = rgbaHex;
      c.font = '700 ' + (8 * unit) + 'px ' + mc.font;
      c.textBaseline = 'middle';
      const axisH = 12 * unit, plotBottom = H - axisH, bottom = plotBottom - 0.5 * unit;
      const left = Math.max.apply(null, ticks.map((v) => c.measureText(String(v)).width)) + 4 * unit, topY = 5 * unit, width = W - left;
      const y = (v) => bottom - (bottom - topY) * clamp((v - range[0]) / (range[1] - range[0]), 0, 1);
      c.lineWidth = 1 * unit; c.strokeStyle = rgba(outl, 0.22);
      c.fillStyle = rgba(onv, 0.8);
      ticks.forEach((v, k) => {
        const ty = y(v);
        c.setLineDash(k ? [2 * unit, 3 * unit] : []);
        c.beginPath(); c.moveTo(left, ty); c.lineTo(W, ty); c.stroke();
        c.fillText(String(v), 0, ty);
      });
      const mid = W - width / 2;
      c.setLineDash([2 * unit, 3 * unit]); c.beginPath(); c.moveTo(mid, topY); c.lineTo(mid, bottom); c.stroke(); c.setLineDash([]);
      c.textBaseline = 'top';
      if (c.measureText(t.start).width + c.measureText(t.now).width + 6 * unit <= width) {
        c.fillText(t.start, left, bottom + 2 * unit);
        c.fillText(t.now, W - c.measureText(t.now).width, bottom + 2 * unit);
      }
      const px = (i) => left + (i / (N - 1)) * width;
      c.save(); c.beginPath(); c.rect(left, 0, width, H); c.clip();
      const g = c.createLinearGradient(0, 0, 0, plotBottom);
      g.addColorStop(0, rgba(prim, 0.28)); g.addColorStop(1, rgba(prim, 0));
      c.beginPath(); c.moveTo(px(0), bottom); s.forEach((v, i) => c.lineTo(px(i), y(v))); c.lineTo(px(N - 1), bottom); c.closePath();
      c.fillStyle = g; c.fill();
      c.beginPath(); s.forEach((v, i) => (i ? c.lineTo(px(i), y(v)) : c.moveTo(px(i), y(v))));
      c.strokeStyle = prim; c.lineWidth = 1.5 * unit; c.lineJoin = 'round'; c.lineCap = 'round'; c.stroke();
      c.restore();
      c.fillStyle = prim; c.beginPath(); c.arc(W, y(s[N - 1]), 2 * unit, 0, Math.PI * 2); c.fill();
    }
    ov.innerHTML = '<div class="ov-head" role="button" tabindex="0"></div><div class="ov-chip"></div>' +
      '<div class="ov-x"><div class="ov-hr"></div><div class="ov-ds"></div><div class="ov-wf"></div><span class="ov-game">Polar Run</span>' +
      '<div class="ov-ch"><button type="button" class="ov-cht"></button><canvas class="ov-plot" aria-hidden="true"></canvas></div>' +
      '<div class="ov-tb"></div><div class="ov-hr" style="margin-top:calc(8 * var(--dp))"></div>' +
      '<div class="ov-btns"><button type="button" class="ov-afk"></button><button type="button" class="ov-opt"></button></div></div>' +
      '<span class="ov-grip">' + SVG.grip + '</span>';
    const head = $('.ov-head', ov), chip = $('.ov-chip', ov), ds = $('.ov-ds', ov), wf = $('.ov-wf', ov), cht = $('.ov-cht', ov), plot = $('.ov-plot', ov);
    const tb = $('.ov-tb', ov), afkB = $('.ov-afk', ov), optB = $('.ov-opt', ov);
    const toast = d.createElement('div'); toast.className = 'toast'; toast.setAttribute('role', 'status'); scr.appendChild(toast);
    const say = (msg) => { toast.textContent = msg; toast.classList.add('on'); clearTimeout(toastT); toastT = setTimeout(() => toast.classList.remove('on'), 2000); };
    /* Màn hình AFK của app (GameAfkBlackScreenOverlay): đen, dòng nhắc; chạm hai lần để mở lại, chạm một lần ẩn/hiện nhắc. */
    const afk = afkLayer(scr);
    function toggle() {
      open = !open; ov.classList.toggle('open', open); renderOv();
      /* App: cửa sổ nằm yên chỗ cũ, cỡ mới vượt mép thì dời vào trong màn hình. */
      fitInside();
    }
    function fitInside() {
      const r = scr.getBoundingClientRect(), o = ov.getBoundingClientRect();
      if (!r.width) return;
      /* Chỉ dời khi thật sự vượt mép, theo ĐÍCH của lò xo — không cắt ngang cú trượt bám mép đang chạy. */
      const nx = clamp(px.t, 0.01, Math.max(0.01, 0.99 - o.width / r.width)), ny = clamp(py.t, 0.02, Math.max(0.02, 0.98 - o.height / r.height));
      if (nx !== px.t) px.to(nx, SPEC.spatial);
      if (ny !== py.t) py.to(ny, SPEC.spatial);
    }
    head.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); toggle(); } });
    cht.addEventListener('click', () => { const a = shz ? ['cpu', 'gpu', 'bat'] : ['bat']; metric = a[(a.indexOf(metric) + 1) % a.length]; drawPlot(); });
    afkB.addEventListener('click', () => afk.show());
    optB.addEventListener('click', () => {
      const t = OVT[lang()];
      if (!shz) { say(t.noshz); return; }
      if (optBusy) return;
      optBusy = 1; optB.disabled = true; optB.textContent = '⏳ …';
      setTimeout(() => { optB.textContent = OVT[lang()].done; }, 1200);
      setTimeout(() => { optBusy = 0; optB.disabled = false; optB.textContent = OVT[lang()].opt; }, 3200);
    });

    function render() {
      mRam.textContent = num(st.ram, 1);
      mUsed.textContent = num(11 - st.ram, 1) + ' / ' + num(11, 1) + ' GB';
      mCpu.textContent = Math.round(st.cpu);
      mBat.textContent = num(st.bat, 1);
      mGpu.textContent = Math.round(st.gpu);
      mCt.textContent = num(st.ct, 1);
      mGt.textContent = num(st.gt, 1);
      ringP.to(st.ram / 11, SPEC.m3Spatial);
      renderOv();
    }
    function drawChart(c) {
      const cw = c.box.clientWidth, ch = c.box.clientHeight;
      if (!cw || !ch) return;
      const dpr = Math.min(1.5, devicePixelRatio || 1), pw = Math.round(cw * dpr), ph = Math.round(ch * dpr);
      if (c.w !== pw || c.h !== ph) { c.w = pw; c.h = ph; c.cv.width = pw; c.cv.height = ph; }
      const g = c.ctx, padR = 5;
      const W = cw - padR, H = ch;
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      g.clearRect(0, 0, cw, ch);
      const yOf = (v) => H - clamp((v - c.min) / (c.max - c.min), 0, 1) * H;
      const xStep = W / (N - 1), hy = yOf(c.head.x);
      g.beginPath();
      for (let i = 0; i < N; i++) {
        const x = i * xStep - phase * xStep, y = yOf(c.hist[i]);
        if (i) g.lineTo(x, y); else g.moveTo(x, y);
      }
      g.lineTo(W, hy);
      g.strokeStyle = mc.prim; g.lineWidth = 1.6; g.lineJoin = 'round'; g.lineCap = 'round';
      g.stroke();
      g.lineTo(W, H); g.lineTo(-phase * xStep, H); g.closePath();
      g.fillStyle = mc.prim16; g.fill();
      g.beginPath(); g.arc(W, hy, 4.5, 0, Math.PI * 2); g.fillStyle = mc.prim35; g.fill();
      g.beginPath(); g.arc(W, hy, 2.8, 0, Math.PI * 2); g.fillStyle = mc.prim; g.fill();
    }
    schemeHooks.push(() => { readMonColors(); drawRing(); for (const k in charts) drawChart(charts[k]); if (open) drawPlot(); });
    let monDue = 0;
    function frame(t) {
      if (!running) return;
      loopId = requestAnimationFrame(frame);
      if (d.hidden || t - view.t < 90 || t < monDue) return;
      monDue = Math.max(monDue + (FINE ? 33 : 42), t - 8);
      const dt = lastT ? Math.min(0.1, (t - lastT) / 1000) : 0; lastT = t;
      phase = Math.min(1, phase + dt);
      for (const k in charts) { const c = charts[k]; c.head.x += (c.head.t - c.head.x) * Math.min(1, dt * 6); if (more || !c.more) drawChart(c); }
      wave = (wave + dt * 2.6) % (Math.PI * 2);
      drawRing();
    }
    function tick() {
      st.cpu = clamp(st.cpu + (Math.random() - 0.5) * 10, 9, 41);
      st.gpu = clamp(st.gpu + (Math.random() - 0.5) * 12, 26, 66);
      st.ram = clamp(st.ram + (Math.random() - 0.5) * 0.16, 5.3, 5.9);
      st.bat = clamp(st.bat + (Math.random() - 0.35) * 0.12, 35.4, 36.4);
      st.ghz = clamp(0.96 + st.cpu / 41 * 1.45 + (Math.random() - 0.5) * 0.2, 0.96, 2.42);
      st.mhz = [315, 443, 545, 660][clamp(Math.round(st.gpu / 22) - 1, 0, 3)];
      st.ct = clamp(st.ct + (st.cpu - 25) * 0.03 + (Math.random() - 0.5) * 0.6, 42, 52);
      st.gt = clamp(st.gt + (st.gpu - 45) * 0.02 + (Math.random() - 0.5) * 0.5, 40, 48);
      for (const k in charts) { const c = charts[k]; c.hist.shift(); c.hist.push(c.head.x); c.head.t = st[k]; }
      for (const k in trail) { trail[k].shift(); trail[k].push(st[k]); }
      phase = 0;
      render();
    }
    /* Kéo cửa sổ: thả ra thì bám vào mép trái hoặc phải gần nhất (app nhớ vị trí theo mép). Chạm (không kéo) vào pill
       (khi thu gọn) hoặc hàng đầu (khi mở rộng) thì thu gọn / mở rộng; nút bên trong thì bấm như nút. */
    const pos = owner(() => { ov.style.left = (px.x * 100).toFixed(3) + '%'; ov.style.top = (py.x * 100).toFixed(3) + '%'; });
    const px = new Spring(0.03, 0.0005, pos), py = new Spring(0.26, 0.0005, pos);
    let drag = null;
    ov.addEventListener('dragstart', (e) => e.preventDefault());
    ov.addEventListener('pointerdown', (e) => {
      if (e.target.closest('button')) return;
      /* Không chặn mặc định thì Chrome coi là kéo-thả gốc và huỷ con trỏ ngay nhịp di chuyển đầu. */
      e.preventDefault();
      const r = scr.getBoundingClientRect(), o = ov.getBoundingClientRect();
      drag = { id: e.pointerId, x0: e.clientX, y0: e.clientY, moved: false, canToggle: !open || !!e.target.closest('.ov-head'),
        ox: (e.clientX - o.left) / r.width, oy: (e.clientY - o.top) / r.height, w: o.width / r.width, h: o.height / r.height };
      try { ov.setPointerCapture(e.pointerId); } catch (_) {}
    });
    ov.addEventListener('pointermove', (e) => {
      if (!drag || e.pointerId !== drag.id) return;
      if (!drag.moved && Math.hypot(e.clientX - drag.x0, e.clientY - drag.y0) < 10) return;
      drag.moved = true; ov.classList.add('drag');
      const r = scr.getBoundingClientRect();
      px.set(clamp((e.clientX - r.left) / r.width - drag.ox, 0.01, Math.max(0.01, 0.99 - drag.w)));
      py.set(clamp((e.clientY - r.top) / r.height - drag.oy, 0.02, Math.max(0.02, 0.98 - drag.h)));
    });
    const end = (e) => {
      if (!drag) return;
      const g = drag; drag = null; ov.classList.remove('drag');
      try { if (ov.hasPointerCapture(g.id)) ov.releasePointerCapture(g.id); } catch (_) {}
      if (!g.moved) { if (g.canToggle && e.type === 'pointerup') toggle(); return; }
      px.to(px.x + g.w / 2 < 0.5 ? 0.03 : 0.97 - g.w, SPEC.spatial);
    };
    ov.addEventListener('pointerup', end); ov.addEventListener('pointercancel', end);
    segInit($('.seg-demo', sc), 'shz', (v) => { shz = v !== '0'; ov.classList.toggle('noshz', !shz); card.classList.toggle('noshz', !shz); render(); fitInside(); });
    refreshers.push(render);
    render();
    for (const k in charts) drawChart(charts[k]);
    if ('ResizeObserver' in window) new ResizeObserver(() => {
      ringSz = 0;
      for (const k in charts) charts[k].w = 0;
      if (!running) { drawRing(); for (const k in charts) if (more || !charts[k].more) drawChart(charts[k]); }
    }).observe(card);
    return {
      start() {
        game.run(true);
        if (running) return;
        running = true; lastT = 0; monDue = 0;
        drawRing(); for (const k in charts) if (more || !charts[k].more) drawChart(charts[k]);
        if (!reduced) loopId = requestAnimationFrame(frame);
        tickId = setInterval(() => { if (d.hidden) return; tick(); if (reduced) for (const k in charts) { charts[k].head.x = charts[k].head.t; drawChart(charts[k]); } }, 1000);
      },
      stop() { game.run(false); running = false; cancelAnimationFrame(loopId); clearInterval(tickId); },
    };
  }

  /* ---------- Mô phỏng 4: trong lúc chơi ---------- */
  /* Mỗi công tắc có phản hồi thấy được trên màn game (#302, user: bấm vào "chẳng thấy hiện tượng gì, như bị gì đó"), đúng
     cơ chế, không hứa hẹn số:
     - ô biểu tượng của hàng nảy lên một nhịp; một dòng báo ngắn trên màn game nói công tắc vừa làm gì;
     - Focus Mode bật: lớp băng giá lướt qua mép màn (app nền bị đóng băng);
     - Không làm phiền TẮT: tin nhắn, email, cuộc gọi rơi xuống đè lên game vài giây một lần — đúng thứ chế độ này chặn;
       BẬT lại: thông báo đang hiện bị thu về và không còn cái nào nữa;
     - Wi-Fi / 60 Hz: biểu tượng trong dòng báo chạy một nhịp (sóng Wi-Fi lan ra, vòng làm mới quay). */
  const PLAY = {
    vi: { focus: ['App nền được đóng băng khi game mở', 'App nền chạy như thường'], hz: ['Màn hình giữ ở 60 Hz', 'Về tần số quét mặc định'],
      dnd: ['Cuộc gọi và thông báo được tắt tiếng', 'Thông báo hiện lại như thường'], wifi: ['Wi-Fi độ trễ thấp đang bật', 'Wi-Fi về chế độ thường'],
      now: 'bây giờ', hu: [['chat', 'Tin nhắn', 'Lan: Tối nay chơi tiếp không?'], ['mail', 'Email', 'Bạn có 3 thư mới'], ['call', 'Điện thoại', 'Cuộc gọi đến · Minh']] },
    en: { focus: ['Background apps freeze while the game is open', 'Background apps run as usual'], hz: ['Display held at 60 Hz', 'Default refresh rate is back'],
      dnd: ['Calls and notifications silenced', 'Notifications show as usual'], wifi: ['Low-latency Wi-Fi on', 'Wi-Fi back to normal mode'],
      now: 'now', hu: [['chat', 'Messages', 'Lan: Another round tonight?'], ['mail', 'Email', 'You have 3 new emails'], ['call', 'Phone', 'Incoming call · Minh']] },
  };
  const PLAY_IC = { focus: ['ac_unit', 'flight'], hz: ['sync', 'sync'], dnd: ['notifications_off', 'notifications_active'], wifi: ['wifi', 'wifi'] };
  /* Nhật ký "Cryo vừa chạy": tiêu đề (h), lệnh shell (c) / lời gọi API hệ thống (a) đúng như mã app, dòng hệ thống trả về
     (o), ghi chú (n), kết luận từ phép ĐỌC LẠI trạng thái (k) — app không tin mã thoát, nó đọc lại OS. Nguồn:
     Focus = AppControlRepository.killCommands/lockdownCommands + bản rã đông; 60 Hz = Gpu3DRenderScaler.applyFpsCapOnDevice
     (+ readPanelFrameRateHz) và SystemStateGuard.restoreSystem; Không làm phiền = CryoZenRule; Wi-Fi = WifiLowLatency
     (LOCK_TAG "cryo-ll-game", WorkSource = uid game); AFK = OverlayMonitorService (một cửa sổ đen, screenBrightness 0).
     uid và tên gói là ví dụ. Cố ý KHÔNG có số ping/FPS: app không đo ping, lợi của Wi-Fi tuỳ chip (memory
     project_wifi_low_latency) — hiện "ping giảm" là hứa một con số không có thật. */
  const PKG = 'com.zing.zalo', UID = 10231;
  const PLAY_LOG = {
    vi: {
      start: [['h', '# Polar Run vừa mở → áp các thiết lập đang bật']],
      focus: [
        [['h', '# Focus Mode · mức L2 · 10 app nền'], ['c', 'am force-stop --user 0 ' + PKG], ['c', 'am set-inactive --user 0 ' + PKG + ' true'],
          ['c', 'am set-standby-bucket ' + PKG + ' restricted'], ['c', 'cmd netpolicy add restrict-background-blacklist ' + UID],
          ['c', 'cmd appops set ' + PKG + ' RUN_ANY_IN_BACKGROUND ignore'], ['n', '… cùng các lệnh đó cho 9 app còn lại'],
          ['k', '✓ Đọc lại từng gói: 10/10 app đã bị giữ, 3 app ghim được chừa']],
        [['h', '# Tắt Focus Mode → rã đông theo bản ghi'], ['c', 'cmd appops set ' + PKG + ' RUN_ANY_IN_BACKGROUND default'],
          ['c', 'cmd netpolicy remove restrict-background-blacklist ' + UID], ['c', 'am set-standby-bucket ' + PKG + ' active'],
          ['c', 'am set-inactive --user 0 ' + PKG + ' false'], ['n', '… 9 app còn lại'], ['k', '✓ Đã trả 10/10 app về như trước']],
      ],
      hz: [
        [['h', '# Khóa tần số 60 Hz'], ['c', 'settings put system min_refresh_rate 60; settings put system peak_refresh_rate 60'],
          ['c', "dumpsys display | grep -m1 -oE 'renderFrameRate [0-9.]+'"], ['o', 'renderFrameRate 60.0'], ['k', '✓ Màn hình đang chạy ở 60 Hz']],
        [['h', '# Bỏ khóa → trả mốc đọc lúc vào game'], ['c', 'settings delete system min_refresh_rate; settings put system peak_refresh_rate 120'],
          ['k', '✓ Về tần số quét như trước']],
      ],
      dnd: [
        [['h', '# Không làm phiền · quy tắc riêng của Cryo'], ['a', 'NotificationManager.setAutomaticZenRuleState(Cryo · đang chơi, bật)'],
          ['c', 'dumpsys notification | grep -m1 mZenMode'], ['o', 'mZenMode=ZEN_MODE_IMPORTANT_INTERRUPTIONS'],
          ['k', '✓ Ẩn thông báo nổi; báo thức và cuộc gọi từ liên hệ gắn sao vẫn qua']],
        [['h', '# Tắt Không làm phiền'], ['a', 'NotificationManager.setAutomaticZenRuleState(Cryo · đang chơi, tắt)'],
          ['o', 'mZenMode=ZEN_MODE_OFF'], ['k', '✓ Thông báo hiện lại như thường']],
      ],
      wifi: [
        [['h', '# Wi-Fi độ trễ thấp'], ['a', 'IWifiManager.acquireWifiLock(LOW_LATENCY, "cryo-ll-game", WorkSource{uid 10342 · Polar Run})'],
          ['c', 'dumpsys wifi | grep -m1 cryo-ll-game'], ['o', 'WifiLock{cryo-ll-game type=4 …}'],
          ['k', '✓ Android bật chế độ độ trễ thấp khi game ở trên màn hình'], ['n', 'Mức khác biệt tuỳ chip Wi-Fi và bộ phát']],
        [['h', '# Tắt Wi-Fi độ trễ thấp'], ['a', 'IWifiManager.releaseWifiLock("cryo-ll-game")'], ['k', '✓ Wi-Fi về chế độ thường']],
      ],
      afk: [
        [['h', '# Màn hình AFK'], ['a', 'WindowManager.addView(TYPE_APPLICATION_OVERLAY · nền đen · screenBrightness = 0)'],
          ['k', '✓ Màn đen, tắt đèn nền; game vẫn chạy. Chạm hai lần để mở lại']],
        [['a', 'WindowManager.removeView(màn hình AFK)'], ['k', '✓ Màn hình sáng lại']],
      ],
    },
    en: {
      start: [['h', '# Polar Run opened → applying the settings that are on']],
      focus: [
        [['h', '# Focus Mode · level L2 · 10 background apps'], ['c', 'am force-stop --user 0 ' + PKG], ['c', 'am set-inactive --user 0 ' + PKG + ' true'],
          ['c', 'am set-standby-bucket ' + PKG + ' restricted'], ['c', 'cmd netpolicy add restrict-background-blacklist ' + UID],
          ['c', 'cmd appops set ' + PKG + ' RUN_ANY_IN_BACKGROUND ignore'], ['n', '… the same commands for the other 9 apps'],
          ['k', '✓ Read back per package: 10/10 apps held, 3 pinned apps skipped']],
        [['h', '# Focus Mode off → unfreeze from the record'], ['c', 'cmd appops set ' + PKG + ' RUN_ANY_IN_BACKGROUND default'],
          ['c', 'cmd netpolicy remove restrict-background-blacklist ' + UID], ['c', 'am set-standby-bucket ' + PKG + ' active'],
          ['c', 'am set-inactive --user 0 ' + PKG + ' false'], ['n', '… the other 9 apps'], ['k', '✓ 10/10 apps back as they were']],
      ],
      hz: [
        [['h', '# 60 Hz refresh lock'], ['c', 'settings put system min_refresh_rate 60; settings put system peak_refresh_rate 60'],
          ['c', "dumpsys display | grep -m1 -oE 'renderFrameRate [0-9.]+'"], ['o', 'renderFrameRate 60.0'], ['k', '✓ The display is running at 60 Hz']],
        [['h', '# Lock off → restore the values read on game start'], ['c', 'settings delete system min_refresh_rate; settings put system peak_refresh_rate 120'],
          ['k', '✓ Refresh rate back as it was']],
      ],
      dnd: [
        [['h', "# Do Not Disturb · Cryo's own rule"], ['a', 'NotificationManager.setAutomaticZenRuleState(Cryo · playing, on)'],
          ['c', 'dumpsys notification | grep -m1 mZenMode'], ['o', 'mZenMode=ZEN_MODE_IMPORTANT_INTERRUPTIONS'],
          ['k', '✓ Pop-up notifications hidden; alarms and calls from starred contacts still ring']],
        [['h', '# Do Not Disturb off'], ['a', 'NotificationManager.setAutomaticZenRuleState(Cryo · playing, off)'],
          ['o', 'mZenMode=ZEN_MODE_OFF'], ['k', '✓ Notifications show as usual']],
      ],
      wifi: [
        [['h', '# Low-latency Wi-Fi'], ['a', 'IWifiManager.acquireWifiLock(LOW_LATENCY, "cryo-ll-game", WorkSource{uid 10342 · Polar Run})'],
          ['c', 'dumpsys wifi | grep -m1 cryo-ll-game'], ['o', 'WifiLock{cryo-ll-game type=4 …}'],
          ['k', "✓ Android turns on low-latency mode while the game is on screen"], ['n', 'How much it helps depends on the Wi-Fi chip and router']],
        [['h', '# Low-latency Wi-Fi off'], ['a', 'IWifiManager.releaseWifiLock("cryo-ll-game")'], ['k', '✓ Wi-Fi back to normal mode']],
      ],
      afk: [
        [['h', '# AFK screen'], ['a', 'WindowManager.addView(TYPE_APPLICATION_OVERLAY · black · screenBrightness = 0)'],
          ['k', '✓ Screen black, backlight off; the game keeps running. Double-tap to come back']],
        [['a', 'WindowManager.removeView(AFK screen)'], ['k', '✓ Screen back on']],
      ],
    },
  };
  function playDemo(sc) {
    const scr = $('.play-scr', sc), afkSw = $('[data-sw="afk"]', sc), dndSw = $('[data-sw="dnd"]', sc);
    const game = liveCanvas(scr, () => !scr.classList.contains('afk-on'));
    const afk = afkLayer(scr, () => { if (afkSw.getAttribute('aria-checked') === 'true') setSwitch(afkSw, false); });
    /* ---- Nhật ký lệnh: các dòng xếp hàng, gõ ra lần lượt (lệnh nhanh, dòng kết luận chờ thêm một nhịp như đang đọc lại). */
    const logBox = $('.pl-log', sc), logList = $('.pl-log-b', sc);
    const queue = [];
    let logT = 0;
    const pump = () => {
      logT = 0;
      const it = queue.shift();
      if (!it) { logBox.classList.remove('busy'); return; }
      const li = d.createElement('li'); li.className = it[0] + (reduced ? '' : ' in'); li.textContent = it[1];
      logList.appendChild(li);
      while (logList.children.length > 40) logList.firstChild.remove();
      logList.scrollTop = logList.scrollHeight;
      const next = queue[0];
      logT = setTimeout(pump, reduced ? 0 : next && next[0] === 'k' ? 620 : next && next[0] === 'h' ? 380 : 230);
    };
    const log = (lines) => {
      if (!lines) return;
      queue.push(...lines); logBox.classList.add('busy');
      if (!logT) logT = setTimeout(pump, reduced ? 0 : 120);
    };
    const logSw = (kind, on) => { const L = PLAY_LOG[lang()][kind]; if (L) log(L[on ? 0 : 1]); };
    let logged = false;
    afkSw.addEventListener('sw', (e) => { if (e.detail) afk.show(); else afk.hide(); logSw('afk', e.detail); });
    const mkEl = (cls) => { const e = d.createElement('div'); e.className = cls; e.setAttribute('aria-hidden', 'true'); scr.appendChild(e); return e; };
    const note = mkEl('pl-note'), frost = mkEl('frost'), hu = mkEl('hu');
    let running = false, noteT = 0, huT = 0, huHide = 0, huIdx = 0;
    function say(kind, on) {
      const t = PLAY[lang()];
      note.innerHTML = '<span class="ms pl-ic ic-' + kind + '">' + PLAY_IC[kind][on ? 0 : 1] + '</span><span>' + t[kind][on ? 0 : 1] + '</span>';
      note.classList.remove('on'); void note.offsetWidth; note.classList.add('on');
      clearTimeout(noteT); noteT = setTimeout(() => note.classList.remove('on'), 2200);
    }
    function heads(show) {
      clearTimeout(huHide);
      if (!show) { hu.classList.remove('on'); return; }
      const m = PLAY[lang()].hu[huIdx++ % 3];
      hu.innerHTML = '<span class="hu-ic ms">' + m[0] + '</span><span class="hu-tx"><small>' + m[1] + ' · ' + PLAY[lang()].now + '</small><b>' + m[2] + '</b></span>';
      hu.classList.add('on');
      huHide = setTimeout(() => hu.classList.remove('on'), 2400);
    }
    /* Không làm phiền đang tắt + màn đang hiện: một thông báo mỗi ~3,6 s. */
    function schedule() {
      clearInterval(huT); huT = 0;
      if (!running || reduced || dndSw.getAttribute('aria-checked') === 'true') return;
      setTimeout(() => { if (running && dndSw.getAttribute('aria-checked') !== 'true') heads(true); }, 500);
      huT = setInterval(() => heads(true), 3600);
    }
    $$('.a-sw[data-sw]', sc).forEach((sw) => {
      const kind = sw.dataset.sw;
      if (!PLAY_IC[kind]) return;
      sw.addEventListener('sw', (e) => {
        const ic = $('.a-ic', sw.closest('.a-row'));
        if (ic && !reduced) { ic.classList.remove('pop'); void ic.offsetWidth; ic.classList.add('pop'); }
        say(kind, e.detail);
        logSw(kind, e.detail);
        if (kind === 'focus' && e.detail && !reduced) { frost.classList.remove('go'); void frost.offsetWidth; frost.classList.add('go'); }
        if (kind === 'dnd') { if (e.detail) heads(false); schedule(); }
      });
    });
    refreshers.push(() => { note.classList.remove('on'); hu.classList.remove('on'); });
    /* Lần đầu màn này hiện: như lúc game vừa mở — chạy lần lượt các công tắc đang bật. Đổi ngôn ngữ thì gõ lại từ đầu. */
    const replay = () => {
      clearTimeout(logT); logT = 0; queue.length = 0; logList.textContent = '';
      log(PLAY_LOG[lang()].start);
      ['focus', 'hz', 'dnd', 'wifi'].forEach((k) => { const s = $('[data-sw="' + k + '"]', sc); if (s && s.getAttribute('aria-checked') === 'true') logSw(k, true); });
    };
    refreshers.push(() => { if (logged) replay(); });
    return {
      start() { running = true; game.run(true); schedule(); if (!logged) { logged = true; replay(); } else if (queue.length && !logT) logT = setTimeout(pump, 200); },
      stop() { running = false; game.run(false); clearInterval(huT); huT = 0; heads(false); clearTimeout(logT); logT = 0; },
    };
  }

  /* ---------- Mô phỏng 5: báo cáo ---------- */
  function repDemo(sc) {
    const scr = $('.comp-rep', sc), sheet = $('.sheet', sc), body = $('.sheet-body', sc);
    let t = 0, c = 0;
    /* Thanh cuộn mảnh của riêng bảng (thanh cuộn hệ thống đã ẩn): cho thấy bảng còn dài, đang ở đâu. */
    const bar = d.createElement('i'); bar.className = 'sheet-bar'; bar.setAttribute('aria-hidden', 'true');
    const thumb = d.createElement('i'); bar.appendChild(thumb); sheet.appendChild(bar);
    let edge = '', dim = null;
    /* Kích thước đo một lần mỗi lần mở / đổi cỡ: lúc tự cuộn, mỗi khung chỉ còn đọc scrollTop và ghi transform. */
    const measure = () => {
      const max = body.scrollHeight - body.clientHeight, bh = bar.clientHeight;
      if (!bh) return null;
      const h = Math.max(18, bh * body.clientHeight / Math.max(1, body.scrollHeight));
      thumb.style.height = h.toFixed(1) + 'px';
      return (dim = { max, h, room: bh - h });
    };
    addEventListener('resize', () => { dim = null; }, { passive: true });
    const paint = () => {
      const D = dim || measure();
      if (!D) return;
      const { max, room } = D, y = body.scrollTop;
      thumb.style.transform = 'translateY(' + (max > 0 ? room * clamp(y / max, 0, 1) : 0).toFixed(1) + 'px)';
      /* Mờ mép trên khi đã cuộn xuống, mép dưới khi chưa tới cuối — đổi lớp chỉ khi đổi trạng thái. */
      const e = (y > 4 ? 't' : '') + (y < max - 4 ? 'b' : '');
      if (e !== edge) { edge = e; body.classList.toggle('fade-t', e.includes('t')); body.classList.toggle('fade-b', e.includes('b')); }
    };
    body.addEventListener('scroll', paint, { passive: true });
    /* Tự cuộn chậm xuống cuối rồi lên đầu (user #302: bảng "trông không giống vuốt được"). Người xem chạm, lăn chuột, rê
       chuột vào bảng hay bấm phím là dừng ngay; thôi đụng vào 5 s thì đi tiếp từ chỗ đang đứng. Chỉ chạy khi màn này đang
       hiện (start/stop) VÀ bảng còn nằm trong khung nhìn — máy tính: chương cuối vẫn "đang hiện" khi đã cuộn xuống cuối
       trang (đo #302: chân trang tốn 239 ms/giây chỉ vì bảng khuất vẫn tự cuộn). Nghỉ ở hai đầu bằng hẹn giờ, không giữ rAF. */
    const SPEED = 42;
    let raf = 0, dir = 1, leg = null, holdT = 0, touring = false, inside = false, inView = true, pokedAt = -1e9;
    const ease = (p) => p * p * (3 - 2 * p);
    if ('IntersectionObserver' in window) new IntersectionObserver((es) => es.forEach((e) => {
      inView = e.isIntersecting;
      if (inView && touring && !raf) hold(Math.max(500, pokedAt + 5000 - performance.now()));
    })).observe(sheet);
    const step = (now) => {
      raf = 0;
      if (!touring || !inView) return;
      const D = dim || measure();
      if (!D) { hold(600); return; }
      if (D.max < 8) return;
      const max = D.max;
      if (!leg) {
        const from = body.scrollTop, to = dir > 0 ? max : 0;
        leg = { from, to, t0: now, T: Math.max(700, Math.abs(to - from) / SPEED * 1000) };
      }
      const p = clamp((now - leg.t0) / leg.T, 0, 1);
      body.scrollTop = lerp(leg.from, leg.to, ease(p));
      if (p >= 1) { dir = -dir; leg = null; hold(dir < 0 ? 1600 : 2600); return; }
      raf = requestAnimationFrame(step);
    };
    const hold = (ms) => {
      cancelAnimationFrame(raf); raf = 0; leg = null; clearTimeout(holdT);
      holdT = setTimeout(() => { if (touring && !inside && inView && !raf) raf = requestAnimationFrame(step); }, ms);
    };
    const tour = (on) => {
      touring = on && !reduced;
      if (!touring) { cancelAnimationFrame(raf); raf = 0; leg = null; clearTimeout(holdT); return; }
      dir = 1; hold(1300);
    };
    const poke = () => { pokedAt = performance.now(); if (touring) hold(5000); };
    ['wheel', 'pointerdown', 'touchstart', 'keydown'].forEach((ev) => body.addEventListener(ev, poke, { passive: true }));
    sheet.addEventListener('pointerenter', (e) => { if (e.pointerType === 'mouse') { inside = true; poke(); } });
    sheet.addEventListener('pointerleave', (e) => { if (e.pointerType === 'mouse') { inside = false; if (touring) hold(1400); } });
    /* Bảng báo cáo cuộn bên trong (như app); mỗi lần mở lại bắt đầu từ đầu. */
    const open = () => { body.scrollTop = 0; dim = null; paint(); scr.classList.add('open'); tour(true); };
    const close = () => { tour(false); scr.classList.remove('open'); };
    const closeNow = () => { tour(false); sheet.style.transition = 'none'; scr.classList.remove('open'); void sheet.offsetHeight; sheet.style.transition = ''; };
    $('.rp-close', sc).addEventListener('click', close);
    /* "Chơi lại": app đóng bảng rồi mở game qua Cryo — ở đây đóng bảng, lộ lại màn game. */
    const play = $('.rp-play', sc);
    if (play) play.addEventListener('click', close);
    $('.rp-again', sc).addEventListener('click', () => {
      if (scr.classList.contains('open')) { close(); clearTimeout(t); t = setTimeout(open, 380); } else open();
    });
    /* Màn này rời đi thì bảng đóng SAU khi khối đã bay khỏi khung (exit ~420 ms; điện thoại: đã cuộn khuất). Quay lại thì chỉ
       mở khi đang đóng — bản cũ đóng phắt bảng đang mở rồi mở lại ngay lúc màn vừa hiện: nháy hai lần (user #302). */
    return {
      start() {
        clearTimeout(c);
        if (scr.classList.contains('open')) { tour(true); return; }
        if (reduced) { open(); return; }
        clearTimeout(t); t = setTimeout(open, 420);
      },
      stop() { clearTimeout(t); tour(false); clearTimeout(c); c = setTimeout(closeNow, 480); },
    };
  }

  /* ---------- Câu chuyện: sân khấu dính (máy tính) hoặc từng màn ngay dưới chữ (điện thoại) ---------- */
  const DEMOS = { res: resDemo, freeze: fzDemo, mon: monDemo, play: playDemo, rep: repDemo };
  /* Mô phỏng nào đổi chiều cao (thẻ xổ ra) gọi refit(màn, phần cao thêm) để sân khấu máy tính co lại cho vừa. */
  let refit = () => {};
  /* chapMorph (bên dưới) gán: dựng phần biến hình của chương NGAY TRƯỚC khi nó sáng lên, để chương nào sáng cũng được biến
     hình từ dáng thường — kể cả khi sáng sớm hơn lúc dựng sẵn (cuộn vào câu chuyện khi màn mở đầu chưa xong, mở link giữa
     trang). Review #303. */
  let morphReady = () => {};
  const stage = $('.stage'), deskMQ = matchMedia('(min-width: 1024px)');
  const screens = {};
  /* Mô phỏng của từng chương dựng LÚC CẦN (#303), không dựng cả năm lúc tải: dựng một mô phỏng là dựng DOM cửa sổ nổi, biểu
     đồ, canvas game, đọc bố cục… — đo trên điện thoại giả lập (CPU ×4): cả năm cùng lúc chặn luồng chính hàng trăm ms đúng
     lúc tiêu đề mở đầu đang nở. Nay: chương tới gần (cách 1,5 màn) thì dựng; còn lại dựng dần lúc rảnh sau màn mở đầu.
     HTML tĩnh đã mang sẵn trạng thái đầu của từng màn nên dựng muộn không đổi thứ người xem thấy. */
  $$('.chap').forEach((c) => {
    const el = $('.screen', c), key = c.dataset.screen;
    const fit = d.createElement('div'); fit.className = 'fit';
    while (el.firstChild) fit.appendChild(el.firstChild);
    el.appendChild(fit);
    screens[key] = { key, el, fit, chap: c, slot: $('.slot', c), blocks: $$('[data-b]', fit), timers: [], seen: false, made: null,
      get demo() { return this.made || (this.made = DEMOS[key](el)); } };
  });
  const prepDemos = (list) => list.forEach((sc) => { void sc.demo; });
  /* Hướng bay vào của từng khối; khi rời đi khối bay tiếp theo hướng ngược lại (OUT). */
  const FROM = { up: { y: 70, s: 0.94 }, left: { x: -150, r: -5, s: 0.96 }, right: { x: 160, r: 4, s: 0.94 }, zoom: { s: 0.84, y: 30 }, fade: { y: 16 } };
  const OUT = { up: { y: -50, s: 0.95 }, left: { x: -110, r: -3, s: 0.96 }, right: { x: 120, r: 3, s: 0.95 }, zoom: { s: 1.05, y: -20 }, fade: { y: -12 } };

  /* offsetWidth/Height không tính transform nên đo được mà không phải gỡ scale cũ. extra = phần cao sắp thêm (thẻ đang
     xổ ra) để co ngay tới cỡ cuối; anim = co mượt (.fit-anim) thay vì đặt thẳng. */
  function fitScreen(sc, extra, anim) {
    if (!deskMQ.matches) { sc.fit.style.transform = ''; return; }
    const H = stage.clientHeight, W = stage.clientWidth, h = sc.fit.offsetHeight + (extra || 0), w = sc.fit.offsetWidth;
    const s = Math.min(1, H / Math.max(1, h), W / Math.max(1, w));
    sc.fit.classList.toggle('fit-anim', !!anim && !reduced);
    sc.fit.style.transform = s < 0.999 ? 'scale(' + s.toFixed(4) + ')' : '';
  }
  refit = (el, extra) => { const sc = Object.values(screens).find((x) => x.el === el); if (sc && active === sc.key) fitScreen(sc, extra, true); };
  function enter(sc, delay) {
    /* Dựng mô phỏng (nếu chưa) TRƯỚC khi đo khung để co sân khấu: mô phỏng thêm cửa sổ nổi, biểu đồ… vào màn. */
    void sc.demo;
    sc.timers.forEach(clearTimeout); sc.timers = [];
    sc.el.classList.add('on');
    fitScreen(sc);
    sc.blocks.forEach((b, i) => {
      const f = FROM[b.dataset.b] || FROM.up;
      if (reduced) { put(b, { x: 0, y: 0, s: 1, r: 0, o: 1 }); return; }
      put(b, Object.assign({ x: 0, y: 0, s: 1, r: 0 }, f, { o: 0 }));
      sc.timers.push(setTimeout(() => go(b, { x: 0, y: 0, s: 1, r: 0, o: 1 }, SPEC.stage), delay + i * 90));
    });
    /* Mô phỏng (game chạy, biểu đồ, nhật ký lệnh, bảng báo cáo trượt lên…) bắt đầu SAU khi khối cuối đã gần chạm chỗ, không
       chồng lên lúc các khối đang bay vào và chương đang sáng (#305, user: "từng hiệu ứng lần lượt thì mượt, đùng một lúc
       ra hết thì khựng"). Trước đây +260 ms: giữa lúc khối thứ hai, thứ ba còn đang bay. Tới giờ mà màn đã không còn hiện
       (điện thoại: cuộn vụt qua; máy tính: chương khác đã sáng) thì thôi — không thì chạy ngầm ngoài màn. */
    sc.timers.push(setTimeout(() => { if (deskMQ.matches ? active === sc.key : sc.vis) sc.demo.start(); },
      reduced ? 0 : delay + Math.max(0, sc.blocks.length - 1) * 90 + 420));
  }
  function exit(sc) {
    sc.timers.forEach(clearTimeout); sc.timers = [];
    if (sc.made) sc.made.stop();
    if (reduced) { sc.el.classList.remove('on'); return; }
    sc.blocks.slice().reverse().forEach((b, i) => sc.timers.push(setTimeout(() => {
      go(b, Object.assign({ x: 0, y: 0, s: 1, r: 0 }, OUT[b.dataset.b] || OUT.up, { o: 0 }), SPEC.exit, SPEC.effects);
    }, i * 35)));
    sc.timers.push(setTimeout(() => { if (active !== sc.key) sc.el.classList.remove('on'); }, 420));
  }
  let active = null;
  function activate(key) {
    if (active === key || !deskMQ.matches) return;
    const prev = active && screens[active];
    active = key;
    /* Chương đang xem sáng lên, các chương khác lùi lại; ánh nền sau sân khấu đổi tông theo chương. */
    morphReady(screens[key].chap);
    Object.values(screens).forEach((sc) => sc.chap.classList.toggle('chap-on', sc.key === key));
    pulseMark(screens[key]);
    stage.dataset.tone = key;
    if (prev) exit(prev);
    enter(screens[key], prev ? 230 : 0);
  }

  /* Huy hiệu hình khối trên tên chương đổi dáng một nhịp khi chương sáng lên (shapes() bên dưới gắn cryoPulse). */
  const pulseMark = (sc) => { const m = sc && $('.cm-shape', sc.chap); if (m && m.cryoPulse && !reduced) m.cryoPulse(); };
  let bandIO = null, stageIO = null, slotIO = null, chapIO = null;
  function place() {
    const desk = deskMQ.matches;
    [bandIO, stageIO, slotIO, chapIO].forEach((o) => o && o.disconnect());
    Object.values(screens).forEach((sc) => {
      sc.timers.forEach(clearTimeout); sc.timers = []; if (sc.made) sc.made.stop();
      sc.el.classList.remove('on'); sc.chap.classList.remove('chap-on');
      const target = desk ? stage : sc.slot;
      if (sc.el.parentNode !== target) target.appendChild(sc.el);
      sc.fit.style.transform = '';
      sc.blocks.forEach((b) => put(b, { x: 0, y: 0, s: 1, r: 0, o: desk ? 1 : (sc.seen || reduced ? 1 : 0) }));
    });
    active = null;
    if (desk) {
      /* Mỗi lần dải giữa màn đổi (chương vào HAY ra), chọn lại chương đang nằm ngay giữa màn. Bản cũ chỉ bật chương vừa
         VÀO dải: ranh hai chương nằm trong dải thì chương dưới vào trước, rồi vuốt ngược lên chương trên chưa từng rời dải
         nên không có sự kiện nào → nó kẹt mờ (user #302: "vuốt lên lại để xem thì nó vẫn bị mờ"). */
      const pick = () => {
        const mid = innerHeight / 2;
        const hit = Object.values(screens).find((sc) => { const r = sc.chap.getBoundingClientRect(); return r.top <= mid && r.bottom > mid; });
        if (hit) activate(hit.key);
      };
      bandIO = new IntersectionObserver(pick, { rootMargin: '-49% 0px -49% 0px' });
      Object.values(screens).forEach((sc) => bandIO.observe(sc.chap));
      stageIO = new IntersectionObserver((es) => es.forEach((e) => {
        if (e.isIntersecting && !active) {
          /* Chưa chương nào qua giữa màn hình: hiện chương gần nhất theo vị trí cuộn. */
          const first = Object.values(screens).find((sc) => sc.chap.getBoundingClientRect().bottom > innerHeight * 0.5) || screens.res;
          activate(first.key);
        }
      }), { threshold: 0.15 });
      stageIO.observe($('.story-stage'));
    } else {
      slotIO = new IntersectionObserver((es) => es.forEach((e) => {
        const sc = screens[e.target.dataset.key];
        sc.vis = e.isIntersecting;
        if (e.isIntersecting) {
          if (!sc.seen) { sc.seen = true; enter(sc, 0); } else sc.demo.start();
        } else if (sc.made) sc.made.stop();
      }), { threshold: 0.22 });
      Object.values(screens).forEach((sc) => { sc.el.dataset.key = sc.key; slotIO.observe(sc.el); });
      /* Điện thoại không có sân khấu dính: chương sáng lên (số nền + huy hiệu) khi phần chữ của nó tới giữa màn hình. */
      chapIO = new IntersectionObserver((es) => es.forEach((e) => {
        const sc = screens[e.target.closest('.chap').dataset.screen];
        /* Sáng rồi thì giữ: điện thoại không làm mờ chương cũ, và biến hình trục chữ (số nền, tên chương) chỉ chạy lần đầu —
           cuộn qua lại không dựng lại phông cỡ lớn mỗi lượt. */
        if (!e.isIntersecting || sc.chap.classList.contains('chap-on')) return;
        morphReady(sc.chap); pulseMark(sc); sc.chap.classList.add('chap-on');
      }), { rootMargin: '-30% 0px -30% 0px' });
      Object.values(screens).forEach((sc) => chapIO.observe($('.chap-in', sc.chap)));
    }
  }
  place();
  deskMQ.addEventListener('change', place);
  if ('IntersectionObserver' in window) {
    const near = new IntersectionObserver((es) => es.forEach((e) => {
      if (!e.isIntersecting) return;
      near.unobserve(e.target);
      /* Chưa xong màn mở đầu thì chờ (cuộn thẳng tới chương thì enter() tự dựng ngay khi cần). */
      afterIntro(() => prepDemos(Object.values(screens).filter((sc) => sc.chap === e.target)));
    }), { rootMargin: '150% 0px' });
    Object.values(screens).forEach((sc) => near.observe(sc.chap));
  }
  afterIntro(() => idleEach(Object.values(screens), (sc) => { void sc.demo; }));
  /* Phần tử khuất khỏi màn → hoạt ảnh CSS chạy mãi của nó tạm dừng (site.css .off-view): cả phần câu chuyện (quầng sau
     chương), TỪNG chương (điện thoại giữ mọi chương đã sáng → năm quầng cùng trôi), đầu trang (ánh sau thẻ trong điện
     thoại). Hoạt ảnh chạy trên compositor vẫn được tính lại kiểu ở mỗi khung luồng chính (đo #305: ánh đầu trang 584 lần
     khi cuộn qua cả trang dù đã khuất từ lâu). */
  if ('IntersectionObserver' in window) {
    const offIO = new IntersectionObserver((es) => es.forEach((e) => e.target.classList.toggle('off-view', !e.isIntersecting)));
    [$('.story'), $('.hero'), ...$$('.chap')].forEach((el) => el && offIO.observe(el));
  }
  let rT = 0;
  addEventListener('resize', () => { clearTimeout(rT); rT = setTimeout(() => { if (active) fitScreen(screens[active]); }, 120); });
  refreshers.push(() => { if (active) fitScreen(screens[active]); });

  /* ---------- Hoàn tác ---------- */
  (function ledger() {
    const lg = $('.ledger'); if (!lg) return;
    const rows = { res: $('[data-k="res"] .lg-v', lg), hz: $('[data-k="hz"] .lg-v', lg), fz: $('[data-k="fz"] .lg-v', lg) };
    const mk = (fn) => { const s = new Spring(0, 0.001, null); s.owner = owner(() => fn(s.x)); return s; };
    const sp = {
      res: mk((u) => { rows.res.textContent = Math.round(lerp(882, 1260, u)) + ' × ' + Math.round(lerp(1960, 2800, u)); }),
      hz: mk((u) => { rows.hz.textContent = Math.round(lerp(60, 120, u)) + ' Hz'; }),
      fz: mk((u) => { rows.fz.textContent = String(Math.round(lerp(10, 0, u))); }),
    };
    $$('.lg-ok', lg).forEach((c, i) => { c.style.transitionDelay = (i * 110) + 'ms'; });
    let state = 'in', auto = true;
    const set = (s) => {
      state = s; lg.dataset.state = s;
      const u = s === 'out' ? 1 : 0;
      ['res', 'hz', 'fz'].forEach((k, i) => setTimeout(() => sp[k].to(u, SPEC.smooth), reduced ? 0 : i * 110));
    };
    $('.lg-btn', lg).addEventListener('click', () => { auto = false; set(state === 'in' ? 'out' : 'in'); });
    new IntersectionObserver((es, o) => es.forEach((e) => {
      if (!e.isIntersecting) return;
      o.disconnect();
      setTimeout(() => { if (auto) set('out'); }, reduced ? 0 : 900);
    }), { threshold: 0.5 }).observe(lg);
  })();

  /* ---------- Hình khối M3 Expressive (số bước Shizuku, huy hiệu PRO): đổi dáng khi rê/chạm ---------- */
  (function shapes() {
    const DEF = [[4, 0.14, 8, 0.07, 45], [6, 0.1, 12, 0.05, 30], [9, 0.075, 4, 0.13, 40], [12, 0.055, 8, 0.085, 22]];
    const P = 120;
    const radii = (n, a) => { const r = []; const R = 48 / (1 + a); for (let i = 0; i < P; i++) r.push(R * (1 + a * Math.cos(n * (i / P) * Math.PI * 2))); return r; };
    $$('.shape').forEach((el) => {
      const def = DEF[+el.dataset.shape] || DEF[0];
      const A = radii(def[0], def[1]), B = radii(def[2], def[3]), path = $('path', el), svg = $('svg', el);
      const u = new Spring(0, 0.001, null);
      u.owner = owner(() => {
        let p = '';
        for (let i = 0; i < P; i++) {
          const t = (i / P) * Math.PI * 2, r = lerp(A[i], B[i], u.x);
          p += (i ? 'L' : 'M') + (50 + r * Math.cos(t)).toFixed(2) + ' ' + (50 + r * Math.sin(t)).toFixed(2);
        }
        path.setAttribute('d', p + 'Z');
        svg.style.transform = 'rotate(' + (u.x * def[4]).toFixed(2) + 'deg)';
      });
      u.set(0);
      const host = el.closest('.step, .plan') || el;
      host.addEventListener('pointerenter', () => u.to(1, SPEC.spatial));
      host.addEventListener('pointerleave', () => u.to(0, SPEC.spatial));
      /* fx.js gọi khi đường tiến độ chạm tới bước này: đổi dáng một nhịp rồi về. */
      el.cryoPulse = () => { u.to(1, SPEC.m3FastSpatial); setTimeout(() => { if (!host.matches(':hover')) u.to(0, SPEC.spatial); }, 520); };
    });
  })();

  /* ---------- Chương sáng lên: số nền + chữ nhấn của tên chương biến hình ---------- */
  /* User #302 vòng 5: "lag và chậm quá". Bản cũ đổi trục phông bằng CSS steps(14)/steps(12) trong 1,1 s / 0,9 s: mỗi giá trị
     trục mới là Chrome dựng một bản phông mới (đo: ~2–4 ms/khung trên máy tính, ×4 CPU ~16 ms), nên đã chia nấc — mà 13
     nấc/giây thì giật. Nay:
     - số nền là SVG vẽ từ nét thật của phông ở 9 mốc trục (assets/numerals.js), nội suy nét theo lò xo: mượt ở mọi tần số
       quét, không dựng bản phông nào;
     - chữ nhấn tên chương đi theo BẢNG nấc cố định: Chrome giữ bản phông đã dựng và dùng lại (đo: 31 nấc lần đầu 68 ms, lần
       sau 6–11 ms); lúc rảnh dựng sẵn cả bảng bằng chữ ẩn nên lần đầu cũng rẻ. */
  (function chapMorph() {
    const chaps = $$('.chap'); if (!chaps.length) return;
    const parts = [];

    /* Số nền. Gốc toạ độ: đầu chữ số đầu, chân chữ; đơn vị phông (upm 2000), y hướng xuống. */
    const NUM = window.CryoNum, G = NUM && NUM.g, K = NUM && NUM.k, UPM = 2000, LS = -0.05 * UPM;
    /* Lò xo nảy quá 1 thì nét đi tiếp theo đoạn cuối (đậm/nghiêng thêm chút); dưới 0 thì giữ dáng mảnh nhất. */
    const seg = (u) => { const f = clamp(u, 0, 1.08) * (K - 1), j = Math.min(Math.floor(f), K - 2); return [j, f - j]; };
    const advAt = (g, j, t) => g.a[j] + (g.a[j + 1] - g.a[j]) * t;
    const pathAt = (g, j, t, dx) => {
      const A = g.p[j], B = g.p[j + 1]; let s = '', n = 0;
      for (const c of g.c) {
        s += c; if (c === 'Z') continue;
        for (let q = c === 'Q' ? 2 : 1; q > 0; q--, n += 2) s += Math.round(A[n] + (B[n] - A[n]) * t + dx) + ' ' + Math.round(A[n + 1] + (B[n + 1] - A[n + 1]) * t) + ' ';
      }
      return s;
    };
    /* Khung vẽ chung cho mọi số, cả căn trái (máy tính) lẫn căn phải (điện thoại): quét mọi mốc + đoạn vượt của lò xo.
       Số chương có dạng "0N" (01–05): mép trái lấy từ nét "0", phần nhô quá bước tiến lấy từ chữ số sau. Thêm số dạng
       khác (vd. "10") thì phải quét thêm cặp đó — chương nào thiếu dữ liệu nét vẫn tự về số chữ cũ. */
    let box = null, boxDone = false;
    const getBox = () => {
      if (boxDone || !G) return box;
      boxDone = true;
      let x0 = 0, x1 = 0, y0 = 0, y1 = 0, XR = 0;
      const frames = (g) => g.p.concat([g.p[K - 1].map((v, i) => v + (v - g.p[K - 2][i]) * 0.64)]);
      Object.keys(G).forEach((ch) => {
        if (ch === '0') return;
        const a = frames(G['0']), b = frames(G[ch]);
        for (let j = 0; j <= K; j++) {
          const jj = Math.min(j, K - 1), w0 = G['0'].a[jj] + LS, W = w0 + G[ch].a[jj] + LS;
          XR = Math.max(XR, W);
          a[j].forEach((v, i) => { if (i & 1) { y0 = Math.min(y0, v); y1 = Math.max(y1, v); } else x0 = Math.min(x0, v); });
          b[j].forEach((v, i) => { if (i & 1) { y0 = Math.min(y0, v); y1 = Math.max(y1, v); } else x1 = Math.max(x1, v + w0 - W); });
        }
      });
      const P = 60;
      return (box = { x0: x0 - P, y0: y0 - P, x1: XR + x1 + P, y1: y1 + P, XR });
    };
    const em = (v) => (v / UPM).toFixed(4) + 'em';
    const alignEnd = () => !deskMQ.matches;

    /* Chữ nhấn tên chương: 8 nấc cố định (thay vì 24 + 234 span fontWarmer gây ép bố cục 400+ ms lúc rảnh). */
    const XN = 8, AX = ['wght', 'wdth', 'slnt', 'ROND'];
    const fvOf = (cs) => { const o = { wght: parseFloat(cs.fontWeight) || 400, wdth: 100, slnt: 0, ROND: 0 }; cs.fontVariationSettings.replace(/["'](\w{4})["']\s+(-?[\d.]+)/g, (_, k, v) => { o[k] = +v; }); return o; };
    /* Mẫu đo đặt trong một khung .chap GIẢ (ẩn, không sáng): chữ data-x ở đó mang đúng dáng thường của CSS
       (.js .chap:not(.chap-on) …); ba chữ .x-* thì mang dáng nhấn. Khung giả nên không phụ thuộc chương nào đang sáng —
       bảng được tính lúc cần (#303), khi đó có thể đã có chương sáng. */
    let TB = null;
    const table = () => {
      if (TB) return TB;
      const host = d.createElement('div'); host.className = 'chap'; host.setAttribute('aria-hidden', 'true');
      host.style.cssText = 'position:absolute;visibility:hidden;left:0;top:0;width:0;height:0;min-height:0;padding:0;overflow:hidden';
      const probe = d.createElement('span'); probe.className = 'h3';
      probe.innerHTML = '<span data-x="p">a</span><span class="x-c">a</span><span class="x-t">a</span><span class="x-w">a</span>';
      host.appendChild(probe); d.body.appendChild(host);
      const pcs = getComputedStyle(probe), pfs = parseFloat(pcs.fontSize) || 1, ps = getComputedStyle($('[data-x="p"]', probe));
      const plain = fvOf(ps), plainLs = (parseFloat(ps.letterSpacing) || 0) / pfs;
      TB = {};
      ['c', 't', 'w'].forEach((s) => {
        const cs = getComputedStyle($('.x-' + s, probe)), e = fvOf(cs), ls = (parseFloat(cs.letterSpacing) || 0) / pfs;
        TB[s] = [];
        for (let k = 0; k <= XN; k++) {
          const u = k / XN;
          TB[s].push({
            fv: AX.map((a) => "'" + a + "' " + +lerp(plain[a], e[a], u).toFixed(a === 'wght' ? 0 : 1)).join(', '),
            ls: lerp(plainLs, ls, u).toFixed(4) + 'em',
          });
        }
      });
      host.remove();
      return TB;
    };

    /* Dựng phần biến hình của MỘT chương — lúc chương tới gần (cách 1,5 màn) hoặc lúc rảnh sau màn mở đầu (#303). */
    const setup = (chap) => {
      if (chap.cryoMorph) return;
      const i = chaps.indexOf(chap), TB = table(), box = getBox();
      const p = chap.cryoMorph = { chap, on: chap.classList.contains('chap-on') };
      /* Số nền SVG — thiếu dữ liệu nét cho chữ số nào thì giữ số chữ cũ (CSS steps). */
      const bg = $('.chap-bg', chap), str = bg && bg.textContent.trim();
      if (box && /^0[1-9]$/.test(str || '') && G[str[1]]) {
        const svg = d.createElementNS('http://www.w3.org/2000/svg', 'svg');
        svg.setAttribute('class', 'chap-num'); svg.setAttribute('aria-hidden', 'true'); svg.setAttribute('focusable', 'false');
        svg.setAttribute('viewBox', [box.x0, box.y0, box.x1 - box.x0, box.y1 - box.y0].join(' '));
        svg.innerHTML = '<defs><linearGradient id="cn-g' + i + '" gradientUnits="userSpaceOnUse"><stop offset=".15" class="cn-a"/><stop offset=".6" class="cn-b"/><stop offset=".92" class="cn-c"/></linearGradient></defs><path fill="url(#cn-g' + i + ')"/>';
        svg.style.cssText = '--w:' + em(box.x1 - box.x0) + ';--h:' + em(box.y1 - box.y0) + ';--x0:' + em(box.x0) + ';--y0:' + em(box.y0) + ';--xr:' + em(box.x1 - box.XR);
        bg.after(svg); chap.classList.add('cn');
        const path = $('path', svg), grad = $('linearGradient', svg), gs = [...str].map((c) => G[c]);
        const width = (j, t) => gs.reduce((w, g) => w + advAt(g, j, t) + LS, 0);
        let end = null;
        const n = new Spring(p.on ? 1 : 0, 0.001, null);
        n.owner = owner(() => {
          const [j, t] = seg(n.x), e = alignEnd();
          if (e !== end) {
            /* Dải màu phủ hộp chữ cũ (165°, lề trong .1/.34em, cao 1,14em, chân chữ cách đỉnh hộp .96em) ở dáng đậm. */
            end = e;
            const W = width(K - 2, 1), ox = e ? box.XR - W : 0, bx = ox - 0.1 * UPM, bw = W + 0.44 * UPM, by = -0.96 * UPM, bh = 1.14 * UPM;
            const sx = Math.sin(165 * Math.PI / 180), sy = -Math.cos(165 * Math.PI / 180), L = bw * Math.abs(sx) + bh * Math.abs(sy);
            const cx = bx + bw / 2, cy = by + bh / 2;
            grad.setAttribute('x1', (cx - sx * L / 2).toFixed(0)); grad.setAttribute('y1', (cy - sy * L / 2).toFixed(0));
            grad.setAttribute('x2', (cx + sx * L / 2).toFixed(0)); grad.setAttribute('y2', (cy + sy * L / 2).toFixed(0));
          }
          let x = e ? box.XR - width(j, t) : 0, s = '';
          gs.forEach((g) => { s += pathAt(g, j, t, x); x += advAt(g, j, t) + LS; });
          path.setAttribute('d', s);
        });
        n.set(n.x);
        p.num = n;
        deskMQ.addEventListener('change', () => n.touch());
      }
      /* Chữ nhấn tên chương (cả hai thứ tiếng). Lò xo chạy liên tục, trục đổi theo nấc của bảng. fx.js có thể tách tên chương
         thành chữ cái (phình theo con trỏ) và dựng lại các span chữ nhấn (#303) — khi đó nó gọi p.redo() để tìm lại span và
         ghi lại nấc hiện tại. Biến hình bắt đầu / xong thì báo cho fx.js (cryo:morph / cryo:morphed). */
      const xsNow = () => $$('.h3 [data-x]', chap).filter((el) => TB[el.dataset.x]);
      let xs = xsNow();
      if (xs.length) {
        let last = -1;
        xs.forEach((el) => el.classList.add('xm'));
        const h = new Spring(p.on ? 1 : 0, 0.001, null);
        h.owner = owner(() => {
          const k = Math.round(clamp(h.x, 0, 1) * XN);
          if (k !== last) {
            last = k;
            xs.forEach((el) => { const v = TB[el.dataset.x][k]; el.style.fontVariationSettings = v.fv; el.style.letterSpacing = v.ls; });
          }
          if (p.moving && h.x === h.t) {
            p.moving = false; chap.dispatchEvent(new CustomEvent('cryo:morphed', { detail: h.t === 1 }));
            /* Biến hình xong, chờ thêm 0,9 s rồi trả lớp. */
            clearTimeout(p.layerT); p.layerT = setTimeout(() => { if (!p.moving) chap.classList.remove('morphing'); }, 900);
          }
        });
        h.set(h.x);
        p.head = h;
        p.redo = () => { xs = xsNow(); xs.forEach((el) => el.classList.add('xm')); last = -1; h.touch(); };
      }
      p.go = (on) => {
        if (p.num) p.num.to(on ? 1 : 0, on ? SPEC.m3SlowSpatial : SPEC.m3Spatial);
        if (p.head) {
          /* Trong lúc biến hình: tên chương có lớp riêng (.chap.morphing, site.css) — đổi nét mỗi khung mà nằm chung mảng
             ảnh thì vẽ lại cả vùng quanh nó (xem liveLayer trong fx.js). */
          if (!p.moving) { p.moving = true; clearTimeout(p.layerT); if (!reduced) chap.classList.add('morphing'); chap.dispatchEvent(new CustomEvent('cryo:morph')); }
          p.head.to(on ? 1 : 0, on ? SPEC.m3SlowSpatial : SPEC.m3Spatial);
        }
      };
      parts.push(p);
    };
    morphReady = setup;
    if ('IntersectionObserver' in window) {
      const near = new IntersectionObserver((es) => es.forEach((e) => {
        if (!e.isIntersecting) return;
        near.unobserve(e.target);
        /* Chờ màn mở đầu xong; chương nào sáng sớm hơn thì morphReady đã dựng nó ngay trước lúc sáng. */
        afterIntro(() => setup(e.target));
      }), { rootMargin: '150% 0px' });
      chaps.forEach((c) => near.observe(c));
    } else chaps.forEach(setup);
    afterIntro(() => idleEach(chaps, setup));
    const watch = new MutationObserver(() => parts.forEach((p) => {
      const on = p.chap.classList.contains('chap-on');
      if (on !== p.on) { p.on = on; p.go(on); }
    }));
    chaps.forEach((c) => watch.observe(c, { attributes: true, attributeFilter: ['class'] }));

    /* Dựng sẵn các bản phông của bảng nấc lúc rảnh: mỗi nấc một chữ ẩn cùng cỡ (.h3) chứa đủ ký tự của các chữ nhấn (để
       đủ cả bộ phông latin lẫn tiếng Việt). Vài nấc mỗi lượt rảnh, đọc offsetWidth để bố cục (= dựng phông) ngay lúc đó. */
    if (reduced) return;
    /* Mỗi lượt rảnh MỘT nấc (#303: bản cũ dựng nhiều nấc một lượt, mỗi nấc là một lần bố cục + dựng phông, lượt rảnh bị
       kéo dài quá hạn), chỉ sau màn mở đầu và không chen vào lúc đang cuộn (idleEach). */
    const xsAll = $$('.chap .h3 [data-x]').filter((el) => ['c', 't', 'w'].includes(el.dataset.x));
    if (!xsAll.length) return;
    /* Chỉ chữ của thứ tiếng ĐANG xem (#305): gộp cả hai thứ tiếng thì xem tiếng Anh mà chữ Việt (ă, đ…) kéo thêm phần phông
       latin-ext 147 KB; tải xong là đo lại toàn bộ chữ của trang (~100 ms bố cục + ~160 ms lớp, đo bản 0e24c0a: phông tải
       muộn ở giây thứ ~3,9). Đổi tiếng thì dựng sẵn thêm cho tiếng mới. */
    const chars = () => [...new Set(xsAll.filter((el) => { const l = el.closest('[lang]'); return !l || l.lang === lang(); })
      .map((el) => el.textContent).join('').replace(/\s/g, ''))].join('');
    afterIntro(() => {
      const TB = table();
      const fvs = [...new Set(xsAll.map((el) => el.dataset.x))].flatMap((s) => TB[s].map((v) => v.fv));
      const warm = fontWarmer();
      /* .h3 = đúng cỡ chữ của tên chương. */
      const start = () => { const t = chars(); if (t) warm.add(fvs.map((fv) => ({ cls: 'h3', css: 'font-variation-settings:' + fv, t }))); };
      start();
      refreshers.push(() => setTimeout(start, 900));
    });
  })();

  /* Bỏ dựng sẵn hàng trăm span ẩn (.xm-warm + void offsetWidth gây >400 ms layout spike lúc rảnh). */
  function fontWarmer() {
    return { add() {} };
  }

  /* ---------- Giao diện hướng dẫn & Thiết lập riêng từng game (#guide) ---------- */
  (function guideDemo() {
    const phone = $('#onb-demo');
    if (phone) {
      const STEPS = [
        {
          step: '01 / 14', accent: 'primary', ic: 'rocket_launch',
          vi: {
            t: 'Chào mừng đến với Cryo',
            s: 'Hai phút làm quen: mỗi tính năng làm gì và nằm ở đâu.',
            b: ['Vuốt lên hoặc bấm Tiếp theo để xem từng tính năng.', 'Ngôn ngữ, màu chủ đề và báo cáo lần chơi nằm ở tab Thiết lập.', 'Xem lại bất cứ lúc nào ở Thiết lập › Khám phá Cryo.'],
          },
          en: {
            t: 'Welcome to Cryo',
            s: 'A two-minute tour: what each feature does and where to find it.',
            b: ['Swipe up or tap Next to step through each feature.', 'Language, theme color and play reports live in the Settings tab.', 'Reopen anytime under Settings › Explore Cryo.'],
          },
        },
        {
          step: '02 / 14', accent: 'green', ic: 'verified_user',
          vi: {
            t: 'Bước 1 — Kích hoạt Shizuku',
            s: 'Tab Thiết lập › Kết nối & chạy nền.',
            b: ['Cài Shizuku từ CH Play và khởi động bằng Gỡ lỗi không dây (Android 11+).', 'Vào Thiết lập › Kết nối & chạy nền, chạm dòng Shizuku và đồng ý.', 'Cho phép các dòng về pin để máy không đóng Cryo giữa lúc chơi.'],
            note: ['tip', 'Không có Shizuku thì độ phân giải game, đóng băng app và khoá 60 Hz đều tắt.'],
          },
          en: {
            t: 'Step 1 — Activate Shizuku',
            s: 'Settings tab › Connection & background.',
            b: ['Install Shizuku from Google Play and start it via Wireless debugging (Android 11+).', 'Open Settings › Connection & background, tap Shizuku and allow.', 'Allow the battery rows so your phone does not stop Cryo mid-game.'],
            note: ['tip', 'Without Shizuku, game resolution, app freezing and 60 Hz lock stay off.'],
          },
        },
        {
          step: '04 / 14', accent: 'primary', ic: 'layers',
          vi: {
            t: 'Độ phân giải game',
            s: 'Tab Hiệu năng. Game vẽ ít điểm ảnh hơn.',
            b: ['Chọn 30, 50, 70, 85 hoặc 100%, hoặc kéo thanh trượt. Mức 70% là điểm bắt đầu tốt.', 'Cách 1 — Bộ đệm game (Android 13+): chỉ hình của game thu nhỏ, giao diện máy vẫn nét.', 'Cách 2 — Toàn màn hình (ADB): dự phòng cho máy cũ hoặc game bỏ qua Bộ đệm game.'],
            note: ['warn', 'Với Bộ đệm game, hãy tắt hẳn game rồi mở lại sau khi đổi mức.'],
          },
          en: {
            t: 'Game resolution',
            s: 'Performance tab. Your game draws fewer pixels.',
            b: ['Pick 30, 50, 70, 85 or 100%, or drag the slider. 70% is a good place to start.', 'Method 1 — Game buffer (Android 13+): only the game renders lower; phone UI stays sharp.', 'Method 2 — Whole display (ADB): fallback for older Android or games that ignore Game buffer.'],
            note: ['warn', 'With Game buffer, fully close the game and reopen it after a change.'],
          },
        },
        {
          step: '08 / 14', accent: 'secondary', ic: 'sports_esports',
          vi: {
            t: 'Không gian chơi game',
            s: 'Đầu tab Tổng quan — game của bạn, chạm là chơi.',
            b: ['Game bạn tích hiện ở đây, game mở gần nhất đứng đầu (dùng được cả khi chưa có Shizuku).', 'Chỉnh thiết lập riêng cho từng game: tỉ lệ phân giải, mức Focus L1–L4, 60 Hz, DND.', 'Nhấn giữ một game để thêm lối tắt ra màn hình chính.'],
            note: ['tip', 'Báo cáo lần chơi lưu trên máy bạn, không gửi dữ liệu đi đâu cả.'],
          },
          en: {
            t: 'Your gaming space',
            s: 'Top of the Overview tab — your games, one tap away.',
            b: ['Your ticked games appear here with the most recent first (works even without Shizuku).', 'Set per-game overrides: render scale, Focus L1–L4, 60 Hz and DND.', 'Long-press any game to place a shortcut on your home screen.'],
            note: ['tip', 'Play reports stay on your device and are never sent anywhere.'],
          },
        },
        {
          step: '09 / 14', accent: 'cyan', ic: 'ac_unit',
          vi: {
            t: 'Focus Mode (đóng băng app nền)',
            s: 'Tab Hiệu năng › Trong khi chơi game.',
            b: ['Khi bạn mở game trong danh sách, các app nền chưa ghim sẽ bị đóng băng.', 'Chọn 4 mức: Nhẹ (L1), Vừa (L2), Mạnh (L3) hoặc Tối đa (L4).', 'Thoát game là mọi app được rã đông tự động.'],
            note: ['warn', 'Hãy ghim app nhắn tin, báo thức và ngân hàng để Focus Mode chừa chúng ra.'],
          },
          en: {
            t: 'Focus Mode (freeze background apps)',
            s: 'Performance tab › During your game.',
            b: ['When a listed game opens, unpinned background apps are frozen.', 'Pick from 4 levels: Light (L1), Medium (L2), Strong (L3) or Extreme (L4).', 'Leave the game and everything unfreezes automatically.'],
            note: ['warn', 'Pin your messaging, alarm and banking apps so Focus Mode skips them.'],
          },
        },
        {
          step: '10 / 14', accent: 'purple', ic: 'bedtime',
          vi: {
            t: 'Cửa sổ theo dõi & Màn hình AFK',
            s: 'Tab Tổng quan › Thao tác nhanh.',
            b: ['Cửa sổ nổi hiển thị RAM, nhiệt pin (và CPU/GPU khi có Shizuku), kéo đi đâu cũng được.', 'Màn hình AFK phủ nền đen làm tối màn trong khi game vẫn chạy; chạm hai lần để mở lại.', 'Đừng bấm nút nguồn khi treo AFK: máy sẽ ngủ và Android tạm dừng game.'],
          },
          en: {
            t: 'Floating monitor & AFK screen',
            s: 'Overview tab › At your fingertips.',
            b: ['Floating window shows free RAM and battery temp (plus CPU/GPU with Shizuku), draggable anywhere.', 'AFK screen places a black overlay while the game keeps running; double-tap to wake.', 'Do not press the power button: the phone sleeps and Android pauses your game.'],
          },
        },
        {
          step: '14 / 14', accent: 'green', ic: 'check',
          vi: {
            t: 'Bạn đã sẵn sàng',
            s: 'Ba bước để thiết lập game đầu tiên.',
            b: ['Kết nối Shizuku ở Thiết lập › Kết nối & chạy nền.', 'Chọn game ở Game được tối ưu và đặt mức Bộ đệm game 70%.', 'Nhấn giữ bất kỳ công tắc nào để đọc lại hướng dẫn chi tiết bất cứ lúc nào.'],
          },
          en: {
            t: 'You are ready',
            s: 'Three steps to set up your first game.',
            b: ['Connect Shizuku under Settings › Connection & background.', 'Pick your game under Games to optimize and start Game buffer at 70%.', 'Long-press any control inside Cryo to reread its feature guide anytime.'],
          },
        },
      ];
      let idx = 0;
      const chip = $('#onb-chip'), ic = $('#onb-ic'), h = $('#onb-h'), sub = $('#onb-sub');
      const list = $('#onb-list'), note = $('#onb-note'), rail = $('#onb-rail');
      const back = $('#onb-back'), next = $('#onb-next'), nextLbl = $('#onb-next-lbl'), nextIc = $('#onb-next-ic');
      const themeBtn = $('#onb-theme'), skipBtn = $('#onb-skip');
      const dots = STEPS.map((_, i) => {
        const b = d.createElement('button');
        b.type = 'button'; b.setAttribute('role', 'tab');
        b.setAttribute('aria-label', 'Step ' + (i + 1));
        b.addEventListener('click', () => { idx = i; render(); });
        rail.appendChild(b);
        return b;
      });
      function render() {
        const s = STEPS[idx], copy = s[lang()], last = idx === STEPS.length - 1;
        phone.dataset.accent = s.accent;
        chip.textContent = s.step;
        ic.textContent = s.ic;
        h.textContent = copy.t;
        sub.textContent = copy.s;
        list.textContent = '';
        copy.b.forEach((line) => { const li = d.createElement('li'); li.textContent = line; list.appendChild(li); });
        if (copy.note) { note.hidden = false; note.dataset.kind = copy.note[0]; note.textContent = copy.note[1]; }
        else note.hidden = true;
        dots.forEach((b, i) => b.setAttribute('aria-selected', String(i === idx)));
        back.disabled = idx === 0;
        nextLbl.textContent = last ? (lang() === 'vi' ? 'Bắt đầu dùng' : 'Get started') : (lang() === 'vi' ? 'Tiếp theo' : 'Next');
        nextIc.textContent = last ? 'check' : 'chevron_right';
        skipBtn.style.visibility = last ? 'hidden' : '';
      }
      back.addEventListener('click', () => { if (idx > 0) { idx--; render(); } });
      next.addEventListener('click', () => { idx = idx < STEPS.length - 1 ? idx + 1 : 0; render(); });
      skipBtn.addEventListener('click', () => { idx = STEPS.length - 1; render(); });
      themeBtn.addEventListener('click', () => {
        const light = phone.dataset.mode !== 'light';
        phone.dataset.mode = light ? 'light' : 'dark';
        themeBtn.setAttribute('aria-pressed', String(light));
        $('.ms', themeBtn).textContent = light ? 'dark_mode' : 'light_mode';
      });
      refreshers.push(render);
      render();
    }

    const fgWrap = $('#fg-demo');
    if (fgWrap) {
      const GUIDES = {
        res: {
          ic: 'layers',
          vi: {
            t: 'Độ phân giải game (Bộ đệm game)',
            tag: 'Dùng tính năng hạ độ phân giải có sẵn trong Game Mode của Android cho đúng game bạn chọn.',
            blocks: [
              ['good', 'check_circle', 'GIÚP GÌ', ['GPU vẽ ít điểm ảnh hơn mỗi khung hình.', 'Thanh trạng thái, menu và các app khác vẫn giữ nguyên độ nét.']],
              ['limit', 'cancel', 'GIỚI HẠN', ['Khung hình hay độ nóng đổi bao nhiêu tuỳ game và tuỳ máy.', 'Một số game online có chống gian lận bỏ qua Bộ đệm game.']],
              ['how', 'tune', 'CÁCH HOẠT ĐỘNG', ['Áp riêng cho game đã tích trong Game được tối ưu.', 'Có hiệu lực ngay từ lần mở game tiếp theo.']],
              ['warn', 'warning', 'LƯU Ý QUAN TRỌNG', ['Cần Shizuku và Android 13+ để hoạt động ổn định nhất.', 'Hãy tắt hẳn game rồi mở lại sau khi đổi tỉ lệ.']],
            ],
          },
          en: {
            t: 'Game resolution (Game buffer)',
            tag: 'Uses Android Game Mode downscaling only for the games you pick.',
            blocks: [
              ['good', 'check_circle', 'WHAT IT HELPS WITH', ['GPU draws fewer pixels per frame.', 'Status bar, menus and other apps stay sharp.']],
              ['limit', 'cancel', 'LIMITS', ['How much frame rate or heat changes depends on the game and phone.', 'Some online games with anti-cheat ignore Game buffer.']],
              ['how', 'tune', 'HOW IT WORKS', ['Applies only to games ticked under Games to optimize.', 'Takes effect the next time the game launches.']],
              ['warn', 'warning', 'IMPORTANT NOTES', ['Needs Shizuku; recommended on Android 13 and newer.', 'Fully close and reopen the game after changing scale.']],
            ],
          },
        },
        focus: {
          ic: 'ac_unit',
          vi: {
            t: 'Focus Mode (đóng băng app nền)',
            tag: 'Tạm dừng các ứng dụng nền chưa ghim trong lúc game bạn chọn đang mở, tự rã đông khi bạn thoát.',
            blocks: [
              ['good', 'check_circle', 'GIÚP GÌ', ['L1 nén RAM nền vào zRAM và chặn mạng nền (kèm Wi-Fi nền trong Focus Mode trên máy hỗ trợ) mà không đóng app.', 'Từ L2 trở lên đóng hẳn và ngắt mạng khi đang đóng băng; bạn tự mở app thì app có mạng lại tới khi rời app.']],
              ['limit', 'cancel', 'GIỚI HẠN', ['Không gỡ dữ liệu app và không đụng tới app đang hiện trên màn hình.', 'App hệ thống tự bật lại (trợ lý mặc định, bàn phím…) hiện nhãn Hệ thống giữ chạy thay vì bị đóng lặp; có nút bỏ vai trò trợ lý và rã đông trả lại.']],
              ['how', 'tune', 'CÁCH HOẠT ĐỘNG', ['Gửi lệnh qua Shizuku khi vào game và ghi bản ghi rã đông an toàn; L4 hỗ trợ cả app ROM đã cập nhật.', 'Rời game hoặc gỡ Cryo khi Shizuku chạy đều tự rã đông lại.']],
              ['warn', 'warning', 'LƯU Ý QUAN TRỌNG', ['Hãy ghim app nhắn tin, báo thức, VPN và ngân hàng trước khi bật.', 'Cần Shizuku để thực thi.']],
            ],
          },
          en: {
            t: 'Focus Mode (freeze background apps)',
            tag: 'Pauses unpinned background apps while your game is open and unfreezes them when you leave.',
            blocks: [
              ['good', 'check_circle', 'WHAT IT HELPS WITH', ['L1 compacts background RAM to zRAM and blocks background data (plus Wi-Fi in Focus Mode on supported phones) without closing the app.', 'From L2 up, apps close and lose network while frozen; open one yourself and it stays online until you leave it.']],
              ['limit', 'cancel', 'LIMITS', ['Never deletes app data and skips the active foreground app.', 'Apps your phone keeps restarting (default assistant, keyboard…) show Kept running by system instead of loop-killing; one tap removes the assistant role and thawing restores it.']],
              ['how', 'tune', 'HOW IT WORKS', ['Runs via Shizuku on game start with an undo log; L4 also works for updated system apps.', 'Leaving the game or uninstalling Cryo while Shizuku runs restores apps.']],
              ['warn', 'warning', 'IMPORTANT NOTES', ['Pin messaging, alarm, VPN and banking apps before enabling.', 'Requires Shizuku.']],
            ],
          },
        },
        ov: {
          ic: 'picture_in_picture',
          vi: {
            t: 'Cửa sổ theo dõi nổi',
            tag: 'Ô thông số gọn gàng nổi trên game: thu gọn chỉ một dòng, chạm vào mở bảng chi tiết và biểu đồ 1 phút.',
            blocks: [
              ['good', 'check_circle', 'GIÚP GÌ', ['Theo dõi RAM trống, nhiệt pin ngay cả khi chưa kết nối Shizuku.', 'Có thêm FPS, tải CPU/GPU, trạng thái Wi-Fi độ trễ thấp, nút TẮT MH và TỐI ƯU khi có Shizuku.']],
              ['limit', 'cancel', 'GIỚI HẠN', ['Chỉ số nào máy không cho đọc sẽ tự ẩn, không bao giờ hiển thị số đoán.', 'Cần quyền Hiển thị trên các ứng dụng khác của Android.']],
              ['how', 'tune', 'CÁCH HOẠT ĐỘNG', ['Kéo đi bất kỳ đâu, chạm để mở rộng/thu gọn, nhấn giữ đổi cỡ.', 'Lúc thu gọn cập nhật thưa hơn để giảm tải.']],
              ['warn', 'warning', 'LƯU Ý QUAN TRỌNG', ['Một số game chống gian lận cảnh báo mọi cửa sổ nổi — có thể ẩn riêng cho game đó trong Thiết lập cho game này.']],
            ],
          },
          en: {
            t: 'Floating monitor',
            tag: 'Compact overlay over your game: one-line pill when collapsed, full panel with 1-minute chart when tapped.',
            blocks: [
              ['good', 'check_circle', 'WHAT IT HELPS WITH', ['Shows free RAM and battery temp even without Shizuku.', 'Adds FPS, CPU/GPU load, low-latency Wi-Fi status, Screen Off and Optimize buttons with Shizuku.']],
              ['limit', 'cancel', 'LIMITS', ['Values a phone does not expose are hidden, never guessed.', 'Requires Android "Display over other apps" permission.']],
              ['how', 'tune', 'HOW IT WORKS', ['Drag anywhere, tap to expand or collapse, long-press to resize.', 'Updates less frequently while collapsed to stay lightweight.']],
              ['warn', 'warning', 'IMPORTANT NOTES', ['A few anti-cheat games warn about any overlay — hide it per game under Settings for this game.']],
            ],
          },
        },
        wd: {
          ic: 'widgets',
          vi: {
            t: '7 Widget màn hình chính (Cryo PRO)',
            tag: 'Mở game, bật tắt Focus Mode, đổi độ phân giải, đóng băng app và xem Thiết bị ngay ngoài màn hình chính.',
            blocks: [
              ['good', 'check_circle', 'GIÚP GÌ', ['7 widget chuyên biệt: Game, Công tắc nhanh, Độ phân giải, Quản lý ứng dụng, Báo cáo, Thiết bị và Tất cả trong một.', '3 kiểu hiển thị (Rực rỡ, Sân khấu, Áp phích), tuỳ chỉnh từng widget hoặc Áp dụng cho tất cả.']],
              ['limit', 'cancel', 'GIỚI HẠN', ['Widget màn hình chính thuộc gói Cryo PRO (Tuần, Tháng hoặc Vĩnh viễn).', 'Android giới hạn tần suất tự cập nhật widget để tiết kiệm pin — chạm nút làm mới bất cứ lúc nào để lấy số mới.']],
              ['how', 'tune', 'CÁCH HOẠT ĐỘNG', ['Nhấn giữ màn hình chính › Widget › Cryo để đặt, hoặc đổi kiểu tại Thiết lập › Widget trong Cryo.', 'Widget Thiết bị thêm Chi tiết pin (công suất, thời gian còn lại, số lần sạc Android 14+).']],
              ['warn', 'warning', 'LƯU Ý QUAN TRỌNG', ['Công tắc trên widget đổi thiết lập hệ thống hoặc đóng băng app vẫn cần Shizuku.']],
            ],
          },
          en: {
            t: '7 Home-screen widgets (Cryo PRO)',
            tag: 'Launch games, toggle Focus Mode, switch resolution, freeze apps and check Device status right on your home screen.',
            blocks: [
              ['good', 'check_circle', 'WHAT IT HELPS WITH', ['7 focused widgets: Games, Quick switches, Resolution, App manager, Play reports, Device and All in one.', '3 visual styles (Vivid, Stage, Poster), set per widget or Apply to all.']],
              ['limit', 'cancel', 'LIMITS', ['Home-screen widgets come with Cryo PRO (Weekly, Monthly or Lifetime).', 'Android caps automatic widget refresh intervals — tap refresh anytime for live numbers.']],
              ['how', 'tune', 'HOW IT WORKS', ['Long-press your home screen › Widgets › Cryo to place, or restyle under Settings › Widgets.', 'Device widget includes Battery details (power draw, time left, charge cycles on Android 14+).']],
              ['warn', 'warning', 'IMPORTANT NOTES', ['Widget switches that change system settings or freeze apps still need Shizuku.']],
            ],
          },
        },
        bg: {
          ic: 'settings',
          vi: {
            t: 'Vì sao Cryo cần chạy nền?',
            tag: 'Minh bạch trong Thiết lập › Kết nối & chạy nền: khi nào chạy, tốn gì và cách bạn nắm toàn quyền.',
            blocks: [
              ['good', 'check_circle', 'KHI NÀO CHẠY', ['Chỉ chạy khi bạn bật ít nhất một tính năng theo game hoặc Cửa sổ theo dõi.', 'Phát hiện lúc bạn vào/thoát game để bật tính năng và trả lại thiết lập gốc.']],
              ['good', 'verified_user', 'BẠN LUÔN NẮM QUYỀN', ['Không gửi dữ liệu ra ngoài, không tự đổi thiết lập khi chưa bật.', 'Tắt hết công tắc thì dịch vụ nền dừng hẳn.']],
              ['how', 'tune', 'ĐÃ LÀM NHẸ RA SAO', ['Khi màn hình tắt hoặc không ở trong game, Cryo tự hạ nhịp kiểm tra.', 'Nếu máy đóng đột ngột, lần mở tiếp theo cùng Shizuku sẽ tự hoàn tác.']],
              ['warn', 'warning', 'NẾU TỪ CHỐI QUYỀN PIN', ['Một số hãng máy tự đóng app nền sau vài phút, khiến Cryo không kịp rã đông khi bạn vừa thoát game.']],
            ],
          },
          en: {
            t: 'Why does Cryo run in the background?',
            tag: 'Transparent breakdown under Settings › Connection & background: when it runs and how you stay in control.',
            blocks: [
              ['good', 'check_circle', 'WHEN IT RUNS', ['Only runs while at least one per-game feature or the floating monitor is enabled.', 'Detects game enter/exit so settings apply and restore automatically.']],
              ['good', 'verified_user', 'YOU STAY IN CONTROL', ['No data sent off-device; changes nothing until you enable a switch.', 'Turn all switches off and the background service stops completely.']],
              ['how', 'tune', 'KEPT LIGHTWEIGHT', ['Slows polling automatically when the screen is off or outside games.', 'Even after a crash or reboot, Cryo restores settings once Shizuku runs.']],
              ['warn', 'warning', 'IF BATTERY ACCESS IS DENIED', ['Some phone makers kill background apps mid-game, delaying automatic restore when you exit.']],
            ],
          },
        },
      };
      let curFg = 'res';
      const tabs = $$('.fg-tabs button', fgWrap), fIc = $('#fg-ic'), fTitle = $('#fg-title'), fTag = $('#fg-tag'), fBlocks = $('#fg-blocks');
      function renderFg() {
        const g = GUIDES[curFg], copy = g[lang()];
        tabs.forEach((b) => b.setAttribute('aria-selected', String(b.dataset.fg === curFg)));
        fIc.textContent = g.ic;
        fTitle.textContent = copy.t;
        fTag.textContent = copy.tag;
        fBlocks.textContent = '';
        copy.blocks.forEach(([tone, icon, label, items]) => {
          const box = d.createElement('div'); box.className = 'fg-blk'; box.dataset.tone = tone;
          const hd = d.createElement('div'); hd.className = 'fg-blk-h';
          hd.innerHTML = '<span class="ms" aria-hidden="true">' + icon + '</span><span>' + label + '</span>';
          const ul = d.createElement('ul');
          items.forEach((txt) => { const li = d.createElement('li'); li.textContent = txt; ul.appendChild(li); });
          box.append(hd, ul);
          fBlocks.appendChild(box);
        });
      }
      tabs.forEach((b) => b.addEventListener('click', () => { curFg = b.dataset.fg; renderFg(); }));
      refreshers.push(renderFg);
      renderFg();
    }

    const gpWrap = $('#gp-demo');
    if (gpWrap) {
      const state = { res: 'def', focus: 'def', extra: 'def' };
      const statusEl = $('#gp-status'), sumEl = $('#gp-summary');
      function renderGp() {
        const l = lang();
        const custom = Object.values(state).filter((v) => v !== 'def').length;
        statusEl.classList.toggle('custom', custom > 0);
        statusEl.textContent = custom === 0
          ? (l === 'vi' ? 'Giống thiết lập chính' : 'Same as main settings')
          : (l === 'vi' ? custom + ' mục chỉnh riêng' : custom + (custom === 1 ? ' custom override' : ' custom overrides'));
        const resTxt = state.res === 'def' ? (l === 'vi' ? '70% (theo chung)' : '70% (default)')
          : state.res === 'none' ? (l === 'vi' ? '100% (không hạ)' : '100% (no downscale)')
          : state.res + '%';
        const fMap = l === 'vi'
          ? { def: 'Focus Mặc định (Tối đa)', 0: 'Focus Tắt', 1: 'Focus L1 Nhẹ', 2: 'Focus L2 Vừa', 3: 'Focus L3 Mạnh', 4: 'Focus L4 Tối đa' }
          : { def: 'Focus Default (Extreme)', 0: 'Focus Off', 1: 'Focus L1 Light', 2: 'Focus L2 Medium', 3: 'Focus L3 Strong', 4: 'Focus L4 Extreme' };
        const eMap = l === 'vi'
          ? { def: '', 60: ' · Khoá 60 Hz bật', hide: ' · Ẩn cửa sổ nổi' }
          : { def: '', 60: ' · 60 Hz lock on', hide: ' · Monitor hidden' };
        sumEl.textContent = (l === 'vi' ? 'Khi mở Polar Run: ' : 'When Polar Run opens: ') + resTxt + ' · ' + fMap[state.focus] + eMap[state.extra];
      }
      $$('.gp-chips', gpWrap).forEach((grp) => {
        const key = grp.dataset.gp, btns = $$('button', grp);
        btns.forEach((b) => b.addEventListener('click', () => {
          state[key] = b.dataset.v;
          btns.forEach((x) => x.setAttribute('aria-checked', String(x === b)));
          renderGp();
        }));
      });
      refreshers.push(renderGp);
      renderGp();
    }
  })();

  /* ---------- Thanh tab nổi M3 trong điện thoại mở đầu (vc93) ---------- */
  (function heroNav() {
    const nav = $('.hub-nav');
    if (!nav) return;
    const tabs = $$('button', nav);
    tabs.forEach((b) => b.addEventListener('click', () => {
      tabs.forEach((x) => { const on = x === b; x.classList.toggle('on', on); x.setAttribute('aria-selected', String(on)); });
    }));
  })();

  /* ---------- Khu trưng bày tương tác 7 Widget màn hình chính (#widgets, Cryo PRO) ---------- */
  (function widgetsDemo() {
    const board = $('#wd-board'), styles = $('#wd-styles'), desc = $('#wd-style-desc');
    if (!board || !styles) return;
    const STYLE_COPY = {
      vi: {
        vivid: 'Rực rỡ: Dải màu theo chủ đề, hình khối 3D mềm theo màu hình nền.',
        stage: 'Sân khấu: Ánh sáng chiếu từ một phía, game nổi khối 3D dưới đèn.',
        poster: 'Áp phích: Màu phẳng đậm, chữ thật to, nhãn dán nổi bật.',
      },
      en: {
        vivid: 'Vivid: Theme-color gradient with soft 3D shapes matching your wallpaper.',
        stage: 'Stage: Light from one side, your game standing in 3D beneath it.',
        poster: 'Poster: Bold flat color, giant type and stickers.',
      },
    };
    let curStyle = 'vivid';
    const renderStyle = () => {
      board.dataset.wstyle = curStyle;
      if (desc) desc.textContent = STYLE_COPY[lang()][curStyle];
    };
    segInit(styles, 'wstyle', (v) => { curStyle = v; renderStyle(); });

    /* Widget Thiết bị: nút làm mới số liệu */
    const refBtn = $('#wd-ref'), ramEl = $('#wd-ram'), ringFg = $('#wd-ring-fg');
    const batPct = $('#wd-bat-pct'), batW = $('#wd-bat-w'), batT = $('#wd-bat-t'), refTs = $('#wd-ref-ts');
    const SAMPLES = [
      { ram: 5.6, pct: 84, w: 2.1, t: 35.9 },
      { ram: 5.9, pct: 83, w: 1.9, t: 35.6 },
      { ram: 5.4, pct: 83, w: 2.3, t: 36.1 },
    ];
    let sIdx = 0;
    const paintDev = (justRefreshed) => {
      const s = SAMPLES[sIdx % SAMPLES.length];
      if (ramEl) ramEl.textContent = num(s.ram, 1);
      if (ringFg) ringFg.style.strokeDashoffset = (201.06 * (1 - s.ram / 11)).toFixed(1);
      if (batPct) batPct.textContent = s.pct + '%';
      if (batW) batW.textContent = num(s.w, 1) + ' W';
      if (batT) batT.textContent = num(s.t, 1) + ' °C';
      if (refTs && justRefreshed) {
        const now = new Date(), hh = String(now.getHours()).padStart(2, '0'), mm = String(now.getMinutes()).padStart(2, '0');
        refTs.textContent = lang() === 'vi' ? 'Đã làm mới lúc ' + hh + ':' + mm + ' · RAM & Chi tiết pin cập nhật' : 'Refreshed at ' + hh + ':' + mm + ' · RAM & Battery details updated';
      }
    };
    if (refBtn) refBtn.addEventListener('click', () => {
      sIdx++;
      refBtn.classList.remove('spin'); void refBtn.offsetWidth; refBtn.classList.add('spin');
      paintDev(true);
    });

    /* Widget Game: nút Chơi ngay */
    const playBtn = $('#wd-play'), playLbl = $('#wd-play-lbl');
    let playT = 0;
    if (playBtn && playLbl) playBtn.addEventListener('click', () => {
      clearTimeout(playT);
      playLbl.textContent = lang() === 'vi' ? 'Đang mở Polar Run…' : 'Opening Polar Run…';
      playT = setTimeout(() => {
        playLbl.innerHTML = '<span lang="vi">Chơi ngay</span><span lang="en">Play now</span>';
      }, 1500);
    });

    /* Widget Công tắc nhanh */
    const sws = $$('.wd-sw', board), togSt = $('#wd-tog-st');
    const paintToggles = () => {
      const n = sws.filter((b) => b.getAttribute('aria-checked') === 'true').length;
      if (togSt) togSt.textContent = lang() === 'vi' ? n + '/4 đang bật' : n + '/4 on';
      sws.forEach((b) => {
        const on = b.getAttribute('aria-checked') === 'true', sm = $('small', b), k = b.dataset.wsw;
        if (!sm) return;
        if (k === 'focus') sm.textContent = on ? (lang() === 'vi' ? 'Mức L2' : 'Level L2') : (lang() === 'vi' ? 'Tắt' : 'Off');
        else if (k === 'afk') sm.textContent = on ? (lang() === 'vi' ? 'Đang bật' : 'Active') : (lang() === 'vi' ? 'Sẵn sàng' : 'Ready');
        else sm.textContent = on ? (lang() === 'vi' ? 'Đang bật' : 'On') : (lang() === 'vi' ? 'Tắt' : 'Off');
      });
    };
    sws.forEach((b) => b.addEventListener('click', () => {
      b.setAttribute('aria-checked', String(b.getAttribute('aria-checked') !== 'true'));
      paintToggles();
    }));

    /* Widget Độ phân giải */
    const resBtns = $$('.wd-res button', board), resNum = $('#wd-res-num'), resPx = $('#wd-res-px'), methodBtn = $('#wd-method');
    let wv = 70, wBuf = true;
    const paintScale = () => {
      if (resNum) resNum.textContent = String(wv);
      const px = Math.round(wv * wv / 100);
      if (resPx) resPx.textContent = lang() === 'vi' ? 'Mỗi khung hình vẽ ' + px + '% số điểm ảnh' : 'Each frame renders ' + px + '% of the pixels';
      if (methodBtn) {
        methodBtn.setAttribute('aria-pressed', String(wBuf));
        methodBtn.innerHTML = wBuf
          ? '<span lang="vi">Bộ đệm game</span><span lang="en">Game buffer</span>'
          : '<span lang="vi">Toàn màn hình</span><span lang="en">Whole display</span>';
      }
    };
    resBtns.forEach((b) => b.addEventListener('click', () => {
      wv = +b.dataset.wv;
      resBtns.forEach((x) => x.setAttribute('aria-checked', String(x === b)));
      paintScale();
    }));
    if (methodBtn) methodBtn.addEventListener('click', () => { wBuf = !wBuf; paintScale(); });

    const refreshAll = () => { renderStyle(); paintDev(false); paintToggles(); paintScale(); };
    refreshers.push(refreshAll);
    refreshAll();
  })();

  /* ---------- Bộ chọn gói Cryo PRO (Tuần / Tháng / Vĩnh viễn) ---------- */
  (function proPlans() {
    const card = $('#pro-plan-card');
    if (!card) return;
    const opts = $$('.pm-opt', card), disc = $('#pm-disc');
    let plan = 'monthly';
    const DISC = {
      vi: {
        weekly: 'Giá tham khảo tại Việt Nam (8.000 ₫/tuần); giá thực tế hiển thị theo tiền tệ khu vực trên Google Play. Tự động gia hạn hàng tuần cho đến khi hủy trên Google Play. Đang ở gói Tuần có thể nâng lên gói Tháng hoặc Vĩnh viễn ngay trong Cryo.',
        monthly: 'Giá tham khảo tại Việt Nam (20.000 ₫/tháng); giá thực tế hiển thị theo tiền tệ khu vực trên Google Play. Tự động gia hạn hàng tháng cho đến khi hủy trên Google Play. Quản lý gói hoặc nâng lên Vĩnh viễn bất cứ lúc nào.',
        lifetime: 'Thanh toán một lần trên Google Play, không tự gia hạn. Giá hiển thị theo tiền tệ khu vực trên Google Play và gắn vĩnh viễn với tài khoản Google Play trên máy.',
      },
      en: {
        weekly: 'Local pricing is shown in your currency on Google Play. Auto-renews weekly until canceled on Google Play. Active weekly subscribers can switch to Monthly or upgrade to Lifetime inside Cryo.',
        monthly: 'Local pricing is shown in your currency on Google Play. Auto-renews monthly until canceled on Google Play. Manage your subscription or upgrade to Lifetime anytime.',
        lifetime: 'One-time payment through Google Play with no auto-renewal. Pricing is shown in your local currency on Google Play and stays tied to your Play account.',
      },
    };
    function render() {
      const l = lang();
      card.dataset.plan = plan;
      opts.forEach((b) => b.setAttribute('aria-checked', String(b.dataset.plan === plan)));
      if (disc) disc.textContent = DISC[l][plan];
    }
    opts.forEach((b) => b.addEventListener('click', () => { plan = b.dataset.plan; render(); }));
    refreshers.push(render);
    render();
  })();

  /* Lớp hiệu ứng fx.js dùng chung lò xo, hình khối và trạng thái ngôn ngữ với trang. */
  window.CryoMotion = { Spring, SPEC, owner, mo, go, put, reduced, fine: FINE, comp: COMP, build: BUILD, lang, refreshers, clamp, lerp, SHAPES, shapePts, morphPath, view, $, $$, afterIntro, idleEach, fontWarmer };

  /* ---------- Mở đầu: một nhịp duy nhất khi tải trang ---------- */
  function intro() {
    const lines = $$('.hero-h .hl');
    const ins = $$('.hero-in'), blocks = $$('.hero-phone [data-b]');
    /* fx.js (nếu có) tách tiêu đề thành từng chữ cái và cho chúng "nở" theo trục biến thiên ngay trong sự kiện này,
       trước khi dòng chữ hiện ra; không có fx.js thì cả dòng hiện luôn. */
    d.dispatchEvent(new CustomEvent('cryo:intro'));
    lines.forEach((l) => { l.style.opacity = 1; });
    if (reduced) return;
    ins.forEach((el, j) => { put(el, { y: 16, o: 0 }); setTimeout(() => go(el, { y: 0, o: 1 }, SPEC.spatial, SPEC.fade), 380 + j * 70); });
    blocks.forEach((b, j) => {
      const f = FROM[b.dataset.b] || FROM.up;
      put(b, Object.assign({ x: 0, y: 0, s: 1, r: 0 }, f, { o: 0 }));
      setTimeout(() => go(b, { x: 0, y: 0, s: 1, r: 0, o: 1 }, SPEC.stage), 300 + j * 85);
    });
  }
  /* Điện thoại ở đầu trang nghiêng nhẹ theo chuột (nhớ khung .hero để không ép đọc bố cục mỗi pointermove). */
  (function tilt() {
    const hero = $('.hero'), el = $('.hero-tilt');
    if (!hero || !el || reduced || !matchMedia('(pointer: fine)').matches) return;
    const o = owner(() => { el.style.transform = 'rotateX(' + rx.x.toFixed(2) + 'deg) rotateY(' + ry.x.toFixed(2) + 'deg)'; });
    const rx = new Spring(0, 0.01, o), ry = new Spring(0, 0.01, o);
    let rect = null;
    const clearRect = () => { rect = null; };
    addEventListener('scroll', clearRect, { passive: true });
    addEventListener('resize', clearRect, { passive: true });
    hero.addEventListener('pointerenter', () => { rect = hero.getBoundingClientRect(); });
    hero.addEventListener('pointermove', (e) => {
      const r = rect || (rect = hero.getBoundingClientRect());
      ry.to(((e.clientX - r.left) / r.width - 0.5) * 9, SPEC.gentle);
      rx.to(-((e.clientY - r.top) / r.height - 0.5) * 6, SPEC.gentle);
    });
    hero.addEventListener('pointerleave', () => { rect = null; rx.to(0, SPEC.gentle); ry.to(0, SPEC.gentle); });
  })();

  const fontsReady = d.fonts && d.fonts.ready ? d.fonts.ready : Promise.resolve();
  /* Chờ cả DOMContentLoaded: sự kiện này chỉ tới SAU khi mọi script defer (cả fx.js) đã chạy. Phông đã có sẵn (vào lại
     trang, bộ nhớ đệm) thì fonts.ready xong ngay sau site.js — mở đầu chạy trước khi fx.js kịp nghe 'cryo:intro', tiêu đề
     mất màn nở chữ (#303). */
  const dclDone = () => { const n = performance.getEntriesByType && performance.getEntriesByType('navigation')[0]; return !!(n && n.domContentLoadedEventStart); };
  const domReady = new Promise((r) => { if (dclDone()) r(); else d.addEventListener('DOMContentLoaded', () => r(), { once: true }); });
  Promise.race([fontsReady, new Promise((r) => setTimeout(r, 900))]).then(() => domReady).then(() => {
    intro();
    root.classList.add('booted');
    setTimeout(finishIntro, reduced ? 0 : 1800);
  });
})();
