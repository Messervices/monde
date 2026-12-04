/* ACCÈS PAR CODE pour les pages autonomes (révision chronométrée, monitorage).
   Même logique que les sujets D.E BLANC du site : on peut travailler librement, le code d'accès n'est demandé qu'au moment de voir
   les corrections / résultats. Un code valable sur une page l'est sur tout le site (même mémorisation : localStorage « infas_acces »).
   À charger APRÈS access.js (liste des empreintes de codes, tarifs, numéro de l'administrateur).
   API : AccesCode.has() → true si un code valide est déjà enregistré ;
         AccesCode.require(suite, message) → exécute suite() tout de suite si l'accès est actif, sinon ouvre la fenêtre « Code d'accès ». */
(function () {
  'use strict';
  var KEY = 'infas_acces', box = null, onOk = null, lastFocus = null;

  function store() { try { return JSON.parse(localStorage.getItem(KEY) || '{}') } catch (e) { return {} } }
  function saveStore(o) { try { localStorage.setItem(KEY, JSON.stringify(o)) } catch (e) {} }
  function acc() { return typeof ACCESS !== 'undefined' ? ACCESS : null }
  function list(lv) { var a = acc(); return (a && a.codes && a.codes[lv]) || [] }
  function okHash(lv, h) { return !!h && (list(lv).indexOf(h) >= 0 || list('all').indexOf(h) >= 0) }
  function hasAccess(lv) { var o = store(); return okHash(lv, o[lv]) || okHash(lv, o.all) }
  function has() { return ['1', '2', '3'].some(hasAccess) }

  var CSS = '.ac-gate{position:fixed;inset:0;z-index:2147483000;background:rgba(6,20,25,.78);display:flex;align-items:flex-start;justify-content:center;overflow:auto;padding:max(16px,env(safe-area-inset-top,0px)) 14px max(16px,env(safe-area-inset-bottom,0px));font-family:system-ui,-apple-system,"Segoe UI",Roboto,Arial,sans-serif}' +
    '.ac-gate[hidden]{display:none}' +
    '.ac-box{position:relative;box-sizing:border-box;background:var(--card,var(--white,#fff));color:var(--ink,#18312b);width:100%;max-width:440px;border-radius:18px;padding:22px 18px 20px;margin:auto;box-shadow:0 14px 40px rgba(0,0,0,.45);text-align:left;font-size:16px;line-height:1.45}' +
    '.ac-box *{box-sizing:border-box}' +
    '.ac-box h2{margin:0 30px 6px 0;font-size:1.25rem;line-height:1.25;color:inherit}' +
    '.ac-box p{margin:6px 0;color:inherit}' +
    '.ac-x{position:absolute;top:8px;right:10px;width:40px;height:40px;background:none;border:0;font-size:1.8rem;line-height:1;color:var(--muted,#60756e);cursor:pointer;padding:0;border-radius:8px}' +
    '.ac-in{display:flex;gap:8px;margin-top:12px}' +
    '.ac-in input{flex:1;min-width:0;font:inherit;font-size:1.15rem;font-weight:700;letter-spacing:.14em;text-transform:uppercase;text-align:center;padding:10px;border:2px solid var(--line,#d1d5db);border-radius:10px;background:var(--bg,#f4f7f6);color:var(--ink,#18312b)}' +
    '.ac-ok{flex:none;border:0;border-radius:10px;padding:10px 16px;font:inherit;font-weight:700;cursor:pointer;background:var(--teal,var(--green,#0b6b50));color:#fff;min-height:48px;width:auto}' +
    '.ac-err{min-height:1.3em;margin:6px 0 0;color:var(--ko,var(--red,#b91c1c));font-weight:600;font-size:.92rem}' +
    '.ac-pay{margin-top:14px;padding:16px;border-radius:14px;background:var(--bg,#f4f7f6);border:1px solid var(--line,#d1d5db);text-align:center}' +
    '.ac-pay h3{margin:0 0 8px;font-size:1.05rem;color:inherit}' +
    '.ac-price{display:flex;flex-direction:column;gap:2px;margin:0 0 8px;font-size:1rem}' +
    '.ac-price b{font-size:.78rem;letter-spacing:.14em;text-transform:uppercase;opacity:.75}' +
    '.ac-sub{font-size:.88rem;opacity:.92}' +
    '.ac-qr{display:block;width:210px;max-width:70%;height:auto;margin:10px auto;border-radius:12px;border:3px solid #fff;background:#fff}' +
    '.ac-wa{display:block;margin-top:12px;padding:13px 16px;border-radius:12px;background:#25a244;color:#fff;font-weight:700;text-decoration:none;text-align:center;min-height:48px}' +
    '.ac-tel{margin:8px 0 0;font-size:.82rem;opacity:.85}' +
    '.ac-x:focus-visible,.ac-ok:focus-visible,.ac-wa:focus-visible,.ac-in input:focus-visible{outline:3px solid #e0a526;outline-offset:2px}';

  function build() {
    if (box) return;
    var st = document.createElement('style'); st.id = 'ac-css'; st.textContent = CSS; document.head.appendChild(st);
    var a = acc(), wa = a && a.admin ? a.admin.wa : '', tel = a && a.admin ? String(a.admin.tel).replace(/(\d\d)(?=\d)/g, '$1 ').trim() : '';
    var prix = (a && a.prix && a.prix.mois) || '1 000 FCFA';
    box = document.createElement('div');
    box.className = 'ac-gate'; box.hidden = true;
    box.setAttribute('role', 'dialog'); box.setAttribute('aria-modal', 'true'); box.setAttribute('aria-labelledby', 'acT');
    box.innerHTML =
      '<div class="ac-box"><button type="button" class="ac-x" aria-label="Fermer">×</button>' +
      '<h2 id="acT">🔒 Code d\'accès requis</h2><p id="acP"></p>' +
      '<div class="ac-in"><input id="acIn" type="text" autocomplete="off" autocapitalize="characters" spellcheck="false" placeholder="XXXX-XXXX-XXXX" maxlength="16" aria-label="Code d\'accès"><button type="button" class="ac-ok">Valider</button></div>' +
      '<div class="ac-err" id="acErr" role="alert"></div>' +
      '<div class="ac-pay"><h3>🔓 Obtenir un code d\'accès</h3>' +
      '<p class="ac-price"><b>Inscription</b><span><strong>' + prix.replace(/&/g, '&amp;').replace(/</g, '&lt;') + '</strong> / mois</span></p>' +
      '<p class="ac-sub">Scannez le QR code avec l\'application <b>Wave</b> pour payer.</p>' +
      '<img class="ac-qr" src="images/wave-qr.jpg" alt="QR code Wave pour payer l\'inscription">' +
      '<p class="ac-sub">Après le paiement, l\'administrateur vous envoie votre code d\'accès.</p>' +
      '<a class="ac-wa" target="_blank" rel="noopener" href="https://wa.me/' + wa + '?text=' + encodeURIComponent('Bonjour, je souhaite un code d\'accès à « MON D.E INFAS ».') + '">💬 Contacter l\'administrateur sur WhatsApp</a>' +
      '<p class="ac-tel">WhatsApp : <b>' + tel + '</b> · pour plus d\'informations</p></div></div>';
    document.body.appendChild(box);
    var inp = box.querySelector('#acIn');
    box.querySelector('.ac-x').onclick = close;
    box.querySelector('.ac-ok').onclick = submit;
    inp.onkeydown = function (e) { if (e.key === 'Enter') { e.preventDefault(); submit() } };
    box.onclick = function (e) { if (e.target === box) close() };
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && box && !box.hidden) close() });
  }
  function open(msg) {
    build();
    box.querySelector('#acP').textContent = msg || 'Les corrections sont réservées aux abonnés (' + ((acc() && acc().prix && acc().prix.mois) || '1 000 FCFA') + ' / mois). Contactez l\'administrateur sur WhatsApp pour obtenir votre code, puis saisissez-le ci-dessous.';
    var inp = box.querySelector('#acIn'); inp.value = ''; box.querySelector('#acErr').textContent = '';
    lastFocus = document.activeElement;
    box.hidden = false; box.scrollTop = 0; document.body.style.overflow = 'hidden';
    setTimeout(function () { inp.focus() }, 50);
  }
  function close() {
    if (!box) return;
    box.hidden = true; onOk = null; document.body.style.overflow = '';
    if (lastFocus && lastFocus.focus) { try { lastFocus.focus() } catch (e) {} }
  }
  function submit() {
    var inp = box.querySelector('#acIn'), err = box.querySelector('#acErr'), code = inp.value.trim();
    if (!code) { err.textContent = 'Saisissez votre code.'; return }
    if (typeof hashCode !== 'function' || !acc()) { err.textContent = 'La liste des codes n\'a pas pu être chargée. Vérifiez votre connexion puis réessayez.'; return }
    var ha = hashCode('all', code), hit = list('all').indexOf(ha) >= 0 ? ['all', ha] : null;
    if (!hit) {
      ['1', '2', '3'].some(function (l) { var h = hashCode(l, code); if (list(l).indexOf(h) >= 0) { hit = [l, h]; return true } return false });
    }
    if (hit) {
      var o = store(); o[hit[0]] = hit[1]; saveStore(o);
      var d = onOk; close(); if (d) d();
    } else { err.textContent = 'Code incorrect. Vérifiez-le ou contactez l\'administrateur.'; inp.select() }
  }
  function require(done, msg) {
    if (has()) { done(); return }
    if (box && !box.hidden) return;
    onOk = done; open(msg);
  }
  window.AccesCode = { has: has, require: require };
})();
