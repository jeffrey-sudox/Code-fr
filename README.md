# Codes : consultation hors ligne des codes du droit français

Cette appli web s'installe sur un téléphone comme une application. Elle propose :

- **tous les codes en vigueur**, consultables sans connexion une fois téléchargés ;
- une **recherche** par mots (« responsabilité du fait des choses »), par expression exacte entre guillemets (« "bail commercial" ») ou par numéro d'article (« L1237-19 », « art. 1240 ») ;
- la **mise à jour automatique** : chaque nuit, les modifications publiées par la DILA sont appliquées, et l'appli télécharge les codes modifiés quand vous l'ouvrez ;
- des favoris, la navigation dans le plan de chaque code, le partage d'un article et un lien vers Légifrance.

Les textes viennent de la base LEGI de la DILA (Légifrance), publiée en open data sous Licence Ouverte 2.0. Il s'agit d'une application non officielle : en cas de doute, la version publiée sur Légifrance fait foi.

---

## Mise en place (une seule fois, environ 15 minutes)

Tout se fait dans le navigateur. Les écrans de GitHub sont en anglais : les noms des boutons sont donc indiqués en anglais.

### 1. Créer un compte GitHub

Allez sur **github.com** et touchez **Sign up**. Le compte gratuit suffit. Votre nom d'utilisateur fera partie de l'adresse de l'appli : choisissez-le simple, par exemple `marie-dupont`.

### 2. Créer un dépôt

1. Une fois connecté, touchez le **+** en haut à droite, puis **New repository**.
2. Dans **Repository name**, écrivez `codes`.
3. Laissez **Public** coché. C'est nécessaire pour que la publication soit gratuite. Les textes de loi sont publics, et rien de personnel n'est publié.
4. Touchez **Create repository**.

### 3. Déposer les fichiers

1. Décompressez l'archive `codes-pwa.zip` que Claude vous a fournie. Sur Android, l'appli « Fichiers » le fait : touchez l'archive, puis « Extraire ».
2. Sur la page du dépôt, touchez le lien **uploading an existing file**. Si vous ne le voyez pas, passez par **Add file**, puis **Upload files**.
3. Sélectionnez **tous les fichiers** du dossier décompressé (il y en a 9).
4. Touchez **Commit changes** en bas de la page.

### 4. Ranger le fichier de mise à jour à sa place

Pour fonctionner, GitHub exige que ce fichier se trouve dans un dossier précis.

1. Dans la liste des fichiers du dépôt, touchez `workflow-maj.yml`.
2. Touchez le **crayon** (Edit this file).
3. En haut, dans la case du nom du fichier, effacez `workflow-maj.yml` et écrivez exactement :
   `.github/workflows/maj.yml`
   Chaque `/` crée un dossier : c'est normal que la case se découpe en plusieurs morceaux.
4. Touchez **Commit changes…**, puis encore **Commit changes**.

### 5. Activer la publication

1. Touchez **Settings** (l'onglet avec un engrenage, en haut du dépôt ; sur téléphone, il peut être caché derrière « … »).
2. Dans le menu, touchez **Pages**.
3. Sous **Build and deployment**, dans **Source**, choisissez **GitHub Actions**.

### 6. Lancer la première mise à jour

1. Touchez l'onglet **Actions**. Si un message demande d'activer les workflows, touchez le bouton vert pour confirmer.
2. Dans la liste de gauche, touchez **Mise à jour des codes**.
3. Touchez **Run workflow**, puis le bouton vert **Run workflow**.
4. Patientez. La première fois, il faut télécharger et convertir toute la base de la DILA, ce qui prend **entre 30 minutes et 1 heure**. Vous pouvez fermer la page pendant ce temps. Quand c'est terminé, une **coche verte** ✓ apparaît.

Ensuite, la mise à jour se lance **toute seule chaque nuit** et ne prend que quelques minutes.

### 7. Installer l'appli sur le téléphone

L'adresse de votre appli est :

**`https://VOTRE-NOM-UTILISATEUR.github.io/codes/`**

Elle est aussi affichée dans **Settings** → **Pages**.

- **Android (Chrome)** : ouvrez l'adresse, touchez le menu **⋮**, puis **Installer l'application** ou **Ajouter à l'écran d'accueil**.
- **iPhone (Safari)** : ouvrez l'adresse, touchez **Partager**, puis **Sur l'écran d'accueil**.

Ouvrez l'appli et touchez **Tout télécharger**, de préférence en Wi-Fi : l'ensemble des codes pèse de l'ordre de 100 Mo (le chiffre exact s'affiche dans l'appli). Vous pouvez aussi choisir seulement certains codes dans l'onglet **Téléchargements**.

---

## Au quotidien

- **Mises à jour** : rien à faire. Les nouvelles versions sont préparées chaque nuit, et l'appli télécharge seulement les codes modifiés quand vous l'ouvrez avec une connexion. L'onglet **Téléchargements** indique la date des textes.
- **Hors connexion** : tout fonctionne (consultation, recherche, favoris), avec les textes du dernier téléchargement.
- **iPhone** : Safari peut effacer les données d'une appli qui n'a pas été ouverte depuis plusieurs semaines. Il suffit alors de retélécharger les codes.

## En cas de problème

- **Une croix rouge ✗ dans l'onglet Actions** : touchez la ligne concernée pour voir le détail, puis faites une capture d'écran et envoyez-la à Claude. Si c'est une erreur de réseau, elle se corrige souvent toute seule la nuit suivante.
- **Repartir de zéro** : dans **Actions** → **Mise à jour des codes** → **Run workflow**, cochez « Tout reconstruire » avant de lancer.
- **Ne supprimez pas** la « release » nommée *Base interne de mise à jour* : c'est le fichier qui permet les mises à jour quotidiennes. Si elle disparaît, la tâche suivante reconstruit tout, ce qui prend plus de temps.
- Le fichier `ETAT.md` du dépôt indique la date de la dernière mise à jour réussie.

## Contenu du projet

| Fichier | Rôle |
|---|---|
| `index.html`, `app.js` | l'appli elle-même |
| `sw.js`, `manifest.webmanifest`, `icone-*.png` | ce qui la rend installable et utilisable hors ligne |
| `maj.py` | le programme qui convertit chaque nuit la base LEGI en fichiers pour l'appli |
| `.github/workflows/maj.yml` | la tâche planifiée qui lance `maj.py` et publie le site |
