'use strict';
/* Codes — consultation hors ligne des codes du droit français.
   Les données viennent de la base LEGI (DILA), converties chaque nuit par maj.py. */

// ------------------------------------------------------------------ outils

const $ = (sel) => document.querySelector(sel);

/** Petit constructeur d'éléments DOM (le texte n'est jamais interprété comme du HTML). */
function h(tag, attrs, ...enfants) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'class') el.className = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const e of enfants.flat()) {
    if (e == null || e === false) continue;
    el.append(e instanceof Node ? e : String(e));
  }
  return el;
}

const MOTS_VIDES_DEFAUT = `le la les un une des du de et ou au aux en dans par pour sur sous avec sans ce cet cette ces
se sa son ses leur leurs il ils elle elles qui que qu quoi dont ne pas est sont etre ete
lorsque lorsqu ainsi tout tous toute toutes autre autres meme dit dite dits dites ci
cas lui eux on nous vous si ni mais car entre aussi peut peuvent doit doivent fait faite`.split(/\s+/);
let MOTS_VIDES = new Set(MOTS_VIDES_DEFAUT);

const normaliser = (s) => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')
  .replace(/œ/g, 'oe').replace(/æ/g, 'ae');
const normNum = (s) => normaliser(s || '').replace(/[\s.*°]+/g, '');
const decouper = (s) => (normaliser(s).match(/[a-z0-9]+/g) || [])
  .filter((m) => m.length >= 2 && !MOTS_VIDES.has(m));

function texteBrut(html) {
  const t = document.createElement('textarea');
  t.innerHTML = (html || '').replace(/<(script|style)[\s\S]*?<\/\1>/gi, ' ').replace(/<br\s*\/?>/gi, ' ').replace(/<\/p>/gi, ' ').replace(/<[^>]+>/g, ' ');
  return t.value.replace(/\s+/g, ' ').trim();
}

const BALISES_PERMISES = new Set(['P', 'BR', 'TABLE', 'THEAD', 'TBODY', 'TFOOT', 'TR', 'TD', 'TH', 'CAPTION',
  'SUP', 'SUB', 'B', 'I', 'EM', 'STRONG', 'U', 'UL', 'OL', 'LI', 'DIV', 'SPAN', 'BLOCKQUOTE', 'PRE']);
const BALISES_SUPPRIMEES = new Set(['SCRIPT', 'STYLE', 'IFRAME', 'OBJECT', 'EMBED', 'LINK', 'META', 'FORM',
  'INPUT', 'BUTTON', 'TEXTAREA', 'SELECT', 'SVG', 'MATH', 'IMG', 'VIDEO', 'AUDIO']);

/** Transforme le HTML d'un article en nœuds sûrs (liste blanche de balises, aucun attribut sauf fusions). */
function nettoyer(html) {
  const doc = new DOMParser().parseFromString('<div>' + (html || '') + '</div>', 'text/html');
  const racine = doc.body.firstElementChild || doc.body;
  const copier = (noeud) => {
    if (noeud.nodeType === 3) return document.createTextNode(noeud.nodeValue);
    if (noeud.nodeType !== 1) return null;
    if (BALISES_SUPPRIMEES.has(noeud.tagName)) return null;
    const enfants = [...noeud.childNodes].map(copier).filter(Boolean);
    if (!BALISES_PERMISES.has(noeud.tagName)) {
      const f = document.createDocumentFragment();
      f.append(...enfants);
      return f;
    }
    const el = document.createElement(noeud.tagName);
    for (const a of ['colspan', 'rowspan']) {
      const v = noeud.getAttribute(a);
      if (v && /^\d{1,3}$/.test(v)) el.setAttribute(a, v);
    }
    el.append(...enfants);
    return el;
  };
  const f = document.createDocumentFragment();
  f.append(...[...racine.childNodes].map(copier).filter(Boolean));
  return f;
}

/** Normalise un texte en gardant la position de chaque caractère dans l'original. */
function normAvecCarte(s) {
  let n = '';
  const carte = [];
  for (let i = 0; i < s.length; i++) {
    for (const c of normaliser(s[i])) { n += c; carte.push(i); }
  }
  carte.push(s.length);
  return { n, carte };
}

function regexTermes(termes) {
  if (!termes || !termes.length) return null;
  const parts = termes.map((t) => t.mot.replace(/[^a-z0-9]/g, '') + (t.prefixe ? '[a-z0-9]*' : '(?![a-z0-9])'))
    .filter((p) => !p.startsWith('(') && !p.startsWith('['));
  if (!parts.length) return null;
  return new RegExp('(?<![a-z0-9])(?:' + parts.join('|') + ')', 'g');
}

