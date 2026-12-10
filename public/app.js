// Tableau de bord du merch : lit donnees.json (produit par l'ETL) et répond à cinq questions.
// Aucun calcul métier ici : les chiffres viennent des vues SQL de restitution.
// Les libellés venant des données sont insérés en texte (jamais en HTML).
"use strict";

const eur = new Intl.NumberFormat("fr-FR", { style: "currency", currency: "EUR", maximumFractionDigits: 0 });
const eurSigne = new Intl.NumberFormat("fr-FR", { style: "currency", currency: "EUR", maximumFractionDigits: 0, signDisplay: "exceptZero" });
const nb = (n, d = 0) => new Intl.NumberFormat("fr-FR", { minimumFractionDigits: d, maximumFractionDigits: d }).format(n);
const pct = (n) => new Intl.NumberFormat("fr-FR", { style: "percent", maximumFractionDigits: 0 }).format(n);
const jour = (iso) => new Date(iso + "T00:00:00");
const dateLongue = (iso) => jour(iso).toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long", year: "numeric" });
const dateMoyenne = (iso) => jour(iso).toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric" });
const dateCourte = (iso) => jour(iso).toLocaleDateString("fr-FR", { day: "numeric", month: "short" });
const moisLong = (ym) => new Date(+ym.slice(0, 4), +ym.slice(5, 7) - 1, 1).toLocaleDateString("fr-FR", { month: "long", year: "numeric" });
const moisCourt = (ym) => new Date(+ym.slice(0, 4), +ym.slice(5, 7) - 1, 1).toLocaleDateString("fr-FR", { month: "short" });
const joursEntre = (a, b) => Math.round((jour(b) - jour(a)) / 86400000);

// ---------- petits outils DOM ----------
function h(tag, props, ...enfants) {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (v === undefined || v === null || v === false) continue;
    if (k === "class") n.className = v;
    else if (k === "style") n.setAttribute("style", v);
    else if (k.startsWith("on")) n.addEventListener(k.slice(2), v);
    else n.setAttribute(k, v === true ? "" : v);
  }
  for (const e of enfants.flat()) {
    if (e === null || e === undefined || e === false) continue;
    n.append(e instanceof Node ? e : document.createTextNode(String(e)));
  }
  return n;
}
const SVG = "http://www.w3.org/2000/svg";
function s(tag, attrs, ...enfants) {
  const n = document.createElementNS(SVG, tag);
  for (const [k, v] of Object.entries(attrs || {})) n.setAttribute(k, v);
  for (const e of enfants) n.append(e instanceof Node ? e : document.createTextNode(String(e)));
  return n;
}
function icone(type) {
  const svg = s("svg", { viewBox: "0 0 16 16", "aria-hidden": "true" });
  if (type === "critique") {
    svg.append(s("circle", { cx: 8, cy: 8, r: 7 }), s("rect", { x: 7, y: 3.5, width: 2, height: 6, rx: 1, fill: "#fff" }),
      s("circle", { cx: 8, cy: 12, r: 1.1, fill: "#fff" }));
  } else {
    svg.append(s("path", { d: "M8 1.2 15.2 14H.8z" }), s("rect", { x: 7.1, y: 5.5, width: 1.8, height: 4.6, rx: 0.9, fill: "#0b0b0b" }),
      s("circle", { cx: 8, cy: 12, r: 1, fill: "#0b0b0b" }));
  }
  return svg;
}
const statut = (type, libelle) => h("span", { class: `statut ${type}` }, icone(type), libelle);

