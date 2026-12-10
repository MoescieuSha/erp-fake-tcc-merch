// Tableau de bord du merch : lit donnees.json (produit par l'ETL).
// Hiérarchie : 1) les réponses du jour (tuiles), 2) agir, 3) comprendre, 4) prévoir.
// Aucun calcul métier ici : les chiffres viennent des vues SQL de restitution.
// Les libellés venant des données sont insérés en texte, jamais en HTML.
"use strict";

// ---------- formats ----------
const eur = new Intl.NumberFormat("fr-FR", { style: "currency", currency: "EUR", maximumFractionDigits: 0 });
const eurSigne = new Intl.NumberFormat("fr-FR", { style: "currency", currency: "EUR", maximumFractionDigits: 0, signDisplay: "exceptZero" });
const eur2 = new Intl.NumberFormat("fr-FR", { style: "currency", currency: "EUR", minimumFractionDigits: 2 });
const nb = (n, d = 0) => new Intl.NumberFormat("fr-FR", { minimumFractionDigits: d, maximumFractionDigits: d }).format(n);
const pct = (n) => new Intl.NumberFormat("fr-FR", { style: "percent", maximumFractionDigits: 0 }).format(n);
const jour = (iso) => new Date(iso + "T00:00:00");
const dCourte = (iso) => jour(iso).toLocaleDateString("fr-FR", { day: "numeric", month: "short" });
const dJour = (iso) => jour(iso).toLocaleDateString("fr-FR", { weekday: "short", day: "numeric", month: "short" });
const dLongue = (iso) => jour(iso).toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric" });
const mois = (ym, f = "short") => new Date(+ym.slice(0, 4), +ym.slice(5, 7) - 1, 1).toLocaleDateString("fr-FR", { month: f, year: f === "short" ? undefined : "numeric" });
const ecart = (a, b) => Math.round((jour(b) - jour(a)) / 86400000);

// Nom court : « T-shirt « Chez moi, ça marche » » -> « T-shirt Chez moi » ; le nom complet reste en infobulle.
function court(nom) {
  const m = nom.match(/^(.*?)\s*«\s*(.*?)\s*»\s*$/);
  if (!m) return nom;
  return m[1].split(" ").length > 1 ? m[1] : `${m[1]} ${m[2].split(/[,:]/)[0].trim()}`;
}
const variante = (x) => [court(x.modele), x.couleur?.toLowerCase(), x.taille].filter(Boolean).join(" ");

// ---------- DOM ----------
function h(tag, props, ...enfants) {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (v === undefined || v === null || v === false) continue;
    if (k === "class") n.className = v;
    else if (k.startsWith("on")) n.addEventListener(k.slice(2), v);
    else n.setAttribute(k, v === true ? "" : v);
  }
  for (const e of enfants.flat()) {
    if (e === null || e === undefined || e === false) continue;
    n.append(e instanceof Node ? e : document.createTextNode(String(e)));
  }
  return n;
}
const NS = "http://www.w3.org/2000/svg";
function s(tag, attrs, ...enfants) {
  const n = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs || {})) n.setAttribute(k, v);
  for (const e of enfants) n.append(e instanceof Node ? e : document.createTextNode(String(e)));
  return n;
}
function icone(type) {
  const svg = s("svg", { viewBox: "0 0 16 16", "aria-hidden": "true" });
  if (type === "critique") svg.append(s("circle", { cx: 8, cy: 8, r: 7 }), s("rect", { x: 7, y: 3.5, width: 2, height: 6, rx: 1, fill: "#fff" }), s("circle", { cx: 8, cy: 12, r: 1.1, fill: "#fff" }));
  else if (type === "bon") svg.append(s("circle", { cx: 8, cy: 8, r: 7 }), s("path", { d: "M4.6 8.2l2.3 2.3 4.5-4.6", fill: "none", stroke: "#fff", "stroke-width": 1.8, "stroke-linecap": "round", "stroke-linejoin": "round" }));
  else svg.append(s("path", { d: "M8 1.2 15.2 14H.8z" }), s("rect", { x: 7.1, y: 5.5, width: 1.8, height: 4.6, rx: 0.9, fill: "#0b0b0b" }), s("circle", { cx: 8, cy: 12, r: 1, fill: "#0b0b0b" }));
  return svg;
}
const statut = (type, libelle) => h("span", { class: `statut ${type}` }, icone(type), libelle);
const couleur = (nom) => getComputedStyle(document.querySelector(".viz-root")).getPropertyValue(nom).trim();
const titre = (texte, complement) => h("h2", null, texte, complement ? h("span", { class: "complement" }, ` · ${complement}`) : null);
const remplir = (id, ...enfants) => document.getElementById(id).replaceChildren(...enfants);

