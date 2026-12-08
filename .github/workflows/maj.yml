#!/usr/bin/env python3
"""Mise à jour des codes à partir de la base LEGI (open data de la DILA).

Ce script est lancé automatiquement chaque nuit par GitHub Actions.
  1. Il reprend la base d'état (etat.db) de la veille, ou la reconstruit à partir
     de l'archive complète « Freemium_legi_global » si elle n'existe pas encore.
  2. Il applique les archives quotidiennes de modifications (LEGI_AAAAMMJJ-HHMMSS).
  3. Il exporte chaque code en vigueur dans un fichier JSON compressé, avec son
     index de recherche, et écrit la liste des codes (index.json) pour l'appli.

Source : https://echanges.dila.gouv.fr/OPENDATA/LEGI/ (Licence Ouverte 2.0).
"""
import argparse
import datetime
import gzip
import hashlib
import html
import json
import os
import re
import shutil
import sqlite3
import subprocess
import sys
import tarfile
import tempfile
import time
import unicodedata
import urllib.request
import xml.etree.ElementTree as ET
from zoneinfo import ZoneInfo

SOURCE_DILA = "https://echanges.dila.gouv.fr/OPENDATA/LEGI/"
RE_GLOBAL = re.compile(r"Freemium_legi_global_(\d{8}-\d{6})\.tar\.gz")
RE_INCR = re.compile(r"(?<![A-Za-z_])LEGI_(\d{8}-\d{6})\.tar\.gz")
RE_CODE = re.compile(r"/(LEGITEXT\d+)/")
RE_ID = re.compile(r"(LEGI(?:ARTI|SCTA|TEXT)\d+)")

# Mots trop fréquents pour être utiles à la recherche (la même liste est envoyée à l'appli).
MOTS_VIDES = sorted(set("""
le la les un une des du de et ou au aux en dans par pour sur sous avec sans ce cet cette ces
se sa son ses leur leurs il ils elle elles qui que qu quoi dont ne pas est sont etre ete
lorsque lorsqu ainsi tout tous toute toutes autre autres meme dit dite dits dites ci
cas lui eux on nous vous si ni mais car entre aussi peut peuvent doit doivent fait faite
""".split()))

ETATS_EXCLUS = {"MODIFIE_MORT_NE", "ANNULE", "DISJOINT"}


def journal(*args):
    print(time.strftime("%H:%M:%S"), *args, flush=True)


# --------------------------------------------------------------------------- texte

def normaliser(s):
    s = unicodedata.normalize("NFD", s.lower())
    s = "".join(c for c in s if not ("̀" <= c <= "ͯ"))
    return s.replace("œ", "oe").replace("æ", "ae")


def mots(texte):
    return [m for m in re.findall(r"[a-z0-9]+", normaliser(texte))
            if len(m) >= 2 and m not in MOTS_VIDES]


def norm_num(num):
    return re.sub(r"[\s.*°]+", "", normaliser(num or ""))


def sans_balises(h):
    h = re.sub(r"(?is)<(script|style)\b.*?</\1>", " ", h or "")
    return html.unescape(re.sub(r"<[^>]+>", " ", h))


def contenu_interne(el):
    """Le HTML contenu dans un élément XML (sans la balise elle-même)."""
    if el is None:
        return ""
    morceaux = [el.text or ""]
    for enfant in el:
        morceaux.append(ET.tostring(enfant, encoding="unicode"))
    return "".join(morceaux).strip()


def en_vigueur(debut, fin, etat, jour):
    if etat in ETATS_EXCLUS:
        return False
    return (debut or "0000-00-00") <= jour < (fin or "2999-01-01")


# --------------------------------------------------------------------------- base d'état

