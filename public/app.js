// Tableau de bord du merch : lit donnees.json (produit par l'ETL).
// Hiérarchie : deux questions en tête (réponse = pastille) ; chacune déplie son détail.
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
// 1. Deux questions, deux réponses : la question en grand, la pastille juste à côté.
// Chaque question est un bouton qui déplie son détail (une vue à la fois).
// ======================================================================
const VUES = ["rapporte", "stock"];
const pastille = (type, texte) => h("span", { class: `pastille ${type}` }, icone(type), h("span", { class: "lecteur" }, texte));

function question(id, texte, marque, precision) {
  remplir(`q-${id}`,
    h("h2", null, h("button", { type: "button", "aria-expanded": "false", "aria-controls": `v-${id}`, onclick: () => ouvrir(id, true) },
      h("span", { class: "texte" }, texte), marque, h("span", { class: "chevron", "aria-hidden": "true" }))),
    h("div", { class: "precision" }, precision));
}

// Re-cliquer sur la question ouverte la replie : il ne reste alors que les deux réponses.
function ouvrir(id, clic) {
  const ouverte = VUES.find((v) => !document.getElementById(`v-${v}`).hidden);
  const cible = clic && id === ouverte ? null : id;
  for (const v of VUES) {
    document.getElementById(`v-${v}`).hidden = v !== cible;
    document.getElementById(`q-${v}`).classList.toggle("active", v === cible);
    document.querySelector(`#q-${v} button`).setAttribute("aria-expanded", String(v === cible));
  }
  if (clic) history.replaceState(null, "", cible ? `#${cible}` : location.pathname);
}

function questions(d) {
  const ext = d.fraicheur[0].date_extraction;
  const t = d.q1_synthese[0], m = d.q1_solde_mensuel, pv = d.q1_prevision, fin = pv[pv.length - 1];
  let depuis = null;
  for (let i = m.length - 1; i >= 0 && m[i].solde_cumule_ht >= 0; i--) depuis = m[i].mois;
  question("rapporte", "Le merch rapporte-t-il ?",
    t.solde_ht >= 0 ? pastille("bon", "Oui") : pastille("attention", "Pas encore"),
    [`${eurSigne.format(t.solde_ht)}`, depuis ? ` depuis ${mois(depuis, "long")}` : "", ` · ${eurSigne.format(fin.solde_cumule_ht)} prévus fin ${mois(fin.mois, "long")}`].join(""));

  const p = d.prochain_evenement[0];
  const date = jour(p.date).toLocaleDateString("fr-FR", { day: "numeric", month: "long" });
  question("stock", `Assez de stock pour le ${date} ?`,
    p.stock_suffisant ? pastille("bon", "Oui") : pastille("critique", "Non"),
    `${p.theme} · ${dJour(p.date)}, dans ${ecart(ext, p.date)} jours` +
      (p.stock_suffisant ? "" : ` · ${p.variantes_en_manque} variante${p.variantes_en_manque > 1 ? "s" : ""} en manque`));

  const voulue = location.hash.slice(1);
  ouvrir(VUES.includes(voulue) ? voulue : "rapporte", false);
}