/** Renvoie un fragment où les termes recherchés sont surlignés. */
function surligner(texte, re) {
  const f = document.createDocumentFragment();
  if (!re) { f.append(texte); return f; }
  const { n, carte } = normAvecCarte(texte);
  let pos = 0;
  re.lastIndex = 0;
  for (const m of n.matchAll(re)) {
    const debut = carte[m.index], fin = carte[m.index + m[0].length];
    if (debut > pos) f.append(texte.slice(pos, debut));
    f.append(h('mark', null, texte.slice(debut, fin)));
    pos = fin;
  }
  if (pos < texte.length) f.append(texte.slice(pos));
  return f;
}

function surlignerNoeuds(racine, re) {
  if (!re) return;
  const marcheur = document.createTreeWalker(racine, NodeFilter.SHOW_TEXT);
  const noeuds = [];
  while (marcheur.nextNode()) noeuds.push(marcheur.currentNode);
  for (const t of noeuds) {
    re.lastIndex = 0;
    if (re.test(normaliser(t.nodeValue))) t.replaceWith(surligner(t.nodeValue, re));
  }
}

function extrait(texte, re, longueur = 220) {
  if (!re) return texte.slice(0, longueur) + (texte.length > longueur ? '…' : '');
  const { n, carte } = normAvecCarte(texte);
  re.lastIndex = 0;
  const m = re.exec(n);
  let debut = 0;
  if (m) debut = Math.max(0, carte[m.index] - 70);
  if (debut > 0) { const esp = texte.indexOf(' ', debut); if (esp > 0 && esp - debut < 20) debut = esp + 1; }
  const morceau = texte.slice(debut, debut + longueur);
  const f = document.createDocumentFragment();
  if (debut > 0) f.append('…');
  f.append(surligner(morceau, re));
  if (debut + longueur < texte.length) f.append('…');
  return f;
}

const formatTaille = (o) => o > 1e6 ? (o / 1e6).toFixed(1).replace('.', ',') + ' Mo' : Math.max(1, Math.round(o / 1e3)) + ' Ko';
const formatJour = (j) => j ? new Date(j + 'T12:00:00').toLocaleDateString('fr-FR') : '';
const lienArticle = (c, art) => '#/a/' + c + '/' + (art.n ? encodeURIComponent(art.n) : '~' + art.i);

// ------------------------------------------------------------------ base locale (IndexedDB)

let _db;
function ouvrirDB() {
  if (!_db) {
    _db = new Promise((ok, ko) => {
      const r = indexedDB.open('codes-droit', 1);
      r.onupgradeneeded = () => {
        const d = r.result;
        d.createObjectStore('codes', { keyPath: 'id' });
        const a = d.createObjectStore('articles', { keyPath: ['c', 'i'] });
        a.createIndex('cn', ['c', 'n']);
        a.createIndex('a', 'a');
        const m = d.createObjectStore('mots', { keyPath: ['c', 'm'] });
        m.createIndex('m', 'm');
        d.createObjectStore('kv', { keyPath: 'k' });
      };
      r.onsuccess = () => ok(r.result);
      r.onerror = () => ko(r.error);
    });
  }
  return _db;
}
const req = (r) => new Promise((ok, ko) => { r.onsuccess = () => ok(r.result); r.onerror = () => ko(r.error); });
const finTx = (t) => new Promise((ok, ko) => {
  t.oncomplete = () => ok(); t.onerror = () => ko(t.error); t.onabort = () => ko(t.error || new Error('Transaction annulée'));
});
async function store(nom, mode = 'readonly') { return (await ouvrirDB()).transaction(nom, mode).objectStore(nom); }
async function kvLire(k, defaut) { const r = await req((await store('kv')).get(k)); return r ? r.v : defaut; }
async function kvEcrire(k, v) { const s = await store('kv', 'readwrite'); s.put({ k, v }); return finTx(s.transaction); }

const cacheCodes = new Map();
async function lireCode(id) {
  if (!cacheCodes.has(id)) cacheCodes.set(id, await req((await store('codes')).get(id)));
  return cacheCodes.get(id);
}
async function lireArticle(c, i) { return req((await store('articles')).get([c, i])); }
async function trouverArticle(c, cle) {
  if (cle.startsWith('~')) return lireArticle(c, Number(cle.slice(1)));
  return req((await store('articles')).index('cn').get([c, cle]));
}
async function codesInstalles() { return kvLire('installes', {}); }

// ------------------------------------------------------------------ téléchargement et mises à jour

async function telechargerJSON(url) {
  const r = await fetch(url, { cache: 'no-cache' });
  if (!r.ok) throw new Error('Erreur ' + r.status + ' sur ' + url);
  const octets = new Uint8Array(await r.arrayBuffer());
  let texte;
  if (octets[0] === 0x1f && octets[1] === 0x8b) {
    const flux = new Blob([octets]).stream().pipeThrough(new DecompressionStream('gzip'));
    texte = await new Response(flux).text();
  } else {
    texte = new TextDecoder().decode(octets);
  }
  return JSON.parse(texte);
}