def ouvrir_base(chemin):
    db = sqlite3.connect(chemin)
    db.executescript("""
        PRAGMA journal_mode=OFF;
        PRAGMA synchronous=OFF;
        CREATE TABLE IF NOT EXISTS meta(cle TEXT PRIMARY KEY, valeur TEXT);
        CREATE TABLE IF NOT EXISTS textes(id TEXT PRIMARY KEY, titre TEXT, etat TEXT,
            debut TEXT, fin TEXT, struct TEXT);
        CREATE TABLE IF NOT EXISTS sections(id TEXT PRIMARY KEY, code TEXT, titre TEXT,
            enfants TEXT);
        CREATE TABLE IF NOT EXISTS articles(id TEXT PRIMARY KEY, code TEXT, num TEXT,
            etat TEXT, debut TEXT, fin TEXT, contenu TEXT, nota TEXT);
        CREATE INDEX IF NOT EXISTS i_sections_code ON sections(code);
        CREATE INDEX IF NOT EXISTS i_articles_code ON articles(code);
    """)
    return db


def lire_meta(db, cle):
    r = db.execute("SELECT valeur FROM meta WHERE cle=?", (cle,)).fetchone()
    return r[0] if r else None


def ecrire_meta(db, cle, valeur):
    db.execute("INSERT OR REPLACE INTO meta VALUES(?,?)", (cle, valeur))


def liens(parent):
    """Liste des liens (articles et sections) d'une structure, dans l'ordre."""
    res = []
    if parent is None:
        return res
    for el in parent:
        a = el.attrib
        if el.tag == "LIEN_ART":
            res.append(["a", a.get("id"), a.get("debut"), a.get("fin"), a.get("etat"),
                        a.get("num") or ""])
        elif el.tag == "LIEN_SECTION_TA":
            res.append(["s", a.get("id"), a.get("debut"), a.get("fin"), a.get("etat"),
                        (el.text or "").strip()])
    return res


def charger_fichier(db, nom, donnees, jour):
    code_m = RE_CODE.search(nom)
    if not code_m:
        return
    code = code_m.group(1)
    base = nom.rsplit("/", 1)[-1]
    try:
        r = ET.fromstring(donnees)
    except ET.ParseError as e:
        journal("XML illisible, ignoré :", nom, e)
        return

    if "/article/" in nom and base.startswith("LEGIARTI"):
        ident = r.findtext("META/META_COMMUN/ID") or base[:-4]
        ma = r.find("META/META_SPEC/META_ARTICLE")
        if ma is None:
            return
        etat = ma.findtext("ETAT") or ""
        debut = ma.findtext("DATE_DEBUT") or ""
        fin = ma.findtext("DATE_FIN") or "2999-01-01"
        if fin <= jour or etat in ETATS_EXCLUS:
            db.execute("DELETE FROM articles WHERE id=?", (ident,))
            return
        db.execute("INSERT OR REPLACE INTO articles VALUES(?,?,?,?,?,?,?,?)", (
            ident, code, (ma.findtext("NUM") or "").strip(), etat, debut, fin,
            contenu_interne(r.find("BLOC_TEXTUEL/CONTENU")),
            contenu_interne(r.find("NOTA/CONTENU"))))

    elif "/section_ta/" in nom and base.startswith("LEGISCTA"):
        ident = r.findtext("ID") or base[:-4]
        db.execute("INSERT OR REPLACE INTO sections VALUES(?,?,?,?)", (
            ident, code, (r.findtext("TITRE_TA") or "").strip(),
            json.dumps(liens(r.find("STRUCTURE_TA")), ensure_ascii=False)))

    elif "/texte/struct/" in nom and base.startswith("LEGITEXT"):
        ident = r.findtext("META/META_COMMUN/ID") or base[:-4]
        db.execute("""INSERT INTO textes(id, struct) VALUES(?,?)
                      ON CONFLICT(id) DO UPDATE SET struct=excluded.struct""", (
            ident, json.dumps(liens(r.find("STRUCT")), ensure_ascii=False)))

    elif "/texte/version/" in nom and base.startswith("LEGITEXT"):
        ident = r.findtext("META/META_COMMUN/ID") or base[:-4]
        mv = r.find("META/META_SPEC/META_TEXTE_VERSION")
        if mv is None:
            return
        titre = (mv.findtext("TITREFULL") or mv.findtext("TITRE") or "").strip()
        db.execute("""INSERT INTO textes(id, titre, etat, debut, fin) VALUES(?,?,?,?,?)
                      ON CONFLICT(id) DO UPDATE SET titre=excluded.titre, etat=excluded.etat,
                      debut=excluded.debut, fin=excluded.fin""", (
            ident, titre, mv.findtext("ETAT") or "", mv.findtext("DATE_DEBUT") or "",
            mv.findtext("DATE_FIN") or "2999-01-01"))


