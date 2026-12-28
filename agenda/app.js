(() => {
  "use strict";

  const KEY = "agenda.events.v1";
  const FIRED_KEY = "agenda.fired.v1";
  const DAYS = ["Lun", "Mar", "Mer", "Jeu", "Ven", "Sam", "Dim"];
  const MONTHS = ["janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre", "octobre", "novembre", "décembre"];

  const $ = (s) => document.querySelector(s);
  const weekEl = $("#week");
  const upEl = $("#upcoming-list");
  const labelEl = $("#week-label");
  const dialog = $("#dialog");
  const form = $("#event-form");
  const deleteBtn = $("#delete-btn");

  let events = load(KEY, []);
  let fired = new Set(load(FIRED_KEY, []));
  let anchor = startOfDay(new Date());
  let editingId = null;

  function load(key, fallback) {
    try { return JSON.parse(localStorage.getItem(key)) ?? fallback; } catch { return fallback; }
  }
  function save() {
    localStorage.setItem(KEY, JSON.stringify(events));
  }
  function startOfDay(d) { const x = new Date(d); x.setHours(0, 0, 0, 0); return x; }
  function addDays(d, n) { const x = new Date(d); x.setDate(x.getDate() + n); return x; }
  function mondayOf(d) { const x = startOfDay(d); const k = (x.getDay() + 6) % 7; return addDays(x, -k); }
  function iso(d) {
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  }
  function occurrenceStart(ev, key) {
    const [y, m, d] = key.split("-").map(Number);
    const [hh, mm] = ev.time.split(":").map(Number);
    return new Date(y, m - 1, d, hh, mm);
  }
  // Un événement répété apparaît automatiquement sur chaque jour concerné.
  function occursOn(ev, key) {
    if (key < ev.date) return false;
    const rule = ev.repeat || "none";
    if (rule === "none") return ev.date === key;
    if (rule === "daily") return true;
    const dow = new Date(key + "T12:00:00").getDay();
    if (rule === "weekdays") return dow >= 1 && dow <= 5;
    if (rule === "weekly") return new Date(ev.date + "T12:00:00").getDay() === dow;
    return false;
  }
  function esc(s) {
    return String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  }
  function colorOf(ev) {
    return { ember: "#ff6a3d", ink: "#f5f5f7", grey: "#6e6e73", sand: "#d8c3a5" }[ev.color] || "#ff6a3d";
  }

  /* ---------- week view ---------- */
  function renderWeek() {
    const monday = mondayOf(anchor);
    const sunday = addDays(monday, 6);
    labelEl.textContent = `${monday.getDate()} ${MONTHS[monday.getMonth()]} – ${sunday.getDate()} ${MONTHS[sunday.getMonth()]} ${sunday.getFullYear()}`;
    const todayIso = iso(new Date());
    const now = new Date();

    weekEl.innerHTML = "";
    for (let i = 0; i < 7; i++) {
      const day = addDays(monday, i);
      const key = iso(day);
      const list = events
        .filter((e) => occursOn(e, key))
        .sort((a, b) => a.time.localeCompare(b.time));

      const col = document.createElement("div");
      col.className = "day" + (key === todayIso ? " day--today" : "");
      col.innerHTML = `
        <div class="day__head">
          <span class="day__name">${DAYS[i]}</span>
          <span class="day__num">${day.getDate()}</span>
        </div>
        <div class="day__events">
          ${list.length ? list.map((e) => `
            <button class="ev${occurrenceStart(e, key) < now ? " ev--past" : ""}" style="--c:${colorOf(e)}" data-id="${e.id}" type="button">
              <span class="ev__time">${e.time}</span>
              <span class="ev__title">${esc(e.title)}</span>
            </button>`).join("") : ""}
        </div>
        <button class="day__add" type="button" data-date="${key}">+ Ajouter</button>`;
      weekEl.appendChild(col);
    }
  }

  /* ---------- upcoming reminders ---------- */
  function renderUpcoming() {
    const now = new Date();
    const items = [];
    for (let i = 0; i < 14; i++) {
      const k = iso(addDays(startOfDay(now), i));
      for (const e of events) {
        if (!occursOn(e, k)) continue;
        const when = occurrenceStart(e, k);
        if (when >= now) items.push({ e, when });
      }
    }
    const next = items.sort((a, b) => a.when - b.when).slice(0, 6);

    if (!next.length) {
      upEl.innerHTML = `<li class="list__empty">Rien à venir. Une page blanche.</li>`;
      return;
    }
    upEl.innerHTML = next.map(({ e, when }) => `
      <li style="--c:${colorOf(e)}" data-id="${e.id}">
        <span class="list__when">${when.toLocaleDateString("fr-FR", { weekday: "short", day: "numeric", month: "short" })}<br>${e.time}</span>
        <span class="list__title">${esc(e.title)}</span>
        <span>${e.remind && Number(e.remind) >= 0 ? "🔔" : ""}</span>
      </li>`).join("");
  }

  function render() { renderWeek(); renderUpcoming(); }

  /* ---------- dialog ---------- */
  function openDialog(ev, dateKey) {
    editingId = ev ? ev.id : null;
    $("#dialog-title").textContent = ev ? "Modifier" : "Nouvel événement";
    deleteBtn.hidden = !ev;
    form.reset();
    const now = new Date();
    form.title.value = ev?.title ?? "";
    form.date.value = ev?.date ?? dateKey ?? iso(now);
    form.time.value = ev?.time ?? `${String(now.getHours()).padStart(2, "0")}:00`;
    form.repeat.value = ev?.repeat ?? "none";
    form.remind.value = ev?.remind ?? "15";
    form.color.value = ev?.color ?? "ember";
    dialog.showModal();
    form.title.focus();
  }

  form.addEventListener("submit", (ev) => {
    ev.preventDefault();
    const data = {
      id: editingId ?? (crypto.randomUUID?.() ?? String(Date.now() + Math.random())),
      title: form.title.value.trim(),
      date: form.date.value,
      time: form.time.value,
      repeat: form.repeat.value,
      remind: form.remind.value,
      color: form.color.value,
    };
    if (!data.title) return;
    events = editingId ? events.map((e) => (e.id === editingId ? data : e)) : [...events, data];
    fired = new Set([...fired].filter((x) => !x.startsWith(data.id)));
    persist();
    dialog.close();
    render();
  });

  deleteBtn.addEventListener("click", () => {
    events = events.filter((e) => e.id !== editingId);
    persist();
    dialog.close();
    render();
  });
  $("#cancel-btn").addEventListener("click", () => dialog.close());

  weekEl.addEventListener("click", (e) => {
    const add = e.target.closest(".day__add");
    if (add) return openDialog(null, add.dataset.date);
    const item = e.target.closest(".ev");
    if (item) openDialog(events.find((x) => x.id === item.dataset.id));
  });
  upEl.addEventListener("click", (e) => {
    const li = e.target.closest("li[data-id]");
    if (li) openDialog(events.find((x) => x.id === li.dataset.id));
  });
  $("#add-btn").addEventListener("click", () => openDialog(null));

  /* ---------- navigation ---------- */
  $("#prev-btn").addEventListener("click", () => { anchor = addDays(anchor, -7); render(); });
  $("#next-btn").addEventListener("click", () => { anchor = addDays(anchor, 7); render(); });
  $("#today-btn").addEventListener("click", () => { anchor = startOfDay(new Date()); render(); });

  /* ---------- reminders ---------- */
  function persist() {
    save();
    localStorage.setItem(FIRED_KEY, JSON.stringify([...fired]));
  }

  function notify(ev) {
    const title = "⏰ " + ev.title;
    const body = `${ev.date.split("-").reverse().join("/")} à ${ev.time}`;
    if ("Notification" in window && Notification.permission === "granted") {
      navigator.serviceWorker?.ready
        .then((reg) => reg.showNotification(title, { body, icon: "icons/icon-192.png", badge: "icons/icon-192.png", tag: ev.id }))
        .catch(() => new Notification(title, { body, icon: "icons/icon-192.png" }));
    }
  }

  // Vérifie toutes les 20 s. Tant que l'app (ou un onglet) est ouverte, c'est fiable.
  // Sans serveur push, iOS ne réveille pas l'app quand elle est fermée.
  function checkReminders() {
    const now = Date.now();
    for (let i = 0; i < 2; i++) {
      const k = iso(addDays(startOfDay(new Date()), i));
      for (const ev of events) {
        if (ev.remind === "-1" || !occursOn(ev, k)) continue;
        const id = ev.id + "|" + k;
        if (fired.has(id)) continue;
        const at = occurrenceStart(ev, k).getTime() - Number(ev.remind) * 60000;
        if (now >= at && now < at + 6 * 3600000) {
          fired.add(id);
          notify(ev);
        }
      }
    }
    persist();
    renderUpcoming();
  }
  setInterval(checkReminders, 20000);
  document.addEventListener("visibilitychange", () => { if (!document.hidden) checkReminders(); });

  const notifBtn = $("#notif-btn");
  function refreshNotifBtn() {
    if (!("Notification" in window)) { notifBtn.hidden = true; return; }
    notifBtn.textContent = Notification.permission === "granted" ? "Rappels activés" : "Activer les rappels";
    notifBtn.disabled = Notification.permission === "granted";
  }
  notifBtn.addEventListener("click", async () => {
    if ("Notification" in window) await Notification.requestPermission();
    refreshNotifBtn();
    checkReminders();
  });
  refreshNotifBtn();

  if ("serviceWorker" in navigator) {
    navigator.serviceWorker.register("sw.js").catch(() => {});
  }

  render();
  checkReminders();
})();
