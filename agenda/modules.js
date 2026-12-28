(() => {
  "use strict";

  const $ = (s) => document.querySelector(s);
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const todayIso = () => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  };
  const store = {
    get(k, f) { try { return JSON.parse(localStorage.getItem("agenda.m." + k)) ?? f; } catch { return f; } },
    set(k, v) { localStorage.setItem("agenda.m." + k, JSON.stringify(v)); },
  };
  const uid = () => (crypto.randomUUID?.() ?? String(Date.now() + Math.random()));

  /* ---------- tabs ---------- */
  const tabs = document.querySelectorAll(".tab");
  function show(view) {
    document.querySelectorAll(".view").forEach((v) => v.classList.toggle("is-on", v.id === "view-" + view));
    tabs.forEach((t) => t.setAttribute("aria-selected", String(t.dataset.view === view)));
    location.hash = view;
    window.scrollTo({ top: 0 });
  }
  tabs.forEach((t) => t.addEventListener("click", () => show(t.dataset.view)));
  const initial = location.hash.slice(1);
  if (["tasks", "habits", "expenses", "notes", "focus"].includes(initial)) show(initial);

  /* ---------- tâches ---------- */
  let tasks = store.get("tasks", []);
  function renderTasks() {
    const list = $("#task-list");
    const sorted = [...tasks].sort((a, b) => a.done - b.done || b.prio - a.prio || a.created - b.created);
    list.innerHTML = sorted.length ? sorted.map((t) => `
      <li class="${t.done ? "is-done" : ""}" data-id="${t.id}" style="--c:${t.prio ? "#ff6a3d" : "#6e6e73"}">
        <input type="checkbox" class="check" ${t.done ? "checked" : ""} aria-label="Terminée">
        <span class="list__title">${esc(t.text)}</span>
        <button class="x" type="button" aria-label="Supprimer">×</button>
      </li>`).join("") : `<li class="list__empty">Aucune tâche. Calme plat.</li>`;
    const open = tasks.filter((t) => !t.done).length;
    $("#task-meta").textContent = `${open} en cours · ${tasks.length - open} terminée(s)`;
  }
  $("#task-form").addEventListener("submit", (e) => {
    e.preventDefault();
    const f = e.target;
    tasks.push({ id: uid(), text: f.text.value.trim(), prio: Number(f.prio.value), done: false, created: Date.now() });
    store.set("tasks", tasks); f.reset(); renderTasks();
  });
  $("#task-list").addEventListener("click", (e) => {
    const li = e.target.closest("li[data-id]"); if (!li) return;
    const id = li.dataset.id;
    if (e.target.classList.contains("x")) tasks = tasks.filter((t) => t.id !== id);
    else if (e.target.classList.contains("check")) tasks = tasks.map((t) => t.id === id ? { ...t, done: e.target.checked } : t);
    else return;
    store.set("tasks", tasks); renderTasks();
  });

  /* ---------- habitudes (30 derniers jours) ---------- */
  let habits = store.get("habits", []); // {id, name, days: {iso: true}}
  function dayKeys(n) {
    const out = [];
    for (let i = n - 1; i >= 0; i--) {
      const d = new Date(); d.setHours(12, 0, 0, 0); d.setDate(d.getDate() - i);
      out.push(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`);
    }
    return out;
  }
  function renderHabits() {
    const keys = dayKeys(30);
    const grid = $("#habit-grid");
    grid.innerHTML = habits.length ? habits.map((h) => {
      let streak = 0;
      for (let i = keys.length - 1; i >= 0 && h.days[keys[i]]; i--) streak++;
      const done = keys.filter((k) => h.days[k]).length;
      return `
        <div class="habit" data-id="${h.id}">
          <div class="habit__head">
            <span class="list__title">${esc(h.name)}</span>
            <span class="meta">${streak} j de suite · ${Math.round(done / 30 * 100)}%</span>
            <button class="x" type="button" aria-label="Supprimer">×</button>
          </div>
          <div class="dots">${keys.map((k) => `<button class="dot${h.days[k] ? " is-on" : ""}${k === todayIso() ? " is-today" : ""}" data-day="${k}" aria-label="${k}"></button>`).join("")}</div>
        </div>`;
    }).join("") : `<p class="list__empty">Ajoute une habitude. Une seule suffit pour commencer.</p>`;
  }
  $("#habit-form").addEventListener("submit", (e) => {
    e.preventDefault();
    habits.push({ id: uid(), name: e.target.name.value.trim(), days: {} });
    store.set("habits", habits); e.target.reset(); renderHabits();
  });
  $("#habit-grid").addEventListener("click", (e) => {
    const card = e.target.closest(".habit"); if (!card) return;
    const h = habits.find((x) => x.id === card.dataset.id);
    if (e.target.classList.contains("x")) habits = habits.filter((x) => x.id !== h.id);
    else if (e.target.classList.contains("dot")) {
      const k = e.target.dataset.day;
      h.days[k] = !h.days[k];
    } else return;
    store.set("habits", habits); renderHabits();
  });

  /* ---------- dépenses ---------- */
  let expenses = store.get("expenses", []); // {id, label, amount, cat, date}
  const eur = (n) => n.toLocaleString("fr-FR", { style: "currency", currency: "EUR" });
  function renderExpenses() {
    const month = todayIso().slice(0, 7);
    const monthly = expenses.filter((x) => x.date.startsWith(month));
    const total = monthly.reduce((s, x) => s + x.amount, 0);
    $("#exp-total").textContent = `${eur(total)} ce mois-ci`;

    const cats = {};
    monthly.forEach((x) => (cats[x.cat] = (cats[x.cat] || 0) + x.amount));
    $("#exp-cats").innerHTML = Object.entries(cats).sort((a, b) => b[1] - a[1]).map(([c, v]) => `
      <div class="cat"><span>${esc(c)}</span><span class="bar"><i style="width:${total ? (v / total * 100).toFixed(1) : 0}%"></i></span><span class="meta">${eur(v)}</span></div>`).join("")
      || `<p class="list__empty">Rien ce mois-ci.</p>`;

    $("#exp-list").innerHTML = [...expenses].sort((a, b) => b.date.localeCompare(a.date)).slice(0, 30).map((x) => `
      <li data-id="${x.id}" style="--c:#6e6e73">
        <span class="list__when">${x.date.slice(5).split("-").reverse().join("/")}</span>
        <span class="list__title">${esc(x.label)} <span class="meta">· ${esc(x.cat)}</span></span>
        <span class="amt">${eur(x.amount)} <button class="x" type="button" aria-label="Supprimer">×</button></span>
      </li>`).join("") || `<li class="list__empty">Aucune dépense.</li>`;
  }
  $("#expense-form").addEventListener("submit", (e) => {
    e.preventDefault();
    const f = e.target;
    expenses.push({ id: uid(), label: f.label.value.trim(), amount: Number(f.amount.value), cat: f.cat.value, date: todayIso() });
    store.set("expenses", expenses); f.reset(); renderExpenses();
  });
  $("#exp-list").addEventListener("click", (e) => {
    if (!e.target.classList.contains("x")) return;
    const id = e.target.closest("li").dataset.id;
    expenses = expenses.filter((x) => x.id !== id);
    store.set("expenses", expenses); renderExpenses();
  });

  /* ---------- notes + liste de courses ---------- */
  const noteArea = $("#note-text");
  noteArea.value = store.get("note", "");
  const noteMeta = () => { $("#note-meta").textContent = `${noteArea.value.length} caractères · sauvegardé`; };
  noteArea.addEventListener("input", () => { store.set("note", noteArea.value); noteMeta(); });
  noteMeta();

  let shop = store.get("shop", []); // {id, item, done}
  function renderShop() {
    $("#shop-list").innerHTML = shop.length ? shop.map((s) => `
      <li class="${s.done ? "is-done" : ""}" data-id="${s.id}" style="--c:#d8c3a5">
        <input type="checkbox" class="check" ${s.done ? "checked" : ""} aria-label="Pris">
        <span class="list__title">${esc(s.item)}</span>
        <button class="x" type="button" aria-label="Supprimer">×</button>
      </li>`).join("") : `<li class="list__empty">Liste vide.</li>`;
  }
  $("#shop-form").addEventListener("submit", (e) => {
    e.preventDefault();
    shop.push({ id: uid(), item: e.target.item.value.trim(), done: false });
    store.set("shop", shop); e.target.reset(); renderShop();
  });
  $("#shop-list").addEventListener("click", (e) => {
    const li = e.target.closest("li[data-id]"); if (!li) return;
    const id = li.dataset.id;
    if (e.target.classList.contains("x")) shop = shop.filter((s) => s.id !== id);
    else if (e.target.classList.contains("check")) shop = shop.map((s) => s.id === id ? { ...s, done: e.target.checked } : s);
    else return;
    store.set("shop", shop); renderShop();
  });

  /* ---------- focus (pomodoro) ---------- */
  const DUR = 25 * 60;
  let left = DUR, timer = null, endAt = 0;
  const display = $("#timer-display");
  const toggle = $("#timer-toggle");
  const todayCount = () => store.get("focus", {})[todayIso()] || 0;
  function paint() {
    const m = String(Math.floor(left / 60)).padStart(2, "0");
    const s = String(left % 60).padStart(2, "0");
    display.textContent = `${m}:${s}`;
    document.title = timer ? `${m}:${s} · Agenda` : "Agenda";
    $("#timer-count").textContent = `Sessions terminées aujourd'hui : ${todayCount()}`;
  }
  function tick() {
    left = Math.max(0, Math.round((endAt - Date.now()) / 1000));
    paint();
    if (left === 0) {
      stop();
      const f = store.get("focus", {});
      f[todayIso()] = (f[todayIso()] || 0) + 1;
      store.set("focus", f);
      left = DUR; paint();
      if ("Notification" in window && Notification.permission === "granted") new Notification("Focus terminé", { body: "Pause de 5 minutes." });
    }
  }
  function stop() { clearInterval(timer); timer = null; toggle.textContent = "Démarrer"; }
  toggle.addEventListener("click", () => {
    if (timer) { stop(); return; }
    endAt = Date.now() + left * 1000;
    timer = setInterval(tick, 500);
    toggle.textContent = "Pause";
  });
  $("#timer-reset").addEventListener("click", () => { stop(); left = DUR; paint(); });

  renderTasks(); renderHabits(); renderExpenses(); renderShop(); paint();
})();
