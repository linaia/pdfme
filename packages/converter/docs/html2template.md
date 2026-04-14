# html2template - Convertir un template HTML en template pdfme

## Qu'est-ce que html2template ?

`html2template` est un outil Node.js qui convertit automatiquement un fichier HTML (typiquement un template wkhtmltopdf) en template JSON pdfme.

Il utilise Puppeteer (Chrome headless) pour rendre le HTML, puis extrait la position, la taille et le style de chaque element visible pour generer un template pdfme avec positionnement absolu en millimetres.

## Prerequis

- **Node.js** >= 20.20
- **Puppeteer** installe dans votre projet

```bash
npm install puppeteer
npm install @pdfme/converter
```

## Utilisation rapide

```typescript
import {html2template} from '@pdfme/converter';
import {readFileSync, writeFileSync} from 'fs';

// 1. Lire le HTML compile (EJS deja resolu avec les donnees)
const html = readFileSync('mon-template.html', 'utf-8');

// 2. Convertir en template pdfme
const result = await html2template(html);

// 3. Sauvegarder le template JSON
writeFileSync('template.json', JSON.stringify(result.template, null, 2));
```

## Guide pas a pas : migrer un template wkhtmltopdf

### Etape 1 : Compiler le HTML avec des donnees exemples

Si votre template utilise un moteur de template (EJS, Handlebars, etc.), compilez-le d'abord avec des donnees representant un cas reel.

**Avant (template EJS) :**

```html
<h1>Jeu concours <%= data.Nom %></h1>
<p>du <%= data.DateDebut %> au <%= data.DateFin %></p>
```

**Apres (HTML compile) :**

```html
<h1>Jeu concours Super Loto</h1>
<p>du 01/01/2025 au 31/12/2025</p>
```

Vous pouvez compiler avec EJS en Node.js :

```typescript
import ejs from 'ejs';
import {readFileSync} from 'fs';

const template = readFileSync('mon-template.ejs', 'utf-8');
const html = ejs.render(template, {
  data: {
    Nom: 'Super Loto',
    DateDebut: '01/01/2025',
    DateFin: '31/12/2025',
  },
  APP_URL: 'https://mon-site.com',
  APP_URL_STATIC: 'https://mon-site.com/static',
});
```

### Etape 2 : Inclure le CSS

Le convertisseur a besoin du CSS pour calculer les positions. Deux options :

**Option A : CSS inline dans le HTML**

Si votre HTML inclut deja `<link>` vers des fichiers CSS accessibles (URLs absolues), Puppeteer les chargera automatiquement.

**Option B : Injecter le CSS via l'option `css`**

Si vos fichiers CSS sont locaux, lisez-les et passez-les en option :

```typescript
const css = readFileSync('pdf.css', 'utf-8');
const normalize = readFileSync('normalize.css', 'utf-8');

const result = await html2template(html, {
  css: [normalize, css],
});
```

### Etape 3 : Declarer les variables dynamiques

Pour que le convertisseur transforme les valeurs compilees en variables pdfme `{NomVariable}`, fournissez un mapping `variables` :

```typescript
const result = await html2template(html, {
  variables: {
    Nom: 'Super Loto',
    DateDebut: '01/01/2025',
    DateFin: '31/12/2025',
    Description: 'Tentez votre chance...',
  },
});
```

Le convertisseur va :

- Chercher `"Super Loto"` dans le texte extrait et le remplacer par `{Nom}`
- Chercher `"01/01/2025"` et le remplacer par `{DateDebut}`
- etc.

Si un element de texte contient **plusieurs variables**, il sera automatiquement converti en schema `multiVariableText`.

**Variables detectees** : `result.variables` contient la liste des variables effectivement trouvees dans le HTML.

```typescript
console.log(result.variables);
// ["Nom", "DateDebut", "DateFin"]
```

### Etape 4 : Ajuster le resultat dans le Designer pdfme

Le template genere est un point de depart. Ouvrez-le dans le Designer pdfme pour :

- Renommer les schemas (`text_0`, `image_1`, ...) en noms significatifs
- Ajuster les positions et tailles si necessaire
- Ajouter des elements statiques (headers, footers)
- Configurer les styles fins (polices, alignements)