// ---------- infobulle ----------
const bulle = document.getElementById("infobulle");
function montrer(evt, t, lignes) {
  bulle.replaceChildren(h("div", { class: "titre" }, t),
    ...lignes.map(([v, l, c]) => h("div", { class: "ligne" }, c ? h("span", { class: "cle", style: `background:${c}` }) : null, h("strong", null, v), h("span", null, l))));
  bulle.hidden = false;
  let x, y;
  if (evt.type?.startsWith("pointer")) { x = evt.clientX; y = evt.clientY; }
  else { const r = evt.currentTarget.getBoundingClientRect(); x = r.left + r.width / 2; y = r.top; }
  bulle.style.left = Math.max(8, Math.min(innerWidth - bulle.offsetWidth - 8, x + 12)) + "px";
  bulle.style.top = Math.max(8, y - bulle.offsetHeight - 12) + "px";
}
const cacher = () => { bulle.hidden = true; };
function survol(noeud, contenu) {
  noeud.setAttribute("tabindex", "0");
  const f = (e) => { const [t, l] = contenu(); montrer(e, t, l); };
  noeud.addEventListener("pointermove", f);
  noeud.addEventListener("focus", f);
  noeud.addEventListener("pointerleave", cacher);
  noeud.addEventListener("blur", cacher);
}

function barre(valeur, max, texte, classe, seuil) {
  const r = max > 0 ? Math.max(0, valeur) / max : 0;
  return h("div", { class: `barre ${classe || ""} ${seuil ? "repere" : ""}`, style: seuil ? `--seuil:${seuil.toFixed(4)}` : null },
    r > 0 ? h("span", { class: "rempli", style: `--r:${r.toFixed(4)}` }) : null,
    h("span", { class: "val" }, texte));
}

// ======================================================================
// En-tête : de quand datent les chiffres, peut-on s'y fier ?
// ======================================================================
function entete(d) {
  const f = d.fraicheur[0];
  const etat = [h("span", null, `Données Odoo au ${dLongue(f.date_extraction)}`)];
  if (d.alertes.length) {
    etat.push(h("details", null,
      h("summary", null, statut("attention", `${d.alertes.length} alerte${d.alertes.length > 1 ? "s" : ""}`)),
      h("ul", null, d.alertes.map((a) => h("li", null, `${a.libelle} : ${nb(a.valeur)}. ${a.explication || ""}`)))));
  } else {
    etat.push(statut("bon", `${f.nb_controles} contrôles OK`));
  }
  remplir("etat", ...etat);
}

