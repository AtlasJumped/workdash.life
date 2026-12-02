/* workdash.life: the simple work dashboard. Everything stays in this browser (localStorage, key workdash.v1). No network calls. */
(function () {
  "use strict";
  var KEY = "workdash.v1";
  function $(id) { return document.getElementById(id); }
  if (!$("app")) return;
  function el(t, a, kids) {
    var e = document.createElement(t), k;
    for (k in (a || {})) { if (k === "text") e.textContent = a[k]; else e.setAttribute(k, a[k]); }
    (kids || []).forEach(function (c) { if (c) e.appendChild(c); });
    return e;
  }
  function show(e, on) { if (!e) return; if (on) e.removeAttribute("hidden"); else e.setAttribute("hidden", ""); }
  function say(id, t) { var e = $(id); if (e) e.textContent = t; }
  function pad(n) { return (n < 10 ? "0" : "") + n; }
  function today() { var d = new Date(); return d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate()); }
  function uid() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 7); }
  function clamp(v, lo, hi, dflt) { v = Math.round(Number(v)); return v >= lo && v <= hi ? v : dflt; }
  function str(v, max) { return typeof v === "string" ? v.slice(0, max) : ""; }
  function okUrl(v) { try { var u = new URL(v); return (u.protocol === "https:" || u.protocol === "http:") ? u.href : ""; } catch (e) { return ""; } }

  /* ---- state: always cleaned on the way in, so a damaged or hand-edited backup cannot break the page ---- */
  function clean(raw) {
    raw = raw && typeof raw === "object" ? raw : {};
    var t = raw.timer && typeof raw.timer === "object" ? raw.timer : {};
    var s = {
      v: 1,
      tasks: (Array.isArray(raw.tasks) ? raw.tasks : []).slice(0, 200).map(function (x) {
        return x && typeof x === "object" && str(x.text, 200).trim() ? { id: str(x.id, 40) || uid(), text: str(x.text, 200).trim(), done: !!x.done } : null;
      }).filter(Boolean),
      now: str(raw.now, 40),
      notes: str(raw.notes, 20000),
      links: (Array.isArray(raw.links) ? raw.links : []).slice(0, 40).map(function (x) {
        var u = x && typeof x === "object" ? okUrl(str(x.url, 500)) : "";
        return u ? { id: str(x.id, 40) || uid(), name: str(x.name, 40).trim() || u.replace(/^https?:\/\//, "").replace(/\/$/, ""), url: u } : null;
      }).filter(Boolean),
      timer: {
        focus: clamp(t.focus, 1, 180, 25), short: clamp(t.short, 1, 60, 5), long: clamp(t.long, 1, 90, 15),
        sound: t.sound !== false,
        mode: t.mode === "short" || t.mode === "long" ? t.mode : "focus",
        running: !!t.running, endAt: Number(t.endAt) > 0 ? Number(t.endAt) : 0, left: 0
      },
      day: str(raw.day, 10), sessions: clamp(raw.sessions, 0, 999, 0)
    };
    s.timer.left = clamp(t.left, 1, 180 * 60, s.timer[s.timer.mode] * 60);
    if (!s.tasks.some(function (x) { return x.id === s.now && !x.done; })) s.now = "";
    return s;
  }
  var canSave = true, S;
  try { S = clean(JSON.parse(localStorage.getItem(KEY) || "{}")); } catch (e) { S = clean({}); }
  try { localStorage.setItem(KEY + ".probe", "1"); localStorage.removeItem(KEY + ".probe"); } catch (e) { canSave = false; }
  var savedTimer = 0;
  function save(quiet) {
    try { localStorage.setItem(KEY, JSON.stringify(S)); canSave = true; } catch (e) { canSave = false; }
    if (!canSave) say("wd-saved", "This browser is not letting the page save (private browsing can do that). Your work lasts until you close this tab.");
    else if (!quiet) { say("wd-saved", "Saved in this browser."); clearTimeout(savedTimer); savedTimer = setTimeout(function () { say("wd-saved", "Kept in this browser only."); }, 2500); }
  }
  /* a new day: the count of focus sessions starts again; tasks and notes stay until you remove them */
  function rollDay() { if (S.day !== today()) { S.day = today(); S.sessions = 0; return true; } return false; }

  /* ---- today's focus ---- */
  var foList = $("fo-list");
  function renderTasks() {
    foList.textContent = "";
    S.tasks.forEach(function (t) {
      var cb = el("input", { type: "checkbox", id: "t-" + t.id, "data-act": "done", "data-id": t.id });
      cb.checked = t.done;
      var isNow = S.now === t.id;
      var li = el("li", { "class": "wd-task" + (t.done ? " done" : "") + (isNow ? " now" : "") }, [
        el("span", { "class": "wd-tick" }, [cb]),
        el("label", { "for": "t-" + t.id, "class": "wd-text", text: t.text }),
        el("span", { "class": "wd-acts" }, [
          t.done ? null : el("button", { type: "button", "class": "wd-mini", "data-act": "now", "data-id": t.id, "aria-pressed": String(isNow), "aria-label": (isNow ? "Stop marking as doing now: " : "Mark as doing now: ") + t.text, text: isNow ? "Doing now" : "Do now" }),
          el("button", { type: "button", "class": "wd-mini wd-x", "data-act": "del", "data-id": t.id, "aria-label": "Remove task: " + t.text, text: "Remove" })
        ])
      ]);
      foList.appendChild(li);
    });
    var done = S.tasks.filter(function (t) { return t.done; }).length;
    show($("fo-empty"), !S.tasks.length);
    show($("fo-clear"), done > 0);
    say("fo-count", S.tasks.length ? done + " of " + S.tasks.length + " done" + (done === S.tasks.length ? ". That is the whole list." : ".") : "");
    renderNow();
  }
  function renderNow() {
    var t = S.tasks.filter(function (x) { return x.id === S.now; })[0];
    say("ti-now", t ? "Doing now: " + t.text : "");
  }
  $("fo-form").addEventListener("submit", function (e) {
    e.preventDefault();
    var inp = $("fo-in"), v = inp.value.trim();
    if (!v) { inp.focus(); return; }
    if (S.tasks.length >= 200) { say("fo-count", "The list is full at 200 tasks. Remove some finished ones first."); return; }
    S.tasks.push({ id: uid(), text: v.slice(0, 200), done: false });
    inp.value = ""; save(); renderTasks(); inp.focus();
  });
  foList.addEventListener("click", function (e) {
    var b = e.target.closest ? e.target.closest("button[data-act]") : null;
    if (!b) return;
    var id = b.getAttribute("data-id"), act = b.getAttribute("data-act");
    if (act === "now") { S.now = S.now === id ? "" : id; save(); renderTasks(); var again = foList.querySelector('button[data-act="now"][data-id="' + id + '"]'); if (again) again.focus(); }
    if (act === "del") {
      var i = S.tasks.map(function (t) { return t.id; }).indexOf(id);
      if (i < 0) return;
      S.tasks.splice(i, 1); if (S.now === id) S.now = "";
      save(); renderTasks();
      var rest = foList.querySelectorAll("button.wd-x"); (rest[Math.min(i, rest.length - 1)] || $("fo-in")).focus();
    }
  });
  foList.addEventListener("change", function (e) {
    var cb = e.target; if (!cb || cb.getAttribute("data-act") !== "done") return;
    var id = cb.getAttribute("data-id");
    S.tasks.forEach(function (t) { if (t.id === id) t.done = cb.checked; });
    if (cb.checked && S.now === id) S.now = "";
    save(); renderTasks();
    var back = $("t-" + id); if (back) back.focus();
  });
  $("fo-clear").addEventListener("click", function () {
    S.tasks = S.tasks.filter(function (t) { return !t.done; });
    save(); renderTasks(); $("fo-in").focus();
  });

  /* ---- focus timer: counts down to a clock time, so it stays right when the tab sleeps ---- */
  var T = S.timer, NAMES = { focus: "Focus", short: "Short break", long: "Long break" }, tick = 0, baseTitle = document.title, audio = null;
  function fmt(sec) { return pad(Math.floor(sec / 60)) + ":" + pad(sec % 60); }
  function renderTimer() {
    $("ti-clock").textContent = fmt(T.left);
    $("ti-clock").setAttribute("aria-label", NAMES[T.mode] + ", " + Math.floor(T.left / 60) + " minutes " + (T.left % 60) + " seconds left");
    $("ti-go").textContent = T.running ? "Pause" : (T.left < T[T.mode] * 60 ? "Resume" : "Start");
    Array.prototype.forEach.call(document.querySelectorAll("[data-mode]"), function (b) { b.setAttribute("aria-pressed", String(b.getAttribute("data-mode") === T.mode)); });
    document.title = T.running ? fmt(T.left) + " " + NAMES[T.mode] + " | Workdash" : baseTitle;
  }
  function sessionsText() { return S.sessions ? " Focus sessions finished today: " + S.sessions + "." : ""; }
  function setMode(m) { T.mode = m; T.running = false; T.endAt = 0; T.left = T[m] * 60; clearInterval(tick); }
  function beep() {
    if (!T.sound) return;
    try {
      var AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
      audio = audio || new AC();
      [0, 0.35].forEach(function (at) {
        var o = audio.createOscillator(), g = audio.createGain(), t0 = audio.currentTime + at;
        o.type = "sine"; o.frequency.value = 660; g.gain.setValueAtTime(0.0001, t0); g.gain.exponentialRampToValueAtTime(0.2, t0 + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.28);
        o.connect(g); g.connect(audio.destination); o.start(t0); o.stop(t0 + 0.3);
      });
    } catch (e) {}
  }
  function finish(away) {
    var was = T.mode, next = "focus";
    rollDay();
    if (was === "focus") { S.sessions++; next = S.sessions % 4 === 0 ? "long" : "short"; }
    setMode(next); save(true); renderTimer();
    say("ti-status", (was === "focus" ? "Focus time is up" : "Break is over") + (away ? " (it finished while this page was closed)" : "") + ". Next: " + NAMES[next].toLowerCase() + ", when you press Start." + sessionsText());
    if (!away) beep();
  }
  function step() {
    T.left = Math.max(0, Math.ceil((T.endAt - Date.now()) / 1000));
    if (T.left <= 0) { finish(false); return; }
    renderTimer();
  }
  function run() { clearInterval(tick); tick = setInterval(step, 250); }
  $("ti-go").addEventListener("click", function () {
    if (T.running) { step(); if (!T.running) return; T.running = false; T.endAt = 0; clearInterval(tick); say("ti-status", "Paused."); }
    else {
      T.running = true; T.endAt = Date.now() + T.left * 1000; run(); say("ti-status", NAMES[T.mode] + " started." + (T.mode === "focus" ? "" : " Step away from the screen if you can."));
      try { if (T.sound) { var AC = window.AudioContext || window.webkitAudioContext; if (AC) { audio = audio || new AC(); if (audio.resume) audio.resume(); } } } catch (e) {}
    }
    save(true); renderTimer();
  });
  $("ti-reset").addEventListener("click", function () { setMode(T.mode); save(true); renderTimer(); say("ti-status", "Reset." + sessionsText()); });
  Array.prototype.forEach.call(document.querySelectorAll("[data-mode]"), function (b) {
    b.addEventListener("click", function () { setMode(b.getAttribute("data-mode")); save(true); renderTimer(); say("ti-status", NAMES[T.mode] + " is ready."); });
  });
  [["ti-focus", "focus", 1, 180], ["ti-short", "short", 1, 60], ["ti-long", "long", 1, 90]].forEach(function (f) {
    var inp = $(f[0]); inp.value = T[f[1]];
    inp.addEventListener("change", function () {
      var v = clamp(inp.value, f[2], f[3], 0);
      if (!v) { inp.value = T[f[1]]; say("ti-status", "Pick a whole number from " + f[2] + " to " + f[3] + "."); return; }
      T[f[1]] = v; inp.value = v;
      if (T.mode === f[1] && !T.running) T.left = v * 60;
      save(); renderTimer(); say("ti-status", NAMES[f[1]] + " is now " + v + (v === 1 ? " minute." : " minutes.") + (T.mode === f[1] && T.running ? " It applies from the next one." : ""));
    });
  });
  $("ti-sound").checked = T.sound;
  $("ti-sound").addEventListener("change", function () { T.sound = $("ti-sound").checked; save(); });

  /* ---- quick notes ---- */
  var notes = $("no-text"), noteTimer = 0;
  notes.value = S.notes;
  notes.addEventListener("input", function () { S.notes = notes.value.slice(0, 20000); clearTimeout(noteTimer); noteTimer = setTimeout(function () { save(); }, 400); });
  notes.addEventListener("blur", function () { clearTimeout(noteTimer); S.notes = notes.value.slice(0, 20000); save(true); });

  /* ---- work links ---- */
  function renderLinks() {
    var list = $("li-list"), edit = $("li-edit");
    list.textContent = ""; edit.textContent = "";
    S.links.forEach(function (l) {
      list.appendChild(el("li", {}, [el("a", { "class": "btn", href: l.url, target: "_blank", rel: "noopener noreferrer", text: l.name, title: l.url })]));
      edit.appendChild(el("li", { "class": "wd-task" }, [
        el("span", { "class": "wd-text", text: l.name + " (" + l.url.replace(/^https?:\/\//, "").replace(/\/$/, "") + ")" }),
        el("button", { type: "button", "class": "wd-mini wd-x", "data-id": l.id, "aria-label": "Remove link: " + l.name, text: "Remove" })
      ]));
    });
    show($("li-empty"), !S.links.length);
  }
  $("li-form").addEventListener("submit", function (e) {
    e.preventDefault();
    var n = $("li-name"), u = $("li-url"), raw = u.value.trim();
    if (!raw) { say("li-status", "Type the web address first."); u.focus(); return; }
    if (/^[a-z][a-z0-9+.-]*:/i.test(raw) && !/^https?:\/\//i.test(raw)) { say("li-status", "Only web addresses that start with https:// or http:// can be saved."); u.focus(); return; }
    var href = okUrl(/^https?:\/\//i.test(raw) ? raw : "https://" + raw);
    if (!href || !/\./.test(new URL(href).hostname)) { say("li-status", "That does not look like a web address. Try something like mail.example.com."); u.focus(); return; }
    if (S.links.length >= 40) { say("li-status", "That is the limit of 40 links. Remove one first."); return; }
    var name = n.value.trim().slice(0, 40) || new URL(href).hostname.replace(/^www\./, "");
    S.links.push({ id: uid(), name: name, url: href });
    n.value = ""; u.value = ""; save(); renderLinks(); say("li-status", "Added " + name + "."); n.focus();
  });
  $("li-edit").addEventListener("click", function (e) {
    var b = e.target.closest ? e.target.closest("button[data-id]") : null; if (!b) return;
    var id = b.getAttribute("data-id"), gone = "";
    S.links = S.links.filter(function (l) { if (l.id === id) gone = l.name; return l.id !== id; });
    save(); renderLinks(); say("li-status", "Removed " + gone + "."); $("li-name").focus();
  });

  /* ---- wrap up: plain text you copy yourself ---- */
  function summary() {
    var d = new Date(), done = S.tasks.filter(function (t) { return t.done; }), open = S.tasks.filter(function (t) { return !t.done; }), out = [];
    var date; try { date = d.toLocaleDateString(undefined, { weekday: "long", year: "numeric", month: "long", day: "numeric" }); } catch (e) { date = today(); }
    out.push("Work summary, " + date, "");
    out.push("Done (" + done.length + "):"); (done.length ? done : [{ text: "nothing marked done yet" }]).forEach(function (t) { out.push("- " + t.text); });
    out.push("", "Still open (" + open.length + "):"); (open.length ? open : [{ text: "nothing" }]).forEach(function (t) { out.push("- " + t.text + (t.id && t.id === S.now ? " (in progress)" : "")); });
    if (S.sessions) out.push("", "Focus sessions finished: " + S.sessions);
    if (S.notes.trim()) out.push("", "Notes:", S.notes.trim());
    return out.join("\n");
  }
  $("wr-make").addEventListener("click", function () {
    rollDay();
    var o = $("wr-out"); o.value = summary(); show(o, true); show($("wr-copy"), true);
    say("wr-status", "Written below. Check it, then copy it."); o.focus();
  });
  $("wr-copy").addEventListener("click", function () {
    var o = $("wr-out");
    function manual() { o.focus(); o.select(); var ok = false; try { ok = document.execCommand("copy"); } catch (e) {} say("wr-status", ok ? "Copied." : "Could not copy for you. The text is selected, so copy it with your keyboard or the menu."); }
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(o.value).then(function () { say("wr-status", "Copied."); }, manual); else manual();
  });

  /* ---- your data: backup, restore, erase ---- */
  function renderAll() { T = S.timer; renderTasks(); renderLinks(); notes.value = S.notes; $("ti-focus").value = T.focus; $("ti-short").value = T.short; $("ti-long").value = T.long; $("ti-sound").checked = T.sound; renderTimer(); }
  $("da-export").addEventListener("click", function () {
    try {
      var blob = new Blob([JSON.stringify(S, null, 2)], { type: "application/json" }), url = URL.createObjectURL(blob);
      var a = el("a", { href: url, download: "workdash-backup-" + today() + ".json" }); document.body.appendChild(a); a.click(); a.remove();
      setTimeout(function () { URL.revokeObjectURL(url); }, 2000);
      say("da-status", "Backup downloaded. It is a plain file on this device.");
    } catch (e) { say("da-status", "This browser would not make the file. Use Write today's summary to copy your work instead."); }
  });
  $("da-import").addEventListener("click", function () { $("da-file").click(); });
  $("da-file").addEventListener("change", function () {
    var f = $("da-file").files && $("da-file").files[0]; if (!f) return;
    if (f.size > 2000000) { say("da-status", "That file is too big to be a Workdash backup."); return; }
    var r = new FileReader();
    r.onload = function () {
      var data; try { data = JSON.parse(String(r.result)); } catch (e) { data = null; }
      if (!data || typeof data !== "object" || data.v !== 1) { say("da-status", "That file is not a Workdash backup, so nothing was changed."); return; }
      clearInterval(tick); S = clean(data); S.timer.running = false; S.timer.endAt = 0; save(); renderAll();
      say("da-status", "Backup restored: " + S.tasks.length + " tasks and " + S.links.length + " links.");
    };
    r.onerror = function () { say("da-status", "That file could not be read, so nothing was changed."); };
    r.readAsText(f); $("da-file").value = "";
  });
  function confirmErase(on) { show($("da-clear"), !on); show($("da-yes"), on); show($("da-no"), on); }
  $("da-clear").addEventListener("click", function () { confirmErase(true); say("da-status", "This removes every task, note, link and timer setting from this browser. It cannot be undone."); $("da-no").focus(); });
  $("da-no").addEventListener("click", function () { confirmErase(false); say("da-status", "Nothing was erased."); $("da-clear").focus(); });
  $("da-yes").addEventListener("click", function () {
    clearInterval(tick);
    try { localStorage.removeItem(KEY); } catch (e) {}
    S = clean({}); rollDay(); renderAll(); confirmErase(false); show($("wr-out"), false); show($("wr-copy"), false);
    say("da-status", "Everything was erased from this browser."); $("da-clear").focus();
  });

  /* ---- start ---- */
  (function () {
    var d = new Date(), txt;
    try { txt = d.toLocaleDateString(undefined, { weekday: "long", month: "long", day: "numeric" }); } catch (e) { txt = today(); }
    say("wd-date", txt);
  })();
  var rolled = rollDay();
  renderTasks(); renderLinks();
  if (T.running) {
    if (T.endAt > Date.now()) { step(); run(); say("ti-status", NAMES[T.mode] + " is still running."); }
    else finish(true);
  } else { renderTimer(); if (S.sessions) say("ti-status", sessionsText().trim()); }
  if (rolled) save(true);
  say("wd-saved", canSave ? "Kept in this browser only." : "This browser is not letting the page save (private browsing can do that). Your work lasts until you close this tab.");
  document.addEventListener("visibilitychange", function () { if (!document.hidden && T.running) step(); });
  /* two tabs open: take the other tab's changes instead of overwriting them */
  window.addEventListener("storage", function (e) {
    if (e.key !== KEY || !e.newValue) return;
    if (document.activeElement === notes) return;
    try { clearInterval(tick); S = clean(JSON.parse(e.newValue)); renderAll(); if (T.running && T.endAt > Date.now()) run(); } catch (x) {}
  });

  /* install: only offered when the browser says the page can be installed */
  var inst = $("install"), deferred = null;
  window.addEventListener("beforeinstallprompt", function (e) { e.preventDefault(); deferred = e; show(inst, true); });
  if (inst) inst.addEventListener("click", function () { if (!deferred) return; deferred.prompt(); deferred = null; show(inst, false); });
  if ("serviceWorker" in navigator && /^https:/.test(location.protocol)) { try { navigator.serviceWorker.register("sw.js").catch(function () {}); } catch (e) {} }
  window.Workdash = { summary: summary };
})();