## Reference API

### `html2template(html, options?)`

Convertit une chaine HTML en template pdfme.

**Parametres :**

| Parametre | Type                   | Description                               |
| --------- | ---------------------- | ----------------------------------------- |
| `html`    | `string`               | HTML compile (EJS/Handlebars deja resolu) |
| `options` | `Html2TemplateOptions` | Options de conversion (optionnel)         |

**Retour :** `Promise<Html2TemplateResult>`

### Html2TemplateOptions

| Option      | Type                                | Defaut                             | Description                              |
| ----------- | ----------------------------------- | ---------------------------------- | ---------------------------------------- |
| `pageSize`  | `{ width: number, height: number }` | `{ width: 210, height: 297 }` (A4) | Taille de la page en mm                  |
| `padding`   | `[top, right, bottom, left]`        | `[10, 10, 10, 10]`                 | Marges de la page en mm                  |
| `css`       | `string[]`                          | `undefined`                        | CSS additionnel a injecter               |
| `variables` | `Record<string, string>`            | `undefined`                        | Map nom de variable vers valeur compilee |

### Html2TemplateResult

| Champ       | Type       | Description                                |
| ----------- | ---------- | ------------------------------------------ |
| `template`  | `Template` | Template pdfme pret a l'emploi             |
| `variables` | `string[]` | Liste des variables detectees dans le HTML |

### Tailles de page courantes

| Format | Dimensions (mm)                   |
| ------ | --------------------------------- |
| A3     | `{ width: 297, height: 420 }`     |
| A4     | `{ width: 210, height: 297 }`     |
| A5     | `{ width: 148, height: 210 }`     |
| Letter | `{ width: 215.9, height: 279.4 }` |
| Legal  | `{ width: 215.9, height: 355.6 }` |

## Comment fonctionne la conversion

### Detection automatique des elements

Le convertisseur parcourt le DOM rendu et classifie chaque element visible :

| Element HTML                    | Schema pdfme      | Condition de detection                              |
| ------------------------------- | ----------------- | --------------------------------------------------- |
| `<img>`                         | `image`           | Balise `<img>` avec attribut `src`                  |
| `<svg>`                         | `svg`             | Balise `<svg>`                                      |
| `<table>`                       | `table`           | Balise `<table>` avec `<thead>` / `<tbody>`         |
| `<input type="checkbox">`       | `checkbox`        | Input de type checkbox                              |
| `.checkbox-box`                 | `checkbox`        | Div avec classe `checkbox-box`                      |
| `.field-input`                  | `text` (editable) | Div avec classe `field-input`, `readOnly: false`    |
| `<hr>`                          | `line`            | Balise `<hr>`                                       |
| Element fin avec bordure        | `line`            | Hauteur <= 3px avec `border-bottom`                 |
| Conteneur avec fond/bordure     | `rectangle`       | Div sans texte, avec `background-color` ou `border` |
| `<h1>` ... `<h6>`, `<p>`, texte | `text`            | Element feuille contenant du texte                  |

### Proprietes CSS extraites

Pour chaque element texte, le convertisseur extrait :

- **fontSize** : taille de police (convertie de px en pt)
- **fontColor** : couleur du texte (convertie en hex)
- **alignment** : alignement (`left`, `center`, `right`)
- **backgroundColor** : couleur de fond si presente

### Pagination

Si le HTML est plus haut qu'une page A4, le convertisseur decoupe automatiquement le contenu en plusieurs pages. Chaque element est assigne a la page ou se trouve son centre vertical.

### Conversion des unites

- Le viewport Puppeteer est configure aux dimensions exactes de la page (ex: 794 x 1123 px pour A4 a 96dpi)
- Les positions et tailles sont converties de pixels en millimetres : `1px = 0.2646mm`
- Les tailles de police sont converties de px en pt : `1pt = 1.333px`

## Exemples

### Conversion basique

```typescript
import {html2template} from '@pdfme/converter';

const result = await html2template(`
  <html>
  <body>
    <h1 style="font-size: 24px; color: #333;">Mon Document</h1>
    <p style="color: #666;">Contenu du document</p>
    <img src="data:image/png;base64,iVBOR..." width="200" />
  </body>
  </html>