// ======================================================================
// 1. Tuiles : deux questions, deux réponses directes
// ======================================================================
function tuiles(d) {
  const ext = d.fraicheur[0].date_extraction;

  // Prochain événement : a-t-on assez de stock ? Et quelle est la prochaine commande ?
  const p = d.prochain_evenement[0];
  const cmd = d.q3_reassort;
  let commande;
  if (cmd.length) {
    const cle = (x) => x.commander_avant || x.date_rupture;
    const u = [...cmd].sort((a, b) => cle(a).localeCompare(cle(b)))[0];
    const lot = cmd.filter((x) => cle(x) === cle(u) && x.fournisseur === u.fournisseur);
    const reste = ecart(ext, cle(u));
    commande = h("div", { class: "sous-bloc" },
      h("div", { class: "etiquette-bloc" }, "Prochaine commande"),
      h("div", { class: "ligne-cmd" },
        h("strong", null, `${u.commander_avant ? "avant le " : "manque le "}${dCourte(cle(u))}`),
        reste < 0 ? statut("critique", "en retard") : reste <= 21 ? statut("attention", `dans ${reste} j`) : h("span", { class: "sec" }, `dans ${reste} jours`)),
      h("div", { class: "precision" },
        lot.length === 1 ? `${nb(u.quantite_suggeree)} × ${variante(u)}` : `${lot.length} articles`, ` · ${u.fournisseur}`));
  } else {
    commande = h("div", { class: "sous-bloc" }, h("div", { class: "etiquette-bloc" }, "Prochaine commande"),
      h("div", { class: "precision" }, `rien avant le ${dCourte(d.q3_contexte[0].date_horizon)}`));
  }
  remplir("t-evenement", titre("Prochain événement : assez de stock ?"),
    h("div", { class: "ligne-valeur" },
      h("div", { class: "valeur" }, p.stock_suffisant ? statut("bon", "Oui") : statut("critique", "Non")),
      h("div", { class: "a-droite" }, h("strong", null, dJour(p.date)), h("div", { class: "sec" }, `dans ${ecart(ext, p.date)} jours`))),
    h("div", { class: "precision" }, p.stock_suffisant
      ? `${p.theme} · aucune variante ne manquera`
      : `${p.theme} · ${p.variantes_en_manque} variante${p.variantes_en_manque > 1 ? "s" : ""} en manque`),
    commande);

  // Le merch rapporte-t-il ? Réponse directe, puis les deux courbes.
  const t = d.q1_synthese[0], m = d.q1_solde_mensuel;
  let depuis = null;
  for (let i = m.length - 1; i >= 0 && m[i].solde_cumule_ht >= 0; i--) depuis = m[i].mois;
  const oui = t.solde_ht >= 0;
  const zone = h("div", { class: "graphique" });
  remplir("t-rapporte", titre("Le merch rapporte-t-il ?"),
    h("div", { class: "ligne-valeur" },
      h("div", { class: "valeur" }, oui ? statut("bon", "Oui") : statut("attention", "Pas encore")),
      h("div", { class: "precision" }, oui
        ? `depuis ${mois(depuis, "long")} : les ventes ont remboursé les achats (${eurSigne.format(t.solde_ht)})`
        : `il manque ${eur.format(-t.solde_ht)} de ventes pour rembourser les achats`)),
    zone,
    h("div", { class: "legende" },
      h("span", null, h("span", { class: "cle-ligne s1" }), "Ventes − achats, cumulés"),
      h("span", null, h("span", { class: "cle-ligne s2" }), "Argent immobilisé en stock")));
  const dessiner = () => deuxCourbes(zone, m, ext);
  dessiner();
  new ResizeObserver(dessiner).observe(zone);
}