async function installerCode(info) {
  const d = await telechargerJSON('donnees/' + info.fichier);
  const t = (await ouvrirDB()).transaction(['codes', 'articles', 'mots'], 'readwrite');
  const fin = finTx(t);
  const sA = t.objectStore('articles'), sM = t.objectStore('mots');
  sA.delete(IDBKeyRange.bound([d.id, -Infinity], [d.id, Infinity]));
  sM.delete(IDBKeyRange.bound([d.id, ''], [d.id, '￿']));
  d.articles.forEach((a, i) => sA.put({ c: d.id, i, n: a[0], h: a[1], s: a[2], a: a[3], d: a[4], no: a[5] || '' }));
  for (const [m, deltas] of Object.entries(d.index)) {
    const p = new Uint32Array(deltas.length);
    let v = 0;
    for (let k = 0; k < deltas.length; k++) { v += deltas[k]; p[k] = v; }
    sM.put({ c: d.id, m, p });
  }
  t.objectStore('codes').put({ id: d.id, titre: d.titre, v: info.v, racine: d.racine, sections: d.sections,
    nb: d.articles.length });
  await fin;
  cacheCodes.delete(d.id);
  const inst = await codesInstalles();
  inst[d.id] = { titre: d.titre, v: info.v, nb: d.articles.length, taille: info.taille };
  await kvEcrire('installes', inst);
}

async function supprimerCode(id) {
  const t = (await ouvrirDB()).transaction(['codes', 'articles', 'mots'], 'readwrite');
  t.objectStore('articles').delete(IDBKeyRange.bound([id, -Infinity], [id, Infinity]));
  t.objectStore('mots').delete(IDBKeyRange.bound([id, ''], [id, '￿']));
  t.objectStore('codes').delete(id);
  await finTx(t);
  cacheCodes.delete(id);
  const inst = await codesInstalles();
  delete inst[id];
  await kvEcrire('installes', inst);
}

function afficherEtat(texte, valeur, max) {
  const bloc = $('#etat');
  $('#etat-texte').textContent = texte || '';
  bloc.classList.toggle('visible', !!texte);
  const barre = $('#etat-barre');
  barre.hidden = valeur == null;
  if (valeur != null) { barre.max = max; barre.value = valeur; }
}

let synchroEnCours = null;
function synchroniser(options = {}) {
  if (!synchroEnCours) {
    synchroEnCours = (async () => {
      let index;
      try {
        afficherEtat('Recherche de mises à jour…');
        const r = await fetch('donnees/index.json?t=' + Date.now(), { cache: 'no-store' });
        if (!r.ok) throw new Error('index ' + r.status);
        index = await r.json();
        await kvEcrire('index', index);
      } catch (e) {
        index = await kvLire('index', null);
        afficherEtat(index ? 'Hors ligne : données du ' + formatJour(index.jour) : 'Pas de connexion. Réessayez plus tard.');
        setTimeout(() => afficherEtat(''), 4000);
        return;
      }
      if (index.motsVides) MOTS_VIDES = new Set(index.motsVides);
      const inst = await codesInstalles();
      const tout = (await kvLire('mode', '')) === 'tous';
      const distants = new Map(index.codes.map((c) => [c.id, c]));
      for (const id of Object.keys(inst)) if (!distants.has(id)) await supprimerCode(id);
      const aFaire = index.codes.filter((c) => (inst[c.id] && inst[c.id].v !== c.v) ||
        (!inst[c.id] && (tout || (options.ajouter || []).includes(c.id))));
      let erreurs = 0;
      for (let k = 0; k < aFaire.length; k++) {
        const c = aFaire[k];
        afficherEtat(`${inst[c.id] ? 'Mise à jour' : 'Téléchargement'} ${k + 1}/${aFaire.length} : ${c.titre}`, k, aFaire.length);
        try { await installerCode(c); } catch (e) { console.error(e); erreurs++; }
        rafraichirSiBesoin();
      }
      await kvEcrire('derniereVerif', Date.now());
      afficherEtat(erreurs ? `${erreurs} code(s) non téléchargé(s), nouvel essai à la prochaine ouverture.`
        : aFaire.length ? `Codes à jour au ${formatJour(index.jour)}` : '');
      setTimeout(() => afficherEtat(''), erreurs ? 8000 : 3000);
    })().finally(() => { synchroEnCours = null; rafraichirSiBesoin(); });
  }
  return synchroEnCours;
}

function rafraichirSiBesoin() {
  const r = (location.hash.slice(1) || '/').split('?')[0];
  if (r === '/' || r === '/gerer') router();
}