`);

// result.template contient :
// {
//   basePdf: { width: 210, height: 297, padding: [10,10,10,10] },
//   schemas: [[
//     { type: "text", name: "text_0", content: "Mon Document", fontSize: 18, ... },
//     { type: "text", name: "text_1", content: "Contenu du document", ... },
//     { type: "image", name: "image_2", content: "data:image/png;base64,iVBOR...", ... }
//   ]]
// }
```

### Template avec variables (migration EJS)

```typescript
import ejs from 'ejs';
import {html2template} from '@pdfme/converter';
import {readFileSync, writeFileSync} from 'fs';

// Donnees exemples
const data = {
  Nom: 'Dupont',
  Prenom: 'Jean',
  DateDebut: '15/03/2025',
  DateFin: '15/06/2025',
};

// Compiler le template EJS
const ejsTemplate = readFileSync('template.ejs', 'utf-8');
const html = ejs.render(ejsTemplate, {data});

// Convertir avec detection des variables
const result = await html2template(html, {
  css: [readFileSync('styles.css', 'utf-8')],
  variables: data,
});

console.log('Variables detectees:', result.variables);
// ["Nom", "Prenom", "DateDebut", "DateFin"]

// Le texte "Bonjour Dupont Jean" devient "Bonjour {Nom} {Prenom}"

// Sauvegarder
writeFileSync('template.json', JSON.stringify(result.template, null, 2));
```

### Format A5 paysage

```typescript
const result = await html2template(html, {
  pageSize: {width: 210, height: 148}, // A5 paysage
  padding: [5, 5, 5, 5],
});
```

### Utiliser le template genere avec pdfme

```typescript
import {generate} from '@pdfme/generator';
import {readFileSync, writeFileSync} from 'fs';

// Charger le template genere
const template = JSON.parse(readFileSync('template.json', 'utf-8'));

// Generer un PDF avec des donnees dynamiques
const pdf = await generate({
  template,
  inputs: [
    {
      text_0: 'Titre personnalise',
      text_1: 'Contenu personnalise',
    },
  ],
});

writeFileSync('output.pdf', pdf);
```

## Bonnes pratiques

### Preparer le HTML

- **Inlinez le CSS critique** dans le HTML ou fournissez-le via l'option `css`
- **Utilisez des donnees representant un cas reel** pour la compilation EJS : les positions dependent du contenu
- **Evitez le JavaScript dynamique** dans le template : le convertisseur attend un HTML statique
- **Convertissez les images en base64** si elles ne sont pas accessibles via URL

### Optimiser le resultat

- **Renommez les schemas** : `text_0` n'est pas tres parlant, preferez `titre`, `description`, etc.
- **Ajoutez des `staticSchema`** pour les elements qui se repetent sur chaque page (header, footer, numero de page)
- **Configurez `dynamicFontSize`** sur les champs dont le contenu varie en longueur
- **Verifiez les polices** : le convertisseur utilise la police par defaut de pdfme (Roboto). Ajoutez vos polices personnalisees dans la configuration pdfme

### Gestion des variables

- Fournissez des **valeurs uniques** pour chaque variable afin d'eviter les ambiguites de substitution
- Les valeurs les plus longues sont substituees en premier pour eviter les remplacements partiels
- Si une variable n'est pas detectee, verifiez qu'elle apparait bien dans le texte visible du HTML rendu

## Limites connues

- **Node.js uniquement** : utilise Puppeteer, pas disponible dans le navigateur
- **HTML statique** : le HTML doit etre pre-compile (EJS/Handlebars resolu avant la conversion)
- **Positionnement approximatif** : le layout CSS flow est converti en positions absolues, des ajustements manuels peuvent etre necessaires
- **Pas de web fonts** : Puppeteer utilise les polices systeme, le rendu peut differer de la production
- **Pas de `@media print`** : les styles d'impression CSS ne sont pas appliques automatiquement (injectez-les via `css`)
- **Schemas nommes generiquement** : les noms `text_0`, `image_1` doivent etre renommes manuellement