// ======================================================================
// 2. Détail de « Le merch rapporte-t-il ? »
// ======================================================================
// Seuil de rentabilité : mois par mois, l'argent qui rentre (ventes) et celui qui sort (achats),
// puis la prévision jusqu'à la fin du semestre suivant.
function solde(d) {
  const ext = d.fraicheur[0].date_extraction;
  const t = d.q1_synthese[0], m = d.q1_solde_mensuel, pv = d.q1_prevision, fin = pv[pv.length - 1];
  const zone = h("div", { class: "colonnes" });
  const chiffre = (cle, lib, val) => h("div", { class: "chiffre" },
    h("div", { class: "lib" }, cle ? h("span", { class: `cle-barre ${cle}` }) : null, lib), h("div", { class: "nb" }, val));
  remplir("c-solde",
    h("div", { class: "tete-carte" }, titre("Ventes et achats par mois", "seuil de rentabilité et prévision"),
      h("div", { class: "chiffres" },
        chiffre("s1", "Ventes", eur.format(t.ventes_ht)),
        chiffre("s2", "Achats", eur.format(t.achats_ht)),
        chiffre(null, "Écart", eurSigne.format(t.solde_ht)),
        chiffre(null, "Achats encore en stock", eur.format(t.stock_ht)),
        chiffre(null, `Écart prévu fin ${mois(fin.mois)}`, eurSigne.format(fin.solde_cumule_ht)))),
    zone);
  colonnes(zone, m.map((x, i) => ({
    lib: mois(x.mois).replace(".", ""),
    valeurs: [x.ventes_ht, x.achats_ht],
    bulle: () => [mois(x.mois, "long") + (i === m.length - 1 && ext.slice(0, 7) === x.mois ? ` (au ${dCourte(ext)})` : ""), [
      [eur.format(x.ventes_ht), "de ventes", couleur("--serie-1")],
      [eur.format(x.achats_ht), "d'achats", couleur("--serie-2")],
      [eurSigne.format(x.solde_cumule_ht), "écart cumulé"]]],
  })).concat(pv.map((x) => ({
    lib: mois(x.mois).replace(".", ""), prevision: true,
    valeurs: [x.ventes_ht, x.achats_ht],
    bulle: () => [`${mois(x.mois, "long")} · prévision`, [
      [eur.format(x.ventes_ht), `de ventes (comme en ${mois(String(Number(x.mois.slice(0, 4)) - 1) + x.mois.slice(4), "long")})`, couleur("--serie-1")],
      [eur.format(x.achats_ht), "d'achats (prévision de commande)", couleur("--serie-2")],
      [eurSigne.format(x.solde_cumule_ht), "écart cumulé prévu"]]],
  }))), ["--serie-1", "--serie-2"], { aria: `Ventes et achats par mois, puis prévision jusqu'à ${mois(fin.mois, "long")}` });
}

