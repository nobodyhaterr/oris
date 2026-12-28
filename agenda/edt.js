// Emploi du temps saisi depuis la capture École Directe (semaines A et B).
// Chargé une seule fois, au premier passage. Les codes peu lisibles sont marqués "?" : à corriger dans l'agenda.
(() => {
  const FLAG = "agenda.edt.v1";
  if (localStorage.getItem(FLAG)) return;

  // [semaine, jour (0=lun), début, fin, titre, couleur]
  // Semaine A : lundi 4 janvier 2027 ; semaine B : lundi 11 janvier 2027.
  const SLOTS = [
    ["A", 0, "09:00", "10:00", "Histoire-géo", "grey"],
    ["A", 0, "10:00", "11:00", "Accompagnement ?", "grey"],
    ["A", 0, "11:00", "12:00", "Co-intervention", "grey"],
    ["A", 0, "13:00", "14:00", "Mathématiques", "ember"],
    ["A", 0, "14:00", "15:00", "Économie", "grey"],
    ["A", 0, "15:00", "17:00", "EPS", "sand"],
    ["A", 1, "08:00", "11:00", "Enseignement professionnel", "grey"],
    ["A", 1, "12:00", "12:30", "A ? (jaune)", "sand"],
    ["A", 1, "13:00", "14:00", "Co-intervention ?", "grey"],
    ["A", 1, "14:00", "15:00", "Mathématiques", "ember"],
    ["A", 1, "15:00", "16:00", "Arts appliqués et culture", "grey"],
    ["A", 1, "17:00", "18:00", "A ? (jaune)", "sand"],
    ["A", 2, "08:00", "09:00", "Français", "ink"],
    ["A", 2, "09:00", "10:00", "Enseignement professionnel", "grey"],
    ["A", 2, "11:00", "12:00", "Français", "ink"],
    ["A", 3, "08:00", "11:00", "Enseignement professionnel", "grey"],
    ["A", 3, "13:00", "15:00", "Enseignement professionnel", "grey"],
    ["A", 3, "15:00", "17:00", "Réalisation", "grey"],
    ["A", 4, "08:00", "09:00", "Physique-chimie", "ember"],
    ["A", 4, "09:00", "10:00", "Histoire-géo", "grey"],
    ["A", 4, "10:00", "11:30", "Devoir surveillé", "ember"],

    ["B", 0, "09:00", "10:00", "Histoire-géo", "grey"],
    ["B", 0, "10:00", "11:00", "Consommation ?", "grey"],
    ["B", 0, "11:00", "12:00", "Co-intervention", "grey"],
    ["B", 0, "13:00", "14:00", "Mathématiques", "ember"],
    ["B", 0, "14:00", "15:00", "Économie", "grey"],
    ["B", 0, "15:00", "17:00", "EPS", "sand"],
    ["B", 1, "09:00", "12:00", "Enseignement professionnel", "grey"],
    ["B", 1, "14:00", "15:00", "Mathématiques", "ember"],
    ["B", 1, "15:00", "16:00", "A ? (jaune)", "sand"],
    ["B", 1, "16:00", "17:00", "Histoire-géo", "grey"],
    ["B", 2, "08:00", "09:00", "Français", "ink"],
    ["B", 2, "09:00", "10:00", "Français", "ink"],
    ["B", 2, "10:00", "12:00", "Prévention-santé", "grey"],
    ["B", 3, "08:00", "11:00", "Enseignement professionnel", "grey"],
    ["B", 3, "13:00", "15:00", "Enseignement professionnel", "grey"],
    ["B", 3, "15:00", "17:00", "Réalisation", "grey"],
    ["B", 4, "08:00", "09:00", "Physique-chimie", "ember"],
    ["B", 4, "09:00", "10:00", "Physique-chimie", "ember"],
    ["B", 4, "10:00", "11:00", "A ? (jaune)", "sand"],
  ];

  const MONDAY = { A: "2027-01-04", B: "2027-01-11" };
  const addDays = (iso, n) => {
    const d = new Date(iso + "T12:00:00");
    d.setDate(d.getDate() + n);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  };
  const colors = { ember: "#ff6a3d", ink: "#f5f5f7", grey: "#6e6e73", sand: "#d8c3a5" };

  const events = JSON.parse(localStorage.getItem("agenda.events.v1") || "[]");
  for (const [week, dow, start, end, title, color] of SLOTS) {
    // Semaine A : cours toutes les 2 semaines à partir de son lundi.
    events.push({
      id: `edt:${week}:${dow}:${start}:${title}`,
      title,
      date: addDays(MONDAY[week], dow),
      time: start,
      end,
      repeat: "biweekly",
      remind: "-1",
      color: colors[color] ? color : "grey",
    });
  }
  localStorage.setItem("agenda.events.v1", JSON.stringify(events));
  localStorage.setItem(FLAG, "1");
  location.reload();
})();
