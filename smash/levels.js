// Fennsmash levels: 4 materials, 4 levels each. Power of every weapon and strength of every structure rise with the level number.
(function (root) {
  'use strict';
  var FS = root.FS = root.FS || {};
  FS.WORLDS = [
    { key: 'tent', name: 'Tents', blurb: 'Bamboo poles, rope, and canvas', sky: ['#ffd1a1', '#f4a09a', '#8f7fc2'], hill: ['#6c6aa6', '#55528f', '#3f3c78'], sun: '#fff0c8' },
    { key: 'wood', name: 'Timber', blurb: 'Heavy logs and hemp rope', sky: ['#9fdcff', '#c5ecff', '#f1fbff'], hill: ['#5a9d8a', '#3f8272', '#2c6558'], sun: '#fffbe0' },
    { key: 'steel', name: 'Steel and cable', blurb: 'Beams and braided cable', sky: ['#2b3a67', '#6b5b95', '#f19c79'], hill: ['#3b3f6e', '#2b2e57', '#1f2142'], sun: '#ffd9a8' },
    { key: 'carbon', name: 'Carbon', blurb: 'Carbon tubes and tension films', sky: ['#050b1d', '#0b2440', '#124a5a'], hill: ['#14344a', '#0d2536', '#081a28'], sun: '#bff6f2' },
  ];
  // balance knobs, tuned with /home/claude/fennsmash_v2_tests/balance.py (see sim.js for casc, decay, strainGen)
  FS.TUNE = FS.TUNE || {}; var TD = { casc: 0.75, decay: 0.45, strainGen: 2, strain: 1.4, push: 0.6, snap: 0.4, pmGrow: 0.015, shotCap: { skill: 0.45, heavy: 0.75 } }; for (var tk in TD) if (FS.TUNE[tk] == null) FS.TUNE[tk] = TD[tk];
  var L = [
    // world 1: tents (already multi-bay from level 1)
    { name: 'First Dome', spec: { type: 'dome', m: 5, R: 92, t: 34 }, goal: 50 },
    { name: 'Camp Row', spec: { type: 'tents', n: 3, w: 78, h: 82 }, goal: 55, layout: 'middle' },
    { name: 'Ridge Tower', spec: { type: 'tower', n: 3, w: 78, h: 58, guys: 2 }, goal: 55 },
    { name: 'Big Top', spec: { type: 'tower', n: 3, w: 130, h: 52, cols: 2, taper: 0.15, guys: 2 }, goal: 60, layout: 'float' },
    // world 2: wood
    { name: 'Timber Mast', spec: { type: 'tower', n: 4, w: 78, h: 52, guys: 2 }, goal: 55 },
    { name: 'Log Gate', spec: { type: 'twin', n: 3, w: 60, h: 54, gap: 118 }, goal: 60, layout: 'mirror' },
    { name: 'Timber Dome', spec: { type: 'dome', m: 6, R: 108, t: 38 }, goal: 60, layout: 'float' },
    { name: 'Palisade', spec: { type: 'tower', n: 4, w: 140, h: 48, cols: 2, taper: 0.25, guys: 2 }, goal: 62 },
    // world 3: steel and cable
    { name: 'Steel Mast', spec: { type: 'tower', n: 5, w: 80, h: 48, guys: 1 }, goal: 60 },
    { name: 'Cable Gate', spec: { type: 'twin', n: 4, w: 58, h: 48, gap: 124 }, goal: 62, layout: 'middle' },
    { name: 'Geodesic', spec: { type: 'dome', m: 8, R: 118, t: 38 }, goal: 65, layout: 'float' },
    { name: 'Crane Frame', spec: { type: 'tower', n: 5, w: 140, h: 46, cols: 2, taper: 0.15, guys: 1 }, goal: 65, layout: 'mirror' },
    // world 4: carbon
    { name: 'Carbon Needle', spec: { type: 'tower', n: 6, w: 70, h: 46, taper: 0.2, guys: 1 }, goal: 65 },
    { name: 'Weave Gate', spec: { type: 'twin', n: 5, w: 56, h: 46, gap: 126, taper: 0.15 }, goal: 66, layout: 'mirror' },
    { name: 'Carbon Dome', spec: { type: 'dome', m: 10, R: 122, t: 40 }, goal: 68, layout: 'float' },
    { name: 'Citadel', spec: { type: 'twin', n: 4, w: 84, h: 48, cols: 2, gap: 156, taper: 0.2 }, goal: 70, layout: 'middle' }
  ];
  // layout: classic (launch from the left edge), middle (launch from a rock in the middle), mirror (middle, flipped: structure on the left),
  // float (the structure sits on a floating island held up by balloons)
  L.forEach(function (l, i) {
    l.layout = l.layout || 'classic';
    l.world = Math.floor(i / 4); l.mat = FS.WORLDS[l.world].key; l.index = i;
    l.hs = 1 + 0.06 * (i % 4) + 0.1 * l.world;        // structures get stronger
    // weapons get stronger in step with the material, so a good hit means the same thing in every world (measured with balance.py)
    l.pm = FS.MATS[l.mat].hp * l.hs / 0.55 * (1 + FS.TUNE.pmGrow * i);
  });
  FS.LEVELS = L;
  // Weapons come in three tiers. Takes skill: about three good shots. Heavy: about two. Overpowered: may clear a level in one.
  // amin and amax are the allowed launch angles in degrees. reach scales the minimum launch speed needed to reach the structure.
  FS.TIERS = [{ key: 'skill', name: 'Takes skill' }, { key: 'heavy', name: 'Heavy' }, { key: 'op', name: 'Overpowered' }];
  FS.WEAPONS = {
    sling:  { name: 'Slingshot', short: 'Sling', tier: 'skill', unlock: 0, speed: 860, reach: 1.2, m: 1.0, r: 7, pierce: 3, slow: 0.5, amin: 3, amax: 85, item: true },
    throw:  { name: 'Throw', short: 'Throw', tier: 'skill', unlock: 0, speed: 700, reach: 1.06, m: 1.0, r: 7, pierce: 3, slow: 0.5, amin: 12, amax: 80, item: true },
    kick:   { name: 'Kick', short: 'Kick', tier: 'skill', unlock: 0, speed: 900, reach: 1.24, m: 1.0, r: 7, pierce: 4, slow: 0.5, amin: 3, amax: 40, item: true },
    cannon: { name: 'Cannon', short: 'Cannon', tier: 'heavy', unlock: 0, speed: 980, reach: 1.22, m: 2.6, r: 11, pierce: 5, slow: 0.8, splash: 24, splashK: 0.35, amin: 3, amax: 85, item: true }, // the cannonball does not explode; its impact shakes the links next to the one it hits
    rocket: { name: 'Rocket', short: 'Rocket', tier: 'heavy', unlock: 0, speed: 520, reach: 1.22, m: 2, r: 8, acc: 950, thr: 0.55, R: 78, D: 3.3, imp: 520, amin: 3, amax: 85 },
    hammer: { name: 'Thunder hammer', short: 'Thunder', tier: 'op', unlock: 0, speed: 840, reach: 1.22, m: 3, r: 12, R: 190, D: 1.7, chain: 7, bolts: 5, amin: 3, amax: 85 },
    drone:  { name: 'Drone strike', short: 'Drone', tier: 'op', unlock: 0, bombs: 3, R: 58, D: 2.3, imp: 380 }
  };
  // Things to launch with the Slingshot, Throw, Kick, and Cannon. mm scales mass (damage), rm scales size, spd scales launch speed.
  FS.ITEMS = {
    rock:     { name: 'Rock or ball', mm: 1, rm: 1, spd: 1, desc: 'The classic. Solid and steady.' },
    phone:    { name: 'Cell phone', mm: 0.8, rm: 0.85, spd: 1.04, desc: 'Light and small. Flies a little faster, hits a little softer.' },
    laptop:   { name: 'Laptop', mm: 1.05, rm: 1.15, spd: 1, desc: 'Flat and spinning. A bit heavier than a rock.' },
    computer: { name: 'Work computer', mm: 1.15, rm: 1.3, spd: 0.99, desc: 'A big beige tower. Heavy and wide.' },
    printer:  { name: 'Office printer', mm: 1.22, rm: 1.4, spd: 0.98, desc: 'The heaviest thing here. Drops sooner, sprays paper.' },
    clock:    { name: 'Alarm clock', mm: 0.9, rm: 0.95, spd: 1.02, desc: 'Small and loud. Rings when it breaks.' },
    grenade:  { name: 'Grenade', mm: 0.85, rm: 0.9, spd: 1.02, burst: 'grenade', desc: 'Bursts on contact into shrapnel. Each piece does a little damage.' },
    firework: { name: 'Firework', mm: 0.7, rm: 0.95, spd: 1.04, burst: 'firework', desc: 'Light. Pops with sparks and a small blast.' },
    custom:   { name: 'Your own', mm: 1.1, rm: 1.2, spd: 1, desc: 'Anything you type, riding on a plain crate.' },
  };
  FS.ITEM_ORDER = ['rock', 'phone', 'laptop', 'computer', 'printer', 'clock', 'grenade', 'firework'];
  FS.SPECIALS = {
    dragons: { name: 'Three dragons', blurb: 'Fire from the sky', best: 'Best against tents and wood', mult: { tent: 3.2, wood: 2.6, steel: 1.0, carbon: 0.6 } },
    dogs:    { name: 'Dog pack', blurb: 'Bite and rip', best: 'Best against tents and wood', mult: { tent: 3, wood: 2.2, steel: 0.9, carbon: 0.55 } },
    ants:    { name: 'Ant army', blurb: 'Climb and chew', best: 'Slow but steady', mult: { tent: 2.6, wood: 2.1, steel: 0.7, carbon: 0.4 } },
    drones:  { name: 'Drone swarm', blurb: 'Dive and blast', best: 'Good against every material', mult: { tent: 1.8, wood: 1.7, steel: 1.5, carbon: 1.3 } }
  };
})(typeof window !== 'undefined' ? window : globalThis);