// ---------- infobulle unique ----------
const bulle = document.getElementById("infobulle");
function montrer(evt, titre, lignes) {
  bulle.replaceChildren(h("div", { class: "titre" }, titre),
    ...lignes.map(([valeur, libelle, couleur]) =>
      h("div", { class: "ligne" }, couleur ? h("span", { class: "cle", style: `background:${couleur}` }) : null,
        h("strong", null, valeur), h("span", { class: "secondaire" }, libelle))));
  bulle.hidden = false;
  let x, y;
  if (evt && "clientX" in evt && evt.type.startsWith("pointer")) { x = evt.clientX; y = evt.clientY; }
  else { const r = evt.currentTarget.getBoundingClientRect(); x = r.left + r.width / 2; y = r.top; }
  const l = bulle.offsetWidth, ht = bulle.offsetHeight;
  bulle.style.left = Math.max(8, Math.min(window.innerWidth - l - 8, x + 12)) + "px";
  bulle.style.top = Math.max(8, y - ht - 12) + "px";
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
const couleur = (nom) => getComputedStyle(document.querySelector(".viz-root")).getPropertyValue(nom).trim();

function tableauDonnees(titre, entetes, lignes) {
  return h("details", { class: "donnees" }, h("summary", null, titre),
    h("table", null,
      h("thead", null, h("tr", null, entetes.map(([t, n]) => h("th", { class: n ? "nombre" : null, scope: "col" }, t)))),
      h("tbody", null, lignes.map((l) => h("tr", null, l.map((v, i) => h("td", { class: entetes[i][1] ? "nombre" : null }, v)))))));
}

// Sur un écran étroit, un tableau défile horizontalement au lieu de déborder de la page.
const defile = (table) => h("div", { class: "defile" }, table);

function barre(valeur, max, texte, classe) {
  const r = max > 0 ? Math.max(0, valeur) / max : 0;
  return h("div", { class: `barre ${classe || ""}` },
    r > 0 ? h("span", { class: "rempli", style: `--r:${r.toFixed(4)}` }) : null,
    h("span", { class: "val" }, texte));
}

// ---------- en-tête : fraîcheur et fiabilité ----------
function entete(d) {
  const f = d.fraicheur[0];
  const p = document.getElementById("fraicheur");
  p.replaceChildren(`Chiffres au ${dateMoyenne(f.date_extraction)}, extraits d'Odoo. ${f.nb_controles} contrôles, ` +
    (f.nb_alertes ? `${f.nb_alertes} alerte${f.nb_alertes > 1 ? "s" : ""}.` : "aucune alerte."));
  if (d.alertes.length) {
    p.after(h("details", null, h("summary", null, statut("attention", "Voir les alertes du chargement")),
      h("ul", null, d.alertes.map((a) => h("li", null, `${a.libelle} : ${nb(a.valeur)}. ${a.explication || ""}`)))));
  }
}

// ---------- Q1 : le merch rapporte-t-il ? ----------
function q1(d) {
  const sec = document.getElementById("q1");
  const t = d.q1_synthese[0];
  const mois = d.q1_solde_mensuel;
  let depuis = null;
  for (let i = mois.length - 1; i >= 0 && mois[i].solde_cumule_ht >= 0; i--) depuis = mois[i].mois;
  const reponse = t.solde_ht >= 0
    ? `Oui. Depuis ${moisLong(depuis)}, les ventes ont remboursé tous les achats.`
    : `Pas encore : il manque ${eur.format(-t.solde_ht)} de ventes pour rembourser les achats.`;
  sec.append(
    h("p", { class: "reponse" }, reponse),
    h("div", { class: "heros" },
      h("div", { class: "valeur" }, eurSigne.format(t.solde_ht)),
      h("div", { class: "libelle" }, `Ventes moins achats depuis le premier achat. La marge sur les articles vendus atteint ${eur.format(t.marge_ht)}, ` +
        `mais ${eur.format(t.stock_ht)} d'achats dorment encore en stock : ils ne redeviendront de l'argent que si ce stock se vend.`)),
    h("div", { class: "graphique", id: "graph-solde", role: "img",
      "aria-label": `Solde cumulé des ventes moins les achats, de ${moisLong(mois[0].mois)} à ${moisLong(mois[mois.length - 1].mois)} : ` +
        `de ${eur.format(mois[0].solde_cumule_ht)} à ${eur.format(mois[mois.length - 1].solde_cumule_ht)}.` }),
    tableauDonnees("Données mois par mois", [["Mois"], ["Ventes", 1], ["Achats", 1], ["Solde cumulé", 1]],
      mois.map((m) => [moisLong(m.mois), eur.format(m.ventes_ht), eur.format(m.achats_ht), eurSigne.format(m.solde_cumule_ht)])));
  const conteneur = sec.querySelector("#graph-solde");
  const dessiner = () => courbeSolde(conteneur, mois, d.fraicheur[0].date_extraction);
  dessiner();
  new ResizeObserver(() => dessiner()).observe(conteneur);
}

function pasRond(etendue, cible) {
  const brut = etendue / cible, p = 10 ** Math.floor(Math.log10(brut));
  return [1, 2, 2.5, 5, 10].map((k) => k * p).find((v) => v >= brut);
}

function courbeSolde(conteneur, mois, dateExtraction) {
  const W = Math.max(300, conteneur.clientWidth), H = 220;
  if (conteneur.dataset.largeur === String(W)) return;
  conteneur.dataset.largeur = W;
  const m = { h: 12, d: 64, b: 28, g: 52 };
  const v = mois.map((x) => x.solde_cumule_ht);
  const pas = pasRond(Math.max(...v, 0) - Math.min(...v, 0), 4);
  const ymin = Math.floor(Math.min(...v, 0) / pas) * pas, ymax = Math.ceil(Math.max(...v, 0) / pas) * pas;
  const x = (i) => m.g + (i * (W - m.g - m.d)) / (mois.length - 1);
  const y = (val) => m.h + ((ymax - val) / (ymax - ymin)) * (H - m.h - m.b);
  const svg = s("svg", { viewBox: `0 0 ${W} ${H}`, tabindex: "0", "aria-hidden": "true" });

  for (let t = ymin; t <= ymax + 1e-9; t += pas) {
    svg.append(s("line", { x1: m.g, x2: W - m.d, y1: y(t), y2: y(t), stroke: t === 0 ? couleur("--axe") : couleur("--grille"), "stroke-width": 1, "shape-rendering": "crispEdges" }),
      s("text", { x: m.g - 8, y: y(t) + 4, "text-anchor": "end", class: "graduation" }, nb(t)));
  }
  const saut = W < 520 ? 2 : 1;
  mois.forEach((mm, i) => {
    if (i % saut === 0 || i === mois.length - 1) {
      svg.append(s("text", { x: x(i), y: H - 8, "text-anchor": "middle", class: "graduation" }, moisCourt(mm.mois)));
    }
  });
  const chemin = v.map((val, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${y(val).toFixed(1)}`).join("");
  svg.append(s("path", { d: chemin, fill: "none", stroke: couleur("--serie-1"), "stroke-width": 2, "stroke-linejoin": "round", "stroke-linecap": "round" }));
  const n = v.length - 1;
  svg.append(s("circle", { cx: x(n), cy: y(v[n]), r: 4, fill: couleur("--serie-1"), stroke: couleur("--surface"), "stroke-width": 2 }),
    s("text", { x: x(n) + 10, y: y(v[n]) + 4, class: "etiquette-fin" }, eurSigne.format(v[n])));

  // Réticule : suit le pointeur et se cale sur le mois le plus proche.
  const reticule = s("line", { y1: m.h, y2: H - m.b, stroke: couleur("--axe"), "stroke-width": 1, visibility: "hidden" });
  const point = s("circle", { r: 4, fill: couleur("--serie-1"), stroke: couleur("--surface"), "stroke-width": 2, visibility: "hidden" });
  const zone = s("rect", { x: m.g, y: 0, width: W - m.g - m.d, height: H, fill: "transparent" });
  svg.append(reticule, point, zone);
  let courant = n;
  const afficher = (i, evt) => {
    courant = i;
    const mm = mois[i];
    reticule.setAttribute("x1", x(i)); reticule.setAttribute("x2", x(i)); reticule.setAttribute("visibility", "visible");
    point.setAttribute("cx", x(i)); point.setAttribute("cy", y(mm.solde_cumule_ht)); point.setAttribute("visibility", "visible");
    const partiel = i === n && dateExtraction.slice(0, 7) === mm.mois ? ` (au ${dateCourte(dateExtraction)})` : "";
    montrer(evt, moisLong(mm.mois) + partiel, [
      [eurSigne.format(mm.solde_cumule_ht), "solde cumulé", couleur("--serie-1")],
      [eur.format(mm.ventes_ht), "ventes du mois"],
      [eur.format(mm.achats_ht), "achats du mois"]]);
  };
  const masquer = () => { reticule.setAttribute("visibility", "hidden"); point.setAttribute("visibility", "hidden"); cacher(); };
  zone.addEventListener("pointermove", (e) => {
    const r = svg.getBoundingClientRect();
    const px = ((e.clientX - r.left) / r.width) * W;
    afficher(Math.max(0, Math.min(n, Math.round(((px - m.g) / (W - m.g - m.d)) * n))), e);
  });
  zone.addEventListener("pointerleave", masquer);
  svg.addEventListener("focus", (e) => afficher(courant, e));
  svg.addEventListener("blur", masquer);
  svg.addEventListener("keydown", (e) => {
    if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
      e.preventDefault();
      afficher(Math.max(0, Math.min(n, courant + (e.key === "ArrowRight" ? 1 : -1))), { currentTarget: svg, type: "key" });
    }
  });
  conteneur.replaceChildren(svg);
}

// ---------- Q2 : marge et stock par produit ----------
const dureeStock = (mois) => (mois === null ? "pas de vente" : mois >= 24 ? `${nb(Math.floor(mois / 12))} ans` : `${nb(Math.round(mois))} mois`);

function q2(d) {
  const sec = document.getElementById("q2");
  const p = d.q2_produits;
  const margeTotale = p.reduce((a, x) => a + x.marge_ht, 0);
  const top = p.slice(0, 3);
  const partTop = top.reduce((a, x) => a + x.marge_ht, 0) / margeTotale;
  const pire = [...p].sort((a, b) => (b.mois_de_stock ?? Infinity) - (a.mois_de_stock ?? Infinity))[0];
  const max = Math.max(...p.map((x) => Math.max(x.marge_ht, x.stock_ht)));
  sec.append(
    h("p", { class: "reponse" },
      `${top.map((x) => x.modele).join(", ")} font ${pct(partTop)} de la marge. ` +
      `${pire.modele} encombre : ${eur.format(pire.stock_ht)} de stock, soit ${dureeStock(pire.mois_de_stock)} de ventes au rythme actuel.`),
    defile(h("table", { class: "tableau-barres empile", style: "--cols:3" },
      h("thead", null, h("tr", null,
        h("th", { scope: "col" }, "Produit"),
        h("th", { scope: "col" }, "Marge réalisée"),
        h("th", { scope: "col" }, "Stock immobilisé"),
        h("th", { scope: "col", class: "nombre" }, "Le stock couvre"))),
      h("tbody", null, p.map((x) => {
        const ligne = h("tr", null,
          h("td", { class: "nom" }, x.modele),
          h("td", null, barre(x.marge_ht, max, eur.format(x.marge_ht))),
          h("td", null, barre(x.stock_ht, max, eur.format(x.stock_ht), "stock")),
          h("td", { class: "nombre" }, x.mois_de_stock === null || x.mois_de_stock > 12
            ? statut("attention", dureeStock(x.mois_de_stock)) : dureeStock(x.mois_de_stock)));
        survol(ligne, () => [x.modele, [
          [eur.format(x.marge_ht), `de marge sur ${nb(x.vendus)} vendus`, couleur("--serie-1")],
          [eur.format(x.stock_ht), `en stock (${nb(x.stock)} articles)`, couleur("--serie-2")],
          [nb(x.ventes_par_mois, 1), "ventes par mois depuis le lancement"]]]);
        return ligne;
      })))),
    h("p", { class: "note" }, "Marge et stock au coût d'achat, sur la même échelle. ",
      statut("attention", "plus d'un an"), " : le stock dépasse un an de ventes au rythme moyen depuis le lancement du produit."));
}

// ---------- Flop 5 ----------
function flop(d) {
  const sec = document.getElementById("flop");
  const f = d.q6_flop;
  const pire = f[0];
  const max = Math.max(1.2, ...f.map((x) => x.ventes_par_euro));
  const centimes = (v) => new Intl.NumberFormat("fr-FR", { style: "currency", currency: "EUR", minimumFractionDigits: 2 }).format(v);
  sec.append(
    h("p", { class: "reponse" },
      `${pire.modele} est le plus mauvais achat : ${eur.format(pire.ventes_ht)} de ventes pour ${eur.format(pire.achats_ht)} d'achats ` +
      `(${nb(pire.vendus)} vendus sur ${nb(pire.achetes)}).`),
    defile(h("table", { class: "tableau-barres empile", style: "--cols:2" },
      h("thead", null, h("tr", null,
        h("th", { scope: "col" }, "Produit"),
        h("th", { scope: "col" }, "Ventes pour 1 € d'achat"),
        h("th", { scope: "col" }, "Raison"))),
      h("tbody", null, f.map((x) => {
        const ligne = h("tr", null,
          h("td", { class: "nom" }, h("span", { class: "secondaire" }, `${x.rang}. `), x.modele),
          h("td", null, h("div", { class: "repere", style: `--seuil:${(1 / max).toFixed(4)}` },
            barre(x.ventes_par_euro, max, centimes(x.ventes_par_euro)))),
          h("td", null, x.raison, h("div", { class: "secondaire" },
            `${nb(x.vendus)} vendus sur ${nb(x.achetes)} achetés, lancé en ${jour(x.lancement).toLocaleDateString("fr-FR", { month: "long", year: "numeric" })}`)));
        survol(ligne, () => [x.modele, [
          [eur.format(x.ventes_ht), `de ventes pour ${eur.format(x.achats_ht)} d'achats`, couleur("--serie-1")],
          [pct(x.taux_ecoulement), "du stock acheté écoulé"],
          [x.taux_marge === null ? "–" : pct(x.taux_marge), "de marge sur le prix de vente"]]]);
        return ligne;
      })))),
    h("p", { class: "note" },
      "Les cinq produits qui ont rapporté le moins par euro dépensé chez le fournisseur. Le trait vertical marque 1 € : à gauche, l'achat n'est pas encore remboursé. " +
      "Raisons : aucune vente ; ventes trop faibles (moins de 30 % du stock acheté écoulé) ; marge trop faible (moins de 40 % du prix de vente) ; achat pas encore remboursé. " +
      "Un produit lancé récemment a eu moins de temps pour se vendre."));
}

// ---------- Q3 : réassort ----------
const libelleVariante = (x) => [x.modele, [x.couleur, x.taille].filter(Boolean).join(" ")].filter(Boolean).join(" · ");

function echeance(dateLimite, extraction) {
  if (!dateLimite) return "délai inconnu";
  const reste = joursEntre(extraction, dateLimite);
  return reste < 0 ? statut("critique", `en retard (${dateCourte(dateLimite)})`)
    : reste <= 21 ? statut("attention", dateCourte(dateLimite)) : dateCourte(dateLimite);
}

function q3(d) {
  const sec = document.getElementById("q3");
  const extraction = d.fraicheur[0].date_extraction;
  const lignes = d.q3_reassort;
  const { nb_variantes, date_horizon: horizon } = d.q3_contexte[0];
  const delaiConnu = d.q7_plan_tshirts.every((x) => x.delai_jours !== null);
  const prochain = d.prochain_evenement[0];

  if (!lignes.length) {
    sec.append(h("p", { class: "reponse" }, `Rien à recommander : le stock tient jusqu'au ${dateMoyenne(horizon)}.`));
    return;
  }
  const urgente = [...lignes].sort((a, b) => (a.commander_avant || a.date_rupture).localeCompare(b.commander_avant || b.date_rupture))[0];
  sec.append(h("p", { class: "reponse" },
    `${lignes.length} variante${lignes.length > 1 ? "s" : ""} manquer${lignes.length > 1 ? "ont" : "a"} avant le ${dateMoyenne(horizon)}. ` +
    (urgente.commander_avant
      ? `Première commande à passer chez ${urgente.fournisseur} avant le ${dateLongue(urgente.commander_avant)}.`
      : `Le premier manque est prévu le ${dateLongue(urgente.date_rupture)}.`)));

  const parFournisseur = new Map();
  for (const x of lignes) {
    if (!parFournisseur.has(x.fournisseur)) parFournisseur.set(x.fournisseur, []);
    parFournisseur.get(x.fournisseur).push(x);
  }
  const corps = h("tbody");
  for (const [fournisseur, liste] of parFournisseur) {
    const delai = liste[0].delai_jours;
    corps.append(h("tr", { class: "groupe" }, h("td", { colspan: 5 }, fournisseur,
      h("span", { class: "secondaire" }, delai !== null ? ` · livre en ${delai} jours` : " · délai de livraison inconnu"))));
    for (const x of liste) {
      corps.append(h("tr", null,
        h("td", { class: "nom" }, libelleVariante(x)),
        h("td", { class: "nombre" }, nb(x.stock)),
        h("td", { class: "nombre" }, dateCourte(x.date_rupture)),
        h("td", { class: "nombre" }, echeance(x.commander_avant, extraction)),
        h("td", { class: "nombre" }, nb(x.quantite_suggeree))));
    }
  }
  sec.append(
    h("p", { class: "secondaire" }, `Prochain événement : ${dateLongue(prochain.date)}, « ${prochain.theme} ».`),
    defile(h("table", { class: "empile", style: "--cols:4" },
      h("thead", null, h("tr", null,
        h("th", { scope: "col" }, "Article"),
        h("th", { scope: "col", class: "nombre" }, "En stock"),
        h("th", { scope: "col", class: "nombre" }, "Manque le"),
        h("th", { scope: "col", class: "nombre" }, "Commander avant"),
        h("th", { scope: "col", class: "nombre" }, "À commander"))),
      corps)),
    h("p", { class: "note" },
      `Les ${nb_variantes - lignes.length} autres variantes tiennent jusqu'au ${dateMoyenne(horizon)}. ` +
      "Hypothèse : chaque mois de l'année qui vient répète les ventes du même mois de l'année écoulée. " +
      "Manque le : événement du mois où le stock ne suffira plus (le 1er du mois s'il n'y a pas d'événement programmé). " +
      "Commander avant : cette date moins le délai de livraison du fournisseur. À commander : ce qui manquera sur le trimestre." +
      (delaiConnu ? "" : " Les délais fournisseurs manquent dans l'export Odoo : la date limite ne peut pas être calculée.")));
}

// ---------- Q7 : plan annuel des t-shirts ----------
function plan(d) {
  const sec = document.getElementById("plan");
  const p = d.q7_plan_tshirts;
  const extraction = d.fraicheur[0].date_extraction;
  const { annee_reference: ref, annee_plan: an } = p[0];
  const variantes = new Map();
  for (const x of p) {
    const cle = `${x.modele}|${x.couleur}|${x.taille}`;
    if (!variantes.has(cle)) variantes.set(cle, { ...x, trimestres: [] });
    variantes.get(cle).trimestres[x.trimestre - 1] = x;
  }
  const liste = [...variantes.values()];
  const somme = (l, f) => l.reduce((a, x) => a + f(x), 0);
  const parTrim = [1, 2, 3, 4].map((t) => somme(liste, (v) => v.trimestres[t - 1].a_commander));
  const aCommander = somme(parTrim, (x) => x);
  const achetes = somme(liste, (v) => v.achetes_annee_reference);
  const vendus = somme(liste, (v) => v.vendus_annee_reference);
  const stock = somme(liste, (v) => v.stock);
  const restant = stock + aCommander - vendus;
  const dateTrim = (t) => {
    const dates = liste.map((v) => v.trimestres[t - 1].commander_avant).filter(Boolean).sort();
    return dates[0] || null;
  };
  const NOMS = ["janv.–mars", "avr.–juin", "juil.–sept.", "oct.–déc."];

  sec.append(
    h("p", { class: "reponse" },
      `Si ${ref} se répète, il faudra commander ${nb(aCommander)} t-shirts en ${an}, contre ${nb(achetes)} achetés pour ${ref}. ` +
      `Le stock actuel (${nb(stock)}) couvre l'essentiel des ${nb(vendus)} ventes ; ` +
      `${nb(restant)} t-shirts resteraient invendus fin ${an} : ce sont eux, le surstock à ne pas racheter.`),
    defile(h("table", { class: "plan" },
      h("thead", null, h("tr", null,
        h("th", { scope: "col" }, "T-shirt"),
        h("th", { scope: "col", class: "nombre" }, "En stock"),
        [1, 2, 3, 4].map((t) => h("th", { scope: "col", class: "nombre" }, `T${t}`,
          h("span", { class: "detail" }, NOMS[t - 1]),
          parTrim[t - 1] && dateTrim(t) ? h("span", { class: "detail" }, "avant le ", dateCourte(dateTrim(t))) : null)),
        h("th", { scope: "col", class: "nombre" }, `Reste fin ${an}`))),
      h("tbody", null, [...new Set(liste.map((v) => v.modele))].flatMap((modele) => {
        const lot = liste.filter((v) => v.modele === modele);
        return [
          h("tr", { class: "groupe" }, h("td", { colspan: 7 }, modele)),
          ...lot.map((v) => {
            const reste = v.stock + somme(v.trimestres, (q) => q.a_commander) - somme(v.trimestres, (q) => q.besoin);
            const ligne = h("tr", null,
              h("td", null, `${v.couleur} ${v.taille}`),
              h("td", { class: "nombre" }, nb(v.stock)),
              v.trimestres.map((q) => h("td", { class: `nombre${q.a_commander ? " fort" : " vide"}` },
                q.a_commander ? nb(q.a_commander) : "–")),
              h("td", { class: "nombre" }, reste > 0 ? nb(reste) : "–"));
            survol(ligne, () => [`${modele} · ${v.couleur} ${v.taille}`, [
              [nb(v.achetes_annee_reference), `achetés pour ${ref}`],
              [nb(v.vendus_annee_reference), `vendus en ${ref}`],
              [v.trimestres.map((q) => nb(q.besoin)).join(" · "), "besoin par trimestre"]]]);
            return ligne;
          })];
      })),
      h("tfoot", null, h("tr", null,
        h("td", null, "Total"),
        h("td", { class: "nombre" }, nb(stock)),
        parTrim.map((n) => h("td", { class: "nombre" }, n ? nb(n) : "–")),
        h("td", { class: "nombre" }, nb(restant)))))),
    h("p", { class: "note" },
      `Commande de chaque trimestre = ce que le stock ne couvre plus, si chaque mois de ${an} vend exactement comme en ${ref}. ` +
      "Limite : l'ERP n'enregistre que les ventes réalisées. Un client reparti sans sa taille n'y laisse aucune trace : " +
      "les besoins des tailles en rupture en " + ref + " sont donc sous-estimés. " +
      `Les ventes de ${ref} s'arrêtent au ${dateMoyenne(extraction)} : fin décembre manque au calcul.`));
}

// ---------- Q4 : événements ----------
function q4(d) {
  const sec = document.getElementById("q4");
  const e = d.q4_evenements;
  const moyenne = e.reduce((a, x) => a + x.marge_ht, 0) / e.length;
  const meilleurs = [...e].sort((a, b) => b.marge_ht - a.marge_ht).filter((x) => x.marge_ht >= 1.3 * moyenne);
  const maxM = Math.max(...e.map((x) => x.marge_ht)), maxT = Math.max(...e.map((x) => x.taux_achat));
  const tauxMoyen = e.reduce((a, x) => a + x.taux_achat, 0) / e.length;
  // La cause n'est affirmée que si les données la montrent : taux d'achat au-dessus de la moyenne.
  const parTaux = meilleurs.length && meilleurs.every((x) => x.taux_achat > 1.2 * tauxMoyen);
  sec.append(
    h("p", { class: "reponse" },
      meilleurs.length
        ? `${meilleurs.map((x) => `${x.theme} (${eur.format(x.marge_ht)})`).join(" et ")} : ` +
          `le stand y rapporte bien plus que la moyenne de ${eur.format(moyenne)} par événement` +
          (parTaux ? `, parce qu'une plus grande part des présents achète (${nb(tauxMoyen * 100)} pour 100 en moyenne).` : ".")
        : `Le stand rapporte ${eur.format(moyenne)} par événement en moyenne, sans événement qui se détache.`),
    defile(h("table", { class: "tableau-barres empile", style: "--cols:2" },
      h("thead", null, h("tr", null,
        h("th", { scope: "col" }, "Événement"),
        h("th", { scope: "col" }, "Marge du stand"),
        h("th", { scope: "col" }, "Acheteurs pour 100 présents"))),
      h("tbody", null, e.map((x) => {
        const ligne = h("tr", null,
          h("td", { class: "nom" }, h("span", { class: "secondaire" }, dateCourte(x.date) + " · "), x.theme),
          h("td", null, barre(x.marge_ht, maxM, eur.format(x.marge_ht))),
          h("td", null, barre(x.taux_achat, maxT, nb(x.taux_achat * 100))));
        survol(ligne, () => [`${dateMoyenne(x.date)} · ${x.theme}`, [
          [eur.format(x.marge_ht), "de marge", couleur("--serie-1")],
          [nb(x.acheteurs), `acheteurs sur ${nb(x.presents)} présents`],
          [eur.format(x.ventes_ht), "de ventes"]]]);
        return ligne;
      })))),
    tableauDonnees("Données par événement", [["Événement"], ["Présents", 1], ["Acheteurs", 1], ["Ventes", 1], ["Marge", 1]],
      e.map((x) => [`${dateCourte(x.date)} · ${x.theme}`, nb(x.presents), nb(x.acheteurs), eur.format(x.ventes_ht), eur.format(x.marge_ht)])),
    h("p", { class: "note" }, "Présents : comptage de l'association (hors Odoo). Un acheteur = une facture du stand."));
}

// ---------- Q5 : saisons ----------
const SAISONS = ["Hiver", "Printemps", "Été", "Automne"];
const SEUILS = [0.5, 1, 2, 4];  // classes : ≤0,5 | ≤1 | ≤2 | ≤4 | >4 articles par événement
const classe = (v) => 1 + SEUILS.filter((t) => v > t).length;

function q5(d) {
  const sec = document.getElementById("q5");
  const prochain = d.prochain_evenement[0];
  const ordre = d.q2_produits.map((x) => x.modele);
  const cellule = new Map(d.q5_saisons.map((x) => [`${x.modele}|${x.saison}`, x]));
  const saison = prochain.saison;
  const aEmporter = d.q5_saisons.filter((x) => x.saison === saison && x.par_evenement >= 1)
    .sort((a, b) => b.par_evenement - a.par_evenement);
  sec.append(
    h("p", { class: "reponse" },
      `Pour le ${dateMoyenne(prochain.date)} (${saison.toLowerCase()}), prévoir surtout : ` +
      (aEmporter.length
        ? aEmporter.map((x) => `${x.modele} (${nb(Math.ceil(x.par_evenement))})`).join(", ") +
          ". Entre parenthèses : ventes moyennes d'un événement de la même saison, arrondies au-dessus."
        : "rien en particulier, aucun article ne dépasse un exemplaire vendu par événement à cette saison.")),
    defile(h("table", { class: "chaleur" },
      h("thead", null, h("tr", null,
        h("th", { scope: "col" }, "Produit"),
        SAISONS.map((sa) => h("th", { scope: "col", class: `saison${sa === saison ? " prochaine" : ""}` }, sa,
          sa === saison ? h("span", null, "prochain événement") : null)))),
      h("tbody", null, ordre.map((modele) => h("tr", null,
        h("td", { class: "nom" }, modele),
        SAISONS.map((sa) => {
          const c = cellule.get(`${modele}|${sa}`);
          if (!c) return h("td", { class: "cellule vide", title: "pas encore lancé à cette saison" }, "–");
          const td = h("td", { class: `cellule ${c.par_evenement > 0 ? "c" + classe(c.par_evenement) : "vide"}` },
            nb(c.par_evenement, Number.isInteger(c.par_evenement) ? 0 : 1));
          survol(td, () => [`${modele} · ${sa}`, [
            [nb(c.par_evenement, 1), "vendus par événement"],
            [nb(c.vendus), `vendus en ${c.nb_evenements} événement${c.nb_evenements > 1 ? "s" : ""}`]]]);
          return td;
        })))))),
    h("div", { class: "echelle", "aria-hidden": "true" }, "Articles vendus au stand par événement :",
      ["0,5", "1", "2", "4", "plus"].map((t, i) => h("span", { class: `case c${i + 1}` }, i < 4 ? `≤ ${t}` : `> 4`))),
    h("p", { class: "note" }, "Moyenne des événements de chaque saison tenus après le lancement du produit. « – » : produit pas encore lancé."));
}

// ---------- chargement ----------
fetch("donnees.json", { cache: "no-store" })
  .then((r) => { if (!r.ok) throw new Error(r.status); return r.json(); })
  .then((d) => { entete(d); q1(d); q2(d); flop(d); q3(d); plan(d); q4(d); q5(d); })
  .catch((err) => {
    document.getElementById("fraicheur").textContent = `Impossible de charger les données (${err.message}).`;
    console.error(err);
  });
