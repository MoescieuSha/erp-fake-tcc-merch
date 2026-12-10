# Tableau de bord du merch

Site statique (HTML, CSS, JavaScript, sans dépendance) servi par un **Worker Cloudflare**.
Chaque `git push` sur `main` le redéploie automatiquement.

```
Odoo ──export xlsx──▶ donnees/extractions/AAAA-MM-JJ/
                         │  etl.py (Python + DuckDB)
                         ▼
                   entrepôt merch.duckdb ── restitution.sql : une vue par question
                         │  exporter_json.py
                         ▼
                   public/donnees.json ──git push──▶ GitHub ──▶ Cloudflare Workers Builds ──▶ lien public
```

Le site ne lit que `public/donnees.json` : il ne voit ni Odoo ni l'entrepôt.
Le fichier ne contient que des agrégats (aucun nom de client) : il peut être publié.

## Contenu

- `public/` : le site. `donnees.json` est **généré**, ne pas le modifier à la main.
- `wrangler.jsonc` : configuration du Worker (un Worker sans code qui sert `public/`).
- `publier.ps1` : ETL → JSON → commit → push, en une commande.

## Mise en place (une seule fois)

1. **Créer un dépôt vide sur GitHub** (privé de préférence), par exemple `merch-tableau-de-bord`,
   sans README ni licence.
2. **Le relier à ce dossier** :
   ```powershell
   git remote add origin https://github.com/<votre-compte>/merch-tableau-de-bord.git
   ```
3. **Première publication** : `.\publier.ps1` (fait le premier commit et le premier push).
   Si Windows refuse d'exécuter le script (« l'exécution de scripts est désactivée ») :
   `powershell -ExecutionPolicy Bypass -File .\publier.ps1`, ou une fois pour toutes
   `Set-ExecutionPolicy -Scope CurrentUser RemoteSigned`.
4. **Connecter Cloudflare au dépôt** : tableau de bord Cloudflare > *Workers & Pages* > *Create*
   > *Import a repository* > autoriser GitHub > choisir le dépôt. Réglages :
   - nom du projet : `merch-tableau-de-bord` (doit être celui de `wrangler.jsonc`) ;
   - commande de build : vide ;
   - commande de déploiement : `npx wrangler deploy` (valeur proposée).

   Cloudflare déploie et donne l'adresse : `https://merch-tableau-de-bord.<votre-sous-domaine>.workers.dev`.

## Mettre les chiffres à jour

1. Dans Odoo, refaire les 3 exports dans un nouveau dossier `donnees/extractions/AAAA-MM-JJ/`.
2. `.\publier.ps1`

Le script s'arrête sans rien publier si l'ETL échoue. Les alertes des contrôles ne bloquent pas :
elles s'affichent en tête du tableau de bord, pour que le lecteur sache ce que valent les chiffres.

## Aperçu local

```powershell
python -m http.server 8765 --directory public    # puis http://localhost:8765
```
ou, avec Node : `npm install` puis `npm run dev` (simulation locale du Worker).

## Confidentialité

L'adresse `workers.dev` est publique : quiconque a le lien voit le tableau de bord.
Pour le réserver à des personnes précises : Cloudflare *Zero Trust* > *Access* > protéger l'application
(connexion par code reçu par e-mail, gratuit jusqu'à 50 utilisateurs).
