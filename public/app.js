// Tableau de bord du merch : lit donnees.json (produit par l'ETL).
// Deux vues (stock, rentabilité) choisies dans l'en-tête ; chacune s'ouvre sur sa question et sa réponse.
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
// Bas de page : de quand datent les chiffres, peut-on s'y fier ?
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
// Deux vues, choisies par les boutons de l'en-tête : stock (immédiat), rentabilité (trimestre, année).
// ======================================================================
const VUES = ["stock", "rentabilite"];
function ouvrir(id, clic) {
  for (const v of VUES) {
    document.getElementById(`v-${v}`).hidden = v !== id;
    document.getElementById(`b-${v}`).setAttribute("aria-pressed", String(v === id));
  }
  if (clic) history.replaceState(null, "", `#${id}`);
}
function vues() {
  for (const v of VUES) document.getElementById(`b-${v}`).addEventListener("click", () => ouvrir(v, true));
  const voulue = location.hash.slice(1);
  ouvrir(VUES.includes(voulue) ? voulue : "rentabilite", false);
}

// Chiffre clé : libellé explicite au-dessus, valeur, précision éventuelle en dessous.
const chiffre = (cle, lib, val, sous) => h("div", { class: "chiffre" },
  h("div", { class: "lib" }, cle ? h("span", { class: `cle-barre ${cle}` }) : null, lib), h("div", { class: "nb" }, val),
  sous ? h("div", { class: "sous" }, sous) : null);

// Une question, sa réponse juste à côté, dans la même taille de police.
const reponse = (type, texte) => h("span", { class: `reponse ${type}` }, icone(type), texte);
const question = (texte, rep) => h("h2", { class: "question" }, h("span", null, texte), rep);

// ======================================================================
// Vue rentabilité : le merch rapporte-t-il ? Ventes et achats par mois, puis prévision.
// ======================================================================
function solde(d) {
  const ext = d.fraicheur[0].date_extraction;
  const t = d.q1_synthese[0], m = d.q1_solde_mensuel, pv = d.q1_prevision, fin = pv[pv.length - 1];
  const zone = h("div", { class: "colonnes" });
  // La question en tête ; dessous, les chiffres clés en colonne à gauche (libellé et montant côte à côte), le graphique à droite.
  remplir("c-solde",
    question("Le merch rapporte-t-il ?", t.solde_ht >= 0 ? reponse("bon", "Oui") : reponse("attention", "Pas encore")),
    h("div", { class: "corps" },
      h("div", { class: "chiffres colonne" },
        chiffre("s1", "Ventes", eur.format(t.ventes_ht)),
        chiffre("s2", "Achats", eur.format(t.achats_ht)),
        chiffre(null, "Écart", eurSigne.format(t.solde_ht)),
        chiffre(null, "Achats encore en stock", eur.format(t.stock_ht)),
        chiffre(null, `Écart prévu fin ${mois(fin.mois)}`, eurSigne.format(fin.solde_cumule_ht))),
      h("div", null, h("h3", null, "Ventes et achats cumulés"), zone)));
  const point = (x, prevision, au) => ({
    lib: mois(x.mois).replace(".", ""), prevision,
    valeurs: [x.ventes_cumulees_ht, x.achats_cumules_ht],
    bulle: () => [mois(x.mois, "long") + (au ? ` (au ${dCourte(ext)})` : "") + (prevision ? " · prévision" : ""), [
      [eur.format(x.ventes_cumulees_ht), "de ventes cumulées", couleur("--serie-1")],
      [eur.format(x.achats_cumules_ht), "d'achats cumulés", couleur("--serie-2")],
      [eurSigne.format(x.solde_cumule_ht), "d'écart"]]],
  });
  aires(zone, m.map((x, i) => point(x, false, i === m.length - 1 && ext.slice(0, 7) === x.mois))
    .concat(pv.map((x) => point(x, true))), { aria: `Ventes et achats cumulés par mois, puis prévision jusqu'à ${mois(fin.mois, "long")}` });
}