// ======================================================================
// 3. Détail de « Assez de stock ? » : quoi commander, quoi emporter
// ======================================================================
function commandes(d) {
  const ext = d.fraicheur[0].date_extraction;
  const l = [...d.q3_reassort].sort((a, b) => (a.commander_avant || a.date_rupture).localeCompare(b.commander_avant || b.date_rupture));
  const horizon = d.q3_contexte[0].date_horizon;
  if (!l.length) { remplir("c-commandes", titre("Prévision de commande", `rien d'ici le ${dCourte(horizon)}`)); return; }
  remplir("c-commandes", titre("Prévision de commande", `d'ici le ${dCourte(horizon)}`),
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
  const max = Math.max(...lignes.map((x) => x.par_evenement));
  remplir("c-emporter", titre(`Liste à emporter le ${dCourte(p.date)}`, `d'après les événements ${{ Hiver: "d'hiver", Printemps: "de printemps", "Été": "d'été", Automne: "d'automne" }[p.saison]} passés`),
    h("table", null,
      h("thead", null, h("tr", null, h("th", null, "Produit"), h("th", null, "Ventes prévues"), h("th", { class: "n" }, "En stock"))),
      h("tbody", null, lignes.map((x) => {
        const besoin = Math.ceil(x.par_evenement), dispo = stock.get(x.modele) ?? 0;
        const tr = h("tr", null,
          h("td", { class: "nom" }, court(x.modele)),
          h("td", null, barre(x.par_evenement, max, `≈ ${nb(besoin)}`)),
          h("td", { class: "n" }, dispo < besoin ? statut("attention", nb(dispo)) : h("span", { class: "sec" }, nb(dispo))));
        survol(tr, () => [x.modele, [[nb(x.par_evenement, 1), "vendus par événement"], [nb(x.vendus), `vendus en ${x.nb_evenements} événements`]]]);
        return tr;
      }))));
}

// ---------- suite du détail de « Le merch rapporte-t-il ? » ----------
// Top 5 : classés par marge totale ; la barre montre le taux de marge (part du prix de vente
// qui reste), pour comparer la rentabilité à l'unité. Échelle fixe de 0 à 100 %.
function topMarge(d) {
  const l = d.q2_produits.slice(0, 5);
  remplir("c-top", titre("Qui porte la marge ?", "top 5"),
    h("table", null,
      h("thead", null, h("tr", null, h("th", { class: "rang" }, ""), h("th", null, "Produit"), h("th", null, "Marge"), h("th", { class: "n" }, "Vendus"))),
      h("tbody", null, l.map((x, i) => {
        const tr = h("tr", null,
          h("td", { class: "rang" }, nb(i + 1)),
          h("td", { class: "nom" }, court(x.modele)),
          h("td", null, barre(x.taux_marge, 1, pct(x.taux_marge))),
          h("td", { class: "n" }, nb(x.vendus)));
        survol(tr, () => [x.modele, [
          [pct(x.taux_marge), "du prix de vente reste en marge", couleur("--serie-1")],
          [eur2.format(x.marge_unitaire_ht), "de marge par article"],
          [eur.format(x.marge_ht), `de marge au total (${nb(x.vendus)} vendus)`]]]);
        return tr;
      }))));
}

// Flop 5 : du pire au moins mauvais. Pour une association, la marge n'est pas tout :
// ce qui compte d'abord, c'est si le produit intéresse quelqu'un. La barre montre donc les ventes.
function flop(d) {
  const l = d.q6_flop;
  const max = Math.max(...l.map((x) => x.vendus));
  remplir("c-flop", titre("Flop 5", "du pire au moins mauvais"),
    h("table", null,
      h("thead", null, h("tr", null, h("th", { class: "rang" }, ""), h("th", null, "Produit"), h("th", null, "Vendus"), h("th", { class: "n" }, "Marge"))),
      h("tbody", null, l.map((x, i) => {
        const tr = h("tr", null,
          h("td", { class: "rang" }, nb(i + 1)),
          h("td", { class: "nom" }, court(x.modele)),
          h("td", null, barre(x.vendus, max, `${nb(x.vendus)} / ${nb(x.achetes)}`)),
          h("td", { class: "n" }, x.taux_marge === null ? "–" : pct(x.taux_marge)));
        survol(tr, () => [x.modele, [
          [`${nb(x.vendus)} / ${nb(x.achetes)}`, "vendus / achetés", couleur("--serie-1")],
          [eur.format(x.ventes_ht), `de ventes pour ${eur.format(x.achats_ht)} d'achats`],
          [dLongue(x.lancement), "premier achat"]]]);
        return tr;
      }))));
}

function evenements(d) {
  const e = d.q4_evenements, pv = d.q4_prevision.filter((x) => x.marge_prevue_ht !== null);
  const zone = h("div", { class: "colonnes" });
  const total = pv.reduce((a, x) => a + x.marge_prevue_ht, 0);
  remplir("c-evenements", titre("Combien rapporte chaque événement ?", pv.length
    ? `marge du stand · ${pv.length} prochains : ≈ ${eur.format(total)} prévus` : "marge du stand"), zone);
  colonnes(zone, e.map((x) => ({
    lib: jour(x.date).toLocaleDateString("fr-FR", { month: "short" }).replace(".", ""),
    valeurs: [x.marge_ht],
    bulle: () => [`${dLongue(x.date)} · ${x.theme}`, [
      [eur.format(x.marge_ht), "de marge", couleur("--serie-1")],
      [`${nb(x.acheteurs)} / ${nb(x.presents)}`, "acheteurs / présents"]]],
  })).concat(pv.map((x) => ({
    lib: jour(x.date).toLocaleDateString("fr-FR", { month: "short" }).replace(".", ""), prevision: true,
    valeurs: [x.marge_prevue_ht],
    bulle: () => [`${dLongue(x.date)} · ${x.theme}`, [
      [eur.format(x.marge_prevue_ht), "de marge prévue", couleur("--serie-1")],
      [x.theme_ref, "événement du même mois l'an passé"]]],
  }))), ["--serie-1"], { etiquettes: true, aria: "Marge du stand par événement, puis prévision des événements programmés" });
}

// Colonnes groupées : un groupe par catégorie, une colonne par série, un seul axe.
// Les groupes marqués « prevision » sont dessinés pâles et bordés, après un séparateur étiqueté.
const pasRond = (vmax, n) => {
  const brut = vmax / n, p = 10 ** Math.floor(Math.log10(brut));
  return [1, 2, 2.5, 5, 10].map((k) => k * p).find((v) => v >= brut);
};
function colonnes(zone, groupes, series, { etiquettes = false, aria = "" } = {}) {
  const dessiner = () => {
    const iPrev = groupes.findIndex((x) => x.prevision);
    const W = Math.max(260, zone.clientWidth), H = 150, g = 40, b = 18, hh = etiquettes || iPrev >= 0 ? 18 : 6;
    if (zone.dataset.l === String(W)) return;
    zone.dataset.l = W;
    const vmax = Math.max(...groupes.flatMap((x) => x.valeurs));
    const pt = pasRond(vmax, 3), max = Math.ceil(vmax / pt) * pt;
    const y = (v) => hh + ((max - v) / max) * (H - hh - b);
    const pas = (W - g) / groupes.length;
    const larg = Math.min(series.length > 1 ? 14 : 24, (pas * 0.7 - (series.length - 1) * 2) / series.length);
    const svg = s("svg", { viewBox: `0 0 ${W} ${H}`, role: "img", "aria-label": aria });
    for (let t = 0; t <= max; t += pt) {
      svg.append(s("line", { x1: g, x2: W, y1: y(t), y2: y(t), stroke: couleur(t ? "--grille" : "--axe"), "stroke-width": 1, "shape-rendering": "crispEdges" }),
        s("text", { x: g - 6, y: y(t) + 4, "text-anchor": "end", class: "graduation" }, nb(t)));
    }
    groupes.forEach((x, i) => {
      const cx = g + pas * i + pas / 2;
      const total = series.length * larg + (series.length - 1) * 2;
      x.valeurs.forEach((v, k) => {
        if (v <= 0) return;
        const x0 = cx - total / 2 + k * (larg + 2), y0 = y(v), y1 = y(0);
        const r = Math.min(4, (y1 - y0) / 2, larg / 2);
        const d = `M${x0},${y1}V${y0 + r}Q${x0},${y0} ${x0 + r},${y0}H${x0 + larg - r}Q${x0 + larg},${y0} ${x0 + larg},${y0 + r}V${y1}Z`;
        svg.append(x.prevision
          ? s("path", { d, fill: couleur(series[k]), "fill-opacity": 0.3, stroke: couleur(series[k]), "stroke-width": 1, "stroke-dasharray": "3 2" })
          : s("path", { d, fill: couleur(series[k]) }));
        if (etiquettes) svg.append(s("text", { x: x0 + larg / 2, y: y0 - 4, "text-anchor": "middle", class: "etiquette" }, nb(v)));
      });
      if (pas >= 30 || i % 2 === 0) svg.append(s("text", { x: cx, y: H - 3, "text-anchor": "middle", class: "graduation" }, x.lib));
      const cible = s("rect", { x: cx - pas / 2, y: 0, width: pas, height: H - b, fill: "transparent" });
      svg.append(cible);
      survol(cible, x.bulle);
    });
    if (iPrev >= 0) {
      const xs = g + pas * iPrev;
      svg.append(s("line", { x1: xs, x2: xs, y1: 2, y2: y(0), stroke: couleur("--encre-2"), "stroke-width": 1, "stroke-dasharray": "3 3", "shape-rendering": "crispEdges" }),
        s("text", { x: xs + 5, y: 11, class: "graduation" }, "prévision →"));
    }
    zone.replaceChildren(svg);
  };
  dessiner();
  new ResizeObserver(dessiner).observe(zone);
}

// ---------- suite du détail de « Assez de stock ? » : saisons ----------
const SAISONS = ["Hiver", "Printemps", "Été", "Automne"];

// Total vendu au stand par saison. Seule la saison forte de chaque produit est colorée
// (au moins 3 ventes et au moins 90 % du meilleur score du produit) : le reste ne sert qu'à comparer.
function saisons(d) {
  const prochaine = d.prochain_evenement[0].saison;
  const cell = new Map(d.q5_saisons.map((x) => [`${x.modele}|${x.saison}`, x]));
  const nbEvt = Object.fromEntries(SAISONS.map((sa) => [sa, Math.max(0, ...d.q5_saisons.filter((x) => x.saison === sa).map((x) => x.nb_evenements))]));
  // Repliée par défaut : analyse de fond, pas une réponse du jour.
  remplir("c-saisons", h("details", { class: "repli" },
    h("summary", null, titre("Que vend chaque saison ?", "articles vendus au stand, total de la saison"),
      h("span", { class: "bouton" }, h("span", { class: "ouvrir" }, "Afficher"), h("span", { class: "fermer" }, "Masquer"))),
    h("table", { class: "chaleur" },
      h("thead", null, h("tr", null, h("th", null, ""),
        SAISONS.map((sa) => h("th", { class: `s${sa === prochaine ? " prochaine" : ""}` },
          sa === prochaine ? `▸ ${sa}` : sa, h("span", { class: "sec" }, ` (${nbEvt[sa]} év.)`))))),
      h("tbody", null, d.q2_produits.map((x) => {
        const vals = SAISONS.map((sa) => cell.get(`${x.modele}|${sa}`)?.vendus ?? 0);
        const pic = Math.max(...vals);
        return h("tr", null,
          h("td", { class: "nom" }, court(x.modele)),
          SAISONS.map((sa) => {
            const c = cell.get(`${x.modele}|${sa}`);
            if (!c) return h("td", { class: "c vide" }, "–");
            const fort = c.vendus >= 3 && c.vendus >= 0.9 * pic;
            const td = h("td", { class: `c${fort ? " fort" : c.vendus ? "" : " vide"}` }, nb(c.vendus));
            survol(td, () => [`${x.modele} · ${sa}`, [[nb(c.vendus), `vendus au stand en ${c.nb_evenements} événements`]]]);
            return td;
          }));
      }))),
    h("div", { class: "echelle", "aria-hidden": "true" }, h("span", { class: "case fort" }, "12"),
      h("span", null, " saison forte du produit · ▸ saison du prochain événement · – : pas encore lancé · ventes en ligne non comptées"))));
}

// ======================================================================
// Méthode (repliée) : tout ce qui explique, rien de ce qui répond
// ======================================================================
function methode(d) {
  const ref = d.fraicheur[0].date_extraction.slice(0, 4);
  const notes = [
    "Montants hors taxes. Coût d'un article : prix moyen payé sur les factures fournisseurs comptabilisées.",
    "Le merch rapporte-t-il : oui dès que les ventes dépassent les achats depuis le premier achat. Achats encore en stock : valeur au coût d'achat du stock relevé dans Odoo.",
    "Prévisions (barres pâles en pointillé) : ventes du même mois l'an passé ; achats = prévision de commande au coût d'achat moyen ; marge d'un événement programmé = celle de l'événement du même mois l'an passé. Un produit lancé en cours d'année n'est compté qu'à partir de son lancement.",
    "Assez de stock pour le prochain événement : non dès qu'une variante manquerait au plus tard ce jour-là, si les ventes de l'année écoulée se répètent.",
    `Prévision de commande : hypothèse que chaque mois de l'année qui vient vend exactement comme le même mois de ${ref}. Le stock actuel est consommé d'abord. Commander avant = date du besoin (événement du mois, sinon le 1er) moins le délai de livraison du fournisseur.`,
    "Limite : l'ERP n'enregistre que les ventes réalisées. Un client reparti sans sa taille ne laisse aucune trace : les tailles en rupture sont sous-estimées.",
    "Top 5 : classé par marge totale ; marge en % = part du prix de vente HT qui reste une fois l'article payé. Flop 5 : classé du pire au moins mauvais selon les ventes HT pour 1 € d'achat (peu de ventes, peu de marge ou trop acheté) ; « vendus / achetés » montre l'intérêt réel. Un produit récent a eu moins de temps pour se vendre.",
    "Saisons : total vendu au stand par saison (2 ou 3 événements selon la saison, indiqué en tête de colonne). Seule la saison forte de chaque produit est colorée.",
    "Liste à emporter : ventes moyennes au stand des événements de la même saison, arrondies au-dessus.",
    "Événements : présence comptée par l'association (source hors Odoo). Un acheteur = une facture du stand.",
    "Chaîne : Odoo → exports xlsx → ETL Python et DuckDB → vues SQL (une par question) → ce tableau de bord.",
  ];
  document.querySelector("#methode ul").replaceChildren(...notes.map((n) => h("li", null, n)));
}

// ---------- chargement ----------
fetch("donnees.json", { cache: "no-store" })
  .then((r) => { if (!r.ok) throw new Error(r.status); return r.json(); })
  .then((d) => { entete(d); questions(d); solde(d); commandes(d); emporter(d); topMarge(d); flop(d); evenements(d); saisons(d); methode(d); })
  .catch((err) => { document.getElementById("etat").textContent = `Impossible de charger les données (${err.message}).`; console.error(err); });
