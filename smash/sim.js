// Fennsmash physics: a small 2.5D position-based solver.
// Struts are rigid (they resist compression and stretch). Cables are tension only (they pull, never push).
// Everything breaks when its strain or accumulated damage passes a threshold set by its material.
(function (root) {
  'use strict';
  var FS = root.FS = root.FS || {};

  var MATS = {
    tent:   { name: 'Tent', strutName: 'bamboo pole', cableName: 'rope', strut: '#e0c27a', strutDark: '#8d6a2c', cable: '#f4efe2',
              cask: 7, hp: 0.55, cableHp: 0.32, sb: 0.13, cb: 0.12, mass: 0.55, flam: 1.0, value: 10, w: 6, fabric: 'rgba(240,120,84,0.62)', fabric2: 'rgba(255,200,120,0.5)' },
    wood:   { name: 'Wood', strutName: 'timber', cableName: 'hemp rope', strut: '#c08a52', strutDark: '#6a4524', cable: '#e2d3a8',
              cask: 10.5, hp: 1.35, cableHp: 0.8, sb: 0.11, cb: 0.1, mass: 1.0, flam: 0.9, value: 20, w: 8, fabric: null },
    steel:  { name: 'Steel and cable', strutName: 'steel beam', cableName: 'steel cable', strut: '#b4bfcc', strutDark: '#47515e', cable: '#e6edf5',
              cask: 10.5, hp: 2.9, cableHp: 1.9, sb: 0.1, cb: 0.085, mass: 1.8, flam: 0.15, value: 35, w: 7, fabric: null },
    carbon: { name: 'Carbon', strutName: 'carbon tube', cableName: 'carbon cable', strut: '#39424f', strutDark: '#0c1016', cable: '#6ee7e0',
              cask: 10.5, hp: 4.4, cableHp: 3.2, sb: 0.09, cb: 0.075, mass: 0.8, flam: 0.05, value: 55, w: 7, fabric: 'rgba(110,231,224,0.16)', fabric2: 'rgba(110,231,224,0.3)' }
  };
  FS.MATS = MATS;

  // T.casc scales how much of a broken link's stored energy reaches its neighbors (the chain reaction). 1 was the old all-or-nothing value.
  // T.decay is how much weaker each later generation is; T.strainGen is the generation given to breaks from overstretching.
  var T = FS.TUNE = FS.TUNE || {}; // values are set in levels.js
  var CASK = 11, CBF = 1, DAMP = 0.9988, ITER = 8, SUB = 3, WATER_Y = -34;
  FS.WATER_Y = WATER_Y;

  function World() {
    this.nodes = []; this.links = []; this.panels = []; this.platforms = []; this.proj = [];
    this.queue = []; this.shot = null; this.g = 900; this.gScale = 1; this.t = 0; this.grace = 0.8; this.cb = {}; this.bounds = { x0: -300, x1: 1600 };
  }
  World.prototype.node = function (x, y, inv, fixed, r) {
    var n = { x: x, y: y, px: x, py: y, inv: fixed ? 0 : inv, r: r || 5, fixed: !!fixed, dead: false, gt: 0, id: this.nodes.length };
    this.nodes.push(n); return n;
  };
  World.prototype.link = function (a, b, type, M, hs, pre) {
    var d = Math.hypot(a.x - b.x, a.y - b.y);
    var l = { a: a, b: b, type: type, rest: d * (type === 'cable' ? (pre || 0.97) : 1), pre: type === 'cable' ? (pre || 0.97) : 1, len0: d, M: M, hs: hs,
      hp: (type === 'cable' ? M.cableHp : M.hp) * hs, dmg: 0, broken: false, burn: 0, heat: 0, w: type === 'cable' ? 2.4 : M.w, id: this.links.length, tension: 0 };
    this.links.push(l); return l;
  };
  // onPlatform: is there ground-level land under x (used for the water line). Raised islands have p.y > 0 and do not count.
  World.prototype.onPlatform = function (x) {
    for (var i = 0; i < this.platforms.length; i++) { var p = this.platforms[i]; if (!p.y && x > p.x0 - 2 && x < p.x1 + 2) return true; }
    return false;
  };
  // landAt: the top of the land that a body at (x, y) with radius r is touching or sinking into, or null
  World.prototype.landAt = function (x, y, r) {
    for (var i = 0; i < this.platforms.length; i++) {
      var p = this.platforms[i], top = p.y || 0;
      if (x > p.x0 - 2 && x < p.x1 + 2 && y < top + (r || 0) && y > top - (p.th || 1e9)) return top;
    }
    return null;
  };
  World.prototype.breakLink = function (l, cause, gen) {
    if (l.broken) return; l.broken = true; gen = gen || (cause === 'strain' ? T.strainGen : 0);
    if (this.shot) this.shot.n++;
    if (l.type === 'cable' && !l.a.dead && !l.b.dead) { // stored tension snaps back: the ends whip toward each other
      var dx = l.b.x - l.a.x, dy = l.b.y - l.a.y, d = Math.hypot(dx, dy) || 1, e = Math.min(0.5, Math.max(0, l.tension) + (1 / (l.pre || 1) - 1)) * 2400 * (T.snap == null ? 1 : T.snap);
      this.impulse(l.a, dx / d * e, dy / d * e, 1 / 180); this.impulse(l.b, -dx / d * e, -dy / d * e, 1 / 180);
    }
    if (cause !== 'sink' && cause !== 'cascade0') { // stored energy is released into every neighbor, a moment later
      // each generation of the chain reaction passes on less (T.decay), so one break cannot always bring everything down
      var e = l.type === 'cable' ? Math.max(l.pre < 0.985 ? 0.1 : 0.03, (1 / l.pre - 1) + Math.max(0, l.tension)) : 0.11, i, q, fall = T.casc * Math.pow(T.decay, gen);
      if (fall > 0.01) for (i = 0; i < this.links.length; i++) { q = this.links[i]; if (q.broken || q === l) continue; if (q.a === l.a || q.a === l.b || q.b === l.a || q.b === l.b) this.queue.push({ t: this.t + 0.045 + Math.random() * 0.04, l: q, g: gen + 1, f: Math.min(1, e * l.M.cask * (l.type === 'cable' ? 1 : 1.2) * fall / (q.hs || 1)) }); }
    }
    if (this.cb.onBreak) this.cb.onBreak(l, cause);
  };
  // A shot from a Takes skill or Heavy weapon can only release so much stored energy: once it has broken shot.max links,
  // nothing else snaps from that shot except what falls into the water. Overpowered weapons have no limit.
  World.prototype.capped = function () { return !!this.shot && this.shot.n >= this.shot.max; };
  // end of a capped shot: links bent past their limit keep their new shape (plastic bending) instead of snapping a moment later
  World.prototype.endShot = function () {
    if (this.capped()) for (var i = 0; i < this.links.length; i++) {
      var l = this.links[i]; if (l.broken) continue;
      var d = Math.hypot(l.b.x - l.a.x, l.b.y - l.a.y) || 1e-6, st = (d - l.rest) / l.rest, cap = (1 - Math.min(0.5, l.dmg * 0.5)) * (T.strain || 1);
      var lim = l.type === 'cable' ? l.M.cb * l.hs0 * cap + (1 / l.pre - 1) : l.M.sb * l.hs0 * cap;
      if (l.type === 'cable' ? st > lim * 0.8 : Math.abs(st) > lim * 0.8) l.rest = d / (1 + (l.type === 'cable' ? lim * 0.5 : st * 0.5));
    }
    this.shot = null;
  };
  World.prototype.damage = function (l, amount, cause) {
    if (l.broken || amount <= 0) return;
    l.dmg += amount / l.hp;
    if (this.capped()) { l.dmg = Math.min(l.dmg, 0.97); return; }
    if (l.dmg >= 1) this.breakLink(l, cause || 'damage');
  };
  // closest point on a link to (x,y); returns {d, t, px, py}
  function segDist(l, x, y) {
    var ax = l.a.x, ay = l.a.y, bx = l.b.x, by = l.b.y, dx = bx - ax, dy = by - ay, L2 = dx * dx + dy * dy;
    var t = L2 > 1e-6 ? ((x - ax) * dx + (y - ay) * dy) / L2 : 0; t = t < 0 ? 0 : t > 1 ? 1 : t;
    var px = ax + dx * t, py = ay + dy * t;
    return { d: Math.hypot(x - px, y - py), t: t, px: px, py: py };
  }
  FS.segDist = segDist;

  World.prototype.impulse = function (n, dvx, dvy, h) { if (n.inv === 0 || n.dead) return; n.px -= dvx * h; n.py -= dvy * h; };

  World.prototype.explode = function (x, y, R, D, imp, kind) {
    var i, l, s, k;
    if (kind === 'hammer') { if (this.cb.onThunder) this.cb.onThunder(x, y); return; }
    for (i = 0; i < this.links.length; i++) {
      l = this.links[i]; if (l.broken) continue;
      s = segDist(l, x, y); if (s.d > R) continue;
      k = 1 - s.d / R; this.damage(l, D * k * k * 1.25 + D * 0.1 * k, 'blast');
    }
    for (i = 0; i < this.nodes.length; i++) {
      var n = this.nodes[i]; if (n.inv === 0 || n.dead) continue;
      var dx = n.x - x, dy = n.y - y, d = Math.hypot(dx, dy); if (d > R * 1.3) continue;
      k = (1 - d / (R * 1.3)); var f = imp * k / (d || 1);
      this.impulse(n, dx * f, dy * f + imp * k * 0.3, 1 / 120);
    }
    if (this.cb.onExplode) this.cb.onExplode(x, y, R, kind);
  };

  World.prototype.step = function (dt) {
    var h = dt / SUB, s; for (s = 0; s < SUB; s++) this.sub(h); this.t += dt;
  };

  World.prototype.sub = function (h) {
    if (this.queue.length && this.capped()) this.queue.length = 0;
    if (this.queue.length) { for (var qi = this.queue.length - 1; qi >= 0; qi--) { var qq = this.queue[qi]; if (qq.t <= this.t) { this.queue.splice(qi, 1); if (!qq.l.broken && !this.capped()) { qq.l.dmg += qq.f; if (qq.l.dmg >= 1) this.breakLink(qq.l, 'cascade', qq.g || 1); } } } }
    var g = this.g * this.gScale, nodes = this.nodes, links = this.links, i, n, l, it, dx, dy, d, st;
    for (i = 0; i < nodes.length; i++) {
      n = nodes[i]; if (n.inv === 0 || n.dead) continue;
      var vx = (n.x - n.px) * DAMP, vy = (n.y - n.py) * DAMP;
      var vm = Math.abs(vx) + Math.abs(vy); if (vm > 60 * h * 60) { var sc = 60 * h * 60 / vm; vx *= sc; vy *= sc; }
      n.px = n.x; n.py = n.y; n.x += vx; n.y += vy - g * h * h;
      if (n.gt > 0) n.gt -= h;
    }
    if (this.t > this.grace && !this.capped()) {
      for (i = 0; i < links.length; i++) {
        l = links[i]; if (l.broken) continue; if (this.shot && this.capped()) break;
        dx = l.b.x - l.a.x; dy = l.b.y - l.a.y; d = Math.sqrt(dx * dx + dy * dy) || 1e-6; st = (d - l.rest) / l.rest; l.tension = st;
        if (l.heat > 0) l.heat = Math.max(0, l.heat - h * 0.4);
        var cap = (1 - Math.min(0.5, l.dmg * 0.5)) * (T.strain || 1); // T.strain: how far links stretch before they snap
        if (l.type === 'cable') { if (st > (l.M.cb * CBF * l.hs0 * cap + (1 / l.pre - 1))) this.breakLink(l, 'strain'); }
        else if (Math.abs(st) > l.M.sb * l.hs0 * cap) this.breakLink(l, 'strain');
      }
    }
    for (it = 0; it < ITER; it++) {
      for (i = 0; i < links.length; i++) {
        l = links[i]; if (l.broken) continue;
        if (l.a.dead || l.b.dead) { this.breakLink(l, 'sink'); continue; }
        dx = l.b.x - l.a.x; dy = l.b.y - l.a.y; d = Math.sqrt(dx * dx + dy * dy) || 1e-6;
        var diff;
        if (l.type === 'cable') { if (d <= l.rest) continue; diff = (d - l.rest) / d * 0.7; } else diff = (d - l.rest) / d;
        var wa = l.a.inv, wb = l.b.inv, ws = wa + wb; if (ws === 0) continue;
        var ka = wa / ws, kb = wb / ws;
        l.a.x += dx * diff * ka; l.a.y += dy * diff * ka; l.b.x -= dx * diff * kb; l.b.y -= dy * diff * kb;
      }
      for (i = 0; i < nodes.length; i++) { n = nodes[i]; if (n.inv === 0 || n.dead) continue; this.collideNode(n, h); }
    }
    this.stepProj(h);
  };

  World.prototype.collideNode = function (n, h) {
    var top = this.landAt(n.x, n.y, n.r);
    if (top !== null) {
      var v = (n.py - n.y) / h;
      if (v > 160 && n.gt <= 0) { n.gt = 0.25; if (this.cb.onGround) this.cb.onGround(n, v); }
      n.y = top + n.r; n.py = n.y; n.px += (n.x - n.px) * 0.25; return;
    }
    if (n.y < WATER_Y && !n.dead) {
      // pieces that fall in after a capped shot has used up its energy float on the surface as debris that can still be hit
      if (n.floating || this.capped()) { if (!n.floating && this.cb.onSplash) this.cb.onSplash(n.x, WATER_Y, Math.abs(n.py - n.y) / h); n.floating = true; n.y = WATER_Y + 0.5; n.py = n.y; n.px += (n.x - n.px) * 0.3; return; }
      n.dead = true; if (this.cb.onSplash) this.cb.onSplash(n.x, WATER_Y, Math.abs(n.py - n.y) / h);
    }
  };

  World.prototype.stepProj = function (h) {
    var g = this.g * this.gScale, i, j, p, l, s;
    for (i = this.proj.length - 1; i >= 0; i--) {
      p = this.proj[i];
      if (p.kind === 'rocket' && p.thr > 0) { var sp0 = Math.hypot(p.vx, p.vy) || 1; p.vx += p.vx / sp0 * p.acc * h; p.vy += p.vy / sp0 * p.acc * h; p.thr -= h; }
      p.vy -= g * h * (p.gm == null ? 1 : p.gm);
      p.x += p.vx * h; p.y += p.vy * h; p.life -= h; p.rot += h * 6;
      var dead = false, sp = Math.hypot(p.vx, p.vy);
      if (p.life <= 0 || p.x < this.bounds.x0 || p.x > this.bounds.x1 || p.y > 2600) dead = true;
      if (!dead) {
        for (j = 0; j < this.links.length; j++) {
          if (p.spent) break; // after its pierce count a projectile is just falling debris and does no more damage
          l = this.links[j]; if (l.broken || (p.hit && p.hit[l.id])) continue;
          s = segDist(l, p.x, p.y); if (s.d > p.r + l.w * 0.5) continue;
          if (!p.impacted) { p.impacted = true; if (this.cb.onImpact) this.cb.onImpact(p, s.px, s.py); }
          if (p.expl) { this.explode(p.x, p.y, p.R, p.D, p.imp, p.kind); dead = true; break; }
          if (!p.hit) p.hit = {};
          p.hit[l.id] = true; p.hits = (p.hits || 0) + 1;
          var dmg = p.m * sp * 0.001 * p.pm; this.damage(l, dmg * (l.type === 'cable' ? 1.0 : 1), 'hit');
          if (p.splash) for (var k2 = 0; k2 < this.links.length; k2++) { // a heavy ball shakes the links next to the one it hits (a shock, not an explosion)
            var l2 = this.links[k2]; if (l2.broken || l2 === l) continue; var s2 = segDist(l2, s.px, s.py); if (s2.d < p.splash) this.damage(l2, dmg * p.splashK * (1 - s2.d / p.splash), 'hit');
          }
          var mf = p.m / (p.m + 2.2) * 0.55 * (T.push || 1), dvx = p.vx * mf, dvy = p.vy * mf;
          this.impulse(l.a, dvx * (1 - s.t), dvy * (1 - s.t), h); this.impulse(l.b, dvx * s.t, dvy * s.t, h);
          if (this.cb.onHit) this.cb.onHit(p, l, sp, s.px, s.py);
          p.vx *= p.slow; p.vy *= p.slow;
          if (p.hits >= p.pierce) { p.life = Math.min(p.life, 1.2); p.gm = 1; p.spent = true; break; }
        }
      }
      if (!dead) {
        // ground and water
        var top = this.landAt(p.x, p.y, p.r);
        if (top !== null) {
          if (!p.impacted) { p.impacted = true; if (this.cb.onImpact) this.cb.onImpact(p, p.x, top); }
          if (p.expl) { this.explode(p.x, top, p.R, p.D, p.imp, p.kind); dead = true; }
          else { p.y = top + p.r; p.vy = Math.abs(p.vy) * 0.3; p.vx *= 0.6; if (this.cb.onThud && sp > 150) this.cb.onThud(p, sp); if (Math.abs(p.vy) < 20 && Math.abs(p.vx) < 20) p.life = Math.min(p.life, 0.6); }
        } else if (p.y < WATER_Y && !this.onPlatform(p.x)) {
          if (this.cb.onSplash) this.cb.onSplash(p.x, WATER_Y, sp); dead = true;
        }
      }
      if (!dead && p.expl && p.kind !== 'meteor' && p.life < 0) dead = true;
      if (dead) { if (p.expl && p.life <= 0 && p.kind === 'rocket') this.explode(p.x, p.y, p.R, p.D, p.imp, p.kind); this.proj.splice(i, 1); }
    }
  };

  FS.World = World;
  FS.settled = function (w) {
    var m = 0, i, n;
    for (i = 0; i < w.nodes.length; i++) { n = w.nodes[i]; if (n.inv === 0 || n.dead) continue; m = Math.max(m, Math.hypot(n.x - n.px, n.y - n.py) * 180); }
    return m < 14;
  };

  // ---------------------------------------------------------------- builders
  function Builder(world, M, cx, hs, by) { this.w = world; this.M = M; this.cx = cx; this.hs = hs; this.by = by || 0; this.links = []; }
  Builder.prototype.N = function (x, y) { return this.w.node(this.cx + x, this.by + y, 1 / this.M.mass, false, 5); };
  Builder.prototype.stake = function (x) { return this.w.node(this.cx + x, this.by + 3, 0, true, 3); };
  Builder.prototype.S = function (a, b) { var l = this.w.link(a, b, 'strut', this.M, this.hs); l.hs0 = this.hs; this.links.push(l); return l; };
  Builder.prototype.C = function (a, b, pre) { var l = this.w.link(a, b, 'cable', this.M, this.hs, pre); l.hs0 = this.hs; this.links.push(l); return l; };
  Builder.prototype.panel = function (nodes, links) { this.w.panels.push({ nodes: nodes, links: links }); };

  // A tower is a grid of X modules: cols bays wide and n modules tall. Struts are the crossing diagonals of each bay.
  Builder.prototype.tower = function (sp) {
    var n = sp.n, W = sp.w, H = sp.h, tp = sp.taper || 0, x0 = sp.x || 0, cols = sp.cols || 1, X = [], y = 6, i, j, P = sp.pre || 1;
    for (i = 0; i <= n; i++) { var row = [], wi = W * (1 - tp * i / n); for (j = 0; j <= cols; j++) row.push(this.N(x0 - wi / 2 + wi * j / cols, y)); X.push(row); y += H; }
    for (i = 0; i < n; i++) for (j = 0; j < cols; j++) {
      var s1 = this.S(X[i][j], X[i + 1][j + 1]), s2 = this.S(X[i][j + 1], X[i + 1][j]);
      var cL = this.C(X[i][j], X[i + 1][j], 0.955 * P), cR = this.C(X[i][j + 1], X[i + 1][j + 1], 0.955 * P), cB = this.C(X[i][j], X[i][j + 1], 0.9 * P);
      this.panel([X[i][j], X[i][j + 1], X[i + 1][j + 1], X[i + 1][j]], [s1, s2, cL, cR, cB]);
    }
    for (j = 0; j < cols; j++) this.C(X[n][j], X[n][j + 1], 0.9 * P);
    for (i = 0; i + 2 <= n; i++) for (j = 0; j <= cols; j++) this.C(X[i][j], X[i + 2][j], 0.95 * P);
    for (i = 1; i < n; i++) for (j = 0; j < cols; j++) { this.C(X[i][j], X[i + 1][j + 1], 0.96 * P); }
    var g = sp.guys == null ? 1 : sp.guys;
    for (i = 1; i <= g; i++) {
      var k = Math.max(1, Math.round(n * i / g)), wk = W * (1 - tp * k / n), gx = wk / 2 + 22 + 6 * k;
      var sl = this.stake(x0 - gx - 14), sr = this.stake(x0 + gx + 14);
      this.C(X[k][0], sl, 0.99); this.C(X[k][cols], sr, 0.99);
    }
    return { L: X.map(function (r) { return r[0]; }), R: X.map(function (r) { return r[cols]; }) };
  };

  // A dome: an outer and an inner ring of nodes along a half circle, X struts in every bay, cable rings, radial cables.
  Builder.prototype.dome = function (sp) {
    var m = sp.m, R = sp.R, T = sp.t || 36, x0 = sp.x || 0, O = [], I = [], k, P = sp.pre || 1;
    for (k = 0; k <= m; k++) { var a = Math.PI * k / m, c = Math.cos(a), sn = Math.sin(a); O.push(this.N(x0 + R * c, 6 + (R * 0.85) * sn)); I.push(this.N(x0 + (R - T) * c, 6 + ((R - T) * 0.85) * sn)); }
    for (k = 0; k < m; k++) {
      var s1 = this.S(O[k], I[k + 1]), s2 = this.S(O[k + 1], I[k]);
      var c1 = this.C(O[k], O[k + 1], 0.93 * P), c2 = this.C(I[k], I[k + 1], 0.93 * P);
      this.panel([O[k], O[k + 1], I[k + 1], I[k]], [s1, s2, c1, c2]);
    }
    for (k = 1; k < m; k++) this.C(O[k], I[k], 0.95 * P);
    for (k = 0; k + 2 <= m; k++) { this.C(O[k], O[k + 2], 0.95 * P); this.C(I[k], I[k + 2], 0.95 * P); }
    this.C(I[0], I[m], 0.985); this.C(O[0], I[0], 0.98); this.C(O[m], I[m], 0.98);
    var sl = this.stake(x0 + R + 30), sr = this.stake(x0 - R - 30);
    this.C(O[0], sl, 0.99); this.C(O[m], sr, 0.99);
    return { O: O, I: I };
  };

  Builder.prototype.tents = function (sp) {
    var n = sp.n, W = sp.w, H = sp.h, b = [], a = [], i, x0 = sp.x || 0;
    for (i = 0; i <= n; i++) b.push(this.N(x0 - n * W / 2 + i * W, 6));
    for (i = 0; i < n; i++) a.push(this.N(x0 - n * W / 2 + i * W + W / 2, H));
    for (i = 0; i < n; i++) {
      var s1 = this.S(b[i], a[i]), s2 = this.S(b[i + 1], a[i]), c = this.C(b[i], b[i + 1], 0.9);
      this.panel([b[i], a[i], b[i + 1]], [s1, s2, c]);
      if (i > 0) { this.C(a[i - 1], a[i], 0.94); this.C(b[i], a[i - 1], 0.96); this.C(b[i], a[i], 0.96); }
      var tip = this.N(x0 - n * W / 2 + i * W + W / 2, H + 34); this.S(a[i], tip); this.C(tip, b[i], 0.985); this.C(tip, b[i + 1], 0.985);
    }
    var sl = this.stake(x0 - n * W / 2 - 38), sr = this.stake(x0 + n * W / 2 + 38);
    this.C(a[0], sl, 0.99); this.C(a[n - 1], sr, 0.99);
    var sl2 = this.stake(x0 - n * W / 2 - 14), sr2 = this.stake(x0 + n * W / 2 + 14);
    this.C(b[0], sl2, 0.99); this.C(b[n], sr2, 0.99);
  };

  Builder.prototype.twin = function (sp) {
    var gap = sp.gap, i, A = this.tower({ n: sp.n, w: sp.w, h: sp.h, taper: sp.taper, cols: sp.cols, x: -gap / 2, guys: 0 });
    var B = this.tower({ n: sp.n, w: sp.w, h: sp.h, taper: sp.taper, cols: sp.cols, x: gap / 2, guys: 0 });
    for (i = 1; i <= sp.n; i++) this.C(A.R[i], B.L[i], 0.94);
    var wTop = sp.w * (1 - (sp.taper || 0));
    var sl = this.stake(-gap / 2 - wTop / 2 - 34), sr = this.stake(gap / 2 + wTop / 2 + 34);
    this.C(A.L[sp.n], sl, 0.99); this.C(B.R[sp.n], sr, 0.99);
    for (i = 1; i < sp.n; i++) this.C(A.R[i], B.L[i + 1], 0.96);
  };

  FS.buildStructure = function (world, spec, matKey, cx, hs, by) {
    var M = MATS[matKey], b = new Builder(world, M, cx, hs, by);
    if (spec.type === 'tents') b.tents(spec); else if (spec.type === 'twin') b.twin(spec); else if (spec.type === 'dome') b.dome(spec); else b.tower(spec);
    return b.links;
  };

  if (typeof module !== 'undefined') module.exports = FS;
})(typeof window !== 'undefined' ? window : globalThis);
