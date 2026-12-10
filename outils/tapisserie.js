// Génère public/tapisserie.svg : grille 12 × 12 décalée, positions et rotations aléatoires,
// jamais deux émojis identiques côte à côte (gauche, dessus). Usage : node tapisserie.js <chemin_sortie>
const fs = require("fs");
// Poids du tirage : chope et pizza nettement plus fréquentes que le CD-ROM, l'ordinateur portable et le visage mort de rire
// (la règle « jamais deux identiques côte à côte » limite l'effet des poids).
const POIDS = { "🍺": 8, "🍕": 8, "💿": 1, "💻": 1, "😂": 1 };
const EMOJIS = Object.keys(POIDS);
const N = 12, CASE = 100, T = N * CASE, JIT = 14, BORD = 70;
let graine = 20261210;
const alea = () => ((graine = (graine * 1103515245 + 12345) % 2147483648) / 2147483648);
const choix = [];
const lignes = [];
for (let r = 0; r < N; r++) {
  choix[r] = [];
  for (let c = 0; c < N; c++) {
    const interdits = new Set([choix[r][c - 1], choix[r - 1]?.[c], c === N - 1 ? choix[r][0] : null, r === N - 1 ? choix[0][c] : null]);
    const possibles = EMOJIS.filter((e) => !interdits.has(e));
    let tirage = alea() * possibles.reduce((a, e) => a + POIDS[e], 0), e = possibles[0];
    for (const p of possibles) { tirage -= POIDS[p]; if (tirage < 0) { e = p; break; } }
    choix[r][c] = e;
    const x = CASE / 2 + c * CASE + (r % 2 ? CASE / 2 : 0) + (alea() * 2 - 1) * JIT;
    const y = CASE / 2 + r * CASE + (alea() * 2 - 1) * JIT;
    const rot = Math.round((alea() * 2 - 1) * 45);
    // Un émoji qui déborde d'un bord du motif est redessiné au bord opposé : pas de coupure au raccord.
    const dxs = x > T - BORD ? [0, -T] : x < BORD ? [0, T] : [0];
    const dys = y > T - BORD ? [0, -T] : y < BORD ? [0, T] : [0];
    for (const dx of dxs) for (const dy of dys) {
      lignes.push(`    <text transform="translate(${(x + dx).toFixed(0)} ${(y + dy).toFixed(0)}) rotate(${rot})">${e}</text>`);
    }
  }
}
fs.writeFileSync(process.argv[2], `<svg xmlns="http://www.w3.org/2000/svg" width="${T}" height="${T}" viewBox="0 0 ${T} ${T}">
  <!-- Motif de fond hors du tableau de bord : émojis Unicode standard (chope, pizza, CD-ROM, ordinateur portable, mort de rire).
       Généré avec des positions et rotations aléatoires (graine fixe). -->
  <g font-family="'Segoe UI Emoji','Apple Color Emoji','Noto Color Emoji',sans-serif" font-size="88" opacity="0.24" text-anchor="middle" dominant-baseline="central">
${lignes.join("\n")}
  </g>
</svg>
`);
console.log(`${lignes.length} émojis -> ${process.argv[2]}`);