// Deux courbes cumulées (ventes, achats) sur un seul axe ; l'aire entre les deux est l'écart :
// bleue quand les ventes sont devant, orange quand les achats sont devant. Prévision : pointillés, aire plus pâle.
function aires(zone, points, { aria = "" } = {}) {
  const dessiner = () => {
    const W = Math.max(260, zone.clientWidth), H = Math.round(Math.min(350, Math.max(200, W * 0.55))), g = 44, b = 18, hh = 18, dr = 10;
    if (zone.dataset.l === String(W)) return;
    zone.dataset.l = W;
    const vmax = Math.max(...points.flatMap((p) => p.valeurs));
    const pt = pasRond(vmax, 4), max = Math.ceil(vmax / pt) * pt;
    const pas = (W - g - dr) / (points.length - 1);
    const X = (i) => g + i * pas, Y = (v) => hh + ((max - v) / max) * (H - hh - b);
    const svg = s("svg", { viewBox: `0 0 ${W} ${H}`, role: "img", "aria-label": aria });
    for (let v = 0; v <= max; v += pt) {
      svg.append(s("line", { x1: g, x2: W, y1: Y(v), y2: Y(v), stroke: couleur(v ? "--grille" : "--axe"), "stroke-width": 1, "shape-rendering": "crispEdges" }),
        s("text", { x: g - 6, y: Y(v) + 4, "text-anchor": "end", class: "graduation" }, nb(v)));
    }
    // Aire de l'écart, segment par segment, coupée là où les courbes se croisent.
    const c1 = couleur("--serie-1"), c2 = couleur("--serie-2");
    for (let i = 0; i < points.length - 1; i++) {
      const [v0, a0] = points[i].valeurs, [v1, a1] = points[i + 1].valeurs;
      const d0 = v0 - a0, d1 = v1 - a1, op = points[i + 1].prevision ? 0.14 : 0.3;
      const poly = (pts, d) => svg.append(s("polygon", { points: pts.map(([x, y]) => `${x},${y}`).join(" "), fill: d >= 0 ? c1 : c2, "fill-opacity": op }));
      if (d0 * d1 >= 0) poly([[X(i), Y(v0)], [X(i + 1), Y(v1)], [X(i + 1), Y(a1)], [X(i), Y(a0)]], d0 + d1);
      else {
        const k = d0 / (d0 - d1), xc = X(i) + k * pas, yc = Y(v0 + k * (v1 - v0));
        poly([[X(i), Y(v0)], [xc, yc], [X(i), Y(a0)]], d0);
        poly([[xc, yc], [X(i + 1), Y(v1)], [X(i + 1), Y(a1)]], d1);
      }
    }
    // Courbes : trait plein pour le réel, pointillé pour la prévision.
    const iPrev = points.findIndex((p) => p.prevision);
    const fin = iPrev < 0 ? points.length : iPrev;
    [c1, c2].forEach((c, k) => {
      const trace = (a, z, pointille) => svg.append(s("polyline", {
        points: points.slice(a, z).map((p, j) => `${X(a + j)},${Y(p.valeurs[k])}`).join(" "),
        fill: "none", stroke: c, "stroke-width": 2, "stroke-linejoin": "round", "stroke-linecap": "round", ...(pointille ? { "stroke-dasharray": "5 4" } : {}) }));
      trace(0, fin, false);
      if (iPrev > 0) trace(iPrev - 1, points.length, true);
    });
    if (iPrev > 0) {
      const xs = X(iPrev - 1);
      svg.append(s("line", { x1: xs, x2: xs, y1: 2, y2: Y(0), stroke: couleur("--encre-2"), "stroke-width": 1, "stroke-dasharray": "3 3", "shape-rendering": "crispEdges" }),
        s("text", { x: xs + 5, y: 11, class: "graduation" }, "prévision →"));
    }
    // Repère de survol : ligne verticale + points sur chaque courbe.
    const guide = s("g", { visibility: "hidden" });
    const ligne = s("line", { y1: hh, y2: Y(0), stroke: couleur("--axe"), "stroke-width": 1 });
    const marques = [c1, c2].map((c) => s("circle", { r: 4, fill: c, stroke: couleur("--surface"), "stroke-width": 2 }));
    guide.append(ligne, ...marques);
    points.forEach((p, i) => {
      if (pas >= 30 || i % 2 === 0) svg.append(s("text", { x: X(i), y: H - 3, "text-anchor": "middle", class: "graduation" }, p.lib));
    });
    svg.append(guide);
    points.forEach((p, i) => {
      const cible = s("rect", { x: X(i) - pas / 2, y: 0, width: pas, height: H - b, fill: "transparent" });
      svg.append(cible);
      survol(cible, p.bulle);
      const montrerGuide = () => {
        ligne.setAttribute("x1", X(i)); ligne.setAttribute("x2", X(i));
        marques.forEach((m, k) => { m.setAttribute("cx", X(i)); m.setAttribute("cy", Y(p.valeurs[k])); });
        guide.setAttribute("visibility", "visible");
      };
      cible.addEventListener("pointerenter", montrerGuide);
      cible.addEventListener("focus", montrerGuide);
      cible.addEventListener("pointerleave", () => guide.setAttribute("visibility", "hidden"));
      cible.addEventListener("blur", () => guide.setAttribute("visibility", "hidden"));
    });
    zone.replaceChildren(svg);
  };
  dessiner();
  new ResizeObserver(dessiner).observe(zone);
}