// ------------------------------------------------------------------ recherche

function analyserRequete(q) {
  const phrases = [...q.matchAll(/"([^"]+)"/g)].map((m) => (normaliser(m[1]).match(/[a-z0-9]+/g) || []).join(' '))
    .filter(Boolean);
  const bruts = normaliser(q).match(/[a-z0-9]+/g) || [];
  const finOuverte = !/[\s"]$/.test(q);
  const termes = [];
  const vus = new Set();
  bruts.forEach((m, k) => {
    const dernier = k === bruts.length - 1;
    if (MOTS_VIDES.has(m) || m.length < 2 || vus.has(m)) return;
    vus.add(m);
    termes.push({ mot: m, prefixe: dernier && finOuverte && m.length >= 3 && !/^\d+$/.test(m) });
  });
  let num = null;
  const candidat = q.trim().replace(/^art(icle)?s?\.?\s*/i, '');
  if (/\d/.test(candidat) && candidat.length <= 24 && /^[a-z]{0,3}\*?\.?\s*\d[\w\-.\s*]*$/i.test(candidat)) num = normNum(candidat);
  return { termes, phrases, num };
}

async function postings(mot, prefixe, code, limite = 50000) {
  const s = await store('mots');
  let lignes;
  if (code && !prefixe) { const r = await req(s.get([code, mot])); lignes = r ? [r] : []; }
  else if (code) lignes = await req(s.getAll(IDBKeyRange.bound([code, mot], [code, mot + '￿']), limite));
  else if (!prefixe) lignes = await req(s.index('m').getAll(IDBKeyRange.only(mot)));
  else lignes = await req(s.index('m').getAll(IDBKeyRange.bound(mot, mot + '￿'), limite));
  const res = new Map();
  for (const l of lignes) {
    let ens = res.get(l.c);
    if (!ens) { ens = new Set(); res.set(l.c, ens); }
    for (const i of l.p) ens.add(i);
  }
  return res;
}

/** Renvoie { numeros: [[code, i]], groupes: [[code, [i...]]] } triés par pertinence simple. */
async function rechercher(q, code) {
  const { termes, phrases, num } = analyserRequete(q);
  const res = { termes, numeros: [], groupes: [], total: 0 };
  if (num) {
    const exacts = await postings('#' + num, false, code);
    for (const [c, ens] of exacts) for (const i of ens) res.numeros.push([c, i]);
    if (!res.numeros.length && num.length >= 2) {
      const proches = await postings('#' + num + '-', true, code, 60);
      for (const [c, ens] of proches) for (const i of ens) res.numeros.push([c, i]);
    }
    res.numeros = res.numeros.slice(0, 60);
    if (res.numeros.length) { res.termes = []; return res; }
  }
  if (!termes.length) return res;
  const listes = [];
  for (const t of termes) listes.push(await postings(t.mot, t.prefixe, code));
  listes.sort((a, b) => taille(a) - taille(b));
  let courant = listes[0];
  for (const autre of listes.slice(1)) {
    const suivant = new Map();
    for (const [c, ens] of courant) {
      const ens2 = autre.get(c);
      if (!ens2) continue;
      const inter = new Set();
      for (const i of ens) if (ens2.has(i)) inter.add(i);
      if (inter.size) suivant.set(c, inter);
    }
    courant = suivant;
  }
  if (phrases.length) {
    const filtre = new Map();
    let controles = 0;
    for (const [c, ens] of courant) {
      const garde = [];
      for (const i of ens) {
        if (++controles > 4000) break;
        const art = await lireArticle(c, i);
        const t = ' ' + (normaliser(texteBrut(art.h)).match(/[a-z0-9]+/g) || []).join(' ') + ' ';
        if (phrases.every((p) => t.includes(' ' + p + ' '))) garde.push(i);
      }
      if (garde.length) filtre.set(c, new Set(garde));
    }
    courant = filtre;
  }
  res.groupes = [...courant].map(([c, ens]) => [c, [...ens].sort((a, b) => a - b)])
    .sort((a, b) => b[1].length - a[1].length);
  res.total = res.groupes.reduce((s, g) => s + g[1].length, 0);
  return res;
}
const taille = (m) => { let n = 0; for (const e of m.values()) n += e.size; return n; };

// ------------------------------------------------------------------ pages

const page = () => $('#page');
function titre(t, retour) {
  $('#titre').textContent = t;
  document.title = t === 'Codes' ? 'Codes' : t + ' — Codes';
  $('#retour').hidden = !retour;
}
function onglet(nom) {
  document.querySelectorAll('nav.bas a').forEach((a) => a.classList.toggle('actif', a.dataset.onglet === nom));
}
function vider() { const p = page(); p.replaceChildren(); return p; }

function champRecherche(code, valeur, auto) {
  const input = h('input', { type: 'search', placeholder: code ? 'Rechercher dans ce code' : 'Mot, expression ou n° d\'article',
    value: valeur || '', enterkeyhint: 'search', autocomplete: 'off', 'aria-label': 'Rechercher' });
  const form = h('form', { class: 'recherche', onsubmit: (e) => {
    e.preventDefault();
    if (input.value.trim()) location.hash = '#/r?' + new URLSearchParams({ q: input.value.trim(), ...(code ? { c: code } : {}) });
  } }, input);
  if (auto) setTimeout(() => input.focus(), 50);
  return { form, input };
}

async function pageAccueil() {
  titre('Codes'); onglet('codes');
  const p = vider();
  const inst = await codesInstalles();
  const ids = Object.keys(inst).sort((a, b) => normaliser(inst[a].titre).localeCompare(normaliser(inst[b].titre)));
  if (!ids.length) {
    const index = await kvLire('index', null);
    const total = index ? index.codes.reduce((s, c) => s + c.taille, 0) : 0;
    p.append(h('div', { class: 'carte' },
      h('h3', null, 'Bienvenue'),
      h('p', null, 'Pour consulter les codes sans connexion, téléchargez-les une première fois. ',
        'Ils se mettront ensuite à jour tout seuls à chaque ouverture de l\'appli.'),
      index ? h('p', { class: 'petit' }, `${index.codes.length} codes, ${formatTaille(total)} au total. Le Wi-Fi est conseillé.`) : null,
      h('div', { class: 'actions' },
        h('button', { class: 'bouton plein', disabled: !index, onclick: async () => {
          await kvEcrire('mode', 'tous');
          if (navigator.storage && navigator.storage.persist) navigator.storage.persist();
          synchroniser();
        } }, 'Tout télécharger'),
        h('a', { class: 'bouton', href: '#/gerer' }, 'Choisir les codes'))));
    if (!index) p.append(h('p', { class: 'aide' }, 'Connexion nécessaire pour le premier téléchargement.'));
    return;
  }
  p.append(champRecherche(null, '').form);
  p.append(h('ul', { class: 'liste' }, ids.map((id) => h('li', null,
    h('a', { href: '#/c/' + id }, h('div', { class: 'grand' }, inst[id].titre,
      h('div', { class: 'sous' }, inst[id].nb.toLocaleString('fr-FR') + ' articles')), h('span', { class: 'chevron' }, '›'))))));
}

function cheminSection(code, idx) {
  const chemin = [];
  while (idx >= 0) { chemin.unshift([idx, code.sections[idx][0]]); idx = code.sections[idx][1]; }
  return chemin;
}

async function lignesEnfants(code, enfants) {
  const ul = h('ul', { class: 'liste' });
  for (const e of enfants) {
    if (e < 0) {
      const k = -e - 1;
      ul.append(h('li', null, h('a', { href: `#/c/${code.id}/s/${k}` },
        h('div', { class: 'grand titre-section' }, code.sections[k][0]), h('span', { class: 'chevron' }, '›'))));
    } else {
      const art = await lireArticle(code.id, e);
      ul.append(h('li', null, h('a', { href: lienArticle(code.id, art) },
        h('div', { class: 'grand' }, 'Article ' + art.n, h('div', { class: 'sous' }, extrait(texteBrut(art.h), null, 90))),
        h('span', { class: 'chevron' }, '›'))));
    }
  }
  return ul;
}

async function pageCode(id) {
  onglet('codes');
  const code = await lireCode(id);
  if (!code) return pageIntrouvable('Ce code n\'est pas téléchargé.');
  titre(code.titre, true);
  const p = vider();
  p.append(champRecherche(id, '').form);
  p.append(await lignesEnfants(code, code.racine));
}

function carteArticle(code, art, re) {
  const texte = h('div', { class: 'texte' }, nettoyer(art.h));
  surlignerNoeuds(texte, re);
  return h('div', { class: 'article' },
    h('a', { class: 'num', href: lienArticle(code.id, art) }, 'Article ' + art.n, h('span', { class: 'chevron' }, '›')),
    texte,
    art.no ? h('details', { class: 'nota' }, h('summary', null, 'Nota'), h('div', null, nettoyer(art.no))) : null);
}

async function pageSection(id, k) {
  onglet('codes');
  const code = await lireCode(id);
  if (!code || !code.sections[k]) return pageIntrouvable('Section introuvable.');
  titre(code.titre, true);
  const p = vider();
  const chemin = cheminSection(code, k);
  p.append(h('div', { class: 'fil' }, h('a', { href: '#/c/' + id }, code.titre),
    chemin.slice(0, -1).map(([i, t]) => h('a', { href: `#/c/${id}/s/${i}` }, t))));
  p.append(h('h3', { class: 'section' }, code.sections[k][0]));
  const enfants = code.sections[k][2];
  const sous = enfants.filter((e) => e < 0);
  if (sous.length) p.append(await lignesEnfants(code, sous));
  const arts = enfants.filter((e) => e >= 0);
  if (sous.length && arts.length) p.append(h('h2', null, 'Articles'));
  let affiches = 0;
  const conteneur = h('div');
  p.append(conteneur);
  const suite = async () => {
    const lot = arts.slice(affiches, affiches + 40);
    for (const i of lot) conteneur.append(carteArticle(code, await lireArticle(id, i), null));
    affiches += lot.length;
    bouton.hidden = affiches >= arts.length;
  };
  const bouton = h('button', { class: 'bouton', onclick: suite }, 'Afficher la suite');
  p.append(bouton);
  await suite();
}

async function pageArticle(id, cle, q) {
  onglet('codes');
  const code = await lireCode(id);
  const art = code && await trouverArticle(id, cle);
  if (!art) return pageIntrouvable('Article introuvable. Il a peut-être été renuméroté ou abrogé.', cle);
  titre('Article ' + art.n, true);
  const p = vider();
  const chemin = cheminSection(code, art.s);
  p.append(h('div', { class: 'fil' }, h('a', { href: '#/c/' + id }, code.titre),
    chemin.map(([i, t]) => h('a', { href: `#/c/${id}/s/${i}` }, t))));
  const re = q ? regexTermes(analyserRequete(q).termes) : null;
  const texte = h('div', { class: 'texte' }, nettoyer(art.h));
  surlignerNoeuds(texte, re);
  p.append(h('div', { class: 'article' },
    h('div', { class: 'num' }, 'Article ' + art.n),
    texte,
    art.no ? h('details', { class: 'nota', open: true }, h('summary', null, 'Nota'), h('div', null, nettoyer(art.no))) : null,
    h('div', { class: 'meta' }, art.d ? 'En vigueur depuis le ' + formatJour(art.d) : '')));

  const favoris = await kvLire('favoris', []);
  const estFavori = () => favoris.some((f) => f.c === id && f.n === art.n);
  const btnFav = h('button', { class: 'bouton', onclick: async () => {
    const k = favoris.findIndex((f) => f.c === id && f.n === art.n);
    if (k >= 0) favoris.splice(k, 1);
    else favoris.unshift({ c: id, n: art.n, a: art.a, t: code.titre, x: texteBrut(art.h).slice(0, 120) });
    await kvEcrire('favoris', favoris);
    btnFav.textContent = estFavori() ? '★ Favori' : '☆ Ajouter aux favoris';
  } }, estFavori() ? '★ Favori' : '☆ Ajouter aux favoris');
  const texteCopie = `Article ${art.n} du ${code.titre}\n\n${texteBrut(art.h)}`;
  p.append(h('div', { class: 'actions' }, btnFav,
    h('button', { class: 'bouton', onclick: async (e) => {
      if (navigator.share) { try { await navigator.share({ title: `Article ${art.n} – ${code.titre}`, text: texteCopie }); } catch (_) {} }
      else { await navigator.clipboard.writeText(texteCopie); e.target.textContent = 'Copié'; }
    } }, navigator.share ? 'Partager' : 'Copier'),
    h('a', { class: 'bouton', href: 'https://www.legifrance.gouv.fr/codes/article_lc/' + art.a, target: '_blank',
      rel: 'noopener' }, 'Voir sur Légifrance ↗')));
  const prec = art.i > 0 ? await lireArticle(id, art.i - 1) : null;
  const suiv = await lireArticle(id, art.i + 1);
  p.append(h('div', { class: 'nav-art' },
    prec ? h('a', { class: 'bouton', href: lienArticle(id, prec) }, '‹ Art. ' + prec.n) : h('span'),
    suiv ? h('a', { class: 'bouton', href: lienArticle(id, suiv) }, 'Art. ' + suiv.n + ' ›') : h('span')));
}

async function pageRecherche(params) {
  titre('Rechercher'); onglet('r');
  const p = vider();
  const inst = await codesInstalles();
  const ids = Object.keys(inst).sort((a, b) => normaliser(inst[a].titre).localeCompare(normaliser(inst[b].titre)));
  if (!ids.length) {
    p.append(h('div', { class: 'vide' }, 'Aucun code téléchargé. ', h('a', { href: '#/gerer' }, 'Télécharger des codes')));
    return;
  }
  const { form, input } = champRecherche(null, params.get('q') || '', !params.get('q'));
  const portee = h('select', { 'aria-label': 'Rechercher dans' }, h('option', { value: '' }, 'Tous les codes'),
    ids.map((id) => h('option', { value: id, selected: params.get('c') === id }, inst[id].titre)));
  const zone = h('div');
  const aide = h('p', { class: 'aide' }, 'Exemples : responsabilité du fait des choses · "bail commercial" · L1237-19 · art. 1240');
  p.append(form, h('div', { style: 'margin:-4px 0 12px' }, portee), aide, zone);

  let jeton = 0, minuterie;
  const lancer = async () => {
    const q = input.value.trim();
    const c = portee.value;
    history.replaceState(null, '', '#/r' + (q ? '?' + new URLSearchParams({ q, ...(c ? { c } : {}) }) : ''));
    const moi = ++jeton;
    aide.hidden = !!q;
    if (!q) { zone.replaceChildren(); return; }
    const res = await rechercher(q, c || null);
    if (moi !== jeton) return;
    afficherResultats(zone, res, q, inst, () => moi !== jeton);
  };
  form.onsubmit = (e) => { e.preventDefault(); input.blur(); lancer(); };
  input.addEventListener('input', () => { clearTimeout(minuterie); minuterie = setTimeout(lancer, 300); });
  portee.addEventListener('change', lancer);
  if (input.value) lancer();
}

async function afficherResultats(zone, res, q, inst, perime) {
  zone.replaceChildren();
  const re = regexTermes(res.termes);
  const qParam = '?' + new URLSearchParams({ q });
  if (res.numeros.length) {
    zone.append(h('h2', null, 'Numéro d\'article'));
    const ul = h('ul', { class: 'liste' });
    zone.append(ul);
    for (const [c, i] of res.numeros) {
      const art = await lireArticle(c, i);
      if (perime()) return;
      ul.append(h('li', null, h('a', { class: 'resultat', href: lienArticle(c, art) },
        h('b', null, `Article ${art.n} · ${inst[c] ? inst[c].titre : ''}`), h('span', null, extrait(texteBrut(art.h), null, 160)))));
    }
  }
  if (!res.termes.length) {
    if (!res.numeros.length) zone.append(h('div', { class: 'vide' }, 'Aucun résultat.'));
    return;
  }
  zone.append(h('h2', null, res.total ? `${res.total.toLocaleString('fr-FR')} article${res.total > 1 ? 's' : ''}` : 'Aucun article trouvé'));
  if (!res.total) {
    zone.append(h('p', { class: 'aide' }, 'Essayez moins de mots, ou vérifiez l\'orthographe.'));
    return;
  }
  for (const [c, liste] of res.groupes) {
    const ul = h('ul', { class: 'liste' });
    zone.append(h('h2', null, `${inst[c] ? inst[c].titre : c} · ${liste.length}`), ul);
    let affiches = 0;
    const plus = h('li', null, h('button', { class: 'bouton', style: 'margin:10px 14px', onclick: () => suite(30) }, 'Afficher plus'));
    const suite = async (n) => {
      plus.remove();
      for (const i of liste.slice(affiches, affiches + n)) {
        const art = await lireArticle(c, i);
        if (perime()) return;
        ul.append(h('li', null, h('a', { class: 'resultat', href: lienArticle(c, art) + qParam },
          h('b', null, 'Article ' + art.n), h('span', null, extrait(texteBrut(art.h), re)))));
      }
      affiches = Math.min(liste.length, affiches + n);
      if (affiches < liste.length) ul.append(plus);
    };
    await suite(res.groupes.length > 3 ? 5 : 15);
    if (perime()) return;
  }
}

async function pageFavoris() {
  titre('Favoris'); onglet('favoris');
  const p = vider();
  const favoris = await kvLire('favoris', []);
  if (!favoris.length) {
    p.append(h('div', { class: 'vide' }, 'Aucun favori pour l\'instant.', h('br'), 'Touchez « ☆ Ajouter aux favoris » sur un article.'));
    return;
  }
  p.append(h('ul', { class: 'liste' }, favoris.map((f) => h('li', null,
    h('a', { class: 'resultat', href: '#/a/' + f.c + '/' + encodeURIComponent(f.n) },
      h('b', null, `Article ${f.n} · ${f.t}`), h('span', null, f.x + '…'))))));
}

let invitationInstall = null;
window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); invitationInstall = e; });