def appliquer_suppressions(db, lignes):
    n = 0
    for ligne in lignes.splitlines():
        if "/code_en_vigueur/" not in ligne:
            continue
        ids = RE_ID.findall(ligne)
        if not ids:
            continue
        ident = ids[-1]
        if ident.startswith("LEGIARTI"):
            db.execute("DELETE FROM articles WHERE id=?", (ident,))
        elif ident.startswith("LEGISCTA"):
            db.execute("DELETE FROM sections WHERE id=?", (ident,))
        else:  # un code entier sort des codes en vigueur
            for table in ("articles", "sections"):
                db.execute(f"DELETE FROM {table} WHERE code=?", (ident,))
            db.execute("DELETE FROM textes WHERE id=?", (ident,))
        n += 1
    return n


def traiter_archive(db, chemin, jour):
    journal("Lecture de", os.path.basename(chemin))
    n = 0
    suppressions = []
    with tarfile.open(chemin, "r|gz") as tar:
        for m in tar:
            if not m.isfile():
                continue
            nom = "/" + m.name
            if nom.endswith("liste_suppression_legi.dat"):
                suppressions.append(tar.extractfile(m).read().decode("utf-8", "replace"))
                continue
            if "/code_en_vigueur/" not in nom or not nom.endswith(".xml"):
                continue
            charger_fichier(db, nom, tar.extractfile(m).read(), jour)
            n += 1
            if n % 100000 == 0:
                journal(f"  {n} fichiers lus")
                db.commit()
    s = sum(appliquer_suppressions(db, t) for t in suppressions)
    db.commit()
    journal(f"  {n} fichiers lus, {s} suppressions")


# --------------------------------------------------------------------------- source

NAVIGATEUR = ("Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) "
              "Chrome/131.0 Safari/537.36")


def telecharger(url, dest, essais=8):
    """Téléchargement robuste : plusieurs essais espacés, reprise d'un fichier interrompu."""
    for essai in range(1, essais + 1):
        try:
            if shutil.which("curl"):
                subprocess.run(["curl", "--fail", "--silent", "--show-error", "--location",
                                "--http1.1", "--connect-timeout", "60", "--max-time", "3600",
                                "--user-agent", NAVIGATEUR, "--continue-at", "-",
                                "--output", dest, url], check=True)
            else:
                req = urllib.request.Request(url, headers={"User-Agent": NAVIGATEUR})
                with urllib.request.urlopen(req, timeout=300) as r, open(dest, "wb") as f:
                    shutil.copyfileobj(r, f, 1 << 20)
            return
        except Exception as e:  # serveur de la DILA parfois capricieux : on réessaie
            if essai == essais:
                raise SystemExit(f"Le serveur de la DILA ne répond pas ({url}) : {e}")
            attente = min(60 * essai, 300)
            journal(f"  échec ({e}), nouvel essai dans {attente} s")
            time.sleep(attente)


def lister_archives(source):
    if source.startswith("http"):
        with tempfile.TemporaryDirectory() as tmp:
            chemin = os.path.join(tmp, "liste.html")
            telecharger(source, chemin)
            with open(chemin, encoding="utf-8", errors="replace") as f:
                page = f.read()
        noms = set(re.findall(r'href="([^"/]+\.tar\.gz)"', page))
    else:
        noms = set(os.listdir(source))
    globaux = sorted(RE_GLOBAL.fullmatch(n).group(1) for n in noms if RE_GLOBAL.fullmatch(n))
    incr = sorted(RE_INCR.fullmatch(n).group(1) for n in noms if RE_INCR.fullmatch(n))
    return globaux, incr


