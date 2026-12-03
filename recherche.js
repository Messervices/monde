/* RECHERCHE : barre de l'accueil (texte, fichier / image, caméra) et liste des endroits où le mot ou le texte est mentionné.
   Rien à mettre à jour à la main : les sujets, exercices et cours sont lus directement dans le site au moment de la recherche.
   Seuls les énoncés et propositions des questions sont indexés, jamais les réponses ni les explications (réservées aux abonnés). */
(function(){
"use strict";
const $ = id => document.getElementById("rch" + id);
const byId = id => document.getElementById(id);
const CDN = {
  pdf: "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js",
  pdfWorker: "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js",
  zip: "https://cdnjs.cloudflare.com/ajax/libs/jszip/3.10.1/jszip.min.js",
  docx: "https://cdnjs.cloudflare.com/ajax/libs/mammoth/1.8.0/mammoth.browser.min.js",
  ocr: "https://cdn.jsdelivr.net/npm/tesseract.js@5.1.1/dist/tesseract.min.js"
};
const EXT_TEXTE = ["txt","md","csv","html","htm","js","json","php"];
const EXT_IMAGE = ["jpg","jpeg","png","webp","bmp","gif"];
const VIDES = new Set("les des une aux avec pour par sur dans que qui quoi est sont ces ses son leur cette elle ils elles nous vous pas plus moins ainsi donc mais comme tout tous toute toutes etre avoir fait entre sous chez lors quel quelle quels quelles suivant suivants suivante suivantes proposition propositions cochez reponse reponses question vrai faux".split(" "));
let mesFichiers = [];
let moteurOCR = null;
const etat = t => $("Etat").textContent = t;
const ext = n => (n.split(".").pop() || "").toLowerCase();

const scripts = {};
function charger(src){
  return scripts[src] ||= new Promise((ok, ko) => {
    const s = document.createElement("script");
    s.src = src; s.onload = ok;
    s.onerror = () => { delete scripts[src]; s.remove(); ko(new Error("connexion Internet nécessaire pour lire ce format")); };
    document.head.appendChild(s);
  });
}

/* ---------- Lecture des fichiers ---------- */
async function ocr(source){
  await charger(CDN.ocr);
  moteurOCR ||= Tesseract.createWorker("fra").catch(e => { moteurOCR = null; throw e; });
  const w = await moteurOCR;
  return (await w.recognize(source)).data.text;
}

function decouper(texte, lieu){
  const blocs = []; let t = texte.replace(/\s+/g, " ").trim();
  while (t.length > 600){
    let i = Math.max(t.lastIndexOf(". ", 600), t.lastIndexOf("? ", 600));
    if (i < 250) i = t.lastIndexOf(" ", 600);
    if (i < 1) i = 599;
    blocs.push({lieu, texte: t.slice(0, i + 1).trim()});
    t = t.slice(i + 1).trim();
  }
  if (t) blocs.push({lieu, texte: t});
  return blocs;
}

function nettoyerCode(ligne){
  return ligne
    .replace(/\\u([0-9a-fA-F]{4})/g, (_, h) => String.fromCharCode(parseInt(h, 16)))
    .replace(/\\n|\\t/g, " ")
    .replace(/<\/?[a-zA-Z][^<>]*>/g, " ")
    .replace(/\\(["'])/g, "$1")
    .replace(/&nbsp;/g, " ").replace(/&amp;/g, "&");
}

function segmentsTexte(brut, e){
  if (e === "html" || e === "htm"){
    const d = new DOMParser().parseFromString(brut, "text/html");
    d.querySelectorAll("script,style,noscript").forEach(n => n.remove());
    d.querySelectorAll("p,div,li,tr,td,th,h1,h2,h3,h4,h5,h6,br,section").forEach(n => n.append("\n"));
    brut = d.body ? d.body.textContent : "";
  }
  const code = ["js","json","php"].includes(e);
  return brut.split(/\r?\n/).flatMap((l, i) =>
    decouper(code ? nettoyerCode(l) : l, e.startsWith("htm") ? "" : "ligne " + (i + 1)));
}

async function lirePDF(buffer, nom){
  await charger(CDN.pdf);
  pdfjsLib.GlobalWorkerOptions.workerSrc = CDN.pdfWorker;
  const pdf = await pdfjsLib.getDocument({data: buffer, isEvalSupported: false}).promise;
  const segs = [];
  for (let n = 1; n <= pdf.numPages; n++){
    etat(`Lecture de ${nom} : page ${n}/${pdf.numPages}…`);
    const page = await pdf.getPage(n);
    let texte = (await page.getTextContent()).items.map(i => i.str + (i.hasEOL ? " " : "")).join("");
    if (texte.trim().length < 15){            // page scannée : lecture OCR
      etat(`${nom} : page ${n}/${pdf.numPages} scannée, lecture de l'image…`);
      const vue = page.getViewport({scale: 2});
      const c = document.createElement("canvas");
      c.width = vue.width; c.height = vue.height;
      await page.render({canvasContext: c.getContext("2d"), viewport: vue}).promise;
      texte = await ocr(c);
    }
    segs.push(...decouper(texte, "page " + n));
  }
  await pdf.destroy();
  return segs;
}

async function lire(blob, nom){
  const e = ext(nom);
  etat(`Lecture de ${nom}…`);
  if (e === "pdf") return lirePDF(await blob.arrayBuffer(), nom);
  if (e === "docx"){
    await charger(CDN.docx);
    const r = await mammoth.extractRawText({arrayBuffer: await blob.arrayBuffer()});
    return r.value.split(/\n+/).flatMap((p, i) => decouper(p, "paragraphe " + (i + 1)));
  }
  if (EXT_IMAGE.includes(e) || (blob.type || "").startsWith("image/")){
    etat(`Lecture du texte de l'image ${nom}… (un peu long la première fois)`);
    return decouper(await ocr(blob), "image");
  }
  if (EXT_TEXTE.includes(e)) return segmentsTexte(await blob.text(), e);
  throw new Error("format non pris en charge");
}

function base(){
  return new Promise((ok, ko) => {
    const r = indexedDB.open("recherche-infas", 1);
    r.onupgradeneeded = () => r.result.createObjectStore("docs", {keyPath: "nom"});
    r.onsuccess = () => ok(r.result); r.onerror = () => ko(r.error);
  });
}
async function memoriser(action){
  try{
    const db = await base();
    return await new Promise((ok, ko) => {
      const tx = db.transaction("docs", "readwrite");
      const r = action(tx.objectStore("docs"));
      tx.oncomplete = () => { db.close(); ok(r && r.result); };
      tx.onerror = () => ko(tx.error);
    });
  }catch(e){ return null; }   // navigation privée : rien n'est conservé
}

// Texte sans accents ni majuscules, avec la position d'origine de chaque caractère
function normaliser(t){
  let n = ""; const pos = [];
  for (let i = 0; i < t.length; i++){
    let c = t[i].normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
    c = c.replace(/œ/g, "oe").replace(/æ/g, "ae").replace(/[’‘]/g, "'").replace(/\s/g, " ");
    for (const x of c){ if (x === " " && n.endsWith(" ")) continue; n += x; pos.push(i); }
  }
  return {n, pos};
}
const echapper = s => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const motif = m => new RegExp("(?<![a-z0-9])" + echapper(m), "g");   // début de mot

function mots(n){
  return [...new Set(n.split(/[^a-z0-9]+/).filter(m => (m.length > 2 || /\d/.test(m)) && !VIDES.has(m)))];
}


/* ---------- Contenu du site ---------- */
const sansBalises = h => {
  const t = String(h == null ? "" : h).replace(/<\/?[a-zA-Z][^<>]*>/g, " ");
  return (t.includes("&") ? new DOMParser().parseFromString(t.replace(/</g, "&lt;"), "text/html").body.textContent : t).replace(/\s+/g, " ").trim();
};
const joindre = (...p) => p.flat().map(sansBalises).filter(Boolean).join(" · ");
const doc = (cat, nom) => ({cat, nom, segments: []});
function seg(d, lieu, texte, ouvrir, plus){ if (texte) d.segments.push({lieu, texte, ouvrir, ...plus}); }

/* Cherche le passage dans la page ouverte, s'y place et l'entoure */
const cle = s => normaliser(String(s)).n.replace(/[^a-z0-9]/g, "");
function viser(racine, texte){
  const c = cle(texte.split(" · ")[0]).slice(0, 50);
  if (!c || !racine) return false;
  let choix = null, taille = Infinity;
  for (const e of racine.querySelectorAll("p,li,tr,h1,h2,h3,h4,h5,h6,summary,figcaption,dt,dd,label,td,th,div,details")){
    const t = e.textContent;
    if (t.length < taille && cle(t).includes(c)){ choix = e; taille = t.length; }
  }
  if (!choix) return false;
  for (let d = choix; d; d = d.parentElement) if (d.tagName === "DETAILS") d.open = true;
  montrer(choix);
  return true;
}
function montrer(e){
  setTimeout(() => {
    e.scrollIntoView({block: "center"});
    e.style.outline = "3px solid #f2b705"; e.style.outlineOffset = "3px";
    setTimeout(() => { e.style.outline = e.style.outlineOffset = ""; }, 5000);
  }, 120);
}
function attendre(essai, n = 60){ if (!essai() && n > 0) setTimeout(() => attendre(essai, n - 1), 150); }

/* Ouvre une page affichée dans un cadre (iframe) du site */
function dansCadre(idCadre, fichier, action){
  const fr = byId(idCadre);
  attendre(() => {
    const w = fr.contentWindow, d = fr.contentDocument;
    if (!d || d.rchAncien || d.readyState !== "complete" ||!w.location.pathname.endsWith(fichier)) return false;
    setTimeout(() => action(d, w), 250);
    return true;
  });
}
function filtrer(d, w, valeur){
  const i = d.getElementById("q"); if (!i) return;
  i.value = valeur; i.dispatchEvent(new w.Event("input", {bubbles: true}));
}
function page(bouton, cadre, fichier, action){
  return () => { quitter(); byId(bouton).click(); dansCadre(cadre, fichier, action); };
}

/* Sujets D.E, exercices et cours L1 : lus dans les données déjà chargées */
const idSujet = x => { let h = 5381; for (let i = 0; i < x.t.length; i++) h = ((h * 33) ^ x.t.charCodeAt(i)) >>> 0; return h.toString(36); };
function ouvrirSujet(x, i){
  quitter();
  if (!DE.openSubject(idSujet(x))) return DE.open();
  const q = document.querySelectorAll("#deMain .q")[i];
  if (q) montrer(q);
}
function sources_memoire(){
  const out = [];
  DE._t.CATS.forEach(c => c.s.forEach(x => {
    const d = doc("Sujets D.E", `${x.t} (${c.n})`);
    x.qs.forEach((q, i) => {
      if (q.c) seg(d, "Cas clinique, question " + (q.n || i + 1), sansBalises(q.c), () => ouvrirSujet(x, i));
      seg(d, "Question " + (q.n || i + 1), joindre(q.q, q.t === "QCD" ? [] : q.o), () => ouvrirSujet(x, i));
    });
    out.push(d);
  }));
  const titres = {};
  GROUPS.forEach(([, l], gi) => l.forEach((e, i) => titres[e[2] || `${gi}-${i}`] = e[0]));
  Object.entries(DATA).forEach(([id, ex]) => {
    const d = doc("Exercices L1 et L2", ex.title || titres[id] || id);
    const ouvrir = (k, i) => () => {
      const b = document.querySelector(`#nav button[data-id="${id}"]`); if (!b) return;
      quitter(); openApp("ex"); show(id, b.dataset.t, b.dataset.p);
      byId("nav").classList.remove("open", "full"); b.classList.add("on");
      const q = byId("main").querySelector(`.q[data-k="${k}"][data-i="${i}"]`); if (q) montrer(q);
    };
    ex.qcd.forEach((q, i) => seg(d, "QCD " + (q[3] || i + 1), joindre(q[0]), ouvrir("qcd", i)));
    ex.qcm.forEach((q, i) => seg(d, "QCM " + (q[4] || ex.qcd.length + i + 1), joindre(q[0], q[1]), ouvrir("qcm", i)));
    out.push(d);
  });
  Object.entries(COURS).forEach(([id, html]) => {
    const d = doc("Cours", "Cours L1 · " + (titres[id] || id));
    let titre = "";
    new DOMParser().parseFromString(html, "text/html").body.querySelectorAll("h2,h3,h4,h5,p,li,tr,figcaption").forEach(e => {
      if (e.parentElement.closest("p,li,tr")) return;
      const t = (e.tagName === "TR" ? [...e.cells].map(c => c.textContent).join(" | ") : e.textContent).replace(/\s+/g, " ").trim();
      if (/^H/.test(e.tagName)) titre = t;
      decouper(t, titre).forEach(s => seg(d, s.lieu, s.texte, () => requireAccess("1", () => {
        quitter(); openApp("co"); goCo(id); byId("nav").classList.remove("open", "full"); viser(byId("main"), s.texte);
      })));
    });
    out.push(d);
  });
  return out;
}

/* Autres pages du site : lues dans la copie hors connexion si elle existe, sinon téléchargées */
async function texteDe(f){
  try{ const r = window.caches && await caches.match(f); if (r) return await r.text(); }catch(e){}
  const r = await fetch(f);
  if (!r.ok) throw new Error(f);
  return r.text();
}
/* Extrait la liste ou l'objet qui suit « debut » dans le code d'une page du site */
function litteral(code, debut, aides = {}){
  const m = debut.exec(code); if (!m) return null;
  let i = m.index + m[0].length;
  while (/\s/.test(code[i])) i++;
  const a = i; let niveau = 0;
  for (; i < code.length; i++){
    const c = code[i];
    if (c === '"' || c === "'" || c === "`"){ for (i++; i < code.length && code[i] !== c; i++) if (code[i] === "\\") i++; }
    else if (c === "/" && code[i + 1] === "*") i = code.indexOf("*/", i + 2) + 1;
    else if (c === "/" && code[i + 1] === "/") i = code.indexOf("\n", i);
    else if (c === "[" || c === "{") niveau++;
    else if ((c === "]" || c === "}") && --niveau === 0) break;
  }
  return new Function(...Object.keys(aides), "return (" + code.slice(a, i + 1) + ")")(...Object.values(aides));
}

const PAGES = {
  async "mes-cours.html"(){
    const brut = (await texteDe("mes-cours.html")).replace(/data:[^"')\s\\]{200,}/g, "");
    const h = new DOMParser().parseFromString(brut, "text/html");
    const ouvrir = (ancre, texte) => () => {
      quitter();
      const fr = byId("mcFrame"); fr.src = "mes-cours.html#" + ancre;
      byId("chMc").click();
      byId("home").hidden = true;
      dansCadre("mcFrame", "mes-cours.html", (d, w) => {
        if (typeof w.tab === "function"){ const e = d.getElementById(ancre); const s = e && e.closest("main>section"); if (s) w.tab(s.id); }
        const e = d.getElementById(ancre);
        if (e && texte) setTimeout(() => viser(e, texte), 200);
      });
    };
    const out = [];
    h.querySelectorAll("section details[id]").forEach(det => {
      const titre = det.querySelector("summary")?.textContent.trim() || det.id;
      const d = doc("Cours", "Mes cours · " + titre);
      let inter = "";
      det.querySelectorAll("h3,h4,h5,p,li,tr,figcaption").forEach(e => {
        if (e.parentElement.closest("p,li,tr")) return;
        const t = (e.tagName === "TR" ? [...e.cells].map(c => c.textContent).join(" | ") : e.textContent).replace(/\s+/g, " ").trim();
        if (/^H/.test(e.tagName)) inter = t;
        decouper(t, inter).forEach(s => seg(d, s.lieu, s.texte, ouvrir(det.id, s.texte)));
      });
      out.push(d);
    });
    const codes = [...h.querySelectorAll("script")].map(s => s.textContent.split("@@LT@@").join("<"));
    for (const code of codes){
      const set = litteral(code, /const SET\s*=/, {D: (t) => ({t, o: []}), Q: (t, o) => ({t, o})});
      if (set) Object.entries(set).forEach(([k, l]) => {
        const nav = h.querySelector(`nav [data-t="${k}"]`);
        const d = doc("Exercices Mes cours", `Mes cours · ${nav?.closest("nav").querySelector(".ttl")?.textContent || "Exercice"} · ${nav?.textContent || k}`);
        let n = 0;
        l.filter(q => q.t).forEach(q => seg(d, "Question " + (++n), joindre(q.t, q.o), ouvrir(k, sansBalises(q.t))));
        out.push(d);
      });
      const sujets = litteral(code, /const TOPICS\s*=/);
      if (sujets){
        const ajout = /Object\.assign\(TOPICS\s*,/g; let m;
        while ((m = ajout.exec(code))) Object.assign(sujets, litteral(code.slice(m.index), /Object\.assign\(TOPICS\s*,/));
        Object.values(sujets).forEach(t => {
          const d = doc("Exercices Mes cours", "Mes cours · Anatomie · " + t.title);
          [...(t.qcm || []), ...(t.qcd || [])].forEach((q, i) => seg(d, "Question " + (i + 1), joindre(q.q || q.t || q.s, q.opts || q.o || []), ouvrir("anat")));
          out.push(d);
        });
      }
    }
    return out;
  },
  async "sage-femme.html"(){
    return litteral(await texteDe("sage-femme.html"), /const EX\s*=/).map(x => {
      const d = doc("Sage-femme", x.t);
      x.d.forEach((q, i) => seg(d, "Question " + (i + 1), joindre(q.c || [], q.q, q.o.length > 2 ? q.o : []), () => {
        quitter(); window.SF_OPEN = x.id;
        const fr = byId("sfFrame");   // la page doit être rechargée pour ouvrir l'examen demandé
        if (fr.getAttribute("src")){ fr.contentDocument.rchAncien = true; fr.removeAttribute("src"); }
        byId("goSf").click();
        dansCadre("sfFrame", "sage-femme.html", f => { window.SF_OPEN = null; viser(f.body, sansBalises(q.q)); });
      }));
      return d;
    });
  },
  async "ped-train.js"(){
    const code = await texteDe("ped-train.js");
    const d = doc("Exercices L1 et L2", "Pédiatrie · entraînement (livre INFAS)");
    (litteral(code, /const PED_TRAIN\s*=/) || []).filter(q => /^Livre/.test(q.s)).forEach(q =>
      seg(d, "Question d'entraînement", joindre(q.q, q.t === "QCD" ? [] : q.o), page("goPe", "peFrame", "pediatrie-entrainement.html", () => {})));
    return [d];
  },
  async "sante-publique.html"(){
    const code = await texteDe("sante-publique.html");
    const onglet = (t, texte) => page("goSp", "spFrame", "sante-publique.html", f => { f.querySelector(`[data-t="${t}"]`)?.click(); viser(f.body, texte); });
    const formules = doc("Fiches et outils", "Formules de santé publique");
    const eqs = l => (l || []).map(e => `${e.lhs} = ${e.n}${e.d ? " / " + e.d : ""}${e.m ? " × " + e.m : ""}`);
    const pc = (num, t, pct, dec) => ({num, t, eqs: [{lhs: "PC", n: pct + " × Pt"}, {lhs: "Pt", n: "PC", d: dec}]});
    (litteral(code, /const F\s*=/, {pc}) || []).forEach(g => g.items.forEach(f =>
      seg(formules, `${g.g}, formule ${f.num}`, joindre(f.t, eqs(f.eqs), (f.sub || []).map(s => s.h + " : " + eqs(s.eqs).join(" ; ")), f.note || []), onglet("formules", f.t))));
    const exo = doc("Fiches et outils", "Santé publique · exercice à traiter");
    (litteral(code, /const Q\s*=/) || []).forEach((q, i) => seg(exo, "Question " + (i + 1), sansBalises(q[0]), onglet("exo", q[0])));
    return [formules, exo];
  },
  async "pev.html"(){
    const d = doc("Cours", "PEV · Programme Élargi de Vaccination");
    (litteral(await texteDe("pev.html"), /const SL\s*=/) || []).forEach(s => {
      const plat = v => typeof v === "string" ? [v] : Array.isArray(v) ? v.flatMap(plat) : [];
      const corps = joindre(s.t, (s.b || []).flatMap(b => plat(b.slice(1))), s.x || [], plat(s.tb || []));
      decouper(corps, `${s.s}, diapositive ${s.n}`).forEach(m => seg(d, m.lieu, m.texte, page("goPv", "pvFrame", "pev.html", f => viser(f.body, s.t || m.texte))));
    });
    return [d];
  },
  async "resume-pediatrie.html"(){
    const h = new DOMParser().parseFromString(await texteDe("resume-pediatrie.html"), "text/html");
    return [...h.querySelectorAll("#list details")].map(det => {
      const titre = det.querySelector("summary").textContent.trim();
      const d = doc("Cours", "Résumé pédiatrie · " + titre);
      det.querySelectorAll("p,li,tr,h3,h4").forEach(e => {
        if (e.parentElement.closest("p,li,tr")) return;
        const t = e.textContent.replace(/\s+/g, " ").trim();
        decouper(t, titre).forEach(s => seg(d, "", s.texte, page("goPd", "pdFrame", "resume-pediatrie.html", f => viser(f.body, s.texte))));
      });
      return d;
    });
  },
  async "glossaire-medical.html"(){
    const d = doc("Fiches et outils", "Glossaire médical");
    (litteral(await texteDe("glossaire-medical.html"), /const DATA\s*=/) || []).forEach(([mot, c, def]) =>
      seg(d, c, `${mot} : ${def}`, page("goGl", "glFrame", "glossaire-medical.html", (f, w) => filtrer(f, w, mot))));
    return [d];
  },
  async "prefixes-suffixes.html"(){
    const code = await texteDe("prefixes-suffixes.html");
    const d = doc("Fiches et outils", "Préfixes et suffixes");
    for (const [v, nom, onglet] of [["P", "Préfixe", "tP"], ["S", "Suffixe", "tS"]])
      (litteral(code, new RegExp("const " + v + "\\s*=")) || []).forEach(([f, sens, , ex]) =>
        seg(d, nom, joindre(`${f} : ${sens}`, ex || []), page("goPf", "pfFrame", "prefixes-suffixes.html", (p, w) => { p.getElementById(onglet)?.click(); filtrer(p, w, f); })));
    return [d];
  },
  async "classification-medicaments.html"(){
    const brut = litteral("[" + (/const RAW\s*=\s*("(?:\\.|[^"\\])*")/.exec(await texteDe("classification-medicaments.html")) || [, '""'])[1] + "]", /^/)[0];
    const d = doc("Fiches et outils", "Classification des médicaments");
    let rubrique = "";
    brut.split("\n").forEach(l => {
      if (l.startsWith("## ")){ rubrique = l.slice(3).trim(); return; }
      const t = l.replace(/^[#>*\-\s]+/, "").trim(), mot = () => derniere.fichier ? "" : derniere.texte;
      seg(d, rubrique, t, page("goMed", "cmFrame", "classification-medicaments.html", (f, w) => { if (hasAnyAccess()) filtrer(f, w, mot() || t.slice(0, 40)); }), {reserve: true});
    });
    return [d];
  },
  async "schemas-illustrations.html"(){
    const d = doc("Fiches et outils", "Schémas et illustrations");
    (litteral(await texteDe("schemas-illustrations.html"), /const DATA\s*=/) || []).forEach(x =>
      seg(d, "Schéma", x.t, page("goSc", "scFrame", "schemas-illustrations.html", (f, w) => filtrer(f, w, x.t))));
    return [d];
  }
};

let contenuSite = null, pagesChargees = null, pagesPretes = false, illisibles = [];
function preparer(){
  contenuSite ||= sources_memoire();
  pagesChargees ||= (async () => {
    for (const [nom, lirePage] of Object.entries(PAGES)){
      try{ contenuSite.push(...await lirePage()); }
      catch(e){ console.warn("Recherche : page non lue", nom, e); illisibles.push(nom); }
    }
    pagesPretes = true;
  })();
  return pagesChargees;
}

/* ---------- Recherche ---------- */
function trouver(n, termes){
  const plages = []; const vus = new Set();
  for (const t of termes){
    for (let i = n.indexOf(t); i >= 0; i = n.indexOf(t, i + t.length)){
      if (i && /[a-z0-9]/.test(n[i - 1])) continue;       // début de mot seulement
      plages.push([i, i + t.length]); vus.add(t);
    }
  }
  return {plages, vus};
}
function chercher(requete, depuisFichier){
  const q = normaliser(requete).n.trim();
  if (!q) return {liste: [], note: ""};
  const termes = mots(q).slice(0, 80);
  const tous = [...(contenuSite || []), ...mesFichiers].flatMap(d => d.segments.map(s => ({d, s, n: (s._n ||= normaliser(s.texte)).n})));
  if (!depuisFichier){
    const exact = [];
    for (const x of tous){ const r = trouver(x.n, [q]); if (r.plages.length) exact.push({...x, ...r}); }
    if (exact.length) return {liste: exact, note: ""};
  }
  if (!termes.length) return {liste: [], note: ""};
  const trouves = [];
  for (const x of tous){ const r = trouver(x.n, termes); if (r.vus.size) trouves.push({...x, ...r}); }
  const freq = {};
  trouves.forEach(x => x.vus.forEach(t => freq[t] = (freq[t] || 0) + 1));
  trouves.forEach(x => x.score = [...x.vus].reduce((s, t) => s + Math.log(1 + tous.length / freq[t]), 0));
  trouves.sort((a, b) => b.score - a.score);
  if (depuisFichier){
    const mini = Math.min(3, Math.ceil(termes.length / 2));
    const bons = trouves.filter(x => x.vus.size >= mini);
    return {liste: bons.filter(x => x.score >= bons[0].score * .35).slice(0, 150), note: "Passages les plus proches du texte lu."};
  }
  const complets = trouves.filter(x => x.vus.size === termes.length);
  if (complets.length) return {liste: complets, note: "Expression exacte absente : passages contenant tous les mots."};
  return {liste: trouves, note: "Expression exacte absente : passages contenant une partie des mots."};
}
function surligner(p, texte, pos, plages, entier){
  const o = plages.map(([a, b]) => [pos[a], pos[b - 1] + 1]).sort((a, b) => a[0] - b[0]);
  const debut = entier || !o.length ? 0 : Math.max(0, o[0][0] - 90);
  const fin = entier ? texte.length : Math.min(texte.length, debut + 280);
  let c = debut;
  p.replaceChildren(debut ? "… " : "");
  for (const [a, b] of o){
    if (a < c || b > fin) continue;
    const m = document.createElement("mark"); m.textContent = texte.slice(a, b);
    p.append(texte.slice(c, a), m); c = b;
  }
  p.append(texte.slice(c, fin), fin < texte.length ? " …" : "");
}


let derniere = {texte: "", fichier: false}, filtre = "", numero = 0;
async function rechercher(requete, depuisFichier = false){
  if (requete !== derniere.texte) filtre = "";
  derniere = {texte: requete, fichier: depuisFichier};
  const n = ++numero;
  if (!requete.trim()){ $("Resultats").replaceChildren(); $("Filtres").replaceChildren(); return etat(""); }
  etat("Recherche en cours…");
  await new Promise(r => setTimeout(r, 30));
  const fin = preparer();
  if (!pagesPretes){
    if (n !== numero) return;
    afficher(" Lecture des autres pages du site…");
    await fin;
  }
  if (n === numero) afficher("");
}
function afficher(suite){
  const {liste: tout, note} = chercher(derniere.texte, derniere.fichier);
  const zone = $("Resultats"); zone.replaceChildren();
  const comptes = {}; tout.forEach(x => comptes[x.d.cat] = (comptes[x.d.cat] || 0) + 1);
  if (!comptes[filtre]) filtre = "";
  $("Filtres").replaceChildren(...(tout.length ? [["", "Tout", tout.length], ...Object.entries(comptes).map(([c, k]) => [c, c, k])] : []).map(([v, nom, k]) => {
    const b = document.createElement("button"); b.type = "button"; b.textContent = `${nom} (${k})`;
    b.setAttribute("aria-pressed", v === filtre);
    b.onclick = () => { filtre = v; afficher(""); };
    return b;
  }));
  const manque = !suite && illisibles.length ? ` Pages non lues (connexion ?) : ${illisibles.join(", ")}.` : "";
  if (!tout.length) return etat((suite ? "Recherche en cours…" : "Aucune mention trouvée.") + suite + manque);
  const liste = filtre ? tout.filter(x => x.d.cat === filtre) : tout;
  etat(`${tout.length} passage(s) trouvé(s). ${note}${suite}${manque}`);
  let affiches = 0;
  const plus = document.createElement("button");
  plus.type = "button"; plus.className = "rchBtn"; plus.textContent = "Afficher la suite";
  function lot(){
    plus.remove();
    for (const x of liste.slice(affiches, affiches += 30)){
      const art = document.createElement("article"); art.className = "rchRes";
      const h = document.createElement("div"); h.className = "rchTete";
      const nom = document.createElement("b"); nom.textContent = x.d.nom;
      const lieu = document.createElement("span"); lieu.textContent = [x.d.cat, x.s.lieu].filter(Boolean).join(" · ");
      h.append(nom, lieu);
      const p = document.createElement("p"); let entier = false;
      const cache = x.s.reserve && !hasAnyAccess();
      if (cache) p.textContent = "🔒 Mentionné dans cette rubrique. Contenu réservé aux abonnés.";
      else surligner(p, x.s.texte, x.s._n.pos, x.plages, entier);
      const actions = document.createElement("div"); actions.className = "rchActions";
      if (x.s.ouvrir){
        const o = document.createElement("button"); o.type = "button"; o.className = "rchBtn plein"; o.textContent = "Ouvrir →";
        o.onclick = x.s.ouvrir; actions.append(o);
      }
      if (!cache && x.s.texte.length > 280){
        const b = document.createElement("button"); b.type = "button"; b.className = "rchBtn"; b.textContent = "Voir tout le passage";
        b.onclick = () => { entier = !entier; b.textContent = entier ? "Réduire" : "Voir tout le passage"; surligner(p, x.s.texte, x.s._n.pos, x.plages, entier); };
        actions.append(b);
      }
      art.append(h, p, actions); zone.append(art);
    }
    if (affiches < liste.length) zone.append(plus);
  }
  plus.onclick = lot; lot();
}
const relancer = () => rechercher(derniere.texte, derniere.fichier);

/* ---------- Navigation ---------- */
const sec = byId("rch"), retour = byId("rchRetour");
let hauteur = 0;
function seulement(id){ document.querySelectorAll("body>section, #app").forEach(e => e.hidden = e.id !== id); }
function entrer(){ seulement("rch"); retour.hidden = true; scrollTo(0, 0); preparer(); }
function quitter(){ if (!sec.hidden) hauteur = scrollY; seulement("home"); retour.hidden = false; scrollTo(0, 0); }
retour.onclick = () => {
  if (!byId("de").hidden) byId("deBack").click();     // arrête le minuteur du sujet ouvert
  seulement("rch"); retour.hidden = true; scrollTo(0, hauteur);
};
$("Back").onclick = () => { seulement("home"); retour.hidden = true; scrollTo(0, 0); };

/* ---------- Mes propres fichiers ---------- */
function ajouter(d){
  mesFichiers = mesFichiers.filter(x => x.nom !== d.nom);
  mesFichiers.push({...d, cat: "Mes fichiers"});
}
function afficherDocs(){
  $("Docs").replaceChildren(...mesFichiers.map(d => {
    const li = document.createElement("li"), s = document.createElement("span"), b = document.createElement("button");
    s.textContent = `📄 ${d.nom} (${d.segments.length} passages)`;
    b.type = "button"; b.className = "rchBtn"; b.textContent = "Retirer";
    b.onclick = async () => { mesFichiers = mesFichiers.filter(x => x !== d); await memoriser(st => st.delete(d.nom)); afficherDocs(); relancer(); };
    li.append(s, b); return li;
  }));
}
let occupe = false;
async function tache(fn){
  if (occupe) return etat("Une lecture est déjà en cours, patientez…");
  occupe = true;
  const boutons = sec.querySelectorAll("#rchForm button, #rchImport, #rchRelancer");
  boutons.forEach(b => b.disabled = true);
  try{ await fn(); }
  catch(e){ etat("Erreur : " + (e.message || e)); }
  finally{ occupe = false; boutons.forEach(b => b.disabled = false); }
}
function importer(fichiers){
  const liste = [...fichiers];
  if (!liste.length) return;
  tache(async () => {
    let nb = 0; const echecs = []; let ignores = 0;
    async function un(blob, nom){
      try{
        const d = {nom, segments: await lire(blob, nom)};
        if (!d.segments.length) throw new Error("aucun texte trouvé");
        ajouter(d); await memoriser(st => st.put(d)); nb++;
      }catch(e){ echecs.push(`${nom} (${e.message || e})`); }
    }
    for (const f of liste){
      if (ext(f.name) !== "zip"){ await un(f, f.name); continue; }
      try{
        await charger(CDN.zip);
        const z = await JSZip.loadAsync(f);
        for (const entree of Object.values(z.files)){
          if (entree.dir || /(^|\/)(node_modules|__MACOSX|vendor)\/|\.min\.js$/.test(entree.name)) continue;
          if (![...EXT_TEXTE, "pdf", "docx"].includes(ext(entree.name))){ ignores++; continue; }
          await un(await entree.async("blob"), entree.name);
        }
      }catch(e){ echecs.push(`${f.name} (${e.message || e})`); }
    }
    afficherDocs();
    const bilan = `${nb} fichier(s) ajouté(s).`
      + (ignores ? ` ${ignores} image(s) ou autre(s) fichier(s) du ZIP ignoré(s).` : "")
      + (echecs.length ? " Non lus : " + echecs.join(", ") : "");
    await rechercher(derniere.texte, derniere.fichier);
    etat(bilan + " " + $("Etat").textContent);
  });
}


function rechercherParFichier(f){
  if (!f) return;
  clearTimeout(minuterie);
  tache(async () => {
    const texte = (await lire(f, f.name || "photo.jpg")).map(s => s.texte).join("\n");
    if (!texte.trim()) return etat("Aucun texte lisible. Reprenez la photo de près, bien éclairée et droite.");
    $("Lu").hidden = false; $("TexteLu").value = texte; $("Q").value = "";
    await rechercher(texte, true);
  });
}

/* ---------- Événements ---------- */
let minuterie;
$("Form").onsubmit = e => { e.preventDefault(); clearTimeout(minuterie); $("Lu").hidden = true; $("Q").blur(); rechercher($("Q").value); };
$("Q").oninput = () => { clearTimeout(minuterie); minuterie = setTimeout(() => {
  if (!occupe && ($("Q").value.trim().length > 2 || !$("Q").value)){ $("Lu").hidden = true; rechercher($("Q").value); }
}, 450); };
$("Relancer").onclick = () => rechercher($("TexteLu").value, true);
$("Fichier").onclick = () => $("FRequete").click();
$("Import").onclick = () => $("FImport").click();
for (const id of ["FRequete", "FCamera"]) $(id).onchange = e => { rechercherParFichier(e.target.files[0]); e.target.value = ""; };
$("FImport").onchange = e => { importer(e.target.files); e.target.value = ""; };
const depot = $("Depot");
depot.ondragover = e => { e.preventDefault(); depot.classList.add("survol"); };
depot.ondragleave = () => depot.classList.remove("survol");
depot.ondrop = e => { e.preventDefault(); depot.classList.remove("survol"); importer(e.dataTransfer.files); };
// Caméra : appareil photo du téléphone, ou webcam sur ordinateur
let flux = null;
function arreter(){ flux?.getTracks().forEach(t => t.stop()); flux = null; }
$("Camera").onclick = async () => {
  if (matchMedia("(pointer: coarse)").matches || !navigator.mediaDevices?.getUserMedia) return $("FCamera").click();
  try{
    flux = await navigator.mediaDevices.getUserMedia({video: {facingMode: "environment", width: {ideal: 1920}}});
    $("Video").srcObject = flux; $("Dlg").showModal();
  }catch(e){ etat("Caméra indisponible : choisissez une image."); $("FCamera").click(); }
};
$("Fermer").onclick = () => $("Dlg").close();
$("Dlg").onclose = arreter;
$("Photo").onclick = () => {
  const v = $("Video"); if (!v.videoWidth) return;
  const c = document.createElement("canvas"); c.width = v.videoWidth; c.height = v.videoHeight;
  c.getContext("2d").drawImage(v, 0, 0);
  $("Dlg").close();
  c.toBlob(b => rechercherParFichier(new File([b], "photo.jpg", {type: "image/jpeg"})), "image/jpeg", .92);
};


/* Barre de l'accueil */
byId("rchAccueil").onsubmit = e => {
  e.preventDefault();
  const v = byId("rchAccueilQ").value; entrer(); $("Q").value = v; $("Lu").hidden = true; rechercher(v);
};
byId("rchAccueilFichier").onclick = () => { entrer(); $("Fichier").click(); };
byId("rchAccueilCamera").onclick = () => { entrer(); $("Camera").click(); };

(async () => { (await memoriser(st => st.getAll()) || []).forEach(ajouter); afficherDocs(); })();
})();
