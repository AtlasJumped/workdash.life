// Fennsmash: level-based tensegrity demolition game (Leo's spelling; other names floated: Smash Room, Tensegrity Tango).
// Plain JavaScript. Physics in sim.js, levels in levels.js, sound and particles in fx.js, special powers in specials.js.
(function () {
  'use strict';
  var FS = window.FS, TITLE = 'Fennsmash';
  var $ = function (id) { return document.getElementById(id); };
  var cv = $('c'), ctx = cv.getContext('2d', { alpha: false });
  var P = FS.Particles, A = FS.Audio, SP = FS.Specials;
  var qs = new URLSearchParams(location.search);
  var DEBUG_UNLOCK = qs.has('unlock');

  // ---------------------------------------------------------------- saved progress
  var SAVE_KEY = 'fensmash.v1';
  var save = { stars: {}, best: {}, maxLevel: 0, meter: 0.4, fun: { g: 1, meteors: false, slow: false, reduce: null, explode: false }, seenHelp: false, seenHint: false, last: 0, cleared: null, item: 'rock', custom: '' };
  function loadSave() { try { var s = JSON.parse(localStorage.getItem(SAVE_KEY) || 'null'); if (s && typeof s === 'object') { for (var k in s) save[k] = s[k]; save.fun = Object.assign({ g: 1, meteors: false, slow: false, reduce: null, explode: false }, s.fun || {}); } } catch (e) {}
    if (!save.cleared) { save.cleared = {}; for (var k2 in save.stars) if (save.stars[k2] > 0) save.cleared[k2] = 1; }
    if (!FS.ITEMS[save.item]) save.item = 'rock'; save.custom = cleanText(save.custom); }
  // typed launch text: plain text only, at most 24 characters, never parsed as code or markup
  function cleanText(t) { return String(t == null ? '' : t).replace(/[\u0000-\u001f\u007f]/g, '').slice(0, 24); }
  function persist() { try { localStorage.setItem(SAVE_KEY, JSON.stringify(save)); } catch (e) {} }
  loadSave();
  var reduced = save.fun.reduce == null ? !!(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches) : !!save.fun.reduce;
  document.body.classList.toggle('rm', reduced);

  // ---------------------------------------------------------------- state
  var W = 0, H = 0, pr = 1, s = 1, gy = 0, viewW = 900, portrait = false, layoutKey = '';
  var cliffEdge = 170, islandX0 = 600, islandX1 = 2000, landX0 = -500, floatY = 0, flip = false, layName = 'classic', structCx = 760, launcher = { x: 80, y: 0 };
  var under = 'water', launchAnim = 0, testFreeze = false;
  var world = null, level = null, levelIdx = 0, mode = 'title', phase = 'aim', paused = false, modal = null;
  var shotsLeft = 3, shotsUsed = 0, score = 0, shownScore = 0, broken = 0, totalLinks = 1, pct = 0, goalMet = false;
  var weapon = 'sling', aim = { angle: 0.8, power: 0.7, tx: 700, ty: 200 }, dragging = null, panelOpen = true, fxq = [], arcs = [];
  var SPECIAL_ORDER = ['ants', 'dogs', 'drones', 'dragons'];
  function earnedSpecials() { return DEBUG_UNLOCK ? 4 : Math.min(4, Math.floor(Object.keys(save.cleared || {}).length / 2)); }
  var meter = save.meter, strikes = [], settleT = 0, endT = 0, shake = 0, combo = 0, comboT = 0, t0 = 0, simT = 0, anyFun = false;
  var spawnMeteorT = 1, resultShown = false, totalFired = false, flashT = 0;
  var quality = 2, emaDt = 1 / 60, slowFrames = 0, fastFrames = 0, fpsFrames = 0, fpsT = 0, fps = 60;
  var bg = null, installEvt = null;

  var G = { world: null, level: null, cliffEdge: 0, islandX0: 0, structCx: 0, reduced: reduced,
    mult: function () { var k = SP.kind && FS.SPECIALS[SP.kind]; return k ? (k.mult[level.mat] || 1) : 1; },
    sfx: function (k, a, b) { A.play(k, a, b); } };

  function say(t) { $('live').textContent = ''; setTimeout(function () { $('live').textContent = t; }, 30); }
  var toastT = 0;
  function toast(t) { var e = $('toast'); e.textContent = t; e.hidden = false; toastT = 2.4; say(t); }

  // ---------------------------------------------------------------- layout
  function layout(force) {
    W = window.innerWidth; H = window.innerHeight; portrait = H > W * 1.05;
    var dprCap = quality >= 2 ? 2 : quality === 1 ? 1.5 : 1;
    pr = Math.min(window.devicePixelRatio || 1, dprCap);
    cv.width = Math.round(W * pr); cv.height = Math.round(H * pr);
    var minW = portrait ? 580 : 900, groundFrac = portrait ? 0.66 : 0.74, minH = portrait ? 520 : 400;
    s = Math.min(W / minW, (H * groundFrac) / minH); gy = H * groundFrac; viewW = W / s;
    placeLevel();
    var key = (portrait ? 'p' : 'l') + Math.round(viewW / 40);
    if (layoutKey && key !== layoutKey && world && !force && mode === 'play' && shotsUsed === 0 && !SP.active()) { layoutKey = key; startLevel(levelIdx, true); }
    else if (layoutKey && key !== layoutKey && mode === 'play' && !force) { layoutKey = key; startLevel(levelIdx, true); toast('Layout changed, level restarted'); }
    layoutKey = key; makeBg();
  }
  function makeBg() {
    var r = mulberry(7), layers = [], i, k;
    for (k = 0; k < 3; k++) { var a = []; for (i = 0; i < 5; i++) a.push({ f: 0.004 + r() * 0.012 + k * 0.004, ph: r() * 6.3, am: 30 + r() * 40 + (2 - k) * 14 }); layers.push(a); }
    var stars = []; for (i = 0; i < 90; i++) stars.push({ x: r(), y: r() * 0.55, z: r() });
    var clouds = []; for (i = 0; i < 7; i++) clouds.push({ x: r() * 1.4, y: 0.06 + r() * 0.3, sc: 0.6 + r() * 0.9, sp: 3 + r() * 6 });
    var tufts = []; for (i = 0; i < 40; i++) tufts.push({ x: r(), sc: 0.6 + r() * 0.8 });
    var far = []; for (i = 0; i < 6; i++) far.push({ x: r() * 1.3, y: 0.05 + r() * 0.22, sc: 0.6 + r() * 0.8, sp: 1 + r() * 2 });
    var sky = []; for (i = 0; i < 14; i++) sky.push({ h: r(), w: r() });
    var birds = []; for (i = 0; i < 6; i++) birds.push({ x: r(), y: 0.15 + r() * 0.35, sp: 1 + r() * 1.5, ph: r() * 6.3, sc: 0.7 + r() * 0.6 });
    var lanterns = []; for (i = 0; i < 9; i++) lanterns.push({ x: r(), sp: 0.5 + r() * 0.8, ph: r(), sz: 3 + r() * 2.5 });
    bg = { layers: layers, stars: stars, clouds: clouds, tufts: tufts, far: far, sky: sky, birds: birds, lanterns: lanterns };
  }
  // Where the launcher, the gap, and the structure sit for this level's layout (world units, launcher always on the left; mirror only flips the drawing)
  function placeLevel() {
    layName = level ? level.layout || 'classic' : 'classic'; flip = layName === 'mirror';
    structCx = viewW - 170; islandX0 = structCx - 150; islandX1 = viewW + 500; floatY = 0; landX0 = -500;
    launcher.x = portrait ? 66 : 84; cliffEdge = portrait ? 150 : 170;
    if (layName === 'middle' || layName === 'mirror') {
      launcher.x = Math.round(Math.max(portrait ? 116 : 140, Math.min(viewW * 0.36, islandX0 - (portrait ? 150 : 236))));
      landX0 = launcher.x - 72; cliffEdge = launcher.x + 78;
    } else if (layName === 'float') {
      structCx = viewW - 205; floatY = portrait ? 92 : 104; islandX0 = structCx - 165; islandX1 = structCx + 165;
    }
    under = level ? (layName === 'float' ? 'clouds' : ['water', 'water', 'lava', 'clouds'][level.world]) : 'water';
    P.tint = under;
    G.cliffEdge = cliffEdge; G.islandX0 = islandX0; G.structCx = structCx; G.landY = floatY; G.landX0 = landX0;
  }
  function mulberry(a) { return function () { a |= 0; a = a + 0x6D2B79F5 | 0; var t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }

  // ---------------------------------------------------------------- level control
  function unlockedWeapons() { return Object.keys(FS.WEAPONS); }
  function canPlay(i) { return DEBUG_UNLOCK || i <= save.maxLevel; }
  function funOn() { return save.fun.g !== 1 || save.fun.meteors || save.fun.slow || save.fun.explode; }

  function startLevel(i, quiet) {
    levelIdx = Math.max(0, Math.min(FS.LEVELS.length - 1, i)); level = FS.LEVELS[levelIdx]; G.level = level; save.last = levelIdx; placeLevel();
    world = new FS.World(); G.world = world; world.bounds = { x0: -400, x1: viewW + 600 };
    world.platforms = [{ x0: landX0, x1: cliffEdge, y: 0 }, floatY ? { x0: islandX0, x1: islandX1, y: floatY, th: 46, float: true } : { x0: islandX0, x1: islandX1, y: 0 }];
    world.gScale = save.fun.g; P.clear(); SP.stop(); strikes = [];
    world.cb.onBreak = onBreak; world.cb.onHit = onHit; world.cb.onExplode = onExplode; world.cb.onSplash = onSplash; world.cb.onGround = onGround; world.cb.onThud = function () { A.play('thud'); }; world.cb.onThunder = onThunder; world.cb.onImpact = onImpact; fxq = []; arcs = [];
    FS.buildStructure(world, level.spec, level.mat, structCx, level.hs, floatY); spawnMinions();
    totalLinks = world.links.length; broken = 0; pct = 0; score = 0; shownScore = 0; shotsLeft = 3; shotsUsed = 0; goalMet = false; combo = 0; settleT = 0; endT = 0; resultShown = false; totalFired = false;
    phase = 'aim'; anyFun = funOn(); spawnMeteorT = 1.5; world.t = 0;
    var ws = unlockedWeapons(); if (ws.indexOf(weapon) < 0) weapon = ws[0]; buildWeaponBar(); defaultAim(); closeModals(); updateHud(true);
    $('lvlTitle').textContent = 'Level ' + (levelIdx + 1) + ': ' + level.name; $('dgoal').style.left = level.goal + '%';
    if (!quiet) say('Level ' + (levelIdx + 1) + ', ' + level.name + '. ' + LAYOUT_SAY[layName] + ' Destroy ' + level.goal + ' percent in three shots.');
    $('hint').hidden = true;
    if (!save.seenHint && levelIdx === 0) { $('hint').textContent = 'Hold and drag back anywhere to pull back, let go to launch, right click to reset. Or use Easy aim at the bottom.'; $('hint').hidden = false; }
  }
  var LAYOUT_SAY = { classic: 'Launch from the left edge.', middle: 'Launch from the middle rock.', mirror: 'Launch from the middle rock toward the left.', float: 'The camp floats in the sky.' };
  function defaultAim() {
    var W_ = FS.WEAPONS[weapon]; aim.angle = clampA(0.75, weapon); aim.power = 0.72; aim.tx = structCx; aim.ty = 150 + floatY; syncSliders();
  }
  function clampA(a, k) { var W_ = FS.WEAPONS[k || weapon]; return Math.max((W_.amin || 3) / 57.2958, Math.min((W_.amax || 85) / 57.2958, a)); }

  // ---------------------------------------------------------------- world callbacks
  var causeLog = null;
  function onBreak(l, cause) {
    broken++; if (causeLog) causeLog[cause] = (causeLog[cause] || 0) + 1;
    var m = (l.a.x + l.b.x) / 2, my = (l.a.y + l.b.y) / 2, M = l.M, i;
    var pts = Math.round(M.value * (l.type === 'cable' ? 0.5 : 1) * (cause === 'sink' ? 0.3 : 1) * (1 + Math.min(2, combo * 0.12)));
    combo++; comboT = 0.7; score += pts; addMeter(pts);
    if (cause !== 'sink') {
      var n = reduced ? 2 : 4; for (i = 0; i < n; i++) P.chip(m, my, l.type === 'cable' ? M.cable : (i % 2 ? M.strut : M.strutDark), 160);
      if (!reduced && l.M.key !== 'x') for (i = 0; i < 2; i++) P.spark(m, my, Math.random() * 6.3, 120 + Math.random() * 160, 0.4, '#fff3c0');
      var L = Math.hypot(l.b.x - l.a.x, l.b.y - l.a.y), ang = Math.atan2(l.b.y - l.a.y, l.b.x - l.a.x);
      var halves = l.type === 'cable' ? 1 : 2;
      for (i = 0; i < halves; i++) {
        var n1 = i === 0 ? l.a : l.b, cx = halves === 1 ? m : (i === 0 ? (l.a.x + m) / 2 : (l.b.x + m) / 2), cy = halves === 1 ? my : (i === 0 ? (l.a.y + my) / 2 : (l.b.y + my) / 2);
        P.add({ kind: 'piece', x: cx, y: cy, vx: (n1.x - n1.px) * 180 + (Math.random() - 0.5) * 90, vy: (n1.y - n1.py) * 180 + Math.random() * 70, g: 1, life: 2.4, max: 2.4, len: halves === 1 ? L : L / 2, ang: ang, vr: (Math.random() - 0.5) * 8, w: l.w, col: l.type === 'cable' ? M.cable : M.strut, dark: M.strutDark, rot: 0, cable: l.type === 'cable' });
      }
      if (pts >= 8 && combo < 14 || combo % 4 === 0) P.text(m, my + 8, '+' + pts, '#fff6c8', false);
      A.play('crack', M.key || level.mat);
    }
    updateStatus();
  }
  function onHit(p, l, sp, x, y) { A.play('hit'); if (!reduced) for (var i = 0; i < 4; i++) P.spark(x, y, Math.random() * 6.3, 100 + Math.random() * 220, 0.35); shake = Math.min(8, shake + sp / 220); }
  function onExplode(x, y, R, kind) {
    P.boom(x, y, R * 0.55, reduced); A.play('boom', R > 60 ? 1 : 0); shake = Math.min(14, shake + R / 9); flashT = reduced ? 0 : Math.min(0.25, flashT + 0.12);
    if (!world.onPlatform(x) && y < 20) { P.splash(x, FS.WATER_Y, 300, 4); }
  }
  function onSplash(x, y, sp) { P.splash(x, y, sp, sp > 300 ? 4 : 2); A.play('splash'); }
  // launched things break apart where they first hit: screens crack into shards, the printer throws paper, the clock spills gears
  var SCREEN = { phone: '#7fd0ff', laptop: '#9fe0ff', computer: '#a8d8ff' };
  function onImpact(p, x, y) {
    if (!p.item || p.cracked) return; p.cracked = true; var i, n, k = p.item, many = reduced ? 0.5 : 1;
    if (SCREEN[k]) { n = Math.round((k === 'phone' ? 8 : k === 'laptop' ? 12 : 14) * many); for (i = 0; i < n; i++) P.shard(x, y, i % 3 ? SCREEN[k] : '#e9f6ff', 200); for (i = 0; i < 4; i++) P.chip(x, y, k === 'computer' ? '#d8cfb4' : '#3a4150', 160); A.play('shatter'); }
    else if (k === 'printer') { n = Math.round(10 * many); for (i = 0; i < n; i++) P.sheet(x, y + 6); for (i = 0; i < 5; i++) P.chip(x, y, '#d6d6d0', 150); A.play('paper'); A.play('crate'); }
    else if (k === 'clock') { n = Math.round(8 * many); for (i = 0; i < n; i++) P.gear(x, y, i % 2 ? '#e0c060' : '#c9ced8'); P.shard(x, y, '#e9f6ff', 140); P.shard(x, y, '#e9f6ff', 140); A.play('ring'); }
    else if (k === 'custom') { for (i = 0; i < 7; i++) P.chip(x, y, i % 2 ? '#c8924f' : '#8a5a2b', 170); if (p.label) P.text(x, y + 26, p.label, '#ffe7b8', false); A.play('crate'); }
    else if (k === 'grenade') {
      var wf = Math.sqrt(FS.WEAPONS[p.wpn || 'sling'].m), cnt = 10;
      for (i = 0; i < cnt; i++) { var a = (i / cnt) * 6.283 + Math.random() * 0.5, v = 420 + Math.random() * 200; world.proj.push({ x: x + Math.cos(a) * 6, y: y + Math.sin(a) * 6 + 4, vx: Math.cos(a) * v, vy: Math.sin(a) * v + 80, r: 2.6, m: 0.32 * wf, kind: 'shrap', pm: p.pm, life: 0.55, rot: 0, hits: 0, pierce: 1, slow: 0.3, gm: 1 }); }
      for (i = 0; i < 8; i++) P.spark(x, y, Math.random() * 6.3, 260 + Math.random() * 240, 0.35, '#ffe0a0');
    }
    else if (k === 'firework') { var cols = ['#ff5fa2', '#5fd0ff', '#ffe25f', '#7dff8a', '#c08bff'], m2 = reduced ? 10 : 30; for (i = 0; i < m2; i++) P.spark(x, y + 10, Math.random() * 6.3, 140 + Math.random() * 280, 0.7 + Math.random() * 0.5, cols[i % cols.length]); A.play('pop'); }
  }
  function onGround(n, v) { if (v > 260) { for (var i = 0; i < 3; i++) P.smoke(n.x, 4, 6, 0.8); A.play('thud'); } }

  function addMeter(pts) {
    var cap = 560 + 36 * levelIdx, was = meter >= 1; meter = Math.min(1, meter + pts / cap);
    if (!was && meter >= 1) { A.play('ready'); toast('Special power ready'); }
  }

  // ---------------------------------------------------------------- weapons and firing
  function setWeapon(k, quiet) {
    if (!FS.WEAPONS[k]) return;
    weapon = k; var bs = document.querySelectorAll('.wpn'); for (var i = 0; i < bs.length; i++) bs[i].setAttribute('aria-pressed', bs[i].dataset.w === k ? 'true' : 'false');
    $('pA').textContent = k === 'drone' ? 'Target' : 'Angle'; $('lP').hidden = k === 'drone'; aim.angle = clampA(aim.angle, k); syncSliders(); syncItemUi();
    if (!quiet) { A.play('ui'); say(FS.WEAPONS[k].name + ' selected. Tier: ' + tierName(k) + '.'); }
  }
  function tierName(k) { var t = FS.WEAPONS[k].tier; for (var i = 0; i < FS.TIERS.length; i++) if (FS.TIERS[i].key === t) return FS.TIERS[i].name; return ''; }
  var ICONS = {
    sling: '<svg viewBox="0 0 32 32"><path d="M16 29V16M16 16L7 5M16 16l9-11" stroke="#d9a35e" stroke-width="3.2" stroke-linecap="round" fill="none"/><path d="M7 5q9 7 18 0" stroke="#fff" stroke-width="1.6" fill="none"/><circle cx="16" cy="10" r="3.4" fill="#9fb0d6"/></svg>',
    'throw': '<svg viewBox="0 0 32 32"><circle cx="11" cy="7" r="3.4" fill="#ffd9b0"/><path d="M11 11v9M11 20l-4 8M11 20l4 8M11 13l-5 4M11 13l7-5" stroke="#eaf2ff" stroke-width="2.6" stroke-linecap="round" fill="none"/><path d="M21 5q4-1 7 3" stroke="#ffb547" stroke-width="1.6" fill="none" stroke-dasharray="2 2"/><circle cx="20" cy="6" r="2.8" fill="#9fb0d6"/></svg>',
    kick: '<svg viewBox="0 0 32 32"><circle cx="10" cy="6" r="3.4" fill="#ffd9b0"/><path d="M10 10v9M10 19l-3 9M10 19l9 4M10 12l-5 4M10 12l5 3" stroke="#eaf2ff" stroke-width="2.6" stroke-linecap="round" fill="none"/><circle cx="25" cy="24" r="4" fill="#f4f4f4" stroke="#334" stroke-width="1.2"/><path d="M29 20l2-1M29 24h2" stroke="#ffb547" stroke-width="1.4" stroke-linecap="round"/></svg>',
    cannon: '<svg viewBox="0 0 32 32"><path d="M6 20l17-9 4 7-17 9z" fill="#9fb0d6"/><circle cx="11" cy="25" r="4.4" fill="#d9a35e"/><circle cx="26" cy="10" r="2.4" fill="#ffb547"/></svg>',
    rocket: '<svg viewBox="0 0 32 32"><path d="M8 24L24 8c2 5 0 10-4 14z" fill="#e7efff"/><path d="M8 24l-3 3M11 21l-3 5M11 27l-1 3" stroke="#ff9d4a" stroke-width="2.4" stroke-linecap="round"/><circle cx="19" cy="13" r="2.2" fill="#4fe3c1"/></svg>',
    hammer: '<svg viewBox="0 0 32 32"><path d="M8 27L21 12" stroke="#c28a4a" stroke-width="3.4" stroke-linecap="round"/><rect x="15" y="4" width="14" height="9" rx="1.5" transform="rotate(40 22 9)" fill="#9fb0d6"/><path d="M10 3l-3 6h4l-2 6" stroke="#ffd24a" stroke-width="2" fill="none" stroke-linejoin="round"/></svg>',
    drone: '<svg viewBox="0 0 32 32"><rect x="11" y="13" width="10" height="6" rx="2" fill="#9fb0d6"/><path d="M3 11h10M19 11h10" stroke="#4fe3c1" stroke-width="2.6" stroke-linecap="round"/><path d="M16 20v8" stroke="#ff6b5c" stroke-width="3" stroke-linecap="round"/></svg>'
  };
  var WEAPON_KEYS = Object.keys(FS.WEAPONS);
  function buildWeaponBar() {
    var h = '', ws = unlockedWeapons();
    FS.TIERS.forEach(function (tr) {
      h += '<div class="tier t-' + tr.key + '" role="group" aria-label="' + tr.name + '"><span class="tl" aria-hidden="true">' + tr.name + '</span><div class="tb">';
      WEAPON_KEYS.forEach(function (k) {
        var W_ = FS.WEAPONS[k]; if (W_.tier !== tr.key) return;
        var u = ws.indexOf(k) >= 0, nm = W_.name, num = WEAPON_KEYS.indexOf(k) + 1;
        h += '<button class="wpn" data-w="' + k + '" aria-pressed="false" ' + (u ? '' : 'disabled') + ' aria-label="' + nm + ', ' + tr.name + ', key ' + num + '" title="' + nm + ' (' + num + ')">' + ICONS[k] + '<span>' + W_.short + '</span></button>';
      });
      h += '</div></div>';
    });
    $('wpns').innerHTML = h;
    var bs = document.querySelectorAll('.wpn'); for (var i = 0; i < bs.length; i++) bs[i].onclick = function () { if (!busy()) setWeapon(this.dataset.w); };
    setWeapon(weapon, true);
  }
  function vmax(k) { var w = FS.WEAPONS[k], need = (w.reach || 1.22) * Math.sqrt(Math.max(200, structCx - launcher.x + floatY * 0.6) * 900); return Math.max(w.speed, need); }
  function muzzle(k) {
    var a = aim.angle;
    if (k === 'sling') return { x: launcher.x, y: 52 };
    if (k === 'throw') return { x: launcher.x + 1 + Math.cos(a) * 14, y: 38 + Math.sin(a) * 14 };
    if (k === 'kick') return { x: launcher.x + 16, y: 1 + projRadius('kick') };
    if (k === 'cannon') return { x: launcher.x + 6 + Math.cos(a) * 40, y: 30 + Math.sin(a) * 40 };
    return { x: launcher.x + Math.cos(a) * 34, y: 40 + Math.sin(a) * 34 };
  }
  // the thing being launched: a launch item for the Slingshot, Throw, Kick, and Cannon, nothing for the others
  function itemKey(k) { return FS.WEAPONS[k || weapon].item ? (save.item === 'custom' && !save.custom ? 'rock' : save.item) : null; }
  function launchSpeed() { var ik = itemKey(); return vmax(weapon) * (0.28 + 0.72 * aim.power) * (ik ? FS.ITEMS[ik].spd : 1); }
  function projRadius(k) { var ik = itemKey(k); return FS.WEAPONS[k].r * (ik ? FS.ITEMS[ik].rm : 1); }
  function makeProj(k) {
    var W_ = FS.WEAPONS[k], mz = muzzle(k), sp = launchSpeed(), pm = level.pm, ik = itemKey(k), it = ik ? FS.ITEMS[ik] : null;
    var o = { x: mz.x, y: mz.y, vx: Math.cos(aim.angle) * sp, vy: Math.sin(aim.angle) * sp, r: projRadius(k), m: W_.m * (it ? it.mm : 1), kind: k === 'cannon' ? 'ball' : k === 'rocket' ? 'rocket' : 'stone', pm: pm, life: 7, rot: 0, hits: 0, pierce: W_.pierce || 1, slow: W_.slow || 0.5, wpn: k, splash: W_.splash || 0, splashK: W_.splashK || 0 };
    if (ik && ik !== 'rock') { o.kind = 'item'; o.item = ik; if (ik === 'custom') o.label = save.custom; o.spin = (Math.random() < 0.5 ? -1 : 1) * (4 + Math.random() * 4); }
    if (k === 'kick' && ik === 'rock') o.kind = 'kickball';
    if (k === 'hammer') { o.kind = 'hammer'; o.expl = true; o.R = W_.R; o.D = 0; o.imp = 0; o.pierce = 1; }
    else if (it && it.burst) { // grenade and firework burst on first contact; the blast scales a little with the launcher
      var wf = Math.sqrt(W_.m);
      o.expl = true; o.kind = it.burst; o.item = ik;
      if (it.burst === 'grenade') { o.R = 34; o.D = 0.55 * wf * pm; o.imp = 220; }
      else { o.R = 44; o.D = 0.75 * wf * pm; o.imp = 200; }
    }
    else if (save.fun.explode && k !== 'rocket') { o.expl = true; o.R = k === 'cannon' ? 70 : 52; o.D = (k === 'cannon' ? 2.8 : 1.7) * pm; o.imp = k === 'cannon' ? 420 : 300; }
    if (k === 'rocket') { o.expl = true; o.R = W_.R * (1 + 0.04 * levelIdx); o.D = W_.D * pm; o.imp = W_.imp; o.thr = W_.thr; o.acc = W_.acc; o.gm = 0.55; }
    return o;
  }
  function busy() { return world.proj.length > 0 || strikes.length > 0 || fxq.length > 0 || SP.active() || phase !== 'aim'; }
  function canFire() { return mode === 'play' && !paused && !modal && phase === 'aim' && shotsLeft > 0 && world.proj.length === 0 && strikes.length === 0 && fxq.length === 0 && !SP.active(); }
  var FIRE_SND = { sling: 'sling', 'throw': 'toss', kick: 'kick', cannon: 'cannon', rocket: 'rocket', hammer: 'whoosh', drone: 'drone' };
  function fire() {
    if (!canFire()) return false;
    A.play(FIRE_SND[weapon]);
    shotsLeft--; shotsUsed++; combo = 0; launchAnim = 1;
    var cap = FS.TUNE.shotCap[FS.WEAPONS[weapon].tier]; world.shot = cap ? { n: 0, max: Math.max(1, Math.round(cap * totalLinks)) } : null;
    if (weapon === 'drone') {
      var top = 330 + floatY * 0.6; for (var i = 0; i < 3; i++) strikes.push({ x: -60 - i * 46, y: top - i * 14, off: (i - 1) * 40, dropped: false, tx: aim.tx });
    } else {
      world.proj.push(makeProj(weapon)); var mz = muzzle(weapon);
      if (weapon !== 'throw' && weapon !== 'kick') for (var j = 0; j < 8; j++) P.smoke(mz.x, mz.y, 7, 0.8);
      else for (var j2 = 0; j2 < 4; j2++) P.smoke(mz.x, weapon === 'kick' ? 3 : mz.y, 4, 0.5);
      if (weapon === 'cannon' || weapon === 'hammer') { shake = Math.min(14, shake + 6); P.boom(mz.x, mz.y, 14, true); }
    }
    save.seenHint = true; $('hint').hidden = true; phase = 'flight'; settleT = 0; fireRecoil = 1; updateHud(); say('Fired. ' + shotsLeft + ' shots left.');
    return true;
  }
  var fireRecoil = 0;

  function spawnMeteor() {
    var x = structCx + (Math.random() - 0.5) * 360 + 140, y = 620;
    world.proj.push({ x: x, y: y, vx: -220 - Math.random() * 160, vy: -480 - Math.random() * 160, r: 12, m: 3, kind: 'meteor', expl: true, R: 50, D: 1.9 * level.pm, imp: 300, pm: level.pm, life: 5, rot: 0, gm: 0.2, pierce: 1, slow: 1, meteor: true });
    A.play('meteor');
  }


  // ---------------------------------------------------------------- thunder hammer
  function jag(x0, y0, x1, y1, n, amp) {
    var pts = [{ x: x0, y: y0 }], i; for (i = 1; i < n; i++) { var t = i / n; pts.push({ x: x0 + (x1 - x0) * t + (Math.random() - 0.5) * amp, y: y0 + (y1 - y0) * t + (Math.random() - 0.5) * amp * 0.5 }); } pts.push({ x: x1, y: y1 }); return pts;
  }
  function aliveNodes() {
    var o = [], seen = {}; world.links.forEach(function (l) { if (!l.broken) [l.a, l.b].forEach(function (n) { if (!seen[n.id] && !n.dead && !n.fixed) { seen[n.id] = 1; o.push(n); } }); }); return o;
  }
  function zapAt(x, y, r, amt) {
    var i, l, d; for (i = 0; i < world.links.length; i++) { l = world.links[i]; if (l.broken) continue; d = FS.segDist(l, x, y); if (d.d < r) { world.damage(l, amt * (1 - d.d / r * 0.5), 'bolt'); l.heat = 1; } }
    for (i = 0; i < world.nodes.length; i++) { var n = world.nodes[i]; if (n.dead || n.inv === 0) continue; var dd = Math.hypot(n.x - x, n.y - y); if (dd < r * 1.5) world.impulse(n, (n.x - x) / (dd || 1) * 220, 160, 1 / 120); }
    for (i = 0; i < (reduced ? 4 : 12); i++) P.spark(x, y, Math.random() * 6.3, 120 + Math.random() * 300, 0.45, '#c8ecff');
    P.add({ kind: 'flash', x: x, y: y, vx: 0, vy: 0, life: 0.18, max: 0.18, size: 34, rot: 0 });
  }
  function onThunder(x, y) {
    var W_ = FS.WEAPONS.hammer, pm = level.pm, R = W_.R * (1 + 0.04 * levelIdx), near = aliveNodes().filter(function (n) { return Math.hypot(n.x - x, n.y - y) < R; });
    P.boom(x, y, 14, true); A.play('thud'); shake = Math.min(14, shake + 5);
    if (!near.length) { P.text(x, y + 20, 'No structure in reach', '#dfeeff', false); return; }
    near.sort(function (a, b) { return Math.hypot(a.x - x, a.y - y) - Math.hypot(b.x - x, b.y - y); });
    var targets = [], pool = near.slice(), nb = Math.min(W_.bolts + Math.floor(levelIdx / 4), pool.length), i;
    for (i = 0; i < nb; i++) targets.push(pool.splice(Math.floor(Math.random() * Math.min(pool.length, 6)), 1)[0]);
    var visited = {};
    targets.forEach(function (n, k) {
      visited[n.id] = 1;
      fxq.push({ delay: 0.1 + k * 0.13, run: function () {
        arcs.push({ pts: jag(n.x + (Math.random() - 0.5) * 60, 760, n.x, n.y, 14, 38), life: 0.32, max: 0.32, w: 3.2 });
        zapAt(n.x, n.y, 34, W_.D * pm * 1.3); flashT = reduced ? 0 : Math.min(0.22, flashT + 0.1); shake = Math.min(14, shake + 3); A.play('thunder');
      } });
    });
    var from = targets[targets.length - 1], t0 = 0.1 + targets.length * 0.13 + 0.05, hop;
    for (hop = 0; hop < W_.chain; hop++) {
      fxq.push({ delay: t0 + hop * 0.085, run: function () {
        var best = null, bd = 120, nodes = aliveNodes(), j;
        for (j = 0; j < nodes.length; j++) { var q = nodes[j]; if (visited[q.id]) continue; var d = Math.hypot(q.x - from.x, q.y - from.y); if (d < bd) { bd = d; best = q; } }
        if (!best) return; visited[best.id] = 1;
        arcs.push({ pts: jag(from.x, from.y, best.x, best.y, 7, 14), life: 0.28, max: 0.28, w: 2.4 });
        world.links.forEach(function (l) { if (!l.broken && ((l.a === from && l.b === best) || (l.b === from && l.a === best))) world.damage(l, 1.6 * pm * 1.4, 'arc'); });
        zapAt(best.x, best.y, 22, W_.D * pm * 0.8); A.play('zap'); from = best;
      } });
    }
  }

  // ---------------------------------------------------------------- aiming input
  var ptr = null;
  function toWorld(px, py) { return { x: (flip ? W - px : px) / s, y: (gy - py) / s }; }
  cv.addEventListener('pointerdown', function (e) {
    if (mode !== 'play' || paused || modal) return; if (!A.on) {} e.preventDefault();
    if (e.button === 2) { ptr = null; dragging = false; defaultAim(); say('Aim reset'); return; } // right click resets the aim
    try { cv.setPointerCapture(e.pointerId); } catch (er) {}
    ptr = { id: e.pointerId, sx: e.clientX, sy: e.clientY, moved: false };
    if (weapon === 'drone') { var w = toWorld(e.clientX, e.clientY - 56); aim.tx = Math.max(islandX0 - 40, Math.min(viewW - 10, w.x)); aim.ty = Math.max(20 + floatY, w.y); }
    closeItemPop(); dragging = true;
  });
  cv.addEventListener('pointermove', function (e) {
    if (!ptr || e.pointerId !== ptr.id) return;
    if (weapon === 'drone') { var w = toWorld(e.clientX, e.clientY - 56); aim.tx = Math.max(islandX0 - 40, Math.min(viewW - 10, w.x)); aim.ty = Math.max(20 + floatY, w.y); ptr.moved = true; syncSliders(); return; }
    var dx = (ptr.sx - e.clientX) / s * (flip ? -1 : 1), dy = (e.clientY - ptr.sy) / s, len = Math.hypot(dx, dy);
    if (len > 4) ptr.moved = true;
    if (len > 8) { aim.angle = clampA(Math.atan2(dy, Math.max(dx, 0.001))); aim.power = Math.max(0.05, Math.min(1, len / 150)); syncSliders(); }
    ptr.len = len;
  });
  function release(e) {
    if (!ptr || (e && e.pointerId !== ptr.id)) return; var p = ptr; ptr = null; dragging = false;
    if (!p.moved) return;
    if (weapon !== 'drone' && (p.len || 0) < 16) return;
    fire();
  }
  cv.addEventListener('pointerup', release); cv.addEventListener('pointercancel', function () { ptr = null; dragging = false; });
  cv.addEventListener('contextmenu', function (e) { e.preventDefault(); });

  function syncSliders() {
    if (weapon === 'drone') { $('rA').min = Math.round(islandX0 - 40); $('rA').max = Math.round(viewW - 10); $('rA').value = Math.round(aim.tx); $('oA').textContent = Math.round(aim.tx); }
    else { var W_ = FS.WEAPONS[weapon]; $('rA').min = W_.amin || 3; $('rA').max = W_.amax || 85; $('rA').value = Math.round(aim.angle * 57.2958); $('oA').textContent = Math.round(aim.angle * 57.2958) + '°'; }
    $('rP').value = Math.round(aim.power * 100); $('oP').textContent = Math.round(aim.power * 100) + '%';
  }
  $('rA').oninput = function () { if (weapon === 'drone') aim.tx = +this.value; else aim.angle = clampA(this.value / 57.2958); syncSliders(); };
  $('rP').oninput = function () { aim.power = this.value / 100; syncSliders(); };
  $('bFire').onclick = function () { fire(); };
  $('bPrec').onclick = function () { panelOpen = !panelOpen; this.setAttribute('aria-pressed', panelOpen); $('prec').hidden = !panelOpen; syncSliders(); say(panelOpen ? 'Aim panel shown. Use the sliders and the Fire button.' : 'Aim panel hidden.'); };

  // ---------------------------------------------------------------- the Launch menu: what the Slingshot, Throw, Kick, and Cannon launch
  var itemPopOpen = false;
  function buildItemUi() {
    var sel = $('selItem'); while (sel.firstChild) sel.removeChild(sel.firstChild);
    FS.ITEM_ORDER.concat(['custom']).forEach(function (k) { var o = document.createElement('option'); o.value = k; o.textContent = k === 'custom' ? 'Your own words (type below)' : FS.ITEMS[k].name; sel.appendChild(o); });
    sel.value = save.item; $('txtItem').value = save.custom;
    sel.onchange = function () { setItem(this.value); };
    $('txtItem').oninput = function () {
      var t = cleanText(this.value); if (t !== this.value) this.value = t; save.custom = t;
      if (t) setItem('custom', true); else if (save.item === 'custom') setItem('rock', true); else { persist(); syncItemUi(); }
    };
    $('bItem').onclick = toggleItemPop; $('bItemOk').onclick = function () { closeItemPop(true); };
    $('itemPop').addEventListener('keydown', function (e) { if (e.key === 'Escape') { closeItemPop(true); e.stopPropagation(); e.preventDefault(); } });
    document.addEventListener('pointerdown', function (e) { if (itemPopOpen && !$('itemPop').contains(e.target) && !$('bItem').contains(e.target)) closeItemPop(false); });
  }
  function setItem(k, quiet) { if (!FS.ITEMS[k]) k = 'rock'; save.item = k; persist(); syncItemUi(); if (!quiet) { A.play('ui'); say('Launching: ' + itemLabel()); } }
  function itemLabel() { return save.item === 'custom' ? (save.custom ? save.custom + ' on a crate' : FS.ITEMS.rock.name) : FS.ITEMS[save.item].name; }
  function syncItemUi() {
    if (!$('selItem').options.length) return;
    var k = save.item, it = FS.ITEMS[k], ok = !!FS.WEAPONS[weapon].item, empty = k === 'custom' && !save.custom;
    $('selItem').value = k;
    $('itemName').textContent = empty ? FS.ITEMS.rock.name : k === 'custom' ? save.custom : it.name;
    $('itemDesc').textContent = (empty ? 'Type something below. Until then we launch a rock.' : it.desc) + ' Mass ' + Math.round(it.mm * 100) + ' percent, size ' + Math.round(it.rm * 100) + ' percent of a rock.';
    $('itemNote').textContent = ok ? 'Used by the Slingshot, Throw, Kick, and Cannon.' : 'The ' + FS.WEAPONS[weapon].name + ' fires its own ammo. Pick the Slingshot, Throw, Kick, or Cannon to launch this.';
    $('bItem').classList.toggle('na', !ok);
    $('bItem').setAttribute('aria-label', 'Launch: ' + itemLabel() + (ok ? '' : ', not used by the ' + FS.WEAPONS[weapon].name) + '. Change what you launch');
    drawItemIcon();
  }
  function toggleItemPop() { if (itemPopOpen) closeItemPop(true); else openItemPop(); }
  function openItemPop() { if (mode !== 'play' || modal) return; itemPopOpen = true; $('itemPop').hidden = false; $('bItem').setAttribute('aria-expanded', 'true'); syncItemUi(); try { $('selItem').focus(); } catch (e) {} }
  function closeItemPop(refocus) { if (!itemPopOpen) return; itemPopOpen = false; $('itemPop').hidden = true; $('bItem').setAttribute('aria-expanded', 'false'); if (refocus) try { $('bItem').focus(); } catch (e) {} }
  function drawItemIcon() {
    var c2 = $('itemIco'); if (!c2 || !c2.getContext) return; var x = c2.getContext('2d'), d = Math.min(2, window.devicePixelRatio || 1), sz = 28;
    c2.width = sz * d; c2.height = sz * d; x.setTransform(d, 0, 0, -d, sz * d / 2, sz * d / 2);
    var k = itemKey('sling') || 'rock', r = 7.5;
    x.save(); x.rotate(k === 'laptop' || k === 'printer' ? 0 : -0.25);
    if (k === 'rock') drawStone(x, r, 0, 'stone'); else drawItem(x, k, r, false, 0);
    x.restore();
  }

  document.addEventListener('keydown', function (e) {
    if (e.target && /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName) && e.target.type !== 'range') return;
    var k = e.key;
    if (k === 'Escape') { if (itemPopOpen) { closeItemPop(true); return; } if (modal) { closeModals(); if (mode === 'play') paused = false; } else if (mode === 'play') openPause(); return; }
    if (mode !== 'play' || modal) { return; }
    var sh = e.shiftKey ? 5 : 1;
    if (k === 'ArrowUp') { if (weapon === 'drone') aim.tx += 6 * sh; else aim.angle = clampA(aim.angle + sh / 57.3); syncSliders(); e.preventDefault(); }
    else if (k === 'ArrowDown') { if (weapon === 'drone') aim.tx -= 6 * sh; else aim.angle = clampA(aim.angle - sh / 57.3); syncSliders(); e.preventDefault(); }
    else if (k === 'ArrowRight') { aim.power = Math.min(1, aim.power + 0.02 * sh); syncSliders(); e.preventDefault(); }
    else if (k === 'ArrowLeft') { aim.power = Math.max(0.05, aim.power - 0.02 * sh); syncSliders(); e.preventDefault(); }
    else if (k === ' ' || k === 'Enter') { if (document.activeElement && document.activeElement.tagName === 'BUTTON') return; fire(); e.preventDefault(); }
    else if (k >= '1' && k <= String(WEAPON_KEYS.length)) { var ws = unlockedWeapons(), kk = WEAPON_KEYS[+k - 1]; if (ws.indexOf(kk) >= 0 && !busy()) setWeapon(kk); }
    else if (k === 'l' || k === 'L') { toggleItemPop(); e.preventDefault(); }
    else if (k === 's' || k === 'S') openPicker();
    else if (k === 'r' || k === 'R') startLevel(levelIdx);
    else if (k === 'm' || k === 'M') toggleSound();
  });

  // ---------------------------------------------------------------- special powers
  function openPicker() {
    if (SP.active() || mode !== 'play' || phase === 'done') return;
    var earned = earnedSpecials();
    if (earned === 0) { toast('Beat 2 levels to earn your first special power'); return; }
    if (meter < 1) { toast('Fill the meter with points first'); return; }
    var h = '', keys = SPECIAL_ORDER, i;
    for (i = 0; i < keys.length; i++) {
      var d = FS.SPECIALS[keys[i]], eff = Math.round(Math.min(1, (d.mult[level.mat] || 1) / 3.2) * 100);
      var locked = i >= earned;
      if (locked) { h += '<button class="pk" disabled aria-label="' + d.name + ', locked. Beat ' + (2 * (i + 1) - Object.keys(save.cleared).length) + ' more levels to earn it"><b>' + d.name + '</b><span>Locked. Beat ' + (2 * (i + 1) - Object.keys(save.cleared).length) + ' more levels.</span></button>'; continue; }
      h += '<button class="pk" data-k="' + keys[i] + '" aria-label="' + d.name + '. ' + d.blurb + '. ' + eff + ' percent effective against ' + FS.MATS[level.mat].name + '"><b>' + d.name + '</b><span>' + d.blurb + '. ' + d.best + '.</span><div class="eff" title="Effect against ' + FS.MATS[level.mat].name + '"><i style="width:' + eff + '%"></i></div></button>';
    }
    $('pkGrid').innerHTML = h; var bs = $('pkGrid').querySelectorAll('.pk'); for (i = 0; i < bs.length; i++) bs[i].onclick = function () { startSpecial(this.dataset.k); };
    openModal('picker', $('pkGrid').querySelector('.pk:not([disabled])'));
  }
  function startSpecial(k) {
    world.shot = null; closeModals(); paused = false; meter = 0; SP.start(k, G); phase = phase === 'aim' ? 'flight' : phase; settleT = 0; toast(FS.SPECIALS[k].name + '!'); updateHud();
    if (k === 'dragons') A.play('roar');
  }
  $('bSpec').onclick = openPicker; $('bPkCancel').onclick = function () { closeModals(); paused = false; };

  // ---------------------------------------------------------------- end of level
  function judge() {
    if (resultShown) return; resultShown = true; phase = 'done';
    var total = pct >= 97, win = pct >= level.goal, bonusShots = win ? shotsLeft * 400 : 0, bonusTotal = total ? 2500 : 0, finalScore = score + bonusShots + bonusTotal;
    var stars = win ? (total ? 3 : (shotsLeft >= 1 || pct >= 88 ? 2 : 1)) : 0;
    if (anyFun && stars > 1) stars = 1;
    var earnedBefore = earnedSpecials();
    if (win) {
      save.cleared[levelIdx] = 1;
      if (!anyFun) { save.stars[levelIdx] = Math.max(save.stars[levelIdx] || 0, stars); save.best[levelIdx] = Math.max(save.best[levelIdx] || 0, finalScore); }
      save.maxLevel = Math.max(save.maxLevel, Math.min(FS.LEVELS.length - 1, levelIdx + 1)); A.play(total ? 'total' : 'win');
    } else A.play('fail');
    var newSp = earnedSpecials() > earnedBefore ? FS.SPECIALS[SPECIAL_ORDER[earnedSpecials() - 1]].name : null;
    save.meter = meter; persist();
    $('rsTitle').textContent = total ? 'Total destruction' : win ? 'Level cleared' : 'Not this time';
    var st = ''; for (var i = 0; i < 3; i++) st += '<span class="' + (i < stars ? '' : 'off') + '">★</span>'; $('stars').innerHTML = win ? st : '';
    $('rsMsg').textContent = win ? (total ? 'Nothing left standing. Bonus awarded.' : 'You reached the goal of ' + level.goal + ' percent.') : 'You reached ' + pct + ' percent and needed ' + level.goal + '. Retry as often as you like.' + (levelIdx < 4 && !win ? ' Aim for the poles and the guy lines.' : '') + (newSp ? ' New special power: ' + newSp + '.' : '');
    $('rsStats').innerHTML = '<dt>Destroyed</dt><dd>' + pct + '%</dd><dt>Points</dt><dd>' + score + '</dd>' + (win ? '<dt>Shots left bonus</dt><dd>+' + bonusShots + '</dd>' : '') + (total ? '<dt>Total destruction</dt><dd>+2500</dd>' : '') + '<dt>Final score</dt><dd>' + finalScore + '</dd>' + (anyFun ? '<dt>Fun option on</dt><dd>stars capped</dd>' : '');
    $('bNext').hidden = !(win && levelIdx < FS.LEVELS.length - 1);
    setTimeout(function () { if (mode === 'play' && phase === 'done' && !testFreeze) { openModal('result', win && !$('bNext').hidden ? $('bNext') : $('bRetry')); say($('rsTitle').textContent + '. ' + $('rsMsg').textContent); } }, 450);
  }

  // ---------------------------------------------------------------- UI plumbing
  var lastFocus = null;
  function openModal(id, focusEl) {
    closeModals(true); lastFocus = document.activeElement; modal = id; $(id).hidden = false; paused = (mode === 'play');
    var el = focusEl || $(id).querySelector('button'); if (el) try { el.focus(); } catch (e) {}
  }
  function closeModals(keep) {
    ['how', 'fun', 'picker', 'result', 'pause'].forEach(function (id) { $(id).hidden = true; });
    if (!keep) { modal = null; paused = false; if (lastFocus && lastFocus.focus && document.body.contains(lastFocus)) { try { lastFocus.focus(); } catch (e) {} } }
  }
  document.addEventListener('keydown', function (e) {
    if (e.key !== 'Tab' || !modal) return; var m = $(modal), f = m.querySelectorAll('button:not([disabled]),input,[tabindex]'); if (!f.length) return;
    var first = f[0], last = f[f.length - 1];
    if (e.shiftKey && document.activeElement === first) { last.focus(); e.preventDefault(); } else if (!e.shiftKey && document.activeElement === last) { first.focus(); e.preventDefault(); }
  });
  function show(m) {
    mode = m; $('title').hidden = m !== 'title'; $('levels').hidden = m !== 'levels'; $('hud').hidden = m !== 'play'; $('bar').hidden = m !== 'play';
    if (m !== 'play') { $('prec').hidden = true; $('hint').hidden = true; $('toast').hidden = true; }
    else $('prec').hidden = !panelOpen;
  }
  function openPause() { if (mode !== 'play') return; openModal('pause', $('bResume')); }
  function toggleSound() {
    var on = A.on ? A.set(false) : A.set(true); on = A.on;
    $('bSnd').setAttribute('aria-pressed', on); $('bSnd').setAttribute('aria-label', on ? 'Sound is on. Turn sound off' : 'Sound is off. Turn sound on'); $('bSnd2').setAttribute('aria-pressed', on); $('bSnd2').textContent = 'Sound: ' + (on ? 'on' : 'off');
    if (on) { A.play('ui'); } say(on ? 'Sound on' : 'Sound off');
  }
  function buildLevelGrid() {
    var h = '';
    FS.WORLDS.forEach(function (w, wi) {
      h += '<div class="wd"><h3>' + w.name + '</h3><p>' + w.blurb + '</p><div class="lg">';
      for (var j = 0; j < 4; j++) {
        var i = wi * 4 + j, ok = canPlay(i), st = save.stars[i] || 0, sx = ''; for (var q = 0; q < 3; q++) sx += q < st ? '★' : '☆';
        h += '<button class="lv" data-i="' + i + '" ' + (ok ? '' : 'disabled') + ' aria-label="Level ' + (i + 1) + ', ' + FS.LEVELS[i].name + (ok ? ', ' + st + ' stars' : ', locked') + '">' + (i + 1) + '<small>' + FS.LEVELS[i].name + '</small><span class="st" aria-hidden="true">' + (ok ? sx : '⚿') + '</span></button>';
      }
      h += '</div></div>';
    });
    $('lvGrid').innerHTML = h; var bs = $('lvGrid').querySelectorAll('.lv'); for (var i2 = 0; i2 < bs.length; i2++) bs[i2].onclick = function () { play(+this.dataset.i); };
  }
  function play(i) { closeModals(); show('play'); startLevel(i); persist(); }
  function toTitle() { closeModals(); show('title'); paused = false; startLevel(save.last || 0, true); $('bPlay').textContent = (save.maxLevel > 0 || Object.keys(save.stars).length) ? 'Continue' : 'Play'; try { $('bPlay').focus(); } catch (e) {} }
  function toLevels() { closeModals(); buildLevelGrid(); show('levels'); try { $('lvGrid').querySelector('.lv:not([disabled])').focus(); } catch (e) {} }

  $('bPlay').onclick = function () { A.play('ui'); play(Math.min(save.maxLevel, FS.LEVELS.length - 1)); if (!save.seenHelp) { save.seenHelp = true; persist(); } };
  $('bLevels').onclick = toLevels; $('bLvBack').onclick = toTitle;
  $('bHow').onclick = function () { openModal('how'); mode === 'title' && ($('how').hidden = false); }; $('bHowOk').onclick = function () { closeModals(); paused = false; };
  $('bFun').onclick = function () { openModal('fun'); }; $('bFun2').onclick = function () { openModal('fun'); }; $('bFunOk').onclick = function () { closeModals(); paused = false; if (mode === 'play' && funOn() !== anyFun) { startLevel(levelIdx, true); } };
  $('bSnd').onclick = toggleSound; $('bSnd2').onclick = toggleSound;
  $('bMenu').onclick = openPause; $('bResume').onclick = function () { closeModals(); paused = false; };
  $('bPsRetry').onclick = function () { closeModals(); paused = false; startLevel(levelIdx); }; $('bPsLevels').onclick = toLevels; $('bPsTitle').onclick = toTitle;
  $('bRetry').onclick = function () { closeModals(); paused = false; startLevel(levelIdx); };
  $('bNext').onclick = function () { closeModals(); paused = false; startLevel(levelIdx + 1); };
  $('bRsLevels').onclick = toLevels;
  $('bDone').onclick = function () { if (!busy() || phase === 'aim') { endT = 0; shotsLeft = 0; updateHud(); } };
  function syncFunUi() {
    var bs = $('gSeg').querySelectorAll('button'); for (var i = 0; i < bs.length; i++) bs[i].setAttribute('aria-pressed', Math.abs(+bs[i].dataset.g - save.fun.g) < 0.001);
    $('fMet').checked = save.fun.meteors; $('fExp').checked = !!save.fun.explode; $('fSlow').checked = save.fun.slow; $('fRed').checked = reduced;
  }
  $('gSeg').onclick = function (e) { var b = e.target.closest('button'); if (!b) return; save.fun.g = +b.dataset.g; if (world) world.gScale = save.fun.g; syncFunUi(); persist(); A.play('ui'); say('Gravity set to ' + b.textContent); };
  $('fMet').onchange = function () { save.fun.meteors = this.checked; persist(); };
  $('fExp').onchange = function () { save.fun.explode = this.checked; persist(); };
  $('fSlow').onchange = function () { save.fun.slow = this.checked; persist(); };
  $('fRed').onchange = function () { reduced = this.checked; G.reduced = reduced; save.fun.reduce = reduced; document.body.classList.toggle('rm', reduced); persist(); };
  window.addEventListener('beforeinstallprompt', function (e) { e.preventDefault(); installEvt = e; $('bInstall').hidden = false; });
  $('bInstall').onclick = function () { if (installEvt) { installEvt.prompt(); installEvt = null; $('bInstall').hidden = true; } };
  if (/iphone|ipad|ipod/i.test(navigator.userAgent) && !navigator.standalone) $('iosTip').hidden = false;
  window.addEventListener('appinstalled', function () { $('bInstall').hidden = true; });

  function updateStatus() {
    pct = Math.min(100, Math.round(broken / totalLinks * 100)); var was = goalMet; goalMet = pct >= level.goal;
    if (goalMet && !was) { toast('Goal reached! Keep going for more points'); }
  }
  function updateHud(force) {
    $('score').textContent = Math.round(shownScore); var d = $('dbar'); d.classList.toggle('met', goalMet); $('dfill').style.width = pct + '%'; $('dpct').textContent = pct + '%'; d.setAttribute('aria-valuenow', pct);
    var sh = ''; for (var i = 0; i < 3; i++) sh += '<i class="' + (i < shotsUsed ? 'used' : '') + '"></i>'; if ($('shots').dataset.n !== sh) { $('shots').innerHTML = sh; $('shots').dataset.n = sh; }
    $('shots').setAttribute('aria-label', shotsLeft + ' shots left');
    var sp = $('bSpec'), earnedN = earnedSpecials(), ready = meter >= 1 && !SP.active() && earnedN > 0; sp.disabled = SP.active(); sp.classList.toggle('ready', ready);
    $('specArc').style.strokeDasharray = Math.round(meter * 100) + ' 100'; $('specTxt').textContent = earnedN === 0 ? 'Locked' : meter >= 1 ? 'READY' : Math.round(meter * 100) + '%';
    sp.setAttribute('aria-label', earnedN === 0 ? 'Special powers locked. Beat 2 levels to earn the first one' : ready ? 'Special power ready. Choose a power' : 'Special power meter ' + Math.round(meter * 100) + ' percent');
    $('bDone').hidden = !(goalMet && shotsLeft > 0 && phase === 'aim');
    document.querySelectorAll('.wpn').forEach(function (b) { if (!b.disabled) b.style.opacity = busy() ? 0.6 : 1; });
  }

  // ---------------------------------------------------------------- update
  function step(dt) {
    simT += dt; var gdt = dt;
    world.gScale = save.fun.g;
    world.step(dt); SP.update(dt, G); stepMinions(dt);
    P.step(dt, world.g * world.gScale, world);
    // strikes (drone airstrike)
    for (var i = strikes.length - 1; i >= 0; i--) {
      var st = strikes[i]; st.x += 520 * dt;
      if (!st.dropped && st.x >= st.tx + st.off) { st.dropped = true; world.proj.push({ x: st.x, y: st.y - 8, vx: 180, vy: -120, r: 8, m: 2, kind: 'bomb', expl: true, R: FS.WEAPONS.drone.R * (1 + 0.04 * levelIdx), D: FS.WEAPONS.drone.D * level.pm, imp: FS.WEAPONS.drone.imp, pm: level.pm, life: 6, rot: 0, gm: 1, pierce: 1, slow: 1 }); A.play('bomb'); }
      if (st.x > viewW + 120) strikes.splice(i, 1);
    }
    // trails and burning
    for (i = 0; i < world.proj.length; i++) {
      var p = world.proj[i];
      if (p.kind === 'rocket' || p.kind === 'meteor') { if (!reduced || Math.random() < 0.5) { P.fire(p.x - p.vx * 0.01, p.y - p.vy * 0.01, -p.vx * 0.1 + (Math.random() - 0.5) * 40, -p.vy * 0.1 + (Math.random() - 0.5) * 40, p.kind === 'meteor' ? 12 : 6, 0.35); } if (Math.random() < 0.5) P.smoke(p.x, p.y, p.kind === 'meteor' ? 10 : 5, 0.9); }
      else if (p.kind === 'hammer') { if (Math.random() < 0.7) P.spark(p.x, p.y, Math.random() * 6.3, 60, 0.3, '#bfe6ff'); }
      else if ((p.kind === 'ball' || p.kind === 'stone') && p.expl) { P.fire(p.x, p.y, (Math.random() - 0.5) * 30, 20, 5, 0.3); }
      else if (p.kind === 'ball' && Math.random() < 0.4) P.smoke(p.x, p.y, 3.5, 0.5);
      else if (p.kind === 'firework' && !reduced) P.spark(p.x, p.y, Math.random() * 6.3, 40 + Math.random() * 60, 0.3, Math.random() < 0.5 ? '#ffe25f' : '#ff9d4a');
      else if (p.kind === 'shrap' && !reduced && Math.random() < 0.5) P.spark(p.x, p.y, Math.atan2(-p.vy, -p.vx), 30, 0.15, '#ffd27a');
    }
    for (i = 0; i < world.links.length; i++) {
      var l = world.links[i]; if (l.broken) continue;
      if (l.burn > 0) { l.burn -= dt; if (Math.random() < dt * 14 && P.list.length < P.cap * 0.8) P.fire(l.a.x + (l.b.x - l.a.x) * Math.random(), l.a.y + (l.b.y - l.a.y) * Math.random(), (Math.random() - 0.5) * 20, 40 + Math.random() * 50, 5, 0.5); if (l.M.flam > 0.3) world.damage(l, 0.22 * dt * l.M.flam * 1.5, 'fire'); }
    }
    for (i = fxq.length - 1; i >= 0; i--) { fxq[i].delay -= dt; if (fxq[i].delay <= 0) { var job = fxq.splice(i, 1)[0]; job.run(); } }
    for (i = arcs.length - 1; i >= 0; i--) { arcs[i].life -= dt; if (arcs[i].life <= 0) arcs.splice(i, 1); }
    if (comboT > 0) { comboT -= dt; if (comboT <= 0) combo = 0; }
    if (save.fun.meteors && mode === 'play') { spawnMeteorT -= dt; if (spawnMeteorT <= 0) { spawnMeteor(); spawnMeteorT = reduced ? 1.6 : 0.5 + Math.random() * 0.7; } }
    if (mode !== 'play') return;
    // level flow
    if (phase === 'flight' && world.proj.length === 0 && strikes.length === 0 && fxq.length === 0 && !SP.active()) {
      if (FS.settled(world)) settleT += dt; else settleT += dt * 0.25;
      if (settleT > 1.1) { phase = 'aim'; settleT = 0; world.endShot(); }
    }
    if (phase === 'aim' && shotsLeft === 0 && !SP.active() && world.proj.length === 0 && strikes.length === 0) { endT += dt; if (endT > 0.9 && (FS.settled(world) || endT > 4)) judge(); }
    else if (phase === 'flight' && shotsLeft === 0) { /* wait */ }
    if (pct >= 97 && !resultShown && !SP.active() && world.proj.length === 0 && strikes.length === 0) { endT += dt; if (endT > 1.4) judge(); }
    if (shotsLeft === 0 && phase === 'flight' && world.proj.length === 0 && strikes.length === 0 && !fxq.length && !SP.active() && settleT > 1) { phase = 'aim'; }
  }

  // ---------------------------------------------------------------- rendering helpers
  function rgba(hex, a) { var n = parseInt(hex.slice(1), 16); return 'rgba(' + (n >> 16) + ',' + ((n >> 8) & 255) + ',' + (n & 255) + ',' + a + ')'; }
  function mix(h1, h2, t) { var a = parseInt(h1.slice(1), 16), b = parseInt(h2.slice(1), 16), r = (a >> 16) + ((b >> 16) - (a >> 16)) * t, g = ((a >> 8) & 255) + (((b >> 8) & 255) - ((a >> 8) & 255)) * t, bl = (a & 255) + ((b & 255) - (a & 255)) * t; return 'rgb(' + (r | 0) + ',' + (g | 0) + ',' + (bl | 0) + ')'; }
  // a mirrored level flips only the drawing: world x runs right to left on screen. Text is drawn with setPlainT so it stays readable.
  function setWorldT(c, ox, oy) { if (flip) c.setTransform(-pr * s, 0, 0, -pr * s, W * pr + (ox || 0), pr * gy + (oy || 0)); else c.setTransform(pr * s, 0, 0, -pr * s, ox || 0, pr * gy + (oy || 0)); }
  function setScreenT(c) { if (flip) c.setTransform(-pr, 0, 0, pr, W * pr, 0); else c.setTransform(pr, 0, 0, pr, 0, 0); }
  function setPlainT(c) { c.setTransform(pr, 0, 0, pr, 0, 0); }
  function scrX(x) { return flip ? W - x : x; }

  function drawBackground(c, t) {
    var wi = level ? level.world : 0, wd = FS.WORLDS[wi], i, k, mv = reduced ? 0.15 : 1;
    var par = (aim.angle - 0.75) * 16 * (reduced ? 0.3 : 1); // gentle parallax that follows the aim
    setScreenT(c);
    var g = c.createLinearGradient(0, 0, 0, gy + 40 * s); g.addColorStop(0, wd.sky[0]); g.addColorStop(0.55, wd.sky[1]); g.addColorStop(1, wd.sky[2]); c.fillStyle = g; c.fillRect(0, 0, W, H);
    var night = wi >= 2;
    if (night) { // stars drift slowly across the sky
      for (i = 0; i < bg.stars.length; i++) { var st = bg.stars[i], tw = 0.5 + 0.5 * Math.sin(t * (1 + st.z * 2) + i), sx0 = ((st.x * W + t * (1 + st.z * 3) * mv) % W + W) % W; c.fillStyle = 'rgba(255,255,255,' + (0.25 + 0.6 * tw * (wi === 3 ? 1 : 0.5)) + ')'; c.fillRect(sx0, st.y * gy, 1.6 + st.z, 1.6 + st.z); }
      if (wi === 3 && !reduced) { var ph = (t % 6.5) / 6.5; if (ph < 0.12) { var q = ph / 0.12, x0 = W * (0.15 + 0.5 * ((Math.floor(t / 6.5) * 0.37) % 1)), y0 = gy * 0.08; c.strokeStyle = 'rgba(220,250,255,' + (1 - q) + ')'; c.lineWidth = 2; c.beginPath(); c.moveTo(x0 + q * 160, y0 + q * 70); c.lineTo(x0 + q * 160 - 50, y0 + q * 70 - 22); c.stroke(); } }
    }
    // sun or moon with glow
    var sx = W * (portrait ? 0.3 : 0.62), sy = gy * 0.36, rad = Math.min(W, H) * 0.075;
    var gl = c.createRadialGradient(sx, sy, rad * 0.4, sx, sy, rad * 5); gl.addColorStop(0, rgba(wd.sun, 0.55)); gl.addColorStop(1, rgba(wd.sun, 0)); c.fillStyle = gl; c.fillRect(sx - rad * 5, sy - rad * 5, rad * 10, rad * 10);
    c.fillStyle = wd.sun; c.beginPath(); c.arc(sx, sy, rad, 0, 6.3); c.fill();
    if (wi === 3) { // aurora ribbons
      for (k = 0; k < 3; k++) { c.beginPath(); c.moveTo(0, gy * 0.5); for (i = 0; i <= 20; i++) c.lineTo(W * i / 20, gy * (0.28 + 0.07 * k) + Math.sin(i * 0.7 + t * 0.4 * mv + k) * 22); for (i = 20; i >= 0; i--) c.lineTo(W * i / 20, gy * (0.4 + 0.07 * k) + Math.sin(i * 0.5 + t * 0.3 * mv + k * 2) * 30); c.closePath(); c.fillStyle = 'rgba(' + (k === 1 ? '150,120,255' : '90,255,200') + ',0.09)'; c.fill(); }
    }
    // far, faint clouds drift slowly
    for (i = 0; i < bg.far.length; i++) {
      var fc = bg.far[i], fx = ((fc.x * W + t * fc.sp * mv + par * 0.2) % (W + 200) + W + 200) % (W + 200) - 100, fy = fc.y * gy;
      c.fillStyle = night ? 'rgba(150,170,220,0.08)' : 'rgba(255,255,255,0.28)';
      c.beginPath(); c.ellipse(fx, fy, 46 * fc.sc, 7 * fc.sc, 0, 0, 6.3); c.fill(); c.beginPath(); c.ellipse(fx + 20 * fc.sc, fy - 4 * fc.sc, 26 * fc.sc, 6 * fc.sc, 0, 0, 6.3); c.fill();
    }
    drawSkyline(c, wi, t, par * 0.35, mv);
    if (wi === 0 || wi === 2) drawLanterns(c, t, mv, wi);
    // near clouds
    for (i = 0; i < bg.clouds.length; i++) {
      var cl = bg.clouds[i], x = ((cl.x * W + t * cl.sp * (reduced ? 0.2 : 1) + par * 0.6) % (W + 240) + W + 240) % (W + 240) - 120, y = cl.y * gy, sc = cl.sc * Math.min(1, s * 1.2 + 0.3);
      c.fillStyle = night ? 'rgba(160,180,230,0.12)' : 'rgba(255,255,255,0.55)';
      for (k = 0; k < 5; k++) { c.beginPath(); c.ellipse(x + (k - 2) * 26 * sc, y + Math.sin(k * 2) * 6 * sc, 30 * sc, 14 * sc, 0, 0, 6.3); c.fill(); }
    }
    // hills in three layers, each shifted a little more by the parallax
    var wy = gy + (-FS.WATER_Y) * s;
    for (k = 0; k < 3; k++) {
      var base = gy - (36 + k * 44) * s * 0.55, off = par * (0.5 + k * 0.4); c.beginPath(); c.moveTo(0, wy + 4);
      for (i = 0; i <= 40; i++) { var xx = W * i / 40, h = 0; for (var q2 = 0; q2 < 5; q2++) { var ly = bg.layers[k][q2]; h += Math.sin((xx + off) / s * ly.f + ly.ph + k * 3) * ly.am * 0.5; } c.lineTo(xx, base - Math.abs(h) * s * 0.6 - (2 - k) * 10 * s * 0.4); }
      c.lineTo(W, wy + 4); c.closePath();
      c.fillStyle = mix(wd.hill[k], wd.sky[2], 0.12); c.globalAlpha = 1; c.fill();
      var hz = c.createLinearGradient(0, base - 90 * s, 0, base + 10); hz.addColorStop(0, 'rgba(255,255,255,0)'); hz.addColorStop(1, rgba(wd.sky[2], 0.35 - k * 0.08)); c.fillStyle = hz; c.fill();
    }
    if (wi <= 1) drawBirds(c, t, mv);
  }
  // a far skyline that is different in every world: mountains, pine forest, a city with cranes, crystal spires
  function drawSkyline(c, wi, t, off, mv) {
    var wd = FS.WORLDS[wi], base = gy - 58 * s, i, k, n = bg.sky.length;
    c.save(); c.translate(off, 0);
    if (wi === 0) {
      c.fillStyle = mix(wd.hill[2], wd.sky[1], 0.55); c.beginPath(); c.moveTo(-60, base + 30);
      for (i = 0; i < n; i++) { var p = bg.sky[i]; c.lineTo(-60 + (W + 120) * (i + 0.5) / n, base - (60 + p.h * 110) * s); c.lineTo(-60 + (W + 120) * (i + 1) / n, base - (20 + p.w * 40) * s); }
      c.lineTo(W + 60, base + 30); c.closePath(); c.fill();
      c.fillStyle = 'rgba(255,245,235,0.55)';
      for (i = 0; i < n; i++) { var p1 = bg.sky[i], px = -60 + (W + 120) * (i + 0.5) / n, py = base - (60 + p1.h * 110) * s; c.beginPath(); c.moveTo(px, py); c.lineTo(px - 12 * s, py + 16 * s); c.lineTo(px + 11 * s, py + 15 * s); c.closePath(); c.fill(); }
    } else if (wi === 1) {
      c.fillStyle = mix('#2c6558', wd.sky[2], 0.45);
      for (i = 0; i < 46; i++) { var tx = (i / 46) * (W + 80) - 40, th = (34 + bg.sky[i % n].h * 40) * s, tw2 = 9 * s; c.beginPath(); c.moveTo(tx, base + 20 * s); c.lineTo(tx + tw2, base + 20 * s - th * 0.5); c.lineTo(tx + tw2 * 0.4, base + 20 * s - th * 0.5); c.lineTo(tx + tw2 * 0.9, base + 20 * s - th * 0.85); c.lineTo(tx, base + 20 * s - th * 1.1); c.lineTo(tx - tw2 * 0.9, base + 20 * s - th * 0.85); c.lineTo(tx - tw2 * 0.4, base + 20 * s - th * 0.5); c.lineTo(tx - tw2, base + 20 * s - th * 0.5); c.closePath(); c.fill(); }
    } else if (wi === 2) {
      var col = mix('#1f2142', wd.sky[1], 0.35); c.fillStyle = col;
      for (i = 0; i < n; i++) { var b = bg.sky[i], bx = (i / n) * (W + 60) - 30, bw = (18 + b.w * 26) * s, bh = (40 + b.h * 120) * s; c.fillRect(bx, base + 20 * s - bh, bw, bh + 20 * s);
        c.fillStyle = 'rgba(255,214,150,0.55)'; for (k = 0; k < 6; k++) { var wx = bx + 3 * s + ((k * 7.3 + i * 3.1) % 1) * (bw - 6 * s), wyy = base + 20 * s - bh + 6 * s + ((k * 13.7 + i * 5.3) % 1) * (bh - 12 * s); if (((k + i) % 3) !== 0) c.fillRect(wx, wyy, 2.2 * s, 2.6 * s); } c.fillStyle = col; }
      for (k = 0; k < 2; k++) { var cx2 = W * (0.22 + k * 0.5), ct = base - (130 + k * 30) * s; c.strokeStyle = col; c.lineWidth = 3 * s; c.beginPath(); c.moveTo(cx2, base + 20 * s); c.lineTo(cx2, ct); c.moveTo(cx2 - 30 * s, ct); c.lineTo(cx2 + 90 * s, ct); c.moveTo(cx2, ct - 14 * s); c.lineTo(cx2 + 60 * s, ct); c.moveTo(cx2, ct - 14 * s); c.lineTo(cx2 - 26 * s, ct); c.stroke();
        c.lineWidth = 1; c.beginPath(); var sw = Math.sin(t * 0.8 * mv + k) * 3 * s; c.moveTo(cx2 + 70 * s, ct); c.lineTo(cx2 + 70 * s + sw, ct + 36 * s); c.stroke();
        if (Math.sin(t * 3 + k * 2) > 0.2) { c.fillStyle = '#ff5a4a'; c.beginPath(); c.arc(cx2, ct - 15 * s, 2.4 * s, 0, 6.3); c.fill(); c.fillStyle = col; } }
    } else {
      for (i = 0; i < n; i++) { var sp = bg.sky[i], spx = (i / n) * (W + 60) - 30 + sp.w * 20 * s, sph = (50 + sp.h * 160) * s, spw = (6 + sp.w * 10) * s;
        var gg = c.createLinearGradient(0, base + 20 * s - sph, 0, base + 20 * s); gg.addColorStop(0, 'rgba(110,231,224,0.35)'); gg.addColorStop(1, 'rgba(10,40,60,0.9)'); c.fillStyle = gg;
        c.beginPath(); c.moveTo(spx - spw, base + 20 * s); c.lineTo(spx, base + 20 * s - sph); c.lineTo(spx + spw, base + 20 * s); c.closePath(); c.fill();
        var gw = 0.5 + 0.5 * Math.sin(t * 1.5 * mv + i); c.fillStyle = 'rgba(160,255,245,' + (0.3 + 0.5 * gw) + ')'; c.beginPath(); c.arc(spx, base + 20 * s - sph, 2.2 * s, 0, 6.3); c.fill(); }
    }
    c.restore();
  }
  function drawLanterns(c, t, mv, wi) {
    var i, L = bg.lanterns, top = gy * 0.95;
    for (i = 0; i < L.length; i++) {
      var ln = L[i], y = top - ((t * ln.sp * mv * 10 + ln.ph * top) % top), x = ln.x * W + Math.sin(t * 0.7 + ln.ph * 6) * 10 * s, sz = ln.sz * s * (wi === 2 ? 0.8 : 1), a = Math.min(1, y / (gy * 0.25));
      var gl = c.createRadialGradient(x, y, 0, x, y, sz * 4); gl.addColorStop(0, 'rgba(255,190,90,' + (0.45 * a) + ')'); gl.addColorStop(1, 'rgba(255,140,40,0)'); c.fillStyle = gl; c.fillRect(x - sz * 4, y - sz * 4, sz * 8, sz * 8);
      c.fillStyle = 'rgba(255,170,70,' + (0.9 * a) + ')'; c.beginPath(); c.moveTo(x - sz * 0.8, y - sz); c.lineTo(x + sz * 0.8, y - sz); c.lineTo(x + sz * 0.6, y + sz); c.lineTo(x - sz * 0.6, y + sz); c.closePath(); c.fill();
    }
  }
  function drawBirds(c, t, mv) {
    var i, B = bg.birds; c.strokeStyle = 'rgba(40,40,60,0.6)'; c.lineWidth = 1.6; c.lineCap = 'round';
    for (i = 0; i < B.length; i++) {
      var b = B[i], x = ((b.x * (W + 200) + t * b.sp * 18 * mv) % (W + 200)) - 100, y = b.y * gy * 0.7 + Math.sin(t * 0.9 + b.ph) * 8, f = Math.sin(t * 9 * (reduced ? 0.3 : 1) + b.ph) * 4 * b.sc, w2 = 7 * b.sc;
      c.beginPath(); c.moveTo(x - w2, y - f); c.quadraticCurveTo(x - w2 * 0.4, y - 2, x, y + 1); c.quadraticCurveTo(x + w2 * 0.4, y - 2, x + w2, y - f); c.stroke();
    }
  }

  // what lies below the gap: water, lava, or a sea of clouds
  function drawWater(c, t) {
    var wy = gy + (-FS.WATER_Y) * s, i, k, mv = reduced ? 0.4 : 1, wd = FS.WORLDS[level.world];
    setScreenT(c);
    if (under === 'lava') {
      var lg = c.createLinearGradient(0, wy, 0, H); lg.addColorStop(0, '#ffb347'); lg.addColorStop(0.15, '#ff6a22'); lg.addColorStop(0.6, '#a8240f'); lg.addColorStop(1, '#3a0a06'); c.fillStyle = lg; c.fillRect(0, wy, W, H - wy);
      var hg = c.createLinearGradient(0, wy - 60 * s, 0, wy); hg.addColorStop(0, 'rgba(255,120,40,0)'); hg.addColorStop(1, 'rgba(255,120,40,0.28)'); c.fillStyle = hg; c.fillRect(0, wy - 60 * s, W, 60 * s);
      c.fillStyle = 'rgba(60,15,8,0.55)'; for (i = 0; i < 14; i++) { var cx = ((i * 131.7 + t * 6 * mv) % (W + 80)) - 40, cy = wy + 8 + ((i * 37.3) % Math.max(20, (H - wy) * 0.8)); c.beginPath(); c.ellipse(cx, cy, 22 + (i % 4) * 8, 4 + (i % 3), 0, 0, 6.3); c.fill(); }
      for (i = 0; i < 9; i++) { var bp = ((t * 0.6 * mv + i * 0.37) % 1), bx = ((i * 211.3) % W), br = 2 + bp * 6; c.strokeStyle = 'rgba(255,220,140,' + (1 - bp) + ')'; c.lineWidth = 1.5; c.beginPath(); c.arc(bx, wy + 3, br, Math.PI, 0); c.stroke(); }
      return;
    }
    if (under === 'clouds') {
      var cg = c.createLinearGradient(0, wy - 20 * s, 0, H); cg.addColorStop(0, mix('#ffffff', wd.sky[2], 0.25)); cg.addColorStop(0.5, mix('#c9d6ff', wd.sky[1], 0.4)); cg.addColorStop(1, mix('#6c7fb8', wd.sky[0], 0.4)); c.fillStyle = cg; c.fillRect(0, wy, W, H - wy);
      for (k = 0; k < 3; k++) { c.fillStyle = k === 0 ? 'rgba(255,255,255,0.85)' : k === 1 ? 'rgba(240,245,255,0.6)' : 'rgba(220,230,255,0.45)';
        for (i = -1; i < 14; i++) { var ex = ((i * 70 + t * (6 + k * 4) * mv * (k % 2 ? -1 : 1)) % (W + 140) + W + 140) % (W + 140) - 70, ey = wy + k * 22 * s + Math.sin(i * 1.7 + k) * 5; c.beginPath(); c.ellipse(ex, ey, 46 * s + 10, 14 * s + 4, 0, 0, 6.3); c.fill(); } }
      return;
    }
    var g = c.createLinearGradient(0, wy, 0, H); g.addColorStop(0, mix('#3bb5c9', wd.sky[2], level.world >= 2 ? 0.35 : 0)); g.addColorStop(0.4, '#17708f'); g.addColorStop(1, '#0a2a4a');
    c.fillStyle = g; c.fillRect(0, wy, W, H - wy);
    if (quality >= 2) {
      // mirror what is above the waterline, broken into shimmering strips (in plain screen space so a flipped level still reflects correctly)
      setPlainT(c);
      var rh = Math.min(140 * s, H - wy - 2), step2 = 4;
      c.save(); c.beginPath(); c.rect(0, wy, W, H - wy); c.clip(); c.globalAlpha = 0.34;
      for (i = 0; i < rh; i += step2) {
        var srcY = wy - i - step2, off = Math.sin(t * 2.2 + i * 0.22) * (1.5 + i * 0.05) * (reduced ? 0.3 : 1);
        if (srcY < 0) break; c.drawImage(cv, 0, srcY * pr, W * pr, step2 * pr, off, wy + i, W, step2);
      }
      c.restore(); setScreenT(c);
    }
    c.globalAlpha = 1; var dg = c.createLinearGradient(0, wy, 0, H); dg.addColorStop(0, 'rgba(10,40,70,0)'); dg.addColorStop(1, 'rgba(5,20,45,0.55)'); c.fillStyle = dg; c.fillRect(0, wy, W, H - wy);
    for (k = 0; k < 5; k++) {
      var yy = wy + 3 + k * (H - wy) / 7 + (k * 3); c.beginPath(); c.lineWidth = 1.6 + k * 0.4; c.strokeStyle = 'rgba(210,245,255,' + (0.5 - k * 0.08) + ')';
      for (i = 0; i <= 40; i++) { var xx = -40 + (W + 80) * i / 40, yv = yy + Math.sin(i * 1.2 + t * (1.3 + k * 0.2) + k * 1.7) * (2.5 + k * 1.3) * mv * Math.min(1, s * 1.2); if (i === 0) c.moveTo(xx, yv); else c.lineTo(xx, yv); }
      c.stroke();
    }
    c.fillStyle = 'rgba(255,255,255,0.85)'; for (i = 0; i < 30; i++) { var px = ((i * 97.3 + t * 8) % Math.max(10, W)), py = wy + 6 + ((i * 53.7) % Math.max(20, (H - wy) * 0.7)), tw = 0.5 + 0.5 * Math.sin(t * 3 + i * 1.9); c.globalAlpha = tw * 0.7; c.fillRect(px, py, 2, 2); }
    c.globalAlpha = 1;
  }

  var ROCK0 = ['#7b6a63', '#6a6a78', '#58607a', '#2b3a4d'], ROCK1 = ['#4a3f4c', '#3f4458', '#2c3248', '#101a28'], GRASS = ['#97c46a', '#6fbf6a', '#5aa67e', '#2f8f86'], GRASSD = ['#5f8f3d', '#3d8a45', '#357a5a', '#1f6a68'];
  function drawPlatforms(c, t) {
    setScreenT(c);
    for (var i = 0; i < world.platforms.length; i++) { var p = world.platforms[i]; if (p.float) drawIsland(c, t, p); else drawLand(c, t, p); }
    var sy = gy - (floatY + 6) * s; c.fillStyle = 'rgba(0,0,0,0.22)'; c.beginPath(); c.ellipse((structCx + 10) * s, sy, 120 * s, 9 * s, 0, 0, 6.3); c.fill();
  }
  function grassTop(c, xa, xb, topY, wi) {
    var dx = 12 * s, dy = 15 * s, i;
    c.fillStyle = GRASS[wi]; c.beginPath(); c.moveTo(xa, topY); c.lineTo(xb, topY); c.lineTo(xb + dx, topY - dy); c.lineTo(xa + dx, topY - dy); c.closePath(); c.fill();
    var tg = c.createLinearGradient(0, topY - dy, 0, topY); tg.addColorStop(0, 'rgba(255,255,255,0.18)'); tg.addColorStop(1, 'rgba(0,0,0,0.12)'); c.fillStyle = tg; c.fill();
    c.fillStyle = GRASSD[wi]; c.fillRect(xa, topY - 1.5, xb - xa, 5 * s);
    c.strokeStyle = 'rgba(255,255,255,0.25)'; c.lineWidth = 1; c.beginPath(); c.moveTo(xa, topY); c.lineTo(xb, topY); c.stroke();
    c.strokeStyle = GRASSD[wi]; c.lineWidth = 1.4;
    for (i = 0; i < bg.tufts.length; i++) { var tf = bg.tufts[i], x = xa + (xb - xa) * tf.x; if (x < -5 || x > W + 5) continue; var yy2 = topY - dy * (0.15 + (i % 5) * 0.16); c.beginPath(); c.moveTo(x, yy2); c.lineTo(x - 3 * s * tf.sc, yy2 - 7 * s * tf.sc); c.moveTo(x, yy2); c.lineTo(x + 3 * s * tf.sc, yy2 - 8 * s * tf.sc); c.stroke(); }
  }
  function drawLand(c, t, p) {
    var wi = level.world, xa = Math.max(p.x0 * s, -60), xb = Math.min(p.x1 * s, W + 80), topY = gy, bot = H + 10, i, k;
    var leftFace = p.x0 > -100, rightFace = p.x1 < viewW + 100;
    var g = c.createLinearGradient(0, topY, 0, bot); g.addColorStop(0, ROCK0[wi]); g.addColorStop(1, ROCK1[wi]);
    c.fillStyle = g; c.beginPath(); c.moveTo(xa, topY); c.lineTo(xb, topY);
    if (rightFace) { c.lineTo(xb - 4 * s, topY + 60 * s); c.lineTo(xb - 18 * s, topY + 140 * s); c.lineTo(xb - 10 * s, bot); } else c.lineTo(xb, bot);
    if (leftFace) { c.lineTo(xa + 4 * s, bot); c.lineTo(xa + 20 * s, topY + 140 * s); c.lineTo(xa + 5 * s, topY + 60 * s); } else c.lineTo(xa, bot);
    c.closePath(); c.fill();
    c.save(); c.clip();
    c.strokeStyle = 'rgba(0,0,0,0.18)'; c.lineWidth = 1.5; for (k = 1; k < 9; k++) { c.beginPath(); var yy = topY + k * 26 * s; c.moveTo(xa - 10, yy); for (i = 0; i <= 12; i++) c.lineTo(xa + (xb - xa) * i / 12, yy + Math.sin(i * 2.3 + k * 1.7) * 4 * s); c.stroke(); }
    c.fillStyle = 'rgba(255,255,255,0.08)'; for (k = 0; k < 6; k++) c.fillRect(xa + (xb - xa) * ((k * 0.19 + 0.05) % 1), topY, 3 * s, 80 * s * (0.4 + (k % 3) * 0.3));
    var wl = gy + (-FS.WATER_Y) * s; c.fillStyle = under === 'lava' ? 'rgba(255,110,30,0.35)' : under === 'clouds' ? 'rgba(255,255,255,0.3)' : 'rgba(20,70,110,0.5)'; c.fillRect(xa - 5, wl, xb - xa + 10, H - wl);
    c.restore();
    grassTop(c, xa, xb, topY, wi);
    c.fillStyle = under === 'lava' ? 'rgba(255,170,60,0.7)' : 'rgba(255,255,255,0.7)';
    [leftFace ? xa + 12 * s : null, rightFace ? xb - 20 * s : null].forEach(function (fx, j) { if (fx === null) return; for (i = 0; i < 7; i++) { c.beginPath(); c.ellipse(fx + Math.sin(t * 1.5 + i) * 4 + (j ? 8 : -8) * Math.sin(i), gy + (-FS.WATER_Y) * s + 4 + i * 1.5, 6 * s + 3, 2, 0, 0, 6.3); c.fill(); } });
  }
  // the floating island: grass on top, a rock underside, hanging roots, and balloons that hold it up
  function drawIsland(c, t, p) {
    var wi = level.world, xa = p.x0 * s, xb = p.x1 * s, topY = gy - p.y * s, mid = (xa + xb) / 2, i, mv = reduced ? 0.2 : 1;
    [[xa, -1], [xb, 1]].forEach(function (e) { // balloons on both ends
      var ex = e[0], d = e[1], cols = ['#ff6b5c', '#ffd24a', '#4fe3c1'];
      for (i = 0; i < 3; i++) {
        var bx = ex + d * (22 + i * 16) * s + Math.sin(t * 1.1 * mv + i + d) * 4 * s, by = topY - (120 + i * 26 - (i === 1 ? 18 : 0)) * s, rb = (14 + (i % 2) * 3) * s;
        c.strokeStyle = 'rgba(255,255,255,0.65)'; c.lineWidth = 1; c.beginPath(); c.moveTo(ex - d * 4 * s, topY + 4 * s); c.quadraticCurveTo(ex + d * 10 * s, (topY + by) / 2, bx, by + rb * 1.15); c.stroke();
        var bgd = c.createRadialGradient(bx - rb * 0.35, by - rb * 0.4, rb * 0.1, bx, by, rb * 1.2); bgd.addColorStop(0, '#ffffff'); bgd.addColorStop(0.25, cols[i]); bgd.addColorStop(1, mix(cols[i], '#000000', 0.35));
        c.fillStyle = bgd; c.beginPath(); c.ellipse(bx, by, rb, rb * 1.15, 0, 0, 6.3); c.fill();
        c.fillStyle = mix(cols[i], '#000000', 0.3); c.beginPath(); c.moveTo(bx - 3 * s, by + rb * 1.15 + 3 * s); c.lineTo(bx + 3 * s, by + rb * 1.15 + 3 * s); c.lineTo(bx, by + rb * 1.1); c.fill();
      }
    });
    var g = c.createLinearGradient(0, topY, 0, topY + 110 * s); g.addColorStop(0, ROCK0[wi]); g.addColorStop(1, ROCK1[wi]); c.fillStyle = g;
    c.beginPath(); c.moveTo(xa, topY); c.lineTo(xb, topY); c.lineTo(xb - 8 * s, topY + 26 * s); c.lineTo(xb - 46 * s, topY + 58 * s); c.lineTo(mid + 40 * s, topY + 92 * s); c.lineTo(mid + 6 * s, topY + 118 * s); c.lineTo(mid - 30 * s, topY + 96 * s); c.lineTo(xa + 52 * s, topY + 62 * s); c.lineTo(xa + 10 * s, topY + 28 * s); c.closePath(); c.fill();
    c.save(); c.clip(); c.strokeStyle = 'rgba(0,0,0,0.2)'; c.lineWidth = 1.5; for (i = 1; i < 6; i++) { c.beginPath(); c.moveTo(xa, topY + i * 18 * s); c.lineTo(xb, topY + i * 18 * s + Math.sin(i) * 6 * s); c.stroke(); } c.restore();
    c.strokeStyle = GRASSD[wi]; c.lineWidth = 1.6; for (i = 0; i < 9; i++) { var rx = xa + 20 * s + (xb - xa - 40 * s) * (i / 8), ry = topY + (24 + (i % 3) * 14) * s, rl = (14 + (i % 4) * 8) * s, sw = Math.sin(t * 1.3 * mv + i) * 3 * s; c.beginPath(); c.moveTo(rx, ry); c.quadraticCurveTo(rx + sw, ry + rl * 0.6, rx + sw * 1.5, ry + rl); c.stroke(); }
    grassTop(c, xa, xb, topY, wi);
  }

  function drawStructure(c, t) {
    var L = world.links, i, l, M, n, wd = 1, dz = { x: 7, y: 5 };
    var used = {};
    setWorldT(c, shakeX, shakeY);
    c.lineCap = 'round'; c.lineJoin = 'round';
    // back plane: thin dark copies give the sense of depth
    if (quality >= 1) {
      c.globalAlpha = 0.5;
      for (i = 0; i < L.length; i++) { l = L[i]; if (l.broken) continue; c.strokeStyle = l.type === 'cable' ? 'rgba(20,20,30,0.55)' : rgba(l.M.strutDark, 0.9); c.lineWidth = l.type === 'cable' ? 1.4 : l.w * 0.8; c.beginPath(); c.moveTo(l.a.x + dz.x, l.a.y + dz.y); c.lineTo(l.b.x + dz.x, l.b.y + dz.y); c.stroke(); }
      c.globalAlpha = 0.28; c.strokeStyle = '#000'; c.lineWidth = 1;
      for (i = 0; i < L.length; i++) { l = L[i]; if (l.broken || l.type === 'cable') continue; c.beginPath(); c.moveTo(l.a.x, l.a.y); c.lineTo(l.a.x + dz.x, l.a.y + dz.y); c.moveTo(l.b.x, l.b.y); c.lineTo(l.b.x + dz.x, l.b.y + dz.y); c.stroke(); }
      c.globalAlpha = 1;
    }
    // fabric and films between the struts
    for (i = 0; i < world.panels.length; i++) {
      var pn = world.panels[i], ok = true, j; for (j = 0; j < pn.links.length; j++) if (pn.links[j].broken) ok = false; if (!ok) continue;
      M = pn.links[0].M; if (!M.fabric) continue;
      var f = c.createLinearGradient(pn.nodes[0].x, pn.nodes[0].y, pn.nodes[2].x, pn.nodes[2].y); f.addColorStop(0, M.fabric); f.addColorStop(1, M.fabric2);
      c.fillStyle = f; c.beginPath(); c.moveTo(pn.nodes[0].x + dz.x * 0.5, pn.nodes[0].y + dz.y * 0.5); for (j = 1; j < pn.nodes.length; j++) c.lineTo(pn.nodes[j].x + dz.x * 0.5, pn.nodes[j].y + dz.y * 0.5); c.closePath(); c.fill();
      c.strokeStyle = 'rgba(255,255,255,0.22)'; c.lineWidth = 1; c.stroke();
    }
    // front links
    for (i = 0; i < L.length; i++) {
      l = L[i]; if (l.broken) continue; M = l.M; used[l.a.id] = true; used[l.b.id] = true;
      var ax = l.a.x, ay = l.a.y, bx = l.b.x, by = l.b.y, hot = l.heat > 0 || l.burn > 0;
      if (l.type === 'cable') {
        var d = Math.hypot(bx - ax, by - ay), slack = l.rest - d, tens = Math.max(0, l.tension / (M.cb * l.hs0));
        c.strokeStyle = tens > 0.55 ? mix(M.cable, '#ff6b5c', Math.min(1, (tens - 0.55) * 2.2)) : M.cable; c.lineWidth = 2 + (level.world >= 2 ? 0.4 : 0);
        c.beginPath(); c.moveTo(ax, ay);
        if (slack > 0.5) { var sg = Math.sqrt(slack * (d + slack)) * 0.7; c.quadraticCurveTo((ax + bx) / 2, (ay + by) / 2 - sg, bx, by); } else c.lineTo(bx, by);
        c.stroke();
        if (level.world === 3) { c.strokeStyle = 'rgba(110,231,224,0.35)'; c.lineWidth = 4.5; c.beginPath(); c.moveTo(ax, ay); c.lineTo(bx, by); c.stroke(); }
        if (hot) { c.strokeStyle = 'rgba(255,140,50,0.8)'; c.lineWidth = 3; c.beginPath(); c.moveTo(ax, ay); c.lineTo(bx, by); c.stroke(); }
      } else {
        var w = l.w, dmgC = Math.min(1, l.dmg * 1.1), base = dmgC > 0 ? mix(M.strut, '#3a2a22', dmgC * 0.55) : M.strut;
        c.strokeStyle = M.strutDark; c.lineWidth = w + 2.2; c.beginPath(); c.moveTo(ax, ay); c.lineTo(bx, by); c.stroke();
        c.strokeStyle = base; c.lineWidth = w; c.beginPath(); c.moveTo(ax, ay); c.lineTo(bx, by); c.stroke();
        var nx = by - ay, ny = -(bx - ax), nl = Math.hypot(nx, ny) || 1; nx /= nl; ny /= nl; var off = w * 0.22; // light from upper left
        var up = ny < 0 ? -1 : 1;
        c.strokeStyle = level.world === 3 ? 'rgba(110,231,224,0.7)' : 'rgba(255,255,255,0.55)'; c.lineWidth = Math.max(1.2, w * 0.22); c.beginPath(); c.moveTo(ax + nx * off * up, ay + ny * off * up); c.lineTo(bx + nx * off * up, by + ny * off * up); c.stroke();
        c.strokeStyle = 'rgba(0,0,0,0.25)'; c.lineWidth = Math.max(1, w * 0.2); c.beginPath(); c.moveTo(ax - nx * off * up, ay - ny * off * up); c.lineTo(bx - nx * off * up, by - ny * off * up); c.stroke();
        if (level.world === 0 || level.world === 1) { // bamboo rings or plank joins
          var dl = Math.hypot(bx - ax, by - ay), cnt = Math.max(1, Math.floor(dl / 22)); c.strokeStyle = 'rgba(70,40,10,0.45)'; c.lineWidth = 1.2; c.beginPath();
          for (var q = 1; q <= cnt; q++) { var tt = q / (cnt + 1), px = ax + (bx - ax) * tt, py = ay + (by - ay) * tt; c.moveTo(px - nx * w * 0.5, py - ny * w * 0.5); c.lineTo(px + nx * w * 0.5, py + ny * w * 0.5); } c.stroke();
        } else if (level.world === 2) { c.fillStyle = '#e8eef5'; var dl2 = Math.hypot(bx - ax, by - ay), c2 = Math.max(1, Math.floor(dl2 / 20)); for (var q2 = 1; q2 <= c2; q2++) { var t2 = q2 / (c2 + 1); c.beginPath(); c.arc(ax + (bx - ax) * t2, ay + (by - ay) * t2, 1.2, 0, 6.3); c.fill(); } }
        if (hot) { c.strokeStyle = 'rgba(255,120,40,' + (0.45 + 0.3 * Math.sin(t * 20 + i)) + ')'; c.lineWidth = w + 3; c.beginPath(); c.moveTo(ax, ay); c.lineTo(bx, by); c.stroke(); }
        if (l.dmg > 0.35) { c.strokeStyle = 'rgba(20,10,5,0.7)'; c.lineWidth = 1; c.beginPath(); var mx = (ax + bx) / 2, my = (ay + by) / 2; c.moveTo(mx - nx * w * 0.5, my - ny * w * 0.5); c.lineTo(mx + nx * 2, my + ny * 2 + 2); c.lineTo(mx + nx * w * 0.5 + 2, my + ny * w * 0.5); c.stroke(); }
      }
    }
    // joints
    for (i = 0; i < world.nodes.length; i++) {
      n = world.nodes[i]; if (!used[n.id] || n.dead) continue;
      if (n.fixed) { c.fillStyle = '#4a3a30'; c.beginPath(); c.arc(n.x, n.y, 4.2, 0, 6.3); c.fill(); c.fillStyle = '#b79a7a'; c.beginPath(); c.arc(n.x - 1, n.y + 1, 2, 0, 6.3); c.fill(); continue; }
      var g = c.createRadialGradient(n.x - 1.5, n.y + 1.5, 0.5, n.x, n.y, 5.6); g.addColorStop(0, '#ffffff'); g.addColorStop(0.45, FS.MATS[level.mat].cable); g.addColorStop(1, FS.MATS[level.mat].strutDark);
      c.fillStyle = g; c.beginPath(); c.arc(n.x, n.y, 5, 0, 6.3); c.fill();
    }
  }


  // ---------------------------------------------------------------- evil little minions living in the camp
  // They ride the joints of the tensegrity. When a joint loses its last link, sinks, or is thrown hard, the minion falls off.
  var minions = [];
  function nodeHeld(n) { if (n.dead) return false; for (var i = 0; i < world.links.length; i++) { var l = world.links[i]; if (!l.broken && (l.a === n || l.b === n)) return true; } return false; }
  function spawnMinions() {
    minions = [];
    var cand = world.nodes.filter(function (n) { return !n.fixed && n.inv !== 0 && nodeHeld(n) && n.y > 12 + floatY; });
    if (!cand.length) return;
    cand.sort(function (a, b) { return a.x - b.x; });
    var want = Math.min(cand.length, 4 + Math.floor(levelIdx / 4)), used = {};
    for (var k = 0; k < want; k++) {
      var n = cand[Math.floor((k + 0.5) * cand.length / want)]; if (used[n.id]) continue; used[n.id] = 1;
      minions.push({ n: n, x: n.x, y: n.y, vx: 0, vy: 0, rot: 0, vr: 0, free: false, gone: false, ph: Math.random() * 6.3, said: false });
    }
  }
  function stepMinions(dt) {
    var g = world.g * world.gScale;
    for (var i = 0; i < minions.length; i++) {
      var m = minions[i]; if (m.gone) continue;
      if (!m.free) {
        var n = m.n, vx = (n.x - n.px) / (1 / 120), vy = (n.y - n.py) / (1 / 120);
        if (!nodeHeld(n) || Math.abs(vx) + Math.abs(vy) > 900) {
          m.free = true; m.vx = Math.max(-500, Math.min(500, vx * 0.6)); m.vy = Math.max(-300, Math.min(600, vy * 0.6 + 140)); m.vr = (Math.random() - 0.5) * 14;
          if (!m.said) { m.said = true; P.text(m.x, m.y + 30, 'Minion down!', '#e7c6ff', false); }
        } else { m.x = n.x; m.y = n.y; }
      } else {
        m.vy -= g * dt; m.x += m.vx * dt; m.y += m.vy * dt; m.rot += m.vr * dt;
        var top = m.vy <= 0 ? world.landAt(m.x, m.y, 0) : null;
        if (top !== null) { m.y = top; m.vy = -m.vy * 0.25; m.vx *= 0.6; m.vr *= 0.5; if (Math.abs(m.vy) < 30) { m.vy = 0; m.vx = 0; m.vr = 0; m.rot = 0; } }
        if (m.y < FS.WATER_Y + 4 && !world.onPlatform(m.x)) { m.gone = true; if (P.splash) P.splash(m.x, FS.WATER_Y, 220, 2); }
        if (m.x < -300 || m.x > viewW + 300) m.gone = true;
      }
    }
  }
  function drawMinions(c, t) {
    if (!minions.length) return;
    setWorldT(c, shakeX, shakeY);
    for (var i = 0; i < minions.length; i++) {
      var m = minions[i]; if (m.gone) continue;
      var bob = m.free ? 0 : Math.sin(t * 3 + m.ph) * 1.2;
      c.save(); c.translate(m.x, m.y + 4 + bob); c.rotate(m.rot);
      // legs and arms (arms wave while falling)
      c.strokeStyle = '#2f4a1c'; c.lineWidth = 2; c.lineCap = 'round'; c.beginPath();
      c.moveTo(-2.5, 1); c.lineTo(-3, -3); c.moveTo(2.5, 1); c.lineTo(3, -3);
      var wave = m.free ? Math.sin(t * 30 + m.ph) * 4 : Math.sin(t * 2 + m.ph);
      c.moveTo(-5, 9); c.lineTo(-9, 12 + wave); c.moveTo(5, 9); c.lineTo(9, 12 - wave); c.stroke();
      // our own camp gremlin: moss-green body, a belt, two small horns, two yellow eyes, and a scowl
      c.fillStyle = '#5f8f3a'; c.beginPath(); c.ellipse(0, 9, 5.6, 9, 0, 0, 6.3); c.fill();
      c.fillStyle = '#6b4a2a'; c.fillRect(-5.2, 4.6, 10.4, 1.6);
      c.fillStyle = '#e9e2c4'; c.beginPath(); c.moveTo(-4, 16.2); c.lineTo(-5.6, 20.4); c.lineTo(-2.2, 17.4); c.closePath(); c.fill();
      c.beginPath(); c.moveTo(4, 16.2); c.lineTo(5.6, 20.4); c.lineTo(2.2, 17.4); c.closePath(); c.fill();
      c.fillStyle = '#ffd84a'; c.beginPath(); c.arc(-2.1, 12.4, 1.5, 0, 6.3); c.arc(2.1, 12.4, 1.5, 0, 6.3); c.fill();
      c.fillStyle = '#1b0f22'; c.beginPath(); c.arc(-1.8, 12.2, 0.6, 0, 6.3); c.arc(2.4, 12.2, 0.6, 0, 6.3); c.fill();
      c.strokeStyle = '#1b0f22'; c.lineWidth = 1.1; c.beginPath(); c.moveTo(-3.8, 14.8); c.lineTo(-0.8, 13.9); c.moveTo(3.8, 14.8); c.lineTo(0.8, 13.9); c.moveTo(-2, 8.6); c.quadraticCurveTo(0, 7.6, 2, 8.6); c.stroke();
      // grin
      c.strokeStyle = '#1b0f22'; c.lineWidth = 1; c.beginPath(); c.moveTo(-2, 7.6); c.lineTo(2, 7.2); c.stroke();
      c.restore();
    }
  }

  var shakeX = 0, shakeY = 0;

  // a simple original stick person: round head, shirt torso, dark legs. j holds world points.
  function drawPerson(c, j, shirt) {
    c.lineCap = 'round'; c.lineJoin = 'round';
    c.strokeStyle = '#2d3550'; c.lineWidth = 4.2; c.beginPath(); c.moveTo(j.hip.x, j.hip.y); c.lineTo(j.f1.x, j.f1.y); c.moveTo(j.hip.x, j.hip.y); c.lineTo(j.f2.x, j.f2.y); c.stroke();
    c.strokeStyle = '#ffd9b0'; c.lineWidth = 3.4; c.beginPath(); c.moveTo(j.sh.x, j.sh.y); c.lineTo(j.h2.x, j.h2.y); c.stroke();
    c.strokeStyle = shirt; c.lineWidth = 8; c.beginPath(); c.moveTo(j.hip.x, j.hip.y + 2); c.lineTo(j.sh.x, j.sh.y); c.stroke();
    c.strokeStyle = '#ffd9b0'; c.lineWidth = 3.4; c.beginPath(); c.moveTo(j.sh.x, j.sh.y); c.lineTo(j.h1.x, j.h1.y); c.stroke();
    c.fillStyle = '#ffd9b0'; c.beginPath(); c.arc(j.head.x, j.head.y, 6, 0, 6.3); c.fill();
    c.fillStyle = '#3b2a1e'; c.beginPath(); c.arc(j.head.x, j.head.y + 1.2, 6.2, 0.15, Math.PI - 0.15); c.fill();
    c.fillStyle = '#1b1b24'; c.beginPath(); c.arc(j.head.x + 2.6, j.head.y - 0.5, 0.9, 0, 6.3); c.fill();
  }
  function heldItem(c, k, x, y, rot) {
    var ik = itemKey(k), r = projRadius(k); c.save(); c.translate(x, y); c.rotate(rot || 0);
    if (ik === 'rock' || !ik) { if (k === 'kick') drawKickball(c, r, 0); else drawStone(c, r, 0, 'stone'); } else drawItem(c, ik, r, false, 0);
    c.restore();
  }
  function drawLauncher(c, t) {
    setWorldT(c, shakeX, shakeY);
    var lx = launcher.x, a = aim.angle, rc = fireRecoil * 6, ready = canFire() || dragging, la = launchAnim;
    c.fillStyle = 'rgba(0,0,0,0.25)'; c.beginPath(); c.ellipse(lx + 6, 3, 38, 6, 0, 0, 6.3); c.fill();
    if (weapon === 'sling') {
      c.lineCap = 'round'; var hx = lx, pull = dragging && ptr && ptr.moved ? aim.power * 26 : 0, px = hx - Math.cos(a) * pull, py = 52 - Math.sin(a) * pull;
      c.strokeStyle = '#5a3b1d'; c.lineWidth = 9; c.beginPath(); c.moveTo(hx, 2); c.lineTo(hx, 30); c.moveTo(hx, 30); c.lineTo(hx - 15, 62); c.moveTo(hx, 30); c.lineTo(hx + 15, 62); c.stroke();
      c.strokeStyle = '#c28a4a'; c.lineWidth = 5; c.beginPath(); c.moveTo(hx, 2); c.lineTo(hx, 30); c.moveTo(hx, 30); c.lineTo(hx - 15, 62); c.moveTo(hx, 30); c.lineTo(hx + 15, 62); c.stroke();
      c.strokeStyle = '#e9d9b0'; c.lineWidth = 1.6; c.beginPath(); c.moveTo(hx - 15, 62); c.lineTo(px, py); c.lineTo(hx + 15, 62); c.stroke();
      if (ready) heldItem(c, 'sling', px, py, 0);
    } else if (weapon === 'throw') {
      // the thrower: arm cocked back while aiming, then a fast swing through the release point
      var sh = { x: lx + 1, y: 38 }, cock = a + 2.5 + (dragging ? aim.power * 0.5 : 0), th = la > 0 ? a - (1 - la) * 1.9 : cock;
      var h1 = { x: sh.x + Math.cos(th) * 14, y: sh.y + Math.sin(th) * 14 }, h2 = { x: sh.x + Math.cos(a - 0.5) * 12, y: sh.y + Math.sin(a - 0.5) * 12 };
      var lean = la > 0 ? 3 * la : -2 - (dragging ? aim.power * 3 : 0);
      drawPerson(c, { hip: { x: lx - 3, y: 22 }, sh: { x: sh.x + lean, y: sh.y }, head: { x: sh.x + lean + 1, y: 47 }, f1: { x: lx - 13, y: 1 }, f2: { x: lx + 7, y: 1 }, h1: { x: h1.x + lean, y: h1.y }, h2: { x: h2.x + lean, y: h2.y } }, '#ff8a5c');
      if (ready) heldItem(c, 'throw', h1.x + lean, h1.y, t * 0.5);
    } else if (weapon === 'kick') {
      // the kicker: leg swung back while aiming, then through the ball
      var hip = { x: lx, y: 22 }, ball = muzzle('kick'), phi = la > 0 ? -1.57 + 0.78 + (1 - la) * 0.9 : -1.57 - 0.5 - (dragging ? aim.power * 0.5 : aim.power * 0.2);
      var foot = { x: hip.x + Math.cos(phi) * 22, y: Math.max(1, hip.y + Math.sin(phi) * 22) };
      drawPerson(c, { hip: hip, sh: { x: lx + 1, y: 38 }, head: { x: lx + 2, y: 47 }, f1: { x: lx - 7, y: 1 }, f2: foot, h1: { x: lx - 12, y: 42 }, h2: { x: lx + 13, y: 36 } }, '#4fa3ff');
      if (ready) heldItem(c, 'kick', ball.x, ball.y, 0);
    } else if (weapon === 'cannon') {
      c.save(); c.translate(lx + 6, 30); c.rotate(a - rc * 0.01);
      var g = c.createLinearGradient(0, -12, 0, 12); g.addColorStop(0, '#9aa7ba'); g.addColorStop(0.5, '#55607a'); g.addColorStop(1, '#232a3d');
      c.fillStyle = g; c.beginPath(); c.moveTo(-18 - rc, -11); c.lineTo(40 - rc, -8); c.lineTo(42 - rc, -11); c.lineTo(42 - rc, 11); c.lineTo(40 - rc, 8); c.lineTo(-18 - rc, 12); c.closePath(); c.fill();
      c.fillStyle = '#c9a24a'; c.fillRect(8 - rc, -11, 4, 22); c.fillRect(30 - rc, -10, 3, 20); c.restore();
      c.fillStyle = '#6b4a28'; c.beginPath(); c.arc(lx - 6, 14, 14, 0, 6.3); c.fill(); c.fillStyle = '#c28a4a'; c.beginPath(); c.arc(lx - 6, 14, 10, 0, 6.3); c.fill(); c.fillStyle = '#3b2a18'; c.beginPath(); c.arc(lx - 6, 14, 3, 0, 6.3); c.fill();
      c.strokeStyle = '#3b2a18'; c.lineWidth = 3; c.beginPath(); c.moveTo(lx - 6, 14); c.lineTo(lx + 6, 30); c.stroke();
      var ik = itemKey('cannon'); if (ready && ik !== 'rock') heldItem(c, 'cannon', lx - 22, 8, 0.3); // the next thing to load sits beside the cannon
    } else if (weapon === 'rocket') {
      c.strokeStyle = '#2b3347'; c.lineWidth = 4; c.beginPath(); c.moveTo(lx, 34); c.lineTo(lx - 16, 0); c.moveTo(lx, 34); c.lineTo(lx + 16, 0); c.stroke();
      c.save(); c.translate(lx, 40); c.rotate(a);
      var g2 = c.createLinearGradient(0, -10, 0, 10); g2.addColorStop(0, '#d7dfef'); g2.addColorStop(0.5, '#7685a3'); g2.addColorStop(1, '#2b3347');
      c.fillStyle = g2; c.fillRect(-22 - rc, -9, 52, 18); c.fillStyle = '#ff6b5c'; c.fillRect(24, -9, 6, 18); c.fillStyle = '#12182a'; c.beginPath(); c.arc(30, 0, 8, -1.57, 1.57); c.fill();
      if (canFire()) { c.fillStyle = '#4fe3c1'; c.beginPath(); c.arc(-6, -9, 2.4, 0, 6.3); c.fill(); }
      c.restore();
    } else if (weapon === 'hammer') {
      c.fillStyle = '#6d7488'; c.fillRect(lx - 18, 0, 36, 18); c.fillStyle = '#8a92a8'; c.fillRect(lx - 18, 16, 36, 4);
      c.save(); c.translate(lx, 26); c.rotate(a + 1.1 + (fireRecoil * -1.2)); c.strokeStyle = '#5a3b1d'; c.lineWidth = 6; c.lineCap = 'round'; c.beginPath(); c.moveTo(0, 0); c.lineTo(0, 46); c.stroke(); c.strokeStyle = '#c28a4a'; c.lineWidth = 3.4; c.beginPath(); c.moveTo(0, 0); c.lineTo(0, 46); c.stroke();
      var hg2 = c.createLinearGradient(-12, 0, 12, 0); hg2.addColorStop(0, '#c9d2e0'); hg2.addColorStop(1, '#59647d'); c.fillStyle = hg2; c.fillRect(-13, 44, 26, 16); c.strokeStyle = 'rgba(0,0,0,0.35)'; c.lineWidth = 1; c.beginPath(); c.moveTo(-13, 50); c.lineTo(13, 50); c.moveTo(-13, 55); c.lineTo(13, 55); c.stroke(); c.restore();
    } else { // drone strike controller: a launch pad with a docked drone
      c.fillStyle = '#39445f'; c.fillRect(lx - 26, 0, 52, 8); c.fillStyle = '#4fe3c1'; c.fillRect(lx - 26, 7, 52, 1.5);
      c.fillStyle = '#9fb0d6'; c.fillRect(lx - 10, 12 + Math.sin(t * 3) * 1.5, 20, 8); c.strokeStyle = '#4fe3c1'; c.lineWidth = 3; c.beginPath(); c.moveTo(lx - 24, 24 + Math.sin(t * 3) * 1.5); c.lineTo(lx - 6, 24 + Math.sin(t * 3) * 1.5); c.moveTo(lx + 6, 24 + Math.sin(t * 3) * 1.5); c.lineTo(lx + 24, 24 + Math.sin(t * 3) * 1.5); c.stroke();
    }
    fireRecoil = Math.max(0, fireRecoil - 0.06);
  }

  function previewPath() {
    var pts = [], k = weapon, W_ = FS.WEAPONS[k]; if (k === 'drone') return pts;
    var mz = muzzle(k), sp = launchSpeed(), x = mz.x, y = mz.y, vx = Math.cos(aim.angle) * sp, vy = Math.sin(aim.angle) * sp, g = world.g * world.gScale, dt = 0.025, thr = k === 'rocket' ? W_.thr : 0, gm = k === 'rocket' ? 0.55 : 1, hit = null, maxT = k === 'sling' ? 1.15 : 2.6, r = projRadius(k);
    for (var t = 0; t < maxT; t += dt) {
      if (thr > 0) { var spd = Math.hypot(vx, vy) || 1; vx += vx / spd * W_.acc * dt; vy += vy / spd * W_.acc * dt; thr -= dt; }
      vy -= g * gm * dt; x += vx * dt; y += vy * dt; pts.push({ x: x, y: y, t: t });
      var top = world.landAt(x, y, r); if (top !== null) { hit = { x: x, y: top }; break; } if (y < FS.WATER_Y) break;
      for (var i = 0; i < world.links.length; i++) { var l = world.links[i]; if (l.broken) continue; var s2 = FS.segDist(l, x, y); if (s2.d < r + l.w * 0.5) { hit = { x: x, y: y }; break; } }
      if (hit) break;
    }
    pts.hit = hit; return pts;
  }

  function drawAim(c, t) {
    if (mode !== 'play' || !canFire()) return; setWorldT(c, shakeX, shakeY);
    if (weapon === 'drone') {
      var x = aim.tx, y = Math.max(aim.ty, 30 + floatY), pulse = 1 + Math.sin(t * 6) * 0.06;
      c.strokeStyle = 'rgba(255,107,92,0.95)'; c.lineWidth = 2.2; c.setLineDash([6, 5]); c.beginPath(); c.arc(x, y, 30 * pulse, 0, 6.3); c.stroke(); c.setLineDash([]);
      c.beginPath(); c.moveTo(x - 42, y); c.lineTo(x - 14, y); c.moveTo(x + 14, y); c.lineTo(x + 42, y); c.moveTo(x, y - 42); c.lineTo(x, y - 14); c.moveTo(x, y + 14); c.lineTo(x, y + 42); c.stroke();
      c.strokeStyle = 'rgba(255,107,92,0.45)'; c.lineWidth = 1.5; c.setLineDash([3, 6]); c.beginPath(); c.moveTo(x, y); c.lineTo(x, floatY); c.stroke(); c.setLineDash([]);
      for (var o = -1; o <= 1; o++) { c.fillStyle = 'rgba(255,107,92,0.6)'; c.beginPath(); c.arc(x + o * 40, 4 + floatY, 4, 0, 6.3); c.fill(); }
      return;
    }
    // Easy aim (the panel, no drag) shows the whole path and the target; aiming by dragging is harder: only the start of the path.
    var pts = previewPath(), i, upto = dragging ? Math.ceil(pts.length / 3) : pts.length; for (i = 0; i < upto; i += 2) { var p = pts[i], a = 1 - i / pts.length * 0.8; c.fillStyle = 'rgba(255,255,255,' + (0.9 * a) + ')'; c.beginPath(); c.arc(p.x, p.y, 2.4 + a * 1.2, 0, 6.3); c.fill(); c.fillStyle = 'rgba(79,227,193,' + (0.35 * a) + ')'; c.beginPath(); c.arc(p.x, p.y, 5, 0, 6.3); c.fill(); }
    if (pts.hit && !dragging) { c.strokeStyle = 'rgba(255,181,71,0.95)'; c.lineWidth = 2; c.beginPath(); c.arc(pts.hit.x, pts.hit.y, 12 + Math.sin(t * 8) * 1.5, 0, 6.3); c.stroke(); c.beginPath(); c.moveTo(pts.hit.x - 7, pts.hit.y); c.lineTo(pts.hit.x + 7, pts.hit.y); c.moveTo(pts.hit.x, pts.hit.y - 7); c.lineTo(pts.hit.x, pts.hit.y + 7); c.stroke(); }
    // power and angle readout next to the launcher
    setPlainT(c); c.font = '700 13px ui-sans-serif,system-ui,sans-serif'; c.fillStyle = 'rgba(255,255,255,0.9)'; c.textAlign = flip ? 'right' : 'left';
    var sxx = scrX((launcher.x + 24) * s), syy = gy - 78 * s; c.fillText(Math.round(aim.angle * 57.2958) + '°  ' + Math.round(aim.power * 100) + '%', sxx, syy); c.textAlign = 'left';
  }

  // ---------------------------------------------------------------- launched things (all drawn at the origin, y up, size r)
  function drawStone(c, r, rot, kind) {
    var gr = c.createRadialGradient(-r * 0.35, r * 0.35, 1, 0, 0, r); if (kind === 'stone') { gr.addColorStop(0, '#e6edf8'); gr.addColorStop(1, '#4a5a78'); } else { gr.addColorStop(0, '#8d97ab'); gr.addColorStop(0.5, '#2b3244'); gr.addColorStop(1, '#0c1018'); }
    c.fillStyle = gr; c.beginPath(); c.arc(0, 0, r, 0, 6.3); c.fill(); c.strokeStyle = 'rgba(255,255,255,0.35)'; c.lineWidth = 1; c.beginPath(); c.arc(0, 0, r * 0.7, 0.4 + rot, 1.6 + rot); c.stroke();
  }
  function drawKickball(c, r, rot) {
    c.save(); c.rotate(rot); c.fillStyle = '#f6f6f2'; c.beginPath(); c.arc(0, 0, r, 0, 6.3); c.fill(); c.strokeStyle = '#2a2f3a'; c.lineWidth = 1; c.stroke();
    c.fillStyle = '#2a2f3a'; c.beginPath(); for (var i = 0; i < 5; i++) { var a = i * 1.2566; c.lineTo(Math.cos(a) * r * 0.38, Math.sin(a) * r * 0.38); } c.closePath(); c.fill();
    for (var j = 0; j < 5; j++) { var b = j * 1.2566 + 0.63; c.beginPath(); c.arc(Math.cos(b) * r * 0.95, Math.sin(b) * r * 0.95, r * 0.22, 0, 6.3); c.fill(); }
    c.restore();
  }
  function cracks(c, w, h) { c.strokeStyle = 'rgba(255,255,255,0.85)'; c.lineWidth = 0.7; c.beginPath(); c.moveTo(-w * 0.1, h * 0.1); c.lineTo(w * 0.4, h * 0.5); c.moveTo(-w * 0.1, h * 0.1); c.lineTo(-w * 0.45, -h * 0.2); c.moveTo(-w * 0.1, h * 0.1); c.lineTo(w * 0.2, -h * 0.45); c.moveTo(-w * 0.1, h * 0.1); c.lineTo(-w * 0.3, h * 0.48); c.stroke(); }
  function rrect(c, x, y, w, h, rd) { c.beginPath(); c.moveTo(x + rd, y); c.lineTo(x + w - rd, y); c.quadraticCurveTo(x + w, y, x + w, y + rd); c.lineTo(x + w, y + h - rd); c.quadraticCurveTo(x + w, y + h, x + w - rd, y + h); c.lineTo(x + rd, y + h); c.quadraticCurveTo(x, y + h, x, y + h - rd); c.lineTo(x, y + rd); c.quadraticCurveTo(x, y, x + rd, y); c.closePath(); }
  function drawItem(c, k, r, cracked, t) {
    var w, h, i;
    if (k === 'phone') {
      w = r * 1.15; h = r * 2.1; c.fillStyle = '#1e222b'; rrect(c, -w / 2, -h / 2, w, h, r * 0.25); c.fill();
      var sg = c.createLinearGradient(0, -h / 2, 0, h / 2); sg.addColorStop(0, '#5fb2ff'); sg.addColorStop(1, '#2a4f8f'); c.fillStyle = sg; c.fillRect(-w / 2 + 1.2, -h / 2 + 2.2, w - 2.4, h - 4.4);
      c.fillStyle = '#9aa3b5'; c.beginPath(); c.arc(0, h / 2 - 1.2, 0.7, 0, 6.3); c.fill();
      if (cracked) cracks(c, w, h);
    } else if (k === 'laptop') {
      w = r * 2.4; h = r * 1.5; c.fillStyle = '#b9c0cc'; c.fillRect(-w / 2, -h / 2, w, r * 0.32); // base
      c.save(); c.translate(-w / 2 + 1, -h / 2 + r * 0.3); c.rotate(1.35); c.fillStyle = '#c9ced6'; c.fillRect(0, -1.2, h * 1.05, -w * 0.82); c.fillStyle = cracked ? '#2b3a58' : '#3f7fd0'; c.fillRect(1.2, -2.4, h * 1.05 - 2.4, -w * 0.82 + 2.6); if (cracked) { c.translate(h * 0.5, -w * 0.4); cracks(c, h, w * 0.8); } c.restore();
      c.fillStyle = '#8890a0'; c.fillRect(-w / 2 + 3, -h / 2 + r * 0.32, w - 6, 0.8);
    } else if (k === 'computer') {
      w = r * 1.3; h = r * 2.2; c.fillStyle = '#d8cfb4'; c.fillRect(-w / 2, -h / 2, w, h); c.strokeStyle = 'rgba(80,70,50,0.6)'; c.lineWidth = 0.8;
      c.beginPath(); for (i = 0; i < 3; i++) { c.moveTo(-w / 2 + 1.5, h / 2 - 3 - i * 2.4); c.lineTo(w / 2 - 1.5, h / 2 - 3 - i * 2.4); } c.stroke();
      c.fillStyle = '#6cf58a'; c.beginPath(); c.arc(w / 2 - 2, -h / 2 + 3, 0.9, 0, 6.3); c.fill(); c.fillStyle = '#7f765e'; for (i = 0; i < 4; i++) c.fillRect(-w / 2 + 2, -h / 2 + 3 + i * 1.6, w - 6, 0.6);
      if (cracked) { c.strokeStyle = 'rgba(60,40,20,0.8)'; c.lineWidth = 0.8; c.beginPath(); c.moveTo(-w / 2, 0); c.lineTo(0, 2); c.lineTo(w / 2, -3); c.stroke(); }
    } else if (k === 'printer') {
      w = r * 2.4; h = r * 1.45; c.fillStyle = '#d6d6d0'; rrect(c, -w / 2, -h / 2, w, h, 1.5); c.fill(); c.fillStyle = '#a9aaa3'; c.fillRect(-w / 2, -h / 2, w, h * 0.3);
      c.fillStyle = '#ffffff'; c.fillRect(-w * 0.3, h / 2 - 0.5, w * 0.6, r * 0.6); c.fillStyle = '#3a3c40'; c.fillRect(-w * 0.36, -h * 0.05, w * 0.72, 1.2);
      c.fillStyle = '#4fe3c1'; c.beginPath(); c.arc(w / 2 - 2.5, h / 2 - 2.5, 0.8, 0, 6.3); c.fill(); c.fillStyle = '#ff6b5c'; c.beginPath(); c.arc(w / 2 - 5, h / 2 - 2.5, 0.8, 0, 6.3); c.fill();
      if (cracked) { c.strokeStyle = 'rgba(40,40,40,0.8)'; c.lineWidth = 0.8; c.beginPath(); c.moveTo(-w / 2, h * 0.2); c.lineTo(-w * 0.1, -h * 0.1); c.lineTo(w * 0.3, h * 0.3); c.stroke(); }
    } else if (k === 'clock') {
      c.strokeStyle = '#3a3c40'; c.lineWidth = 1.4; c.beginPath(); c.moveTo(-r * 0.5, -r * 0.8); c.lineTo(-r * 0.8, -r * 1.2); c.moveTo(r * 0.5, -r * 0.8); c.lineTo(r * 0.8, -r * 1.2); c.stroke();
      c.fillStyle = '#c9ced8'; c.beginPath(); c.arc(-r * 0.62, r * 0.82, r * 0.38, 0, 6.3); c.fill(); c.beginPath(); c.arc(r * 0.62, r * 0.82, r * 0.38, 0, 6.3); c.fill();
      c.fillStyle = '#d8443a'; c.beginPath(); c.arc(0, 0, r, 0, 6.3); c.fill(); c.fillStyle = '#fff8e8'; c.beginPath(); c.arc(0, 0, r * 0.75, 0, 6.3); c.fill();
      c.strokeStyle = '#1b1b24'; c.lineWidth = 1; var hh = (t || 0) * 3; c.beginPath(); c.moveTo(0, 0); c.lineTo(Math.cos(1.57 - hh) * r * 0.5, Math.sin(1.57 - hh) * r * 0.5); c.moveTo(0, 0); c.lineTo(r * 0.35, 0); c.stroke();
      if (cracked) cracks(c, r * 1.4, r * 1.4);
    } else if (k === 'grenade') {
      c.fillStyle = '#4b5a2e'; c.beginPath(); c.ellipse(0, -r * 0.1, r * 0.82, r, 0, 0, 6.3); c.fill();
      c.strokeStyle = 'rgba(20,30,10,0.6)'; c.lineWidth = 0.8; c.beginPath(); for (i = -1; i <= 1; i++) { c.moveTo(-r * 0.8, i * r * 0.45 - r * 0.1); c.lineTo(r * 0.8, i * r * 0.45 - r * 0.1); } c.moveTo(0, -r * 1.05); c.lineTo(0, r * 0.85); c.stroke();
      c.fillStyle = '#8c939e'; c.fillRect(-r * 0.35, r * 0.75, r * 0.7, r * 0.4); c.strokeStyle = '#8c939e'; c.lineWidth = 1.2; c.beginPath(); c.moveTo(r * 0.3, r * 1.1); c.lineTo(r * 0.75, r * 0.2); c.stroke();
      c.strokeStyle = '#e0c060'; c.beginPath(); c.arc(-r * 0.55, r * 1.15, r * 0.28, 0, 6.3); c.stroke();
    } else if (k === 'firework') {
      w = r * 0.9; h = r * 2.2; c.fillStyle = '#d8443a'; c.fillRect(-w / 2, -h / 2, w, h * 0.8); c.fillStyle = '#ffe25f'; c.fillRect(-w / 2, -h / 2 + h * 0.18, w, 1.5); c.fillRect(-w / 2, -h / 2 + h * 0.48, w, 1.5);
      c.fillStyle = '#4fa3ff'; c.beginPath(); c.moveTo(-w / 2 - 0.5, h / 2 - h * 0.2); c.lineTo(w / 2 + 0.5, h / 2 - h * 0.2); c.lineTo(0, h / 2 + r * 0.2); c.closePath(); c.fill();
      c.strokeStyle = '#3a3c40'; c.lineWidth = 0.8; c.beginPath(); c.moveTo(0, -h / 2); c.lineTo(-1.5, -h / 2 - r * 0.5); c.stroke(); c.fillStyle = '#ffd27a'; c.beginPath(); c.arc(-1.5, -h / 2 - r * 0.5, 1 + Math.random(), 0, 6.3); c.fill();
    } else { // crate for typed words
      w = r * 1.9; c.fillStyle = '#c8924f'; c.fillRect(-w / 2, -w / 2, w, w); c.strokeStyle = '#7a4f24'; c.lineWidth = 1.2; c.strokeRect(-w / 2 + 0.6, -w / 2 + 0.6, w - 1.2, w - 1.2);
      c.beginPath(); c.moveTo(-w / 2, -w / 2); c.lineTo(w / 2, w / 2); c.moveTo(-w / 2, w * 0.17); c.lineTo(w / 2, w * 0.17); c.moveTo(-w / 2, -w * 0.17); c.lineTo(w / 2, -w * 0.17); c.stroke();
      if (cracked) { c.strokeStyle = '#3a2410'; c.beginPath(); c.moveTo(w * 0.1, w / 2); c.lineTo(-w * 0.1, 0); c.lineTo(w * 0.2, -w * 0.3); c.stroke(); }
    }
  }
  // the typed words ride above their crate; drawn as canvas text, so it is never parsed as markup
  function drawLabel(c, txt, x, y) {
    c.save(); c.translate(x, y); c.scale(flip ? -1 : 1, -1); c.font = '700 11px ui-sans-serif,system-ui,sans-serif'; c.textAlign = 'center'; c.lineJoin = 'round';
    c.lineWidth = 3.5; c.strokeStyle = 'rgba(20,20,40,0.85)'; c.strokeText(txt, 0, 0); c.fillStyle = '#ffe7b8'; c.fillText(txt, 0, 0); c.restore();
  }

  function drawProj(c, t) {
    setWorldT(c, shakeX, shakeY); var i, p;
    for (i = 0; i < world.proj.length; i++) {
      p = world.proj[i]; c.save(); c.translate(p.x, p.y);
      if (p.kind === 'stone' || p.kind === 'ball') drawStone(c, p.r, p.rot, p.kind);
      else if (p.kind === 'kickball') drawKickball(c, p.r, -p.rot);
      else if (p.item) { c.rotate(p.rot * (p.spin || 6) / 6); drawItem(c, p.item, p.r, p.cracked, t); c.restore(); if (p.label) drawLabel(c, p.label, p.x, p.y + p.r * 1.3 + 8); continue; }
      else if (p.kind === 'shrap') { c.rotate(p.rot * 3); c.fillStyle = '#3d4436'; c.beginPath(); c.moveTo(3, 0); c.lineTo(-2, 2); c.lineTo(-1.5, -2.2); c.closePath(); c.fill(); }
      else if (p.kind === 'rocket') {
        c.rotate(Math.atan2(p.vy, p.vx)); var g2 = c.createLinearGradient(0, -6, 0, 6); g2.addColorStop(0, '#fff'); g2.addColorStop(1, '#8d9ab8'); c.fillStyle = g2; c.beginPath(); c.moveTo(14, 0); c.quadraticCurveTo(8, -7, -10, -6); c.lineTo(-10, 6); c.quadraticCurveTo(8, 7, 14, 0); c.fill();
        c.fillStyle = '#ff6b5c'; c.beginPath(); c.moveTo(14, 0); c.quadraticCurveTo(10, -4, 6, -5.5); c.lineTo(6, 5.5); c.quadraticCurveTo(10, 4, 14, 0); c.fill(); c.fillStyle = '#4fe3c1'; c.beginPath(); c.moveTo(-10, -6); c.lineTo(-17, -11); c.lineTo(-4, -6); c.fill(); c.beginPath(); c.moveTo(-10, 6); c.lineTo(-17, 11); c.lineTo(-4, 6); c.fill();
      } else if (p.kind === 'hammer') {
        c.rotate(p.rot * 1.2); c.strokeStyle = '#5a3b1d'; c.lineWidth = 5; c.lineCap = 'round'; c.beginPath(); c.moveTo(-16, 0); c.lineTo(16, 0); c.stroke(); c.strokeStyle = '#c28a4a'; c.lineWidth = 3; c.beginPath(); c.moveTo(-16, 0); c.lineTo(16, 0); c.stroke();
        var hg = c.createLinearGradient(0, -9, 0, 9); hg.addColorStop(0, '#c9d2e0'); hg.addColorStop(1, '#59647d'); c.fillStyle = hg; c.fillRect(8, -9, 15, 18); c.strokeStyle = 'rgba(0,0,0,0.35)'; c.lineWidth = 1; c.beginPath(); c.moveTo(8, -3); c.lineTo(23, -3); c.moveTo(8, 3); c.lineTo(23, 3); c.stroke(); c.fillStyle = '#6ee7e0'; c.fillRect(10, -1, 11, 2);
      } else if (p.kind === 'bomb') {
        c.rotate(Math.atan2(p.vy, p.vx)); c.fillStyle = '#313a52'; c.beginPath(); c.ellipse(0, 0, 11, 6, 0, 0, 6.3); c.fill(); c.fillStyle = '#ff6b5c'; c.fillRect(4, -6, 3, 12); c.fillStyle = '#9fb0d6'; c.beginPath(); c.moveTo(-9, -3); c.lineTo(-15, -8); c.lineTo(-12, 0); c.lineTo(-15, 8); c.lineTo(-9, 3); c.fill();
      } else { // meteor
        c.rotate(p.rot); var gm = c.createRadialGradient(-3, 3, 1, 0, 0, p.r); gm.addColorStop(0, '#ffe3a0'); gm.addColorStop(0.5, '#a5532a'); gm.addColorStop(1, '#3a1a10'); c.fillStyle = gm; c.beginPath(); for (var k = 0; k < 9; k++) { var aa = k / 9 * 6.283, rr = p.r * (0.82 + 0.25 * Math.sin(k * 2.7)); c.lineTo(Math.cos(aa) * rr, Math.sin(aa) * rr); } c.closePath(); c.fill();
      }
      c.restore();
    }
    // drone strike aircraft
    for (i = 0; i < strikes.length; i++) {
      var st = strikes[i]; c.save(); c.translate(st.x, st.y); c.fillStyle = '#2d3445'; c.fillRect(-12, -3, 24, 7); c.fillStyle = '#9fb0d6'; c.fillRect(-12, 1, 24, 3); c.strokeStyle = '#4fe3c1'; c.lineWidth = 3; c.beginPath(); c.moveTo(-22, 6); c.lineTo(-4, 6); c.moveTo(4, 6); c.lineTo(22, 6); c.stroke();
      c.fillStyle = 'rgba(170,220,255,0.5)'; c.beginPath(); c.ellipse(-14, 7, 10 * Math.abs(Math.cos(t * 40 + i)) + 2, 1.5, 0, 0, 6.3); c.fill(); c.beginPath(); c.ellipse(14, 7, 10 * Math.abs(Math.cos(t * 40 + i + 1)) + 2, 1.5, 0, 0, 6.3); c.fill(); c.fillStyle = st.dropped ? '#6cf5a6' : '#ff6b5c'; c.beginPath(); c.arc(0, 0, 2, 0, 6.3); c.fill(); c.restore();
    }
  }

  function drawParticles(c, t) {
    setWorldT(c, shakeX, shakeY); var L = P.list, i, p, a;
    c.globalCompositeOperation = 'lighter';
    for (i = 0; i < L.length; i++) {
      p = L[i]; a = p.life / p.max;
      if (p.kind === 'fire') { var r = p.size * (0.5 + a * 0.7), gr = c.createRadialGradient(p.x, p.y, 0, p.x, p.y, r); gr.addColorStop(0, 'rgba(255,240,170,' + (0.9 * a) + ')'); gr.addColorStop(0.45, 'rgba(255,140,40,' + (0.55 * a) + ')'); gr.addColorStop(1, 'rgba(200,40,10,0)'); c.fillStyle = gr; c.beginPath(); c.arc(p.x, p.y, r, 0, 6.3); c.fill(); }
      else if (p.kind === 'spark') { c.strokeStyle = p.col; c.globalAlpha = a; c.lineWidth = 1.6; c.beginPath(); c.moveTo(p.x, p.y); c.lineTo(p.x - p.vx * 0.03, p.y - p.vy * 0.03); c.stroke(); c.globalAlpha = 1; }
      else if (p.kind === 'flash') { var fg = c.createRadialGradient(p.x, p.y, 0, p.x, p.y, p.size); fg.addColorStop(0, 'rgba(255,255,230,' + a + ')'); fg.addColorStop(1, 'rgba(255,200,100,0)'); c.fillStyle = fg; c.beginPath(); c.arc(p.x, p.y, p.size, 0, 6.3); c.fill(); }
    }
    for (i = 0; i < arcs.length; i++) { var ar = arcs[i], aa = ar.life / ar.max; c.lineJoin = 'round'; c.lineCap = 'round'; [[ar.w * 4, 'rgba(120,180,255,' + (0.25 * aa) + ')'], [ar.w, 'rgba(235,248,255,' + aa + ')']].forEach(function (pr2) { c.lineWidth = pr2[0]; c.strokeStyle = pr2[1]; c.beginPath(); c.moveTo(ar.pts[0].x, ar.pts[0].y); for (var q = 1; q < ar.pts.length; q++) c.lineTo(ar.pts[q].x, ar.pts[q].y); c.stroke(); }); }
    c.globalCompositeOperation = 'source-over';
    for (i = 0; i < L.length; i++) {
      p = L[i]; a = p.life / p.max;
      if (p.kind === 'smoke') { c.fillStyle = 'rgba(70,70,80,' + (0.38 * a) + ')'; c.beginPath(); c.arc(p.x, p.y, p.size * (1.8 - a), 0, 6.3); c.fill(); }
      else if (p.kind === 'chip') { c.save(); c.translate(p.x, p.y); c.rotate(p.rot); c.fillStyle = p.col; c.globalAlpha = Math.min(1, a * 2); c.fillRect(-p.size, -p.size * 0.5, p.size * 2, p.size); c.restore(); c.globalAlpha = 1; }
      else if (p.kind === 'piece') { c.save(); c.translate(p.x, p.y); p.ang += (p.vr || 0) * 0.016; c.rotate(p.ang); c.globalAlpha = Math.min(1, a * 2.5); c.lineCap = 'round'; c.strokeStyle = p.cable ? p.col : p.dark; c.lineWidth = p.cable ? 2 : p.w + 2; c.beginPath(); c.moveTo(-p.len / 2, 0); c.lineTo(p.len / 2, 0); c.stroke(); if (!p.cable) { c.strokeStyle = p.col; c.lineWidth = p.w; c.stroke(); } c.restore(); c.globalAlpha = 1; }
      else if (p.kind === 'water') { c.fillStyle = under === 'lava' ? 'rgba(255,170,60,' + (0.9 * a) + ')' : under === 'clouds' ? 'rgba(255,255,255,' + (0.7 * a) + ')' : 'rgba(220,245,255,' + (0.85 * a) + ')'; c.beginPath(); c.arc(p.x, p.y, p.size * (under === 'clouds' ? 2.2 : 1), 0, 6.3); c.fill(); }
      else if (p.kind === 'shard') { c.save(); c.translate(p.x, p.y); c.rotate(p.rot); c.globalAlpha = Math.min(1, a * 2); c.fillStyle = p.col; c.beginPath(); c.moveTo(p.size, 0); c.lineTo(-p.size * 0.6, p.size * 0.7); c.lineTo(-p.size * 0.3, -p.size * 0.8); c.closePath(); c.fill(); c.restore(); c.globalAlpha = 1; }
      else if (p.kind === 'sheet') { c.save(); c.translate(p.x, p.y); c.rotate(Math.sin(p.rot) * 0.6); c.scale(Math.cos(p.rot * 1.3), 1); c.globalAlpha = Math.min(1, a * 2); c.fillStyle = p.col; c.fillRect(-p.size * 0.5, -p.size * 0.7, p.size, p.size * 1.4); c.fillStyle = 'rgba(80,90,110,0.5)'; for (var ln = 0; ln < 3; ln++) c.fillRect(-p.size * 0.35, -p.size * 0.4 + ln * p.size * 0.3, p.size * 0.7, 0.6); c.restore(); c.globalAlpha = 1; }
      else if (p.kind === 'gear') { c.save(); c.translate(p.x, p.y); c.rotate(p.rot); c.globalAlpha = Math.min(1, a * 2); c.fillStyle = p.col; c.beginPath(); for (var gt = 0; gt < 16; gt++) { var gr2 = gt % 2 ? p.size : p.size * 0.7, ga = gt / 16 * 6.283; c.lineTo(Math.cos(ga) * gr2, Math.sin(ga) * gr2); } c.closePath(); c.fill(); c.restore(); c.globalAlpha = 1; }
      else if (p.kind === 'ring') { var rr = (1 - a) * 70 + p.size; c.strokeStyle = 'rgba(230,250,255,' + (0.8 * a) + ')'; c.lineWidth = 1.6; c.beginPath(); c.ellipse(p.x, p.y, rr, rr * 0.22, 0, 0, 6.3); c.stroke(); }
      else if (p.kind === 'shock') { c.strokeStyle = 'rgba(255,255,255,' + (0.5 * a) + ')'; c.lineWidth = 2; c.beginPath(); c.arc(p.x, p.y, p.size * (1 + (1 - a) * 2.4), 0, 6.3); c.stroke(); }
    }
    // score popups in screen space
    setPlainT(c); c.textAlign = 'center'; c.lineJoin = 'round';
    for (i = 0; i < L.length; i++) { p = L[i]; if (p.kind !== 'text') continue; a = Math.min(1, p.life / p.max * 1.5); c.globalAlpha = a; c.font = '800 ' + p.size + 'px ui-sans-serif,system-ui,sans-serif'; c.lineWidth = 4; c.strokeStyle = 'rgba(20,20,40,0.8)'; var tx = scrX(p.x * s) + shakeX / pr; c.strokeText(p.txt, tx, gy - p.y * s); c.fillStyle = p.col; c.fillText(p.txt, tx, gy - p.y * s); c.globalAlpha = 1; }
  }

  function render(t) {
    shakeX = 0; shakeY = 0; if (shake > 0.1 && !reduced) { shakeX = (Math.random() - 0.5) * shake * pr; shakeY = (Math.random() - 0.5) * shake * pr; }
    drawBackground(ctx, t); drawWater(ctx, t); drawPlatforms(ctx, t);
    drawLauncher(ctx, t); drawStructure(ctx, t); drawMinions(ctx, t); drawProj(ctx, t);
    setWorldT(ctx, shakeX, shakeY); SP.draw(ctx, G);
    drawAim(ctx, t);
    drawParticles(ctx, t);
    if (flashT > 0) { setScreenT(ctx); ctx.fillStyle = 'rgba(255,240,210,' + flashT * 0.8 + ')'; ctx.fillRect(0, 0, W, H); }
    if (qs.has('fps')) { setScreenT(ctx); ctx.fillStyle = '#fff'; ctx.font = '12px monospace'; ctx.fillText(Math.round(fps) + ' fps q' + quality + ' p' + P.list.length, 8, H - 6); }
  }

  // ---------------------------------------------------------------- main loop and governor
  var last = 0, acc = 0;
  function frame(ts) {
    requestAnimationFrame(frame);
    if (!last) last = ts; var raw = Math.min(0.1, (ts - last) / 1000); last = ts; if (raw <= 0) return;
    emaDt += (raw - emaDt) * 0.08; fpsFrames++; fpsT += raw; if (fpsT >= 0.5) { fps = fpsFrames / fpsT; fpsFrames = 0; fpsT = 0; window.__fps = fps; }
    // quality governor: shed effects when the device cannot hold 50 fps, restore slowly when it can
    if (emaDt > 0.021) { slowFrames++; fastFrames = 0; } else if (emaDt < 0.0135) { fastFrames++; slowFrames = Math.max(0, slowFrames - 1); } else { slowFrames = Math.max(0, slowFrames - 1); }
    if (slowFrames > 70 && quality > 0) { setQuality(quality - 1); slowFrames = 0; }
    else if (fastFrames > 900 && quality < 2) { setQuality(quality + 1); fastFrames = 0; }
    var ts2 = save.fun.slow ? 0.4 : 1, dt = raw * ts2;
    if (!testFreeze && (!paused && !modal || mode === 'title' || mode === 'levels')) {
      acc += dt; var n = 0; while (acc >= 1 / 60 && n < 3) { step(1 / 60); acc -= 1 / 60; n++; } if (acc > 0.1) acc = 0;
    }
    if (toastT > 0) { toastT -= raw; if (toastT <= 0) $('toast').hidden = true; }
    shake *= 0.9; flashT = Math.max(0, flashT - raw); launchAnim = Math.max(0, launchAnim - raw * 3.2);
    shownScore += (score - shownScore) * Math.min(1, raw * 8); if (Math.abs(score - shownScore) < 1) shownScore = score;
    if (mode === 'play') { updateHud(); }
    if (testFreeze) return; // tests step the world themselves; skipping the draw keeps their random numbers repeatable
    render(performance.now() / 1000);
  }
  function setQuality(q) {
    quality = q; P.cap = q === 2 ? 700 : q === 1 ? 380 : 200; if (reduced) P.cap = Math.min(P.cap, 260);
    var old = pr; layout(true);
    if (window.__fpsLog) window.__fpsLog.push('quality ' + q);
  }

  // ---------------------------------------------------------------- init
  window.addEventListener('resize', function () { layout(); });
  window.addEventListener('orientationchange', function () { setTimeout(layout, 120); });
  document.addEventListener('visibilitychange', function () { if (document.hidden && mode === 'play' && !modal && phase !== 'done') openPause(); last = 0; });
  if (reduced) P.cap = 260;
  layout(true); syncFunUi(); buildItemUi(); startLevel(Math.min(save.last || 0, FS.LEVELS.length - 1), true); show('title');
  $('bPlay').textContent = (save.maxLevel > 0 || Object.keys(save.stars).length) ? 'Continue' : 'Play';
  try { if ('serviceWorker' in navigator && location.protocol !== 'file:') navigator.serviceWorker.register('sw.js').catch(function () {}); } catch (e) {}
  requestAnimationFrame(frame);
  // ---------------------------------------------------------------- test hooks (used by the balance and smoke tests; harmless in play)
  function runSettled(maxSec) {
    var n = 0, max = Math.round((maxSec || 25) * 60);
    while (n < max) { step(1 / 60); n++; if (phase !== 'flight' && world.proj.length === 0 && strikes.length === 0 && fxq.length === 0) break; }
    return n / 60;
  }
  function snap() {
    return { nodes: world.nodes.map(function (n) { return [n.x, n.y, n.px, n.py, n.dead, n.gt, !!n.floating]; }), links: world.links.map(function (l) { return [l.broken, l.dmg, l.heat, l.burn, l.tension]; }),
      queue: world.queue.map(function (q) { return { t: q.t, id: q.l.id, f: q.f, g: q.g }; }), t: world.t,
      minions: minions.map(function (m) { var o = {}; for (var k in m) o[k] = m[k]; return o; }),
      g: { broken: broken, pct: pct, score: score, shotsLeft: shotsLeft, shotsUsed: shotsUsed, goalMet: goalMet, meter: meter } };
  }
  function restore(sn) {
    world.nodes.forEach(function (n, i) { var a = sn.nodes[i]; n.x = a[0]; n.y = a[1]; n.px = a[2]; n.py = a[3]; n.dead = a[4]; n.gt = a[5]; n.floating = a[6]; });
    world.links.forEach(function (l, i) { var a = sn.links[i]; l.broken = a[0]; l.dmg = a[1]; l.heat = a[2]; l.burn = a[3]; l.tension = a[4]; });
    world.queue = sn.queue.map(function (q) { return { t: q.t, l: world.links[q.id], f: q.f, g: q.g }; }); world.t = sn.t; world.proj = [];
    minions = sn.minions.map(function (m) { var o = {}; for (var k in m) o[k] = m[k]; return o; });
    var g = sn.g; broken = g.broken; pct = g.pct; score = g.score; shotsLeft = g.shotsLeft; shotsUsed = g.shotsUsed; goalMet = g.goalMet; meter = g.meter;
    strikes = []; fxq = []; arcs = []; P.clear(); SP.stop(); phase = 'aim'; world.shot = null; resultShown = false; endT = 0; settleT = 0; combo = 0; closeModals(); paused = false;
  }
  var test = {
    freeze: function (b) { testFreeze = !!b; },
    seed: function (n) { Math.random = mulberry(n | 0); },
    setItem: function (k, txt) { if (txt != null) { save.custom = cleanText(txt); $('txtItem').value = save.custom; } setItem(k, true); return itemLabel(); },
    setAim: function (deg, power, tx) { if (deg != null) aim.angle = clampA(deg / 57.2958); if (power != null) aim.power = power; if (tx != null) aim.tx = tx; syncSliders(); },
    shot: function (k, deg, power, tx, maxSec) {
      closeModals(); paused = false; if (k) { weapon = k; setWeapon(k, true); }
      if (weapon === 'drone') aim.tx = tx == null ? structCx : tx; else { aim.angle = clampA(deg / 57.2958); aim.power = power; }
      phase = 'aim'; resultShown = false; if (shotsLeft <= 0) shotsLeft = 1;
      if (!fire()) return { err: 'could not fire', pct: pct };
      var secs = runSettled(maxSec); return { pct: pct, secs: secs };
    },
    run: runSettled, snap: snap, restore: restore, causes: function (on) { var c = causeLog; causeLog = on ? {} : null; return c; },
    settle: function (sec) { for (var i = 0; i < Math.round(sec * 60); i++) step(1 / 60); return pct; },
    info: function () { return { layout: layName, flip: flip, floatY: floatY, structCx: structCx, launcherX: launcher.x, viewW: viewW, islandX0: islandX0, cliffEdge: cliffEdge, under: under, weapon: weapon, item: itemKey(), links: totalLinks, goal: level.goal, pm: level.pm, hs: level.hs }; },
    range: function (k) { var W_ = FS.WEAPONS[k]; return { amin: W_.amin || 3, amax: W_.amax || 85, x0: islandX0 - 40, x1: viewW - 10 }; }
  };
  window.FenSmash = { preview: function () { var p = previewPath(); return p.hit; }, structCx: function () { return structCx; }, startLevel: startLevel, play: play, fire: fire, setWeapon: setWeapon, get world() { return world; }, get state() { return { mode: mode, phase: phase, shotsLeft: shotsLeft, score: score, pct: pct, meter: meter, quality: quality, fps: fps, particles: P.list.length, level: levelIdx, goalMet: goalMet, modal: modal, weapon: weapon, item: save.item, custom: save.custom }; }, set meter(v) { meter = v; }, aim: aim, openPicker: openPicker, startSpecial: startSpecial, openItemPop: openItemPop, closeItemPop: closeItemPop, test: test };
})();