// Deux courbes, un seul axe (même unité, euros) : l'écart entre elles se lit directement.
function deuxCourbes(zone, m, ext) {
  const W = Math.max(280, zone.clientWidth), H = 150;
  if (zone.dataset.l === String(W)) return;
  zone.dataset.l = W;
  const g = 44, dr = 70, hh = 8, b = 18;
  const series = [
    { cle: "solde_cumule_ht", nom: "ventes − achats", c: couleur("--serie-1"), f: eurSigne },
    { cle: "stock_ht", nom: "en stock", c: couleur("--serie-2"), f: eur }];
  const tout = m.flatMap((x) => [x.solde_cumule_ht, x.stock_ht]);
  const pas = 1000;
  const lo = Math.floor(Math.min(0, ...tout) / pas) * pas, hi = Math.ceil(Math.max(0, ...tout) / pas) * pas;
  const x = (i) => g + (i * (W - g - dr)) / (m.length - 1);
  const y = (v) => hh + ((hi - v) / (hi - lo)) * (H - hh - b);
  const svg = s("svg", { viewBox: `0 0 ${W} ${H}`, tabindex: "0", role: "img",
    "aria-label": `De ${mois(m[0].mois, "long")} à ${mois(m[m.length - 1].mois, "long")} : ventes moins achats de ${eur.format(m[0].solde_cumule_ht)} à ${eur.format(m[m.length - 1].solde_cumule_ht)}, stock de ${eur.format(m[0].stock_ht)} à ${eur.format(m[m.length - 1].stock_ht)}.` });
  for (let t = lo; t <= hi; t += pas) {
    svg.append(s("line", { x1: g, x2: W - dr, y1: y(t), y2: y(t), stroke: couleur(t === 0 ? "--axe" : "--grille"), "stroke-width": 1, "shape-rendering": "crispEdges" }),
      s("text", { x: g - 6, y: y(t) + 4, "text-anchor": "end", class: "graduation" }, nb(t)));
  }
  m.forEach((mm, i) => {
    if (i % 2 === 0 || i === m.length - 1) svg.append(s("text", { x: x(i), y: H - 3, "text-anchor": "middle", class: "graduation" }, mois(mm.mois).replace(".", "")));
  });
  const n = m.length - 1;
  for (const se of series) {
    svg.append(s("path", { d: m.map((mm, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${y(mm[se.cle]).toFixed(1)}`).join(""), fill: "none", stroke: se.c, "stroke-width": 2, "stroke-linejoin": "round", "stroke-linecap": "round" }),
      s("circle", { cx: x(n), cy: y(m[n][se.cle]), r: 4, fill: se.c, stroke: couleur("--surface"), "stroke-width": 2 }),
      s("text", { x: x(n) + 8, y: y(m[n][se.cle]) + 4, class: "etiquette" }, se.f.format(m[n][se.cle])));
  }
  // Réticule : se cale sur le mois le plus proche, donne les deux valeurs.
  const ret = s("line", { y1: hh, y2: H - b, stroke: couleur("--axe"), "stroke-width": 1, visibility: "hidden" });
  const zoneSurvol = s("rect", { x: g, y: 0, width: W - g - dr, height: H, fill: "transparent" });
  svg.append(ret, zoneSurvol);
  let cur = n;
  const afficher = (i, evt) => {
    cur = i;
    ret.setAttribute("x1", x(i)); ret.setAttribute("x2", x(i)); ret.setAttribute("visibility", "visible");
    const mm = m[i];
    const partiel = i === n && ext.slice(0, 7) === mm.mois ? ` (au ${dCourte(ext)})` : "";
    montrer(evt, mois(mm.mois, "long") + partiel, [
      [eurSigne.format(mm.solde_cumule_ht), "ventes − achats, cumulés", series[0].c],
      [eur.format(mm.stock_ht), "en stock", series[1].c],
      [eur.format(mm.solde_cumule_ht + mm.stock_ht), "marge cumulée (somme des deux)"]]);
  };
  const masquer = () => { ret.setAttribute("visibility", "hidden"); cacher(); };
  zoneSurvol.addEventListener("pointermove", (e) => {
    const r = svg.getBoundingClientRect();
    const px = ((e.clientX - r.left) / r.width) * W;
    afficher(Math.max(0, Math.min(n, Math.round(((px - g) / (W - g - dr)) * n))), e);
  });
  zoneSurvol.addEventListener("pointerleave", masquer);
  svg.addEventListener("focus", (e) => afficher(cur, e));
  svg.addEventListener("blur", masquer);
  svg.addEventListener("keydown", (e) => {
    if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
    e.preventDefault();
    afficher(Math.max(0, Math.min(n, cur + (e.key === "ArrowRight" ? 1 : -1))), { currentTarget: svg, type: "key" });
  });
  zone.replaceChildren(svg);
}

// ======================================================================
// 2. Agir
// ======================================================================
function commandes(d) {
  const ext = d.fraicheur[0].date_extraction;
  const l = [...d.q3_reassort].sort((a, b) => (a.commander_avant || a.date_rupture).localeCompare(b.commander_avant || b.date_rupture));
  const horizon = d.q3_contexte[0].date_horizon;
  if (!l.length) { remplir("c-commandes", titre("À commander", `rien d'ici le ${dCourte(horizon)}`)); return; }
  remplir("c-commandes", titre("À commander", `d'ici le ${dCourte(horizon)}`),
    h("table", null,
      h("thead", null, h("tr", null, h("th", null, "Avant le"), h("th", null, "Article"), h("th", { class: "n" }, "Qté"), h("th", { class: "masquable" }, "Fournisseur"))),
      h("tbody", null, l.map((x) => {
        const date = x.commander_avant || x.date_rupture;
        const reste = ecart(ext, date);
        const tr = h("tr", null,
          h("td", null, reste < 0 ? statut("critique", dCourte(date)) : reste <= 21 ? statut("attention", dCourte(date)) : dCourte(date)),
          h("td", { class: "nom" }, variante(x)),
          h("td", { class: "n" }, nb(x.quantite_suggeree)),
          h("td", { class: "sec masquable" }, x.fournisseur));
        survol(tr, () => [`${x.modele} ${[x.couleur, x.taille].filter(Boolean).join(" ")}`, [
          [nb(x.stock), "en stock"],
          [dLongue(x.date_rupture), "premier manque"],
          [x.delai_jours === null ? "?" : `${x.delai_jours} j`, `délai ${x.fournisseur}`]]]);
        return tr;
      }))));
}

function emporter(d) {
  const p = d.prochain_evenement[0];
  const stock = new Map(d.q2_produits.map((x) => [x.modele, x.stock]));
  const lignes = d.q5_saisons.filter((x) => x.saison === p.saison && x.par_evenement > 0).sort((a, b) => b.par_evenement - a.par_evenement);
  const sansRef = d.q2_produits.filter((x) => !d.q5_saisons.some((y) => y.modele === x.modele && y.saison === p.saison)).map((x) => court(x.modele));
  const max = Math.max(...lignes.map((x) => x.par_evenement));
  remplir("c-emporter", titre(`À emporter le ${dCourte(p.date)}`, `ventes d'un événement en ${p.saison.toLowerCase()}`),
    h("table", null,
      h("thead", null, h("tr", null, h("th", null, "Produit"), h("th", null, "Ventes par événement"), h("th", { class: "n" }, "En stock"))),
      h("tbody", null, lignes.map((x) => {
        const besoin = Math.ceil(x.par_evenement), dispo = stock.get(x.modele) ?? 0;
        const tr = h("tr", null,
          h("td", { class: "nom" }, court(x.modele)),
          h("td", null, barre(x.par_evenement, max, `≈ ${nb(besoin)}`)),
          h("td", { class: "n" }, dispo < besoin ? statut("attention", nb(dispo)) : h("span", { class: "sec" }, nb(dispo))));
        survol(tr, () => [x.modele, [[nb(x.par_evenement, 1), "vendus par événement"], [nb(x.vendus), `vendus en ${x.nb_evenements} événements`]]]);
        return tr;
      }))),
    sansRef.length ? h("div", { class: "legende-repere" }, `Pas encore vendus à cette saison : ${sansRef.join(", ")}`) : null);
}

// ======================================================================
// 3. Comprendre
// ======================================================================
function topMarge(d) {
  const l = d.q2_produits.slice(0, 5);
  const max = l[0].marge_ht;
  remplir("c-top", titre("Qui porte la marge ?", "top 5"),
    h("table", null, h("tbody", null, l.map((x) => {
      const tr = h("tr", null,
        h("td", { class: "nom" }, court(x.modele)),
        h("td", null, barre(x.marge_ht, max, eur.format(x.marge_ht))),
        h("td", { class: "n sec" }, `${nb(x.vendus)} vendus`));
      survol(tr, () => [x.modele, [[eur.format(x.marge_ht), "de marge", couleur("--serie-1")], [eur.format(x.stock_ht), `en stock (${nb(x.stock)})`]]]);
      return tr;
    }))));
}

function flop(d) {
  const l = d.q6_flop;
  const max = Math.max(...l.map((x) => x.ventes_par_euro));
  remplir("c-flop", titre("Flop 5", "ventes pour 1 € d'achat"),
    h("table", null, h("tbody", null, l.map((x) => {
      const tr = h("tr", null,
        h("td", { class: "nom" }, court(x.modele)),
        h("td", null, barre(x.ventes_par_euro, max, eur2.format(x.ventes_par_euro))),
        h("td", { class: "n sec" }, `${nb(x.vendus)} vendus`));
      survol(tr, () => [x.modele, [
        [eur.format(x.ventes_ht), `de ventes pour ${eur.format(x.achats_ht)} d'achats`, couleur("--serie-1")],
        [`${nb(x.vendus)} / ${nb(x.achetes)}`, "vendus / achetés"],
        [x.taux_marge === null ? "–" : pct(x.taux_marge), "de marge"],
        [dLongue(x.lancement), "premier achat"]]]);
      return tr;
    }))));
}

function evenements(d) {
  const e = d.q4_evenements;
  const moy = e.reduce((a, x) => a + x.marge_ht, 0) / e.length;
  const meilleurs = new Set([...e].sort((a, b) => b.marge_ht - a.marge_ht).slice(0, 2).map((x) => x.code_evenement));
  const zone = h("div", { class: "colonnes" });
  remplir("c-evenements", titre("Quels événements rapportent ?", "marge du stand"), zone,
    h("div", { class: "legende-repere" }, "En tête : ",
      e.filter((x) => meilleurs.has(x.code_evenement)).map((x) => `${x.theme} (${dCourte(x.date)})`).join(", ")));
  const dessiner = () => {
    const W = Math.max(260, zone.clientWidth), H = 150, g = 30, b = 18, hh = 16, dr = 58;
    if (zone.dataset.l === String(W)) return;
    zone.dataset.l = W;
    const max = Math.ceil(Math.max(...e.map((x) => x.marge_ht)) / 100) * 100;
    const y = (v) => hh + ((max - v) / max) * (H - hh - b);
    const pas = (W - g - dr) / e.length, larg = Math.min(24, pas * 0.6);
    const svg = s("svg", { viewBox: `0 0 ${W} ${H}`, role: "img", "aria-label": `Marge du stand par événement, moyenne ${eur.format(moy)}` });
    for (let t = 0; t <= max; t += 100) {
      svg.append(s("line", { x1: g, x2: W - dr, y1: y(t), y2: y(t), stroke: couleur(t ? "--grille" : "--axe"), "stroke-width": 1, "shape-rendering": "crispEdges" }),
        s("text", { x: g - 6, y: y(t) + 4, "text-anchor": "end", class: "graduation" }, nb(t)));
    }
    e.forEach((x, i) => {
      const cx = g + pas * i + pas / 2, haut = meilleurs.has(x.code_evenement);
      const r = Math.min(4, (y(0) - y(x.marge_ht)) / 2);
      const x0 = cx - larg / 2, y0 = y(x.marge_ht), y1 = y(0);
      const chemin = `M${x0},${y1}V${y0 + r}Q${x0},${y0} ${x0 + r},${y0}H${x0 + larg - r}Q${x0 + larg},${y0} ${x0 + larg},${y0 + r}V${y1}Z`;
      const col = s("path", { d: chemin, fill: couleur(haut ? "--serie-1" : "--discret") });
      const cible = s("rect", { x: cx - pas / 2, y: hh, width: pas, height: H - hh - b, fill: "transparent" });
      svg.append(col, cible, s("text", { x: cx, y: H - 4, "text-anchor": "middle", class: "graduation" }, jour(x.date).toLocaleDateString("fr-FR", { month: "short" }).replace(".", "")));
      if (haut) svg.append(s("text", { x: cx, y: y0 - 4, "text-anchor": "middle", class: "etiquette" }, eur.format(x.marge_ht)));
      survol(cible, () => [`${dLongue(x.date)} · ${x.theme}`, [
        [eur.format(x.marge_ht), "de marge", couleur(haut ? "--serie-1" : "--discret")],
        [`${nb(x.acheteurs)} / ${nb(x.presents)}`, "acheteurs / présents"]]]);
    });
    const ym = y(moy);
    svg.append(s("line", { x1: g, x2: W - dr, y1: ym, y2: ym, stroke: couleur("--encre-2"), "stroke-width": 1, "shape-rendering": "crispEdges" }),
      s("text", { x: W - dr + 4, y: ym + 4, class: "graduation" }, `moy. ${eur.format(moy)}`));
    zone.replaceChildren(svg);
  };
  dessiner();
  new ResizeObserver(dessiner).observe(zone);
}

// ======================================================================
// 4. Saisons
// ======================================================================
const SAISONS = ["Hiver", "Printemps", "Été", "Automne"];
const SEUILS = [0.5, 1, 2, 4];
const classe = (v) => 1 + SEUILS.filter((t) => v > t).length;

function saisons(d) {
  const prochaine = d.prochain_evenement[0].saison;
  const cell = new Map(d.q5_saisons.map((x) => [`${x.modele}|${x.saison}`, x]));
  // Repliée par défaut : analyse de fond, pas une réponse du jour.
  remplir("c-saisons", h("details", { class: "repli" },
    h("summary", null, titre("Que vend chaque saison ?", "articles vendus au stand par événement"),
      h("span", { class: "bouton" }, h("span", { class: "ouvrir" }, "Afficher"), h("span", { class: "fermer" }, "Masquer"))),
    h("table", { class: "chaleur" },
      h("thead", null, h("tr", null, h("th", null, ""),
        SAISONS.map((sa) => h("th", { class: `s${sa === prochaine ? " prochaine" : ""}` }, sa === prochaine ? `▸ ${sa}` : sa)))),
      h("tbody", null, d.q2_produits.map((x) => h("tr", null,
        h("td", { class: "nom" }, court(x.modele)),
        SAISONS.map((sa) => {
          const c = cell.get(`${x.modele}|${sa}`);
          if (!c) return h("td", { class: "c vide" }, "–");
          const td = h("td", { class: `c ${c.par_evenement > 0 ? "c" + classe(c.par_evenement) : "vide"}` }, nb(c.par_evenement, Number.isInteger(c.par_evenement) ? 0 : 1));
          survol(td, () => [`${x.modele} · ${sa}`, [[nb(c.par_evenement, 1), "par événement"], [nb(c.vendus), `vendus en ${c.nb_evenements} événements`]]]);
          return td;
        }))))),
    h("div", { class: "echelle", "aria-hidden": "true" }, ["≤ 0,5", "≤ 1", "≤ 2", "≤ 4", "> 4"].map((t, i) => h("span", { class: `case c${i + 1}` }, t)),
      h("span", null, `▸ saison du prochain événement · – : pas encore lancé`))));
}

// ======================================================================
// Méthode (repliée) : tout ce qui explique, rien de ce qui répond
// ======================================================================
function methode(d) {
  const ref = d.fraicheur[0].date_extraction.slice(0, 4);
  const notes = [
    "Montants hors taxes. Coût d'un article : prix moyen payé sur les factures fournisseurs comptabilisées.",
    "Le merch rapporte-t-il : oui dès que les ventes cumulées dépassent les achats cumulés. Stock de chaque fin de mois reconstitué par les mouvements (achats moins ventes) au coût d'achat moyen, et rapproché du stock relevé dans Odoo. La somme des deux courbes est la marge cumulée.",
    "Prochain événement, assez de stock : non dès qu'une variante manquerait au plus tard ce jour-là, si les ventes de l'année écoulée se répètent.",
    `À commander : hypothèse que chaque mois de l'année qui vient vend exactement comme le même mois de ${ref}. Le stock actuel est consommé d'abord. Commander avant = date du besoin (événement du mois, sinon le 1er) moins le délai de livraison du fournisseur.`,
    "Limite : l'ERP n'enregistre que les ventes réalisées. Un client reparti sans sa taille ne laisse aucune trace : les tailles en rupture sont sous-estimées.",
    "Flop 5 : ventes HT divisées par les achats HT du produit (moins de 1 € : achat pas encore remboursé). Un produit récent a eu moins de temps pour se vendre.",
    "À emporter : ventes moyennes au stand des événements de la même saison, arrondies au-dessus.",
    "Événements : présence comptée par l'association (source hors Odoo). Un acheteur = une facture du stand.",
    "Chaîne : Odoo → exports xlsx → ETL Python et DuckDB → vues SQL (une par question) → ce tableau de bord.",
  ];
  document.querySelector("#methode ul").replaceChildren(...notes.map((n) => h("li", null, n)));
}

// ---------- chargement ----------
fetch("donnees.json", { cache: "no-store" })
  .then((r) => { if (!r.ok) throw new Error(r.status); return r.json(); })
  .then((d) => { entete(d); tuiles(d); commandes(d); emporter(d); topMarge(d); flop(d); evenements(d); saisons(d); methode(d); })
  .catch((err) => { document.getElementById("etat").textContent = `Impossible de charger les données (${err.message}).`; console.error(err); });