// ======================================================================
// Vue stock : assez de stock pour le prochain événement ?
// ======================================================================
function stock(d) {
  const ext = d.fraicheur[0].date_extraction;
  const p = d.prochain_evenement[0];
  const date = jour(p.date).toLocaleDateString("fr-FR", { day: "numeric", month: "long" });
  const reste = ecart(ext, p.commander_avant);
  // Une information par ligne : libellé, puis valeur, puis précision.
  const ligne = (lib, val, sous) => h("div", null, h("dt", null, lib), h("dd", null, h("strong", null, val), sous ? h("span", { class: "sec" }, ` · ${sous}`) : null));
  remplir("c-stock",
    question(`Assez de stock pour le ${date} ?`, p.stock_suffisant ? reponse("bon", "Oui") : reponse("critique", "Non")),
    h("dl", { class: "lignes" },
      ligne("Prochain événement", dJour(p.date), p.theme),
      ligne("Jours jusqu'au prochain événement", `${ecart(ext, p.date)} jours`),
      ligne("Jours restants pour commander à temps", reste < 0 ? statut("critique", "délai dépassé") : `${reste} jours`,
        `au plus tard le ${dJour(p.commander_avant)}, livraison en ${p.delai_livraison_jours} jours`),
      p.stock_suffisant ? null : ligne("Variantes en manque ce jour-là", nb(p.variantes_en_manque))));
}

// ======================================================================
// Vue stock (suite) : quoi commander, quoi emporter
// ======================================================================
function commandes(d) {
  const ext = d.fraicheur[0].date_extraction;
  const l = [...d.q3_reassort].sort((a, b) => (a.commander_avant || a.date_rupture).localeCompare(b.commander_avant || b.date_rupture));
  if (!l.length) { remplir("c-commandes", titre("Prévision de commande", "rien à commander")); return; }
  remplir("c-commandes", titre("Prévision de commande"),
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
  remplir("c-emporter", titre(`Liste à emporter le ${dCourte(p.date)}`),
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

// ---------- vue rentabilité (suite) ----------
// Top 5 et flop 5 : mêmes colonnes (rang, Produit, Marge, Vendus).
// Top 5 : classé par marge totale en €, de la plus forte à la plus faible.
// Flop 5 : classé par nombre d'articles vendus (la dernière colonne), du moins vendu au plus vendu.
const celluleMarge = (x) => [eur.format(x.marge_ht), h("span", { class: "sec" }, x.taux_marge === null ? "" : ` · ${pct(x.taux_marge)}`)];

function classement(id, titreCarte, l, vendus) {
  remplir(id, titreCarte,
    h("table", null,
      h("thead", null, h("tr", null, h("th", { class: "rang" }, ""), h("th", null, "Produit"), h("th", { class: "n" }, "Marge"), h("th", { class: "n" }, "Vendus"))),
      h("tbody", null, l.map((x, i) => {
        const tr = h("tr", null,
          h("td", { class: "rang" }, nb(i + 1)),
          h("td", { class: "nom" }, court(x.modele)),
          h("td", { class: "n" }, celluleMarge(x)),
          h("td", { class: "n" }, vendus(x)));
        survol(tr, () => [x.modele, [
          [eur.format(x.marge_ht), "de marge au total", couleur("--serie-1")],
          [x.taux_marge === null ? "–" : pct(x.taux_marge), "du prix de vente reste en marge"],
          [vendus(x), x.achetes ? "vendus / achetés" : "vendus"]]]);
        return tr;
      }))));
}
const topMarge = (d) => classement("c-top", titre("Qui porte la marge ?", "top 5"), d.q2_produits.slice(0, 5), (x) => nb(x.vendus));
const flop = (d) => classement("c-flop", titre("Flop 5", "du pire au moins mauvais"), d.q6_flop, (x) => `${nb(x.vendus)} / ${nb(x.achetes)}`);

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
  }))), ["--serie-1"], { etiquettes: true, pleine: true, aria: "Marge du stand par événement, puis prévision des événements programmés" });
}