def obtenir(source, nom, dossier):
    if not source.startswith("http"):
        return os.path.join(source, nom)
    dest = os.path.join(dossier, nom)
    journal("Téléchargement de", nom)
    telecharger(source + nom, dest)
    return dest


# --------------------------------------------------------------------------- export

def construire_code(db, code, titre, struct, jour):
    sections = {i: (t, json.loads(e)) for i, t, e in db.execute(
        "SELECT id, titre, enfants FROM sections WHERE code=?", (code,))}
    articles = {r[0]: r[1:] for r in db.execute(
        "SELECT id, num, etat, debut, fin, contenu, nota FROM articles WHERE code=?", (code,))}

    def arbre(enfants, chemin):
        noeuds = []
        for lien in enfants:
            genre, ident, debut, fin, etat, libelle = lien
            if not en_vigueur(debut, fin, etat, jour):
                continue
            if genre == "a":
                a = articles.get(ident)
                if a and en_vigueur(a[2], a[3], a[1], jour):
                    noeuds.append(("a", ident))
            elif ident in sections and ident not in chemin:
                t, sous_liens = sections[ident]
                sous = arbre(sous_liens, chemin | {ident})
                if sous:
                    noeuds.append(("s", t or libelle, sous))
        return noeuds

    racine_arbre = arbre(struct, frozenset())
    sorties_sections, sorties_articles, index_art = [], [], {}

    def aplatir(noeuds, parent):
        enfants = []
        for n in noeuds:
            if n[0] == "a":
                ident = n[1]
                if ident not in index_art:
                    num, _, debut, _, contenu, nota = articles[ident]
                    index_art[ident] = len(sorties_articles)
                    sorties_articles.append([num, contenu, parent, ident, debut, nota or ""])
                enfants.append(index_art[ident])
            else:
                idx = len(sorties_sections)
                entree = [n[1], parent, None]
                sorties_sections.append(entree)
                entree[2] = aplatir(n[2], idx)
                enfants.append(-(idx + 1))
        return enfants

    racine = aplatir(racine_arbre, -1)

    # Index de recherche : mot -> numéros d'articles (codés par différences).
    postings = {}
    for i, art in enumerate(sorties_articles):
        cles = set(mots(art[0] + " " + sans_balises(art[1])))
        if art[0]:
            cles.add("#" + norm_num(art[0]))
        for c in cles:
            postings.setdefault(c, []).append(i)
    index = {}
    for c in sorted(postings):
        lst, prec, deltas = postings[c], 0, []
        for v in lst:
            deltas.append(v - prec)
            prec = v
        index[c] = deltas

    donnees = {"id": code, "titre": titre, "racine": racine, "sections": sorties_sections,
               "articles": sorties_articles, "index": index}
    brut = json.dumps(donnees, ensure_ascii=False, separators=(",", ":")).encode()
    version = hashlib.sha1(brut).hexdigest()[:12]
    return version, brut, len(sorties_articles)


