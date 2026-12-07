# DentaClinic

Application web de gestion d'un cabinet dentaire, construite avec Next.js,
React, TypeScript et MariaDB.

## Démarrage rapide

1. Installer les dépendances : `npm install`
2. Configurer `.env.local` avec `DATABASE_URL`, `JWT_SECRET` et `PLATFORM_LOGIN_PATH`.
3. Lancer le serveur : `npm run dev`
4. Ouvrir `http://localhost:3000`

Sous Windows PowerShell, les commandes npm peuvent être lancées avec
`npm.cmd`.

## Portail super-admin

Le portail d’administration de la plateforme est séparé des comptes de cabinet.
Son formulaire de connexion est accessible uniquement via le chemin configuré
dans `PLATFORM_LOGIN_PATH` (chemin commençant par `/`, avec au moins 16 caractères
alphanumériques, `-` ou `_`). Choisir un chemin aléatoire, le conserver dans
`.env.local` et le configurer aussi dans l’environnement de production. L’ancienne
adresse `/platform/login` redirige vers la connexion cabinet et aucun lien public
ne révèle le nouveau chemin. Cette discrétion ne remplace pas l’authentification
super-admin. Le portail permet de gérer les cabinets, les
abonnements, les formules, les demandes de support, les paramètres généraux et
les rapports d’incidents/sauvegardes. Il ne donne aucun accès aux dossiers
patients. Les rapports d’infrastructure sont des événements enregistrés par un
opérateur ; ils ne déclenchent pas de sauvegardes et ne surveillent pas
automatiquement l’hébergeur.

Lors de la création d’un cabinet, le formulaire demande son gouvernorat (parmi
les 24 de Tunisie), son adresse et son téléphone. L’e-mail saisi pour le compte
du médecin principal est également enregistré comme e-mail du cabinet. Le pays
initialise ses préférences locales (devise, format de date et masque
téléphonique). Les coordonnées et préférences modifiées ensuite dans
« Paramètres » sont enregistrées par cabinet dans la base de données ; elles ne
sont pas partagées entre cabinets via le stockage du navigateur.

Le compte d’authentification est conservé dans `platform_admins`. Le script de
création ajoute aussi une ligne `SUPER_ADMIN` dans `users` avec `tenant_id`
NULL pour le registre global ; ce rôle n’est pas autorisé dans les API des
cabinets.

Créer le premier compte super-admin depuis un environnement serveur de confiance :

```powershell
node --env-file=.env.local scripts\create-platform-admin.mjs
```

Le mot de passe initial doit comporter au moins 12 caractères. Ne créez pas ce
compte dans un navigateur public et protégez l’accès à l’environnement qui
contient `DATABASE_URL` et `JWT_SECRET`.

Pour réactiver un compte super-admin existant et réinitialiser son mot de passe,
lancer la même commande avec `--reset-password` :

```powershell
node --env-file=.env.local scripts\create-platform-admin.mjs --reset-password
```

## Documentation développeur

Consulter le [guide développeur](./PROJECT_GUIDE.md) pour l'architecture, les
modules, les API, la base de données, les règles de sécurité, le stockage des
documents et les contrôles de validation.

## Commandes utiles

```bash
npm run dev
npm run lint
npm run build
npm run start
```