// Colonnes groupées : un groupe par catégorie, une colonne par série, un seul axe.
// Les groupes marqués « prevision » sont dessinés pâles et bordés, après un séparateur étiqueté.
const pasRond = (vmax, n) => {
  const brut = vmax / n, p = 10 ** Math.floor(Math.log10(brut));
  return [1, 2, 2.5, 5, 10].map((k) => k * p).find((v) => v >= brut);
};
// Avec « pleine », le graphique prend toute la hauteur de sa zone (fixée par la mise en page).
function colonnes(zone, groupes, series, { etiquettes = false, aria = "", pleine = false } = {}) {
  if (pleine) zone.classList.add("pleine");
  const dessiner = () => {
    const iPrev = groupes.findIndex((x) => x.prevision);
    const W = Math.max(260, zone.clientWidth), H = pleine ? Math.max(180, zone.clientHeight) : 150, g = 40, b = 18, hh = etiquettes || iPrev >= 0 ? 18 : 6;
    if (zone.dataset.l === `${W}x${H}`) return;
    zone.dataset.l = `${W}x${H}`;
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

// ---------- vue rentabilité (fin) : rétrospective par saison ----------
const SAISONS = ["Hiver", "Printemps", "Été", "Automne"];

// Total vendu au stand par saison. Seule la saison forte de chaque produit est colorée
// (au moins 3 ventes et au moins 90 % du meilleur score du produit) : le reste ne sert qu'à comparer.
function saisons(d) {
  const cell = new Map(d.q5_saisons.map((x) => [`${x.modele}|${x.saison}`, x]));
  const nbEvt = Object.fromEntries(SAISONS.map((sa) => [sa, Math.max(0, ...d.q5_saisons.filter((x) => x.saison === sa).map((x) => x.nb_evenements))]));
  // Repliée par défaut : analyse de fond, pas une réponse du jour.
  remplir("c-saisons", h("details", { class: "repli" },
    h("summary", null, titre("Que vend chaque saison ?"),
      h("span", { class: "bouton" }, h("span", { class: "ouvrir" }, "Afficher"), h("span", { class: "fermer" }, "Masquer"))),
    h("table", { class: "chaleur" },
      h("thead", null, h("tr", null, h("th", null, ""),
        SAISONS.map((sa) => h("th", { class: "s" }, sa, h("span", { class: "sec" }, ` (${nbEvt[sa]} év.)`))))),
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
    h("div", { class: "echelle", "aria-hidden": "true" }, h("span", { class: "case fort" }, "12"), h("span", null, " saison forte du produit"))));
}

// ======================================================================
// Méthode (repliée) : tout ce qui explique, rien de ce qui répond
// ======================================================================
function methode(d) {
  const ref = d.fraicheur[0].date_extraction.slice(0, 4);
  const notes = [
    "Montants hors taxes. Coût d'un article : prix moyen payé sur les factures fournisseurs comptabilisées.",
    "Le merch rapporte-t-il : oui dès que les ventes cumulées dépassent les achats cumulés depuis le premier achat. Aire entre les courbes = écart : bleue quand les ventes sont devant, orange quand les achats sont devant. Achats encore en stock : valeur au coût d'achat du stock relevé dans Odoo.",
    "Prévisions (pointillés, teinte pâle) : ventes du même mois l'an passé ; achats = prévision de commande au coût d'achat moyen ; marge d'un événement programmé = celle de l'événement du même mois l'an passé. Un produit lancé en cours d'année n'est compté qu'à partir de son lancement.",
    "Assez de stock pour le prochain événement : non dès qu'une variante manquerait au plus tard ce jour-là, si les ventes de l'année écoulée se répètent. Jours restants pour commander à temps : jusqu'à la date de l'événement moins le délai de livraison du fournisseur le plus lent.",
    `Prévision de commande : hypothèse que chaque mois de l'année qui vient vend exactement comme le même mois de ${ref}. Le stock actuel est consommé d'abord. Commander avant = date du besoin (événement du mois, sinon le 1er) moins le délai de livraison du fournisseur.`,
    "Limite : l'ERP n'enregistre que les ventes réalisées. Un client reparti sans sa taille ne laisse aucune trace : les tailles en rupture sont sous-estimées.",
    "Top 5 : classé par marge totale en € ; le % = part du prix de vente HT qui reste une fois l'article payé. Flop 5 : classé par nombre d'articles vendus, le moins vendu d'abord ; à égalité, celui dont la plus faible part du stock acheté est partie. Un produit récent a eu moins de temps pour se vendre.",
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
  .then((d) => { entete(d); vues(); solde(d); stock(d); commandes(d); emporter(d); topMarge(d); flop(d); evenements(d); saisons(d); methode(d); })
  .catch((err) => { document.getElementById("etat").textContent = `Impossible de charger les données (${err.message}).`; console.error(err); });