def exporter(db, sortie, jour, source_ts):
    os.makedirs(sortie, exist_ok=True)
    codes = []
    for code, titre, etat, debut, fin, struct in db.execute(
            "SELECT id, titre, etat, debut, fin, struct FROM textes ORDER BY id").fetchall():
        if not struct or not titre or not en_vigueur(debut, fin, etat, jour):
            continue
        if etat and etat not in ("VIGUEUR", "VIGUEUR_DIFF"):
            continue
        version, brut, nb = construire_code(db, code, titre, json.loads(struct), jour)
        if nb == 0:
            continue
        nom = f"{code}.{version}.json.gz"
        with open(os.path.join(sortie, nom), "wb") as f:
            with gzip.GzipFile(fileobj=f, mode="wb", mtime=0, compresslevel=9) as gz:
                gz.write(brut)
        taille = os.path.getsize(os.path.join(sortie, nom))
        codes.append({"id": code, "titre": titre, "v": version, "fichier": nom,
                      "taille": taille, "articles": nb})
        journal(f"  {titre} : {nb} articles, {taille // 1024} Ko")
    codes.sort(key=lambda c: normaliser(c["titre"]))
    index = {
        "genere": datetime.datetime.now(ZoneInfo("Europe/Paris")).isoformat(timespec="minutes"),
        "jour": jour,
        "source": source_ts,
        "motsVides": MOTS_VIDES,
        "codes": codes,
    }
    with open(os.path.join(sortie, "index.json"), "w", encoding="utf-8") as f:
        json.dump(index, f, ensure_ascii=False, separators=(",", ":"))
    return codes


# --------------------------------------------------------------------------- principal

def main():
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    ap.add_argument("--etat", default="etat.db", help="base d'état SQLite")
    ap.add_argument("--sortie", default="_site/donnees", help="dossier des données publiées")
    ap.add_argument("--source", default=SOURCE_DILA, help="adresse ou dossier des archives")
    ap.add_argument("--reconstruire", action="store_true",
                    help="repartir de la dernière archive complète")
    ap.add_argument("--jour", help="date du jour (AAAA-MM-JJ), pour les tests")
    args = ap.parse_args()

    jour = args.jour or datetime.datetime.now(ZoneInfo("Europe/Paris")).date().isoformat()
    source = args.source if args.source.endswith("/") or not args.source.startswith("http") \
        else args.source + "/"
    globaux, increments = lister_archives(source)
    journal(f"{len(globaux)} archive(s) complète(s), {len(increments)} archive(s) quotidienne(s)")

    if args.reconstruire and os.path.exists(args.etat):
        os.remove(args.etat)
    db = ouvrir_base(args.etat)
    dernier = lire_meta(db, "derniere_archive")

    with tempfile.TemporaryDirectory() as tmp:
        if dernier is None:
            if not globaux:
                raise SystemExit("Aucune archive complète Freemium_legi_global trouvée.")
            g = globaux[-1]
            chemin = obtenir(source, f"Freemium_legi_global_{g}.tar.gz", tmp)
            traiter_archive(db, chemin, jour)
            if chemin.startswith(tmp):
                os.remove(chemin)
            dernier = g
            ecrire_meta(db, "archive_complete", g)
            ecrire_meta(db, "derniere_archive", g)
            db.commit()

        a_faire = [ts for ts in increments if ts > dernier]
        journal(f"{len(a_faire)} archive(s) quotidienne(s) à appliquer")
        for ts in a_faire:
            chemin = obtenir(source, f"LEGI_{ts}.tar.gz", tmp)
            traiter_archive(db, chemin, jour)
            if chemin.startswith(tmp):
                os.remove(chemin)
            ecrire_meta(db, "derniere_archive", ts)
            db.commit()
            dernier = ts

    db.execute("DELETE FROM articles WHERE fin <= ?", (jour,))
    db.commit()

    journal("Export des codes")
    codes = exporter(db, args.sortie, jour, dernier)
    db.execute("VACUUM")
    db.close()
    total = sum(c["articles"] for c in codes)
    poids = sum(c["taille"] for c in codes)
    resume = (f"Dernière mise à jour : {jour}\n"
              f"Dernière archive DILA appliquée : {dernier}\n"
              f"Codes : {len(codes)} — articles en vigueur : {total} — "
              f"téléchargement complet : {poids / 1e6:.0f} Mo\n")
    with open("ETAT.md", "w", encoding="utf-8") as f:
        f.write(resume)
    journal(resume)
    if not codes:
        sys.exit("Aucun code exporté : quelque chose ne va pas.")


if __name__ == "__main__":
    main()