async function pageGerer() {
  titre('Téléchargements'); onglet('gerer');
  const p = vider();
  const index = await kvLire('index', null);
  const inst = await codesInstalles();
  const tout = (await kvLire('mode', '')) === 'tous';

  if (invitationInstall) {
    p.append(h('div', { class: 'carte' }, h('h3', null, 'Installer l\'appli'),
      h('p', { class: 'petit' }, 'Ajoute « Codes » à l\'écran d\'accueil, comme une application.'),
      h('button', { class: 'bouton plein', onclick: async () => { invitationInstall.prompt(); invitationInstall = null; } }, 'Installer')));
  }
  const estimation = navigator.storage && navigator.storage.estimate ? await navigator.storage.estimate() : null;
  const derniere = await kvLire('derniereVerif', 0);
  p.append(h('div', { class: 'carte' },
    h('h3', null, 'Mises à jour'),
    h('p', { class: 'petit' }, index ? `Données officielles au ${formatJour(index.jour)}. ` : '',
      derniere ? `Dernière vérification : ${new Date(derniere).toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' })}. ` : '',
      estimation ? `Espace utilisé : ${formatTaille(estimation.usage)}.` : ''),
    h('label', { class: 'petit', style: 'display:flex;gap:8px;align-items:center;margin:8px 0' },
      h('input', { type: 'checkbox', checked: tout, onchange: async (e) => {
        await kvEcrire('mode', e.target.checked ? 'tous' : '');
        if (e.target.checked) synchroniser();
      } }), 'Télécharger tous les codes, y compris les nouveaux'),
    h('div', { class: 'actions' }, h('button', { class: 'bouton plein', onclick: () => synchroniser() }, 'Vérifier maintenant'))));

  if (!index) {
    p.append(h('div', { class: 'vide' }, 'Connectez-vous à Internet pour afficher la liste des codes.'));
    return;
  }
  p.append(h('h2', null, `${index.codes.length} codes disponibles`));
  p.append(h('ul', { class: 'liste' }, index.codes.map((c) => {
    const local = inst[c.id];
    const statut = !local ? formatTaille(c.taille) : local.v === c.v ? 'Téléchargé, à jour' : 'Mise à jour en attente';
    return h('li', null, h('div', { class: 'ligne-code' },
      h('div', { class: 'grand' }, c.titre, h('div', { class: 'sous' }, `${c.articles.toLocaleString('fr-FR')} articles · ${statut}`)),
      local
        ? h('button', { class: 'bouton', onclick: async (e) => {
            e.target.disabled = true;
            if (tout) await kvEcrire('mode', '');
            await supprimerCode(c.id); router();
          } }, 'Supprimer')
        : h('button', { class: 'bouton', onclick: (e) => { e.target.disabled = true; synchroniser({ ajouter: [c.id] }); } }, 'Télécharger')));
  })));
  p.append(h('p', { class: 'petit', style: 'margin-top:18px' },
    'Source : base LEGI de la DILA (Légifrance), réutilisée sous Licence Ouverte 2.0. ',
    'Application non officielle : en cas de doute, la version publiée sur Légifrance fait foi.'));
}

function pageIntrouvable(message, cle) {
  titre('Codes', true);
  const p = vider();
  p.append(h('div', { class: 'vide' }, message,
    cle && !cle.startsWith('~') ? h('p', null, h('a', { href: '#/r?' + new URLSearchParams({ q: cle }) }, 'Rechercher « ' + cle + ' »')) : null,
    h('p', null, h('a', { href: '#/' }, 'Retour à l\'accueil'))));
}

// ------------------------------------------------------------------ navigation

async function router() {
  const brut = location.hash.slice(1) || '/';
  const [chemin, qs] = brut.split('?');
  const params = new URLSearchParams(qs || '');
  const parts = chemin.split('/').filter(Boolean).map(decodeURIComponent);
  try {
    if (!parts.length) await pageAccueil();
    else if (parts[0] === 'c' && parts[2] === 's') await pageSection(parts[1], Number(parts[3]));
    else if (parts[0] === 'c') await pageCode(parts[1]);
    else if (parts[0] === 'a') await pageArticle(parts[1], parts.slice(2).join('/'), params.get('q'));
    else if (parts[0] === 'r') await pageRecherche(params);
    else if (parts[0] === 'favoris') await pageFavoris();
    else if (parts[0] === 'gerer') await pageGerer();
    else pageIntrouvable('Page introuvable.');
  } catch (e) {
    console.error(e);
    pageIntrouvable('Une erreur est survenue : ' + e.message);
  }
}

let derniereRoute = '';
window.addEventListener('hashchange', () => {
  const route = location.hash;
  if (route !== derniereRoute) { derniereRoute = route; router().then(() => window.scrollTo(0, 0)); }
});
$('#retour').addEventListener('click', () => history.length > 1 ? history.back() : (location.hash = '#/'));

async function demarrer() {
  derniereRoute = location.hash;
  const index = await kvLire('index', null);
  if (index && index.motsVides) MOTS_VIDES = new Set(index.motsVides);
  await router();
  synchroniser();
  document.addEventListener('visibilitychange', async () => {
    if (document.visibilityState === 'visible' && Date.now() - (await kvLire('derniereVerif', 0)) > 6 * 3600e3) synchroniser();
  });
  window.addEventListener('online', () => synchroniser());
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(console.error);
}
demarrer();
