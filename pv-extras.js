/* =========================================================
   pv-extras.js — Surcouche LRPGN Mobilité
   - Bandeau CNIL & transmission sur la page d'accueil (+ "J'ai compris")
   - Contrôle de complétude avant PDF / archivage (1re exportation incluse)
   - Verrouillage des PV archivés (réouverture explicite)
   - Confirmation + effacement des signatures lors d'une modification
   - Ré-extraction directe sans resigner si le PV est déjà signé
   - Blocage de l'export si la zone de signature manuscrite est vide
   - Rappel de transmission dans la modale (non signé) ou à valider (déjà signé)
   - Suppression simple par confirmation OK / Annuler
   - Dates éditées sur le PV au format « jj mois aaaa »
   - Bibliothèque de phrases types personnalisables
   - Nom de fichier PDF explicite
   - PDF protégé par mot de passe (AES-256), généré localement ; impression non protégée en option
   - Aperçu A4 mis à l'échelle, liste d'archives, ergonomie mobile
   À charger APRÈS le <script> principal de index.html.
   ========================================================= */
(function () {
  'use strict';

  /* ---------- utilitaires ---------- */
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => (
    { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const svg = (p) => '<svg class="ic" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" ' +
    'stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + p + '</svg>';
  const ICON = {
    home: svg('<path d="M3 11l9-8 9 8"/><path d="M5 10v10h14V10"/>'),
    sliders: svg('<path d="M4 6h10M18 6h2M4 12h4M12 12h8M4 18h12M20 18h0"/><circle cx="16" cy="6" r="2"/><circle cx="10" cy="12" r="2"/><circle cx="18" cy="18" r="2"/>'),
    lock: svg('<rect x="4" y="11" width="16" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/>'),
    clock: svg('<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>'),
    calendar: svg('<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M16 3v4M8 3v4M3 10h18"/>'),
    book: svg('<path d="M4 4h12a4 4 0 0 1 4 4v12H8a4 4 0 0 1-4-4z"/><path d="M4 16a4 4 0 0 1 4-4h12"/>'),
    search: svg('<circle cx="11" cy="11" r="7"/><path d="M21 21l-4.3-4.3"/>'),
    shield: svg('<path d="M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z"/>'),
    door: svg('<rect x="5" y="3" width="14" height="18" rx="1"/><circle cx="15" cy="12" r="1"/>'),
    camera: svg('<path d="M4 8h3l2-3h6l2 3h3v11H4z"/><circle cx="12" cy="13" r="3.5"/>'),
    zoom: svg('<circle cx="11" cy="11" r="7"/><path d="M21 21l-4.3-4.3M11 8v6M8 11h6"/>'),
    edit: svg('<path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/>'),
    check: svg('<path d="M5 12l5 5L20 7"/>'),
    folder: svg('<path d="M3 6a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>')
  };

  const KEY_EXTRAS = 'gnd_pv_extras_v1';
  const KEY_SNIP = 'gnd_pv_snippets_v1';
  const KEY_CNIL_ACK = 'gnd_pv_cnil_ack_v1';
  const DEFAULT_EXTRAS = { corg: 'CORG de LA ROCHE SUR YON' };
  const OLD_CORG = 'CORG de LA ROCHE SUR YON';
  const SIG_KEYS = [
    'signatureDataUrl', 'presentSignatureDataUrl', 'opjSignatureDataUrl',
    'w1SignatureDataUrl', 'w2SignatureDataUrl', 'tripleOpjSignatureDataUrl'
  ];

  const TYPE_LABELS = {
    transport_constat: 'PV Transport (Constatations)',
    transport_interp: 'PV Transport (Interpellation)',
    police_route: 'PV Constatations - Police de la route',
    interpellation: 'PV Interpellation & MAD',
    planche_photo: 'Planche photographique',
    perquisition: 'PV Perquisition (Flagrance)'
  };
  const TYPE_SHORT = {
    transport_constat: 'Constatations', transport_interp: 'Transport-interpellation',
    police_route: 'Police-route', interpellation: 'Interpellation-MAD',
    perquisition: 'Perquisition', planche_photo: ''
  };

  function getExtras() {
    try { return Object.assign({}, DEFAULT_EXTRAS, JSON.parse(localStorage.getItem(KEY_EXTRAS) || '{}')); }
    catch (e) { return Object.assign({}, DEFAULT_EXTRAS); }
  }

  /* ---------- notifications non bloquantes ---------- */
  function toast(msg, type, ms) {
    let host = $('#toast-host');
    if (!host) {
      host = document.createElement('div');
      host.id = 'toast-host';
      host.setAttribute('role', 'status');
      host.setAttribute('aria-live', 'polite');
      document.body.appendChild(host);
    }
    const t = document.createElement('div');
    t.className = 'toast ' + (type || '');
    t.textContent = msg;
    host.appendChild(t);
    setTimeout(() => {
      t.classList.add('out');
      setTimeout(() => t.remove(), 320);
    }, ms || Math.min(8000, 2500 + String(msg).length * 35));
  }
  window.alert = function (m) {
    const s = String(m);
    toast(s, /saturé|Impossible|invalide|Erreur/i.test(s) ? 'error' : 'ok');
  };

  /* ---------- correctifs : date locale ---------- */
  function localISO(d) {
    const p = (n) => String(n).padStart(2, '0');
    return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate());
  }
  window.getTodayISO = function () { return localISO(new Date()); };

  /* ---------- bandeau CNIL & transmission (Accueil) ---------- */
  function placeCnilNotice(box, ack) {
    const home = $('#view-home');
    if (!home || !box) return;
    const btn = $('.cnil-actions', box);
    if (ack) {
      box.classList.add('ack');
      if (btn) btn.remove();
      home.appendChild(box);
    } else {
      const firstCard = $('.card', home);
      if (firstCard) firstCard.insertBefore(box, firstCard.firstChild);
    }
  }

  function renderCnilNotice() {
    const home = $('#view-home');
    if (!home) return;
    let ack = false;
    try { ack = localStorage.getItem(KEY_CNIL_ACK) === '1'; } catch (e) { /* ignore */ }

    let box = $('#cnil-home-notice');
    if (!box) {
      box = document.createElement('div');
      box.id = 'cnil-home-notice';
      box.className = 'cnil-notice no-print';
      box.innerHTML =
        '<h3>Conservation des données (principes CNIL) &amp; transmission</h3>' +
        '<p>Les procès-verbaux et pièces restent stockés localement sur ce terminal. ' +
        'Ne conservez pas sans motif légitime les actes sur l\'appareil après traitement.</p>' +
        '<ul>' +
        '<li><strong>Durée de conservation :</strong> purgez les brouillons et archives locales dès que l\'export est classé ou versé.</li>' +
        '<li><strong>Transmission :</strong> privilégiez un canal sécurisé et chiffré.</li>' +
        '</ul>' +
        '<div class="cnil-actions"><button type="button" class="btn btn-sm btn-primary" id="btn-cnil-ack">J\'ai compris</button></div>';

      const ackBtn = $('#btn-cnil-ack', box);
      if (ackBtn) {
        ackBtn.addEventListener('click', () => {
          try { localStorage.setItem(KEY_CNIL_ACK, '1'); } catch (e) { /* ignore */ }
          placeCnilNotice(box, true);
        });
      }
    }
    placeCnilNotice(box, ack);
  }

  /* ---------- signatures : confirmation, restauration & effacement ---------- */
  const isSigned = (r) => !!(r && SIG_KEYS.some((k) => !!r[k]));
  let editSigPromptArmed = true;

  function syncGlobalsFromPV(rec) {
    if (!rec) return;
    try {
      if (rec.signatureDataUrl) window.currentSignatureDataUrl = rec.signatureDataUrl;
      if (rec.presentSignatureDataUrl) window.currentPresentSignatureDataUrl = rec.presentSignatureDataUrl;
      if (rec.opjSignatureDataUrl) window.currentOpjSignatureDataUrl = rec.opjSignatureDataUrl;
      if (rec.w1SignatureDataUrl) window.currentW1SignatureDataUrl = rec.w1SignatureDataUrl;
      if (rec.w2SignatureDataUrl) window.currentW2SignatureDataUrl = rec.w2SignatureDataUrl;
      if (rec.tripleOpjSignatureDataUrl) window.currentTripleOpjSignatureDataUrl = rec.tripleOpjSignatureDataUrl;
    } catch (e) { /* ignore */ }
  }

  function wipeSignaturesForRecord(id) {
    SIG_KEYS.forEach((k) => {
      if (currentPV && (!id || currentPV.id === id)) currentPV[k] = '';
      try { window[k] = ''; } catch (e) { /* ignore */ }
    });
    if (typeof clearStoredSignatures === 'function') {
      try { clearStoredSignatures(); } catch (e) { /* ignore */ }
    }
    if (!id) return;
    try {
      const recs = getAllRecords();
      const idx = recs.findIndex((r) => r.id === id);
      if (idx >= 0) {
        SIG_KEYS.forEach((k) => { recs[idx][k] = ''; });
        localStorage.setItem(STORAGE_RECORDS, JSON.stringify(recs));
      }
    } catch (e) { /* ignore */ }
    updatePreviewSignatureButtons();
  }

  function confirmAndClearSignaturesIfSigned(recOrPv, reason) {
    const target = recOrPv || currentPV;
    if (!isSigned(target)) return true;
    const ok = confirm(
      'Ce procès-verbal est déjà signé.\n\n' +
      (reason || 'Toute modification') + ' va effacer la signature actuelle et il faudra resigner avant de créer le PDF.\n\n' +
      'Confirmez-vous la modification ?'
    );
    if (!ok) return false;
    wipeSignaturesForRecord(target.id);
    toast('Signature effacée : il faudra resigner après modification.', 'ok', 4200);
    return true;
  }

  function bindSignatureClearOnFormEdit() {
    const form = $('#pv-form');
    if (!form || form.dataset.sigGuard) return;
    form.dataset.sigGuard = '1';
    const guard = () => {
      if (!editSigPromptArmed) return;
      if (!currentPV || !isSigned(currentPV)) return;
      editSigPromptArmed = false;
      const ok = confirmAndClearSignaturesIfSigned(currentPV, 'La modification du procès-verbal');
      if (!ok) {
        const saved = getAllRecords().find((r) => r.id === currentPV.id);
        if (saved && typeof loadPVIntoEditor === 'function') {
          loadPVIntoEditor(JSON.parse(JSON.stringify(saved)));
          SIG_KEYS.forEach((k) => { currentPV[k] = saved[k] || ''; });
          syncGlobalsFromPV(saved);
        }
      }
      setTimeout(() => { editSigPromptArmed = true; }, 350);
    };
    form.addEventListener('input', guard, true);
    form.addEventListener('change', guard, true);
  }

  function closeTxReminderModal() {
    const m = $('#tx-reminder-modal');
    if (m) m.remove();
  }

  /* =========================================================
     3 bis. PDF PROTÉGÉ PAR MOT DE PASSE (chiffrement AES-256)
     Pages rendues localement → JPEG → PDF → chiffrement ISO 32000-2
     (V5/R6, AES-256) avec WebCrypto. Aucune bibliothèque externe,
     aucun appel réseau : rien ne quitte le téléphone.
     ========================================================= */
  const PW_MIN = 12;
  const PW_CHARS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'; // 31 signes, sans 0/O/1/I/L
  const te = new TextEncoder();
  const u8cat = (...arrs) => {
    let n = 0;
    arrs.forEach((a) => { n += a.length; });
    const out = new Uint8Array(n);
    let p = 0;
    arrs.forEach((a) => { out.set(a, p); p += a.length; });
    return out;
  };
  const rndBytes = (n) => crypto.getRandomValues(new Uint8Array(n));
  const toHex = (u) => Array.from(u, (b) => b.toString(16).padStart(2, '0')).join('');
  const nextFrame = () => new Promise((r) => requestAnimationFrame(() => r()));

  function generatePassword() {
    const out = [];
    while (out.length < 16) {
      const b = rndBytes(32);
      for (let i = 0; i < b.length && out.length < 16; i++) {
        if (b[i] < 248) out.push(PW_CHARS[b[i] % 31]); // 248 = 31 × 8 : tirage sans biais
      }
    }
    return [0, 4, 8, 12].map((i) => out.slice(i, i + 4).join('')).join('-');
  }

  /* ---- chiffrement : algorithme 2.B (R6) et objets AESV3 ---- */
  async function aesCbcRaw(keyBytes, iv, data) {
    // AES-CBC sans bourrage : WebCrypto ajoute un bloc de padding final, on l'écarte.
    const key = await crypto.subtle.importKey('raw', keyBytes, { name: 'AES-CBC' }, false, ['encrypt']);
    const out = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-CBC', iv: iv }, key, data));
    return out.subarray(0, data.length);
  }
  const shaDigest = async (alg, data) => new Uint8Array(await crypto.subtle.digest(alg, data));

  async function hash2B(pw, salt, udata) {
    let k = await shaDigest('SHA-256', u8cat(pw, salt, udata));
    let e = new Uint8Array(1);
    let i = 0;
    while (i < 64 || e[e.length - 1] > i - 32) {
      const unit = u8cat(pw, k, udata);
      const k1 = new Uint8Array(unit.length * 64);
      for (let j = 0; j < 64; j++) k1.set(unit, j * unit.length);
      e = await aesCbcRaw(k.subarray(0, 16), k.subarray(16, 32), k1);
      let r = 0;
      for (let j = 0; j < 16; j++) r += e[j];
      r %= 3;
      k = await shaDigest(r === 0 ? 'SHA-256' : (r === 1 ? 'SHA-384' : 'SHA-512'), e);
      i++;
    }
    return k.subarray(0, 32);
  }

  const asciiOnly = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^\x20-\x7e]/g, '');

  async function buildEncryptedPdf(pages, userPassword, title) {
    const empty = new Uint8Array(0);
    const zero16 = new Uint8Array(16);
    const fileKey = rndBytes(32);
    const P = -1340; // impression + accessibilité autorisées ; modification, copie, annotation refusées
    const upw = te.encode(userPassword).slice(0, 127);
    // Mot de passe « propriétaire » aléatoire et jamais conservé : les restrictions ne peuvent pas être levées par l'utilisateur.
    const opw = te.encode(generatePassword() + generatePassword()).slice(0, 127);

    const uvs = rndBytes(8), uks = rndBytes(8);
    const U = u8cat(await hash2B(upw, uvs, empty), uvs, uks);
    const UE = await aesCbcRaw(await hash2B(upw, uks, empty), zero16, fileKey);
    const ovs = rndBytes(8), oks = rndBytes(8);
    const O = u8cat(await hash2B(opw, ovs, U), ovs, oks);
    const OE = await aesCbcRaw(await hash2B(opw, oks, U), zero16, fileKey);
    const perms = new Uint8Array(16);
    const dv = new DataView(perms.buffer);
    dv.setInt32(0, P, true);
    dv.setUint32(4, 0xFFFFFFFF, true);
    perms.set([0x54, 0x61, 0x64, 0x62], 8); // 'T' 'a' 'd' 'b'
    perms.set(rndBytes(4), 12);
    const Perms = await aesCbcRaw(fileKey, zero16, perms);

    const objKey = await crypto.subtle.importKey('raw', fileKey, { name: 'AES-CBC' }, false, ['encrypt']);
    const encObj = async (data) => {
      const iv = rndBytes(16);
      const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-CBC', iv: iv }, objKey, data));
      return u8cat(iv, ct);
    };
    const hexStr = async (s) => '<' + toHex(await encObj(te.encode(s))) + '>';

    const chunks = [];
    let pos = 0;
    const offsets = [];
    const put = (x) => { const u = typeof x === 'string' ? te.encode(x) : x; chunks.push(u); pos += u.length; };
    const begin = (num) => { offsets[num] = pos; put(num + ' 0 obj\n'); };

    const n = pages.length;
    const pageNum = (i) => 4 + i * 3;
    const contNum = (i) => 5 + i * 3;
    const imgNum = (i) => 6 + i * 3;
    const encNum = 4 + n * 3;
    const size = encNum + 1;

    put('%PDF-1.7\n');
    put(new Uint8Array([0x25, 0xE2, 0xE3, 0xCF, 0xD3, 0x0A]));
    begin(1);
    put('<< /Type /Catalog /Pages 2 0 R /Extensions << /ADBE << /BaseVersion /1.7 /ExtensionLevel 8 >> >> >>\nendobj\n');
    begin(2);
    put('<< /Type /Pages /Count ' + n + ' /Kids [' + pages.map((_, i) => pageNum(i) + ' 0 R').join(' ') + '] >>\nendobj\n');
    begin(3);
    put('<< /Title ' + await hexStr(asciiOnly(title)) + ' /Producer ' + await hexStr('LRPGN Mobilite') + ' >>\nendobj\n');

    for (let i = 0; i < n; i++) {
      begin(pageNum(i));
      put('<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595.2756 841.8898] /Resources << /XObject << /Im0 ' +
        imgNum(i) + ' 0 R >> /ProcSet [/PDF /ImageC] >> /Contents ' + contNum(i) + ' 0 R >>\nendobj\n');
      const content = await encObj(te.encode('q\n595.2756 0 0 841.8898 0 0 cm\n/Im0 Do\nQ\n'));
      begin(contNum(i));
      put('<< /Length ' + content.length + ' >>\nstream\n');
      put(content);
      put('\nendstream\nendobj\n');
      const img = await encObj(pages[i].jpeg);
      begin(imgNum(i));
      put('<< /Type /XObject /Subtype /Image /Width ' + pages[i].w + ' /Height ' + pages[i].h +
        ' /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ' + img.length + ' >>\nstream\n');
      put(img);
      put('\nendstream\nendobj\n');
    }

    begin(encNum);
    put('<< /Filter /Standard /V 5 /R 6 /Length 256 /P ' + P +
      ' /CF << /StdCF << /AuthEvent /DocOpen /CFM /AESV3 /Length 32 >> >> /StmF /StdCF /StrF /StdCF' +
      ' /O <' + toHex(O) + '> /U <' + toHex(U) + '> /OE <' + toHex(OE) + '> /UE <' + toHex(UE) +
      '> /Perms <' + toHex(Perms) + '> >>\nendobj\n');

    const xrefPos = pos;
    let xref = 'xref\n0 ' + size + '\n0000000000 65535 f \n';
    for (let i = 1; i < size; i++) xref += String(offsets[i]).padStart(10, '0') + ' 00000 n \n';
    const id = toHex(rndBytes(16));
    put(xref + 'trailer\n<< /Size ' + size + ' /Root 1 0 R /Info 3 0 R /Encrypt ' + encNum +
      ' 0 R /ID [<' + id + '> <' + id + '>] >>\nstartxref\n' + xrefPos + '\n%%EOF\n');
    return u8cat(...chunks);
  }

  /* ---- rendu local des pages (DOM → SVG → canvas → JPEG) ---- */
  const MM = 96 / 25.4;
  const PG = { w: 210, h: 297, mx: 12, top1: 10, topN: 22, winH: 265, colW: 186, gap: 20, scale: 2 };

  function collectBaseCss() {
    // Règles de premier niveau uniquement : on exclut les @media (mise en page écran / mobile)
    // pour que le rendu soit celui de la feuille A4, quel que soit le téléphone.
    let css = '';
    Array.from(document.styleSheets).forEach((sh) => {
      let rules;
      try { rules = sh.cssRules; } catch (e) { return; }
      Array.from(rules || []).forEach((r) => { if (r.type === 1) css += r.cssText + '\n'; });
    });
    return css;
  }

  function buildContinuationHeader(k, total, d) {
    const s = getSettings();
    const h = document.createElement('div');
    h.className = 'pv-continuation-header';
    h.style.cssText = 'position:absolute;left:' + PG.mx + 'mm;top:' + PG.top1 + 'mm;width:' + PG.colW + 'mm;margin:0;';
    h.innerHTML = '<div class="pv-continuation-row"><div class="pv-continuation-meta">' +
      '<span>Unité : ' + esc(d.codeUnite || s.codeUnite) + '</span>' +
      '<span>Nmr P.V. : ' + esc(d.numPv) + '</span>' +
      '<span>Année : ' + esc(String(d.annee)) + '</span>' +
      (d.dossierJustice ? '<span>Dossier : ' + esc(d.dossierJustice) + '</span>' : '') +
      (d.numPiece ? '<span>Pièce : ' + esc(d.numPiece) + '</span>' : '') +
      '</div><div><strong>N° feuillet : ' + (k + 1) + ' / ' + total + '</strong></div></div>';
    return h;
  }

  // Une feuille = fenêtre de 186 × 265 mm sur un conteneur multi-colonnes : le moteur du navigateur
  // coupe lui-même entre les lignes et respecte « ne pas couper » (photos, tableaux, saisies).
  function buildFlowPage(holder, k, total, d) {
    const page = document.createElement('div');
    page.style.cssText = 'position:relative;width:' + PG.w + 'mm;height:' + PG.h + 'mm;overflow:hidden;background:#fff;margin:0;padding:0;';
    if (k > 0) page.appendChild(buildContinuationHeader(k, total, d));
    const win = document.createElement('div');
    win.className = 'pv-paper';
    win.style.cssText = 'position:absolute;left:' + PG.mx + 'mm;top:' + (k === 0 ? PG.top1 : PG.topN) + 'mm;width:' + PG.colW +
      'mm;height:' + PG.winH + 'mm;min-height:0;margin:0;padding:0;border:none;box-shadow:none;overflow:hidden;' +
      'background:#fff;font-size:9.8pt;line-height:1.32;';
    const flow = document.createElement('div');
    flow.style.cssText = 'width:' + PG.colW + 'mm;height:' + PG.winH + 'mm;column-width:' + PG.colW + 'mm;column-gap:' +
      PG.gap + 'mm;column-fill:auto;transform:translateX(-' + (k * (PG.colW + PG.gap)) + 'mm);';
    flow.appendChild(holder.cloneNode(true));
    win.appendChild(flow);
    page.appendChild(win);
    return page;
  }

  async function countFlowPages(holder, css, d) {
    const fr = document.createElement('iframe');
    fr.setAttribute('aria-hidden', 'true');
    fr.style.cssText = 'position:fixed;left:-12000px;top:0;width:1400px;height:1400px;border:0;visibility:hidden;';
    document.body.appendChild(fr);
    try {
      const doc = fr.contentDocument;
      doc.open();
      doc.write('<!doctype html><html><head><meta charset="utf-8"><style>' + css + '\nbody{margin:0}</style></head><body></body></html>');
      doc.close();
      doc.body.appendChild(doc.importNode(buildFlowPage(holder, 0, 1, d), true));
      await Promise.all(Array.from(doc.images).map((im) => (im.complete ? null : new Promise((r) => { im.onload = im.onerror = r; }))));
      await new Promise((r) => setTimeout(r, 30));
      const flow = doc.querySelector('.pv-paper > div');
      const colPx = flow.clientWidth;
      const gapPx = PG.gap * MM;
      return Math.max(1, Math.round((flow.scrollWidth + gapPx) / (colPx + gapPx)));
    } finally {
      fr.remove();
    }
  }

  async function pageNodeToJpeg(pageNode, css) {
    const xml = new XMLSerializer().serializeToString(pageNode);
    const wpx = (PG.w * MM).toFixed(4), hpx = (PG.h * MM).toFixed(4);
    const svgText = '<svg xmlns="http://www.w3.org/2000/svg" width="' + PG.w + 'mm" height="' + PG.h + 'mm" viewBox="0 0 ' + wpx + ' ' + hpx + '">' +
      '<foreignObject x="0" y="0" width="' + wpx + '" height="' + hpx + '">' +
      '<div xmlns="http://www.w3.org/1999/xhtml" style="width:' + PG.w + 'mm;height:' + PG.h + 'mm;"><style><![CDATA[' + css + ']]></style>' + xml + '</div>' +
      '</foreignObject></svg>';
    // URL « data: » obligatoire : avec « blob: » le navigateur marque le canvas comme contaminé et refuse l'export.
    const url = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svgText);
    {
      const img = new Image();
      await new Promise((res, rej) => { img.onload = res; img.onerror = () => rej(new Error('Rendu de la page impossible')); img.src = url; });
      if (img.decode) { try { await img.decode(); } catch (e) { /* ignore */ } }
      await new Promise((r) => setTimeout(r, 30));
      const w = Math.round(PG.w * MM * PG.scale), h = Math.round(PG.h * MM * PG.scale);
      const c = document.createElement('canvas');
      c.width = w; c.height = h;
      const ctx = c.getContext('2d');
      ctx.fillStyle = '#fff';
      ctx.fillRect(0, 0, w, h);
      ctx.drawImage(img, 0, 0, w, h);
      const blob = await new Promise((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error('Export image impossible'))), 'image/jpeg', 0.92));
      return { jpeg: new Uint8Array(await blob.arrayBuffer()), w: w, h: h };
    }
  }

  async function renderPvToJpegPages(d, onProgress) {
    const css = collectBaseCss();
    const target = $('#pv-render-target');
    if (!target) throw new Error('Aperçu introuvable');
    const out = [];

    if (d.type === 'planche_photo') {
      const sheets = $$('.pl-sheet', target);
      if (!sheets.length) throw new Error('Aucune feuille à exporter');
      for (let i = 0; i < sheets.length; i++) {
        if (onProgress) onProgress(i + 1, sheets.length);
        const wrap = document.createElement('div');
        wrap.className = 'pv-paper planche-mode';
        wrap.style.cssText = 'width:' + PG.w + 'mm;height:' + PG.h + 'mm;min-height:0;margin:0;padding:0;border:none;box-shadow:none;background:#fff;overflow:hidden;';
        const sh = sheets[i].cloneNode(true);
        sh.style.cssText += ';margin:0;border:none;box-shadow:none;';
        wrap.appendChild(sh);
        out.push(await pageNodeToJpeg(wrap, css));
      }
      return out;
    }

    const holder = document.createElement('div');
    Array.from(target.children).forEach((c) => {
      if (!c.classList.contains('pv-continuation-header')) holder.appendChild(c.cloneNode(true));
    });
    const total = await countFlowPages(holder, css, d);
    const feuillet = holder.querySelector('#pv-feuillet-principal');
    if (feuillet) feuillet.textContent = '1 / ' + total;
    for (let k = 0; k < total; k++) {
      if (onProgress) onProgress(k + 1, total);
      out.push(await pageNodeToJpeg(buildFlowPage(holder, k, total, d), css));
    }
    return out;
  }

  function downloadBytes(bytes, name) {
    const blob = new Blob([bytes], { type: 'application/pdf' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
  }

  /* ---- interface : progression, résultat, choix d'export ---- */
  function showProgress(msg) {
    const ov = document.createElement('div');
    ov.id = 'pdf-progress';
    ov.className = 'vmodal no-print';
    ov.setAttribute('role', 'status');
    ov.innerHTML = '<div class="vpanel" style="text-align:center;max-width:360px;"><div class="pdf-spinner" aria-hidden="true"></div>' +
      '<p id="pdf-progress-msg" style="margin:0.8rem 0 0;font-weight:600;"></p><p class="helper">Ne quittez pas l\'application.</p></div>';
    $('#pdf-progress-msg', ov).textContent = msg;
    document.body.appendChild(ov);
    return {
      set: (m) => { const p = $('#pdf-progress-msg', ov); if (p) p.textContent = m; },
      close: () => ov.remove()
    };
  }

  async function copyText(text) {
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) { await navigator.clipboard.writeText(text); return true; }
    } catch (e) { /* repli ci-dessous */ }
    try {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.style.cssText = 'position:fixed;left:-9999px;top:0;';
      document.body.appendChild(ta);
      ta.select();
      const ok = document.execCommand('copy');
      ta.remove();
      return ok;
    } catch (e) { return false; }
  }

  // Application installée sur l'écran d'accueil (fenêtre sans barre de navigateur) ?
  function isStandalone() {
    try {
      return !!navigator.standalone ||
        ['standalone', 'fullscreen', 'minimal-ui'].some((m) => window.matchMedia('(display-mode: ' + m + ')').matches);
    } catch (e) { return false; }
  }
  function canShareFiles() {
    try {
      const f = new File([new Uint8Array(1)], 'a.pdf', { type: 'application/pdf' });
      return !!(navigator.canShare && navigator.canShare({ files: [f] }));
    } catch (e) { return false; }
  }
  // 'download' : navigateur classique ; 'share' : appli installée avec partage de fichiers ; 'blocked' : appli installée sans moyen de sortir un fichier.
  function deliveryMode() {
    if (!isStandalone()) return 'download';
    return canShareFiles() ? 'share' : 'blocked';
  }

  // Ouvre le PDF dans une application (partage Android) ; le fichier est déjà enregistré dans « Téléchargements ».
  async function openOrSharePdf(bytes, name) {
    let canShare = false;
    try {
      const file = new File([bytes], name, { type: 'application/pdf' });
      if (navigator.canShare && navigator.canShare({ files: [file] })) {
        canShare = true;
        await navigator.share({ files: [file], title: name });
        return;
      }
    } catch (e) {
      if (e && e.name === 'AbortError') return;
    }
    const standalone = isStandalone();
    if (!canShare && !standalone) {
      const url = URL.createObjectURL(new Blob([bytes], { type: 'application/pdf' }));
      const w = window.open(url, '_blank');
      setTimeout(() => URL.revokeObjectURL(url), 120000);
      if (w) return;
    }
    toast('PDF enregistré dans « Téléchargements » : ouvrez-le avec votre lecteur PDF (application Fichiers) pour le consulter ou l\'imprimer.', 'ok', 9000);
  }

  function simpleDialog(html, handlers) {
    closeExportDialog();
    const ov = document.createElement('div');
    ov.id = 'export-dialog';
    ov.className = 'vmodal no-print';
    ov.setAttribute('role', 'dialog');
    ov.setAttribute('aria-modal', 'true');
    ov.innerHTML = '<div class="vpanel">' + html + '</div>';
    ov.addEventListener('click', (e) => {
      const b = e.target.closest('button');
      if (e.target === ov) { handlers.close && handlers.close(); closeExportDialog(); return; }
      if (!b) return;
      if (b.hasAttribute('data-close')) { handlers.close && handlers.close(); closeExportDialog(); }
      else if (b.hasAttribute('data-share') && handlers.share) handlers.share();
      else if (b.hasAttribute('data-copylink') && handlers.copylink) handlers.copylink();
    });
    document.body.appendChild(ov);
  }
  function appUrl() { return location.origin + location.pathname; }
  function showBlockedNotice() {
    simpleDialog('<h3>Création du PDF impossible ici</h3>' +
      '<p>Cette application est lancée depuis l\'écran d\'accueil : dans ce mode, le navigateur ne permet pas d\'enregistrer ni de partager un fichier.</p>' +
      '<p><strong>Ouvrez l\'application depuis le navigateur</strong> (et non depuis l\'icône de l\'écran d\'accueil), puis relancez l\'export : vos PV sont les mêmes.</p>' +
      '<div class="pdf-protect-box"><div class="snip-cat-title">Adresse de l\'application</div>' +
      '<div class="input-with-icon"><a id="app-link" target="_blank" rel="noopener" style="flex:1;min-width:0;word-break:break-all;font-weight:600;"></a>' +
      '<button type="button" class="btn btn-sm" data-copylink>Copier le lien</button></div></div>' +
      '<div class="vbtns"><button type="button" class="btn btn-primary" data-close>Compris</button></div>', {
      copylink: async () => toast((await copyText(appUrl())) ? 'Lien copié.' : 'Copie impossible : sélectionnez le lien à la main.', 'ok', 2500)
    });
    const a = $('#app-link');
    if (a) { a.href = appUrl(); a.textContent = appUrl(); }
  }
  // Appli installée avec partage : le geste de l'utilisateur doit être frais, d'où ce bouton après la création.
  function showSharePdfDialog(bytes, name) {
    let data = bytes;
    simpleDialog('<h3>PDF protégé prêt</h3>' +
      '<p>Appuyez sur le bouton pour envoyer le PDF vers une application (lecteur PDF, messagerie sécurisée…). Le mot de passe a été affiché à l\'étape précédente : il n\'est pas conservé.</p>' +
      '<div class="vbtns"><button type="button" class="btn" data-close>Fermer</button>' +
      '<button type="button" class="btn btn-primary" data-share>Enregistrer / Partager le PDF</button></div>', {
      close: () => { data = null; },
      share: async () => {
        try {
          const file = new File([data], name, { type: 'application/pdf' });
          await navigator.share({ files: [file], title: name });
        } catch (e) {
          if (!e || e.name !== 'AbortError') toast('Partage impossible sur ce navigateur.', 'error', 5000);
        }
      }
    });
  }

  // Étape 2 : choix du mot de passe, puis création du PDF protégé.
  function showPasswordDialog(runProtected) {
    closeExportDialog();
    const ov = document.createElement('div');
    ov.id = 'export-dialog';
    ov.className = 'vmodal no-print';
    ov.setAttribute('role', 'dialog');
    ov.setAttribute('aria-modal', 'true');
    ov.innerHTML = '<div class="vpanel"><h3>PDF protégé</h3>' +
      '<p class="helper">Le PDF sera enregistré dans le dossier de téléchargements de l\'appareil, puis proposé à l\'ouverture ou au partage.</p>' +
      '<div class="pdf-protect-box"><div class="snip-cat-title">PDF protégé par mot de passe (AES-256)</div>' +
      '<label for="pdf-pw">Mot de passe d\'ouverture</label>' +
      '<div class="input-with-icon"><input type="text" id="pdf-pw" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false">' +
      '<button type="button" class="btn btn-sm" data-gen>Générer</button><button type="button" class="btn btn-sm" data-copy>Copier</button></div>' +
      '<span class="helper">' + PW_MIN + ' caractères minimum. Les tirets du mot de passe généré en font partie. ' +
      'Il n\'est enregistré nulle part : sans lui, le PDF est définitivement illisible.</span></div>' +
      '<ul class="tx-list">' +
      '<li>Envoyez le PDF par un <strong>canal sécurisé</strong> et communiquez le mot de passe par un <strong>autre canal</strong> (téléphone, SMS…).</li>' +
      '<li>Une fois le PV transmis et classé, <strong>supprimez le fichier</strong> du dossier « Téléchargements » : ne le conservez pas sans nécessité.</li>' +
      '<li><strong>Ce mot de passe n\'est enregistré nulle part : notez-le avant de fermer cette fenêtre.</strong></li></ul>' +
      '<div class="vbtns"><button type="button" class="btn" data-close>Annuler</button>' +
      '<button type="button" class="btn btn-primary" data-protect>Ouvrir / Partager le PDF</button></div></div>';
    const input = $('#pdf-pw', ov);
    input.value = generatePassword();
    ov.addEventListener('click', async (e) => {
      if (e.target === ov) { closeExportDialog(); return; }
      const b = e.target.closest('button');
      if (!b) return;
      if (b.hasAttribute('data-close')) closeExportDialog();
      else if (b.hasAttribute('data-gen')) input.value = generatePassword();
      else if (b.hasAttribute('data-copy')) toast((await copyText(input.value)) ? 'Mot de passe copié.' : 'Copie impossible.', 'ok', 1800);
      else if (b.hasAttribute('data-protect')) {
        const pw = input.value;
        if (pw.length < PW_MIN) { toast('Mot de passe trop court : ' + PW_MIN + ' caractères minimum.', 'error', 4000); input.focus(); return; }
        if (deliveryMode() === 'blocked') { showBlockedNotice(); return; }
        closeExportDialog();
        runProtected(pw);
      }
    });
    document.body.appendChild(ov);
  }

  async function exportPdfProtected(pw) {
    const d = currentPV;
    if (!d) return;
    if (!(window.crypto && crypto.subtle)) {
      toast('Chiffrement indisponible sur ce navigateur : ouvrez l\'application en HTTPS (ou installée sur l\'écran d\'accueil).', 'error', 8000);
      return;
    }
    const prog = showProgress('Préparation du PDF protégé…');
    try {
      renderPVDocument(d);
      await nextFrame();
      await nextFrame();
      const pages = await renderPvToJpegPages(d, (i, n) => prog.set('Création du PDF — page ' + i + ' / ' + n + '…'));
      prog.set('Chiffrement AES-256…');
      const bytes = await buildEncryptedPdf(pages, pw, pdfName(d));
      const name = pdfName(d) + '.pdf';
      const mode = deliveryMode();
      if (mode === 'download') downloadBytes(bytes, name);
      autosaveSigned();
      updateLockBanner();
      updatePreviewSignatureButtons();
      prog.close();
      if (mode === 'share') {
        showSharePdfDialog(bytes, name);
      } else {
        toast('PDF protégé créé et enregistré dans « Téléchargements ».', 'ok', 3500);
        await openOrSharePdf(bytes, name);
      }
    } catch (e) {
      prog.close();
      console.error('PDF protégé :', e);
      const tainted = e && (e.name === 'SecurityError' || /tainted|insecure/i.test(String(e.message)));
      toast(tainted
        ? 'Ce navigateur interdit la création locale du PDF protégé. Utilisez Chrome (Android) ou, à défaut, l\'impression.'
        : 'Échec de la création du PDF protégé : ' + (e && e.message ? e.message : 'erreur inconnue'), 'error', 8000);
    }
  }

  function closeExportDialog() { const m = $('#export-dialog'); if (m) m.remove(); }

  function showExportDialog(runPlain, runProtected) {
    closeExportDialog();
    closeTxReminderModal();
    const ov = document.createElement('div');
    ov.id = 'export-dialog';
    ov.className = 'vmodal no-print';
    ov.setAttribute('role', 'dialog');
    ov.setAttribute('aria-modal', 'true');
    ov.innerHTML = '<div class="vpanel"><h3>Export du procès-verbal</h3>' +
      '<div class="tx-reminder">Rappel : transmettez le PDF par un canal sécurisé et le mot de passe par un <strong>autre</strong> canal (téléphone, SMS…). ' +
      'Supprimez ensuite le fichier du téléphone.</div>' +
      '<div class="vbtns"><button type="button" class="btn" data-close>Annuler</button>' +
      '<button type="button" class="btn" data-plain>Imprimer / PDF non protégé</button>' +
      '<button type="button" class="btn btn-primary" data-protect>Créer le PDF protégé</button></div></div>';
    ov.addEventListener('click', (e) => {
      if (e.target === ov) { closeExportDialog(); return; }
      const b = e.target.closest('button');
      if (!b) return;
      if (b.hasAttribute('data-close')) closeExportDialog();
      else if (b.hasAttribute('data-plain')) {
        if (!confirm('Le PDF obtenu par l\'impression du navigateur n\'est PAS chiffré.\n\nÀ réserver à l\'impression papier. Continuer ?')) return;
        closeExportDialog();
        runPlain();
      } else if (b.hasAttribute('data-protect')) {
        showPasswordDialog(runProtected);
      }
    });
    document.body.appendChild(ov);
    const first = $('[data-protect]', ov);
    if (first) first.focus();
  }

  function extractAlreadySignedPDF() {
    if (!currentPV || !isSigned(currentPV)) {
      openUnsignedSignatureModal();
      return;
    }
    syncGlobalsFromPV(currentPV);
    renderPVDocument(currentPV);
    const planche = currentPV.type === 'planche_photo';
    const runPrint = () => {
      const oldTitle = document.title;
      document.title = pdfName(currentPV);
      const restore = () => { document.title = oldTitle; window.removeEventListener('afterprint', restore); };
      window.addEventListener('afterprint', restore);
      setTimeout(restore, 120000);
      autosaveSigned();
      updateLockBanner();
      setTimeout(() => window.print(), 120);
    };
    const trigger = () => showExportDialog(runPrint, exportPdfProtected);
    if (!planche) {
      requestAnimationFrame(() => {
        updatePaginationAndContinuationHeaders(currentPV, currentPV.codeUnite || getSettings().codeUnite);
        trigger();
      });
    } else {
      trigger();
    }
  }

  function updatePreviewSignatureButtons() {
    const bar = $('.preview-bottom-bar');
    if (!bar) return;
    const groups = $$('div', bar);
    const rightGroup = groups[groups.length - 1];
    if (!rightGroup) return;

    let mainBtn = $('#btn-extract-pdf', rightGroup);
    if (!mainBtn) {
      mainBtn = $$('button', rightGroup).find((b) => /openSignatureModal/.test(b.getAttribute('onclick') || ''));
      if (mainBtn) {
        mainBtn.id = 'btn-extract-pdf';
        mainBtn.removeAttribute('onclick');
        mainBtn.addEventListener('click', () => {
          if (currentPV && isSigned(currentPV)) {
            runCheck('pdf', extractAlreadySignedPDF);
          } else {
            openUnsignedSignatureModal();
          }
        });
      }
    }

    let resignBtn = $('#btn-resign-pdf', rightGroup);
    const signed = !!(currentPV && isSigned(currentPV));

    if (mainBtn) {
      mainBtn.textContent = signed ? 'Extraire le PDF (déjà signé)' : 'Signer & extraire en PDF';
    }

    if (signed) {
      if (!resignBtn) {
        resignBtn = document.createElement('button');
        resignBtn.type = 'button';
        resignBtn.id = 'btn-resign-pdf';
        resignBtn.className = 'btn';
        resignBtn.textContent = 'Resigner';
        resignBtn.addEventListener('click', () => {
          if (!confirmAndClearSignaturesIfSigned(currentPV, 'La nouvelle signature')) return;
          renderPVDocument(currentPV);
          openUnsignedSignatureModal();
        });
        rightGroup.insertBefore(resignBtn, mainBtn);
      }
      resignBtn.style.display = 'inline-flex';
    } else if (resignBtn) {
      resignBtn.style.display = 'none';
    }
  }

  /* =========================================================
     1. CONTRÔLE DE COMPLÉTUDE
     ========================================================= */
  const ts = (d, t) => (d && t) ? Date.parse(d + 'T' + t + ':00') : NaN;

  function validatePV(d) {
    const E = [], W = [];
    const add = (arr, m, f) => arr.push({ m: m, f: f || null });
    const need = (v, m, f, arr) => { if (!String(v == null ? '' : v).trim()) add(arr || E, m, f); };
    const s = getSettings();
    const chain = (list) => {
      let prev = null;
      list.forEach((it) => {
        const t = ts(it[1], it[2]);
        if (isNaN(t)) return;
        if (prev && t < prev.t) add(E, '« ' + it[0] + ' » est antérieur(e) à « ' + prev.l + ' ».', it[3]);
        prev = { l: it[0], t: t };
      });
    };
    const notFuture = (l, dt, tm, f) => {
      const t = ts(dt, tm);
      if (!isNaN(t) && t > Date.now() + 5 * 60000) add(W, '« ' + l + ' » est située dans le futur.', f);
    };
    const APJ = 'Agent de Police Judiciaire';

    if (d.type === 'planche_photo') {
      need(d.plUnite, 'Unité non renseignée.', 'pl-unite');
      need(d.plDatePv, 'Date du PV non renseignée.', 'pl-date-pv');
      need(d.plNumPv, 'Numéro de PV non renseigné.', 'pl-num-pv', W);
      need(d.plAffaire, 'Intitulé de l\'affaire non renseigné.', 'pl-affaire', W);
      need(d.plAdresse, 'Adresse de l\'affaire non renseignée.', 'pl-adresse', W);
      const photos = d.plPhotos || [];
      if (!photos.length) add(E, 'Aucun cliché photographique n\'a été ajouté.', 'pl-photos-input');
      else {
        const nc = photos.filter((p) => !String(p.caption || '').trim()).length;
        if (nc) add(W, nc + ' cliché(s) sans légende (« Cliché n° X » sera utilisé).', 'pl-photos-thumbs');
      }
      if (!d.plMapSrc) add(W, 'Aucun plan de localisation : la page de garde sera sans plan.', 'pl-map-file');
      return { E: E, W: W };
    }

    if (!s.unite) add(E, 'Unité d\'affectation non renseignée dans le Paramétrage.', '@settings');
    if (!s.residence) add(E, 'Lieu de résidence non renseigné dans le Paramétrage.', '@settings');
    if (!s.compagnie) add(W, 'Compagnie / Groupement absent du Paramétrage (cartouche incomplet).', '@settings');
    if (!(d.codeUnite || s.codeUnite)) add(W, 'Code unité non renseigné.', 'f-code-unite');
    need(d.redacteur, 'Rédacteur (Grade Prénom NOM) non renseigné.', 'f-redacteur');
    need(d.dateRedac, 'Date de rédaction non renseignée.', 'f-date-redac');
    need(d.heureRedac, 'Heure de rédaction non renseignée.', 'f-heure-redac');
    if (!d.numPv || d.numPv === '-') add(W, 'Numéro de PV non renseigné (il s\'affichera « - »).', 'f-num-pv');

    const t = d.type;

    if (t === 'perquisition') {
      if (s.qualite === APJ) add(W, 'Votre qualité par défaut est APJ, or ce PV est rédigé en tant qu\'OPJ.', '@settings');
      need(d.pqAdresse, 'Adresse du lieu de perquisition non renseignée.', 'pq-adresse');
      need(d.pqHeureArrivee, 'Heure de présentation non renseignée.', 'pq-heure-arrivee');
      if (d.pqTypeLieu === 'autre') need(d.pqTypeLieuAutre, 'Type de lieu « autre » non précisé.', 'pq-type-lieu-autre');

      if ((d.pqPresenceMode || 'present') === 'absent') {
        need(d.pqAbsentPersonne, 'Personne absente non renseignée.', 'pq-absent-personne');
        need(d.pqTemoin1Pn, 'Témoin 1 non renseigné (2 témoins obligatoires).', 'pq-temoin1-pn');
        need(d.pqTemoin2Pn, 'Témoin 2 non renseigné (2 témoins obligatoires).', 'pq-temoin2-pn');
        const a = String(d.pqTemoin1Pn || '').trim().toLowerCase(), b = String(d.pqTemoin2Pn || '').trim().toLowerCase();
        if (a && a === b) add(E, 'Les deux témoins portent la même identité.', 'pq-temoin2-pn');
      } else {
        need(d.pqPersonneNom, 'Identité de la personne présente non renseignée.', 'pq-personne-nom');
        const ddn = String(d.pqPersonneDdn || '').trim();
        if (!ddn) add(W, 'Date de naissance de la personne présente non renseignée.', 'pq-personne-ddn');
        else if (!/^\d{2}\/\d{2}\/\d{4}$/.test(ddn)) add(W, 'Date de naissance incomplète (format jj/mm/aaaa).', 'pq-personne-ddn');
        need(d.pqPersonneLieuNaiss, 'Lieu de naissance de la personne présente non renseigné.', 'pq-personne-lieu-naiss', W);
        need(d.pqPersonneAdresse, 'Adresse de la personne présente non renseignée.', 'pq-personne-adresse', W);
      }

      const tm = d.pqTargetMode || 'lieux';
      if (tm === 'lieux' || tm === 'both') need(d.pqLieuxDesc, 'Pièces / locaux visités non décrits.', 'pq-lieux-desc');
      if (tm === 'vehicule' || tm === 'both') {
        need(d.pqVehImmat, 'Immatriculation du véhicule non renseignée.', 'pq-veh-immat');
        need(d.pqVehMarque, 'Marque du véhicule non renseignée.', 'pq-veh-marque', W);
      }

      if ((d.pqResultMode || 'saisie') === 'negative') {
        need(d.pqNegHeureDebut, 'Heure de début des recherches non renseignée.', 'pq-neg-heure-debut');
        need(d.pqNegHeureFin, 'Heure de fin des recherches non renseignée.', 'pq-neg-heure-fin');
        if (d.pqNegHeureDebut && d.pqNegHeureFin && d.pqNegHeureFin < d.pqNegHeureDebut) {
          add(W, 'Les recherches se terminent avant de commencer (passage à minuit ?).', 'pq-neg-heure-fin');
        }
      } else {
        (d.perquisSeizedItems || []).forEach((it, i) => {
          const n = i + 1;
          const empty = ![it.description, it.emplacement, it.scelle].some((x) => String(x || '').trim()) && !it.photoSrc;
          if (empty) add(E, 'Objet saisi n° ' + n + ' vide : renseignez-le ou supprimez-le.', 'pq-sz-desc-' + it.id);
          else {
            need(it.description, 'Objet saisi n° ' + n + ' : description manquante.', 'pq-sz-desc-' + it.id);
            need(it.scelle, 'Objet saisi n° ' + n + ' : numéro / nature du scellé non renseigné.', 'pq-sz-scelle-' + it.id, W);
          }
        });
      }

      need(d.pqHeureFinOps, 'Heure de fin des opérations non renseignée.', 'pq-heure-fin-ops');
      need(d.pqDateCloture, 'Date de clôture non renseignée.', 'pq-date-cloture');
      need(d.pqHeureCloture, 'Heure de clôture non renseignée.', 'pq-heure-cloture');
      if (d.pqHeureArrivee && d.pqHeureFinOps && d.pqHeureFinOps < d.pqHeureArrivee) {
        add(W, 'La fin des opérations précède la présentation (passage à minuit ?).', 'pq-heure-fin-ops');
      }
      if (d.pqHeureFinOps && d.pqHeureCloture && d.pqHeureCloture < d.pqHeureFinOps) {
        add(W, 'La clôture du PV précède la fin des opérations.', 'pq-heure-cloture');
      }
      notFuture('Clôture du PV', d.pqDateCloture, d.pqHeureCloture, 'pq-heure-cloture');
      return { E: E, W: W };
    }

    if (t === 'police_route') {
      if (d.prEnquete === 'flagrance' && s.qualite === APJ) add(W, 'Enquête de flagrance : ce PV est rédigé en tant qu\'OPJ, or votre qualité par défaut est APJ.', '@settings');
      need(d.prComposition, 'Composition de l\'équipe non renseignée.', 'pr-composition');
      need(d.prDate, 'Date de saisine non renseignée.', 'pr-date');
      need(d.prHeure, 'Heure de saisine non renseignée.', 'pr-heure');
      if (d.prLibelleType === 'corg') {
        need(d.prAdresseIntervention, 'Adresse de l\'intervention non renseignée.', 'pr-adresse-intervention');
        if (d.prCorgMotif === 'autre') need(d.prCorgAutreTexte, 'Motif « autre » non précisé.', 'pr-corg-autre-texte');
      } else {
        need(d.prAdresseControle, 'Adresse du contrôle non renseignée.', 'pr-adresse-controle');
      }
      need(d.prConstatations, 'Rubrique « Constatations » vide.', 'pr-constatations');
      need(d.prDateFin, 'Date de clôture non renseignée.', 'pr-date-fin');
      need(d.prHeureFin, 'Heure de clôture non renseignée.', 'pr-heure-fin');
      if (d.prEnquete === 'preliminaire' && d.prQualite === 'apj') {
        need(d.prOpjControle, 'OPJ de contrôle non renseigné (APJ en enquête préliminaire).', 'f-opj-controle');
      }
      chain([['Saisine', d.prDate, d.prHeure, 'pr-heure'], ['Clôture du PV', d.prDateFin, d.prHeureFin, 'pr-heure-fin']]);
      notFuture('Saisine', d.prDate, d.prHeure, 'pr-heure');
      return { E: E, W: W };
    }

    need(d.composition, 'Composition de l\'équipe non renseignée.', 'f-composition');
    need(d.infraction, 'Type d\'intervention / infraction non renseigné.', 'f-infraction');
    need(d.adresseFaits, 'Adresse de l\'intervention non renseignée.', 'f-adresse-faits');
    need(d.dateFaits, 'Date des faits / engagement non renseignée.', 'f-date-faits');
    need(d.heureFaits, 'Heure des faits / engagement non renseignée.', 'f-heure-faits');
    notFuture('Faits / engagement', d.dateFaits, d.heureFaits, 'f-heure-faits');

    if (t === 'interpellation') {
      need(d.lieuRedac, 'Lieu de rédaction non renseigné.', 'f-lieu-redac');
      need(d.idNom, 'Nom de la personne mise en cause non renseigné.', 'id-nom');
      need(d.idPrenom, 'Prénom de la personne mise en cause non renseigné.', 'id-prenom');
      need(d.idDdn, 'Date de naissance non renseignée.', 'id-ddn');
      need(d.idLieuNaiss, 'Commune de naissance non renseignée.', 'id-lieu-naiss');
      need(d.idAdresse, 'Adresse de la personne non renseignée.', 'id-adresse');
      need(d.pv1Raisons, 'Raisons et conditions de l\'interpellation non décrites.', 'pv1-raisons');
      need(d.pv1OpjNom, 'Identité de l\'OPJ non renseignée.', 'pv1-opj-nom');
      need(d.pv1OpjUnite, 'Unité de l\'OPJ non renseignée.', 'pv1-opj-unite');
      need(d.pv1OpjCommune, 'Commune de compétence de l\'OPJ non renseignée.', 'pv1-opj-commune');
      need(d.pv1DateOpj, 'Date de présentation à l\'OPJ non renseignée.', 'pv1-date-opj');
      need(d.pv1HeureOpj, 'Heure de présentation à l\'OPJ non renseignée.', 'pv1-heure-opj');
      need(d.idPaysNaiss, 'Pays de naissance non renseigné.', 'id-pays-naiss', W);
      need(d.idPere, 'Filiation (père) non renseignée.', 'id-pere', W);
      need(d.idMere, 'Filiation (mère) non renseignée.', 'id-mere', W);
      need(d.idCommuneRes, 'Commune de résidence non renseignée.', 'id-commune-res', W);
      need(d.idNationalite, 'Nationalité non renseignée.', 'id-nationalite', W);
      need(d.idProfession, 'Profession non renseignée.', 'id-profession', W);
      need(d.idTel, 'Numéro de téléphone non renseigné.', 'id-tel', W);
      if (d.idDdn && Date.parse(d.idDdn) > Date.now()) add(E, 'La date de naissance est dans le futur.', 'id-ddn');
      chain([['Faits / engagement', d.dateFaits, d.heureFaits, 'f-heure-faits'],
             ['Présentation à l\'OPJ', d.pv1DateOpj, d.pv1HeureOpj, 'pv1-heure-opj']]);
      return { E: E, W: W };
    }

    if ((t === 'transport_interp' || (t === 'transport_constat' && d.typeEnquete === 'flagrance')) && s.qualite === APJ) {
      add(W, 'Ce PV est rédigé en tant qu\'OPJ, or votre qualité par défaut est APJ.', '@settings');
    }
    [['trArrivee', 'Situation à l\'arrivée', 'tr-arrivee'], ['trMesures', 'Mesures prises', 'tr-mesures'],
     ['trEtatLieux', 'État des lieux', 'tr-etat-lieux'], ['trCorps', 'Corps du délit', 'tr-corps']]
      .forEach((r) => need(d[r[0]], 'Rubrique « ' + r[1] + ' » vide.', r[2], W));
    if (t === 'transport_interp') need(d.trDiverses, 'Destination de la personne interpellée non précisée (Mesures diverses).', 'tr-diverses', W);
    if (d.checkOpj) {
      need(d.opjHeure, 'Heure de l\'avis à l\'OPJ-TC non renseignée.', 'f-opj-heure');
      need(d.opjIdentite, 'Identité de l\'OPJ avisé non renseignée.', 'f-opj-identite');
      need(d.opjUnite, 'Unité de l\'OPJ avisé non renseignée (liste d\'unités vide dans le Paramétrage ?).', 'f-opj-unite');
    }
    if (d.typeEnquete === 'preliminaire' && d.qualiteRedac === 'apj') {
      need(d.opjControle, 'OPJ de contrôle non renseigné (APJ en enquête préliminaire).', 'f-opj-controle');
    }
    need(d.trDateFin, 'Date de fin des constatations non renseignée.', 'tr-date-fin');
    need(d.trHeureFin, 'Heure de fin des constatations non renseignée.', 'tr-heure-fin');
    chain([['Faits / engagement', d.dateFaits, d.heureFaits, 'f-heure-faits'],
           ['Fin des constatations', d.trDateFin, d.trHeureFin, 'tr-heure-fin'],
           ['Clôture du PV', d.trDateCloture || d.trDateFin, d.trHeureCloture || d.trHeureFin, 'tr-heure-cloture']]);
    return { E: E, W: W };
  }

  function placeholderIssue() {
    const view = $('#view-preview');
    if (!view || !view.classList.contains('active')) return null;
    const txt = ($('#pv-render-target') || {}).textContent || '';
    const found = Array.from(new Set(txt.match(/\[[^\]\n]{2,80}\]/g) || []));
    if (!found.length) return null;
    return { m: 'Le texte du PV contient encore ' + found.length + ' emplacement(s) à compléter : ' +
      found.slice(0, 6).join(' · ') + (found.length > 6 ? ' …' : ''), f: null };
  }

  function goToField(f) {
    closeCheckDialog();
    if (f === '@settings') { window.switchView('settings'); return; }
    if (currentPV) loadPVIntoEditor(currentPV);
    window.switchView('editor');
    setTimeout(() => {
      const el = document.getElementById(f);
      if (!el) return;
      const sec = el.closest('.form-section.collapsed');
      if (sec) sec.classList.remove('collapsed');
      el.scrollIntoView({ block: 'center', behavior: 'smooth' });
      el.classList.add('field-flash');
      try { el.focus({ preventScroll: true }); } catch (e) { /* ignore */ }
      setTimeout(() => el.classList.remove('field-flash'), 1900);
    }, 150);
  }

  function closeCheckDialog() { const m = $('#check-modal'); if (m) m.remove(); }

  function showCheckDialog(kind, res, proceed) {
    closeCheckDialog();
    const E = res.E, W = res.W;
    const title = kind === 'archive' ? 'Contrôle avant archivage' : 'Contrôle avant génération du PDF';
    const goLabel = kind === 'archive' ? 'Archiver quand même' : 'Continuer vers la signature';
    const li = (it, c) => '<li class="' + c + '"><span>' + esc(it.m) + '</span>' +
      (it.f ? '<button type="button" class="btn btn-xs" data-goto="' + esc(it.f) + '">' +
        (it.f === '@settings' ? 'Paramétrage' : 'Aller au champ') + '</button>' : '') + '</li>';
    const ov = document.createElement('div');
    ov.id = 'check-modal';
    ov.className = 'vmodal no-print';
    ov.setAttribute('role', 'dialog');
    ov.setAttribute('aria-modal', 'true');
    ov.innerHTML = '<div class="vpanel"><h3>' + title + '</h3>' +
      '<p class="helper">' + (E.length
        ? 'Des éléments indispensables sont manquants ou incohérents. Corrigez-les, ou poursuivez en connaissance de cause.'
        : 'Aucune erreur bloquante, mais quelques points méritent votre attention.') + '</p>' +
      (E.length ? '<h4 class="v-err">' + E.length + ' point(s) à corriger</h4><ul class="v-list">' + E.map((i) => li(i, 'e')).join('') + '</ul>' : '') +
      (W.length ? '<h4 class="v-warn">' + W.length + ' avertissement(s)</h4><ul class="v-list">' + W.map((i) => li(i, 'w')).join('') + '</ul>' : '') +
      '<div class="vbtns"><button type="button" class="btn" data-close>Corriger</button>' +
      '<button type="button" class="btn ' + (E.length ? 'btn-danger' : 'btn-primary') + '" data-go>' + goLabel + '</button></div></div>';
    ov.addEventListener('click', (e) => {
      const b = e.target.closest('button');
      if (e.target === ov) { closeCheckDialog(); return; }
      if (!b) return;
      if (b.hasAttribute('data-close')) closeCheckDialog();
      else if (b.hasAttribute('data-go')) { closeCheckDialog(); proceed(); }
      else if (b.dataset.goto) goToField(b.dataset.goto);
    });
    document.body.appendChild(ov);
    const first = $('[data-close]', ov);
    if (first) first.focus();
  }

  function runCheck(kind, proceed) {
    let res;
    try {
      if (!currentPV) { proceed(); return; }
      res = validatePV(currentPV);
      const ph = placeholderIssue();
      if (ph) res.E.push(ph);
    } catch (e) { console.error('Contrôle de complétude :', e); proceed(); return; }
    if (!res.E.length && !res.W.length) { toast('Contrôle de complétude : aucune anomalie.', 'ok', 1800); proceed(); return; }
    showCheckDialog(kind, res, proceed);
  }

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') { closeCheckDialog(); closeTxReminderModal(); closeSnippetSheet(); }
  });

  /* =========================================================
     2. VERROUILLAGE DES PV ARCHIVÉS
     ========================================================= */
  const fmtDT = (iso) => { try { return new Date(iso).toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' }); } catch (e) { return ''; } };
  const confirmReopen = () => confirm('Ce procès-verbal est archivé et verrouillé.\n\nLe rouvrir pour modification ? Il repassera en brouillon (toute modification efface les signatures déjà apposées).');

  function reopenRecord(id) {
    try {
      const recs = getAllRecords();
      const i = recs.findIndex((r) => r.id === id);
      if (i >= 0) {
        recs[i].status = 'draft';
        recs[i].lockLog = (recs[i].lockLog || []).concat({ at: new Date().toISOString(), action: 'rouvert', lockedAt: recs[i].lockedAt || null });
        delete recs[i].lockedAt;
        SIG_KEYS.forEach((k) => { recs[i][k] = ''; });
        localStorage.setItem(STORAGE_RECORDS, JSON.stringify(recs));
      }
      if (currentPV && currentPV.id === id) {
        currentPV.status = 'draft';
        delete currentPV.lockedAt;
        SIG_KEYS.forEach((k) => { currentPV[k] = ''; });
        if (i >= 0) currentPV.lockLog = recs[i].lockLog;
      }
      const b = $('#editor-status-badge');
      if (b) { b.textContent = 'Brouillon (rouvert)'; b.className = 'badge badge-draft'; }
      updatePreviewSignatureButtons();
    } catch (e) { console.warn('Réouverture :', e); }
  }

  function stampLock() {
    try {
      if (!currentPV) return;
      const recs = getAllRecords();
      const i = recs.findIndex((r) => r.id === currentPV.id);
      if (i < 0 || recs[i].status !== 'final') return;
      recs[i].lockedAt = new Date().toISOString();
      localStorage.setItem(STORAGE_RECORDS, JSON.stringify(recs));
      currentPV.lockedAt = recs[i].lockedAt;
    } catch (e) { /* ignore */ }
  }

  function autosaveSigned() {
    try {
      if (!currentPV) return;
      const recs = getAllRecords();
      const i = recs.findIndex((r) => r.id === currentPV.id);
      if (i < 0) return;
      SIG_KEYS.forEach((k) => { recs[i][k] = currentPV[k] || ''; });
      localStorage.setItem(STORAGE_RECORDS, JSON.stringify(recs));
    } catch (e) { /* quota : sans gravité, le PDF est déjà produit */ }
  }

  function updateLockBanner() {
    const b = $('#lock-banner');
    if (!b) return;
    const d = currentPV;
    if (!d) { b.style.display = 'none'; return; }
    if (d.status === 'final') {
      b.className = 'no-print lock-banner locked';
      b.innerHTML = '<span>' + ICON.lock + '<strong>Procès-verbal archivé et verrouillé</strong>' +
        (d.lockedAt ? ' le ' + esc(fmtDT(d.lockedAt)) : '') + ' — lecture seule.</span>' +
        '<button type="button" class="btn btn-sm" id="lock-reopen">Rouvrir pour modifier</button>';
      $('#lock-reopen').onclick = () => window.switchView('editor');
    } else {
      b.className = 'no-print lock-banner draft';
      b.innerHTML = '<span>' + ICON.edit + '<strong>Brouillon</strong>' +
        (isSigned(d) ? ' (signé — extraction directe possible sans resigner)' : ' — à archiver une fois relu et complet') + '.</span>';
    }
    b.style.display = 'flex';
  }

  /* ---- enveloppes des fonctions d'origine ---- */
  const _switchView = window.switchView;
  window.switchView = function (v) {
    if (v === 'editor' && currentPV) {
      if (currentPV.status === 'final') {
        if (!confirmReopen()) return;
        reopenRecord(currentPV.id);
      } else if (isSigned(currentPV)) {
        if (!confirmAndClearSignaturesIfSigned(currentPV, 'L\'ouverture en modification')) return;
      }
    }
    const r = _switchView.apply(this, arguments);
    decorateChrome();
    requestAnimationFrame(decorateChrome);
    if (v === 'home') renderCnilNotice();
    if (v === 'preview') {
      if (currentPV) syncGlobalsFromPV(currentPV);
      updateLockBanner();
      updatePreviewSignatureButtons();
      scheduleFit();
      setTimeout(scheduleFit, 250);
    }
    return r;
  };

  const _editRecord = window.editRecord;
  window.editRecord = function (id) {
    const rec = getAllRecords().find((r) => r.id === id);
    if (rec) {
      if (rec.status === 'final') {
        if (!confirmReopen()) return;
        reopenRecord(id);
      } else if (isSigned(rec)) {
        if (!confirmAndClearSignaturesIfSigned(rec, 'La modification de ce procès-verbal')) return;
      }
    }
    editSigPromptArmed = false;
    try { return _editRecord.apply(this, arguments); }
    finally { setTimeout(() => { editSigPromptArmed = true; }, 250); }
  };

  const _previewRecord = window.previewRecord;
  window.previewRecord = function (id) {
    const rec = getAllRecords().find((r) => r.id === id);
    if (rec) {
      const stub = window.initPlancheMap;
      window.initPlancheMap = function () {};
      editSigPromptArmed = false;
      try {
        loadPVIntoEditor(JSON.parse(JSON.stringify(rec)));
        SIG_KEYS.forEach((k) => { if (currentPV) currentPV[k] = rec[k] || ''; });
        syncGlobalsFromPV(rec);
      }
      catch (e) { console.warn('Chargement du formulaire :', e); }
      finally { window.initPlancheMap = stub; setTimeout(() => { editSigPromptArmed = true; }, 250); }
    }
    const r = _previewRecord.apply(this, arguments);
    if (currentPV) syncGlobalsFromPV(currentPV);
    updateLockBanner();
    updatePreviewSignatureButtons();
    return r;
  };

  const _savePV = window.savePV;
  window.savePV = function (status) {
    if (status === 'draft' && currentPV && currentPV.status === 'final') {
      toast('Ce PV est archivé et verrouillé : rouvrez-le (« Modifier le PV ») avant de le modifier.', 'error');
      return;
    }
    if (status === 'final') {
      const self = this, args = arguments;
      runCheck('archive', () => { _savePV.apply(self, args); stampLock(); updateLockBanner(); updatePreviewSignatureButtons(); });
      return;
    }
    return _savePV.apply(this, arguments);
  };

  window.deleteRecord = function (id) {
    const rec = getAllRecords().find((r) => r.id === id);
    if (!rec) return;
    const msg = rec.status === 'final'
      ? 'Supprimer définitivement ce procès-verbal archivé ?'
      : 'Supprimer définitivement ce brouillon ?';
    if (!confirm(msg)) return;
    localStorage.setItem(STORAGE_RECORDS, JSON.stringify(getAllRecords().filter((r) => r.id !== id)));
    window.renderSavedList();
  };

  /* =========================================================
     3. EXPORT PDF : contrôle systématique, signature & rappel
     ========================================================= */
  const _rawOpenSig = window.openSignatureModal;
  const _rawApplyPrint = window.applySignatureAndPrint;
  let bypassPdfCheckOnce = false;

  function pdfName(d) {
    d = d || {};
    const isPl = d.type === 'planche_photo';
    const num = isPl ? d.plNumPv : d.numPv;
    const parts = [isPl ? 'Planche-photo' : 'PV', TYPE_SHORT[d.type] || '',
      (num && num !== '-') ? num : (d.dateFaits || d.plDatePv || ''), isPl ? '' : (d.annee || '')];
    return parts.filter(Boolean).join('-').replace(/[^\p{L}\p{N}._-]+/gu, '-').replace(/-+/g, '-');
  }

  function ensureSignatureReminderUI() {
    const modal = $('#signature-modal');
    if (!modal || $('#sig-tx-reminder')) return;
    const panel = $('div[style*="max-width:600px"]', modal) || modal.firstElementChild;
    const actionsRow = panel
      ? $$('div', panel).find((d) => d.querySelector('button[onclick*="applySignatureAndPrint"]'))
      : null;
    if (!panel || !actionsRow) return;

    const box = document.createElement('div');
    box.id = 'sig-tx-reminder';
    box.className = 'tx-reminder';
    box.textContent = 'Rappel : privilégiez un canal de transmission sécurisé et chiffré.';
    panel.insertBefore(box, actionsRow);
  }

  function isCanvasEmpty(canvas) {
    if (!canvas || !canvas.width || !canvas.height) return true;
    try {
      const ctx = canvas.getContext('2d');
      if (!ctx) return false;
      const data = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
      for (let i = 3; i < data.length; i += 4) {
        if (data[i] > 0) return false;
      }
      return true;
    } catch (e) {
      return false;
    }
  }

  function hasDrawnSignatureInModal() {
    const modal = $('#signature-modal');
    if (!modal) return true;
    const canvases = $$('canvas', modal);
    if (!canvases.length) return true;
    return canvases.some((c) => !isCanvasEmpty(c));
  }

  function openUnsignedSignatureModal() {
    _rawOpenSig.call(window);
    ensureSignatureReminderUI();
  }

  function proceedPrintAfterCheck() {
    if (!hasDrawnSignatureInModal()) {
      ensureSignatureReminderUI();
      toast('Veuillez apposer une signature manuscrite avant de valider l\'export du PDF.', 'error', 4500);
      return;
    }
    const self = this, args = arguments;
    const runPlain = () => {
      const oldTitle = document.title;
      document.title = pdfName(currentPV);
      const restore = () => { document.title = oldTitle; window.removeEventListener('afterprint', restore); };
      window.addEventListener('afterprint', restore);
      setTimeout(restore, 120000);
      const r = _rawApplyPrint.apply(self, args);
      autosaveSigned();
      updateLockBanner();
      updatePreviewSignatureButtons();
      return r;
    };
    const runProtected = (pw) => {
      persistSignaturesOnCurrentPV();
      closeSignatureModal();
      exportPdfProtected(pw);
    };
    showExportDialog(runPlain, runProtected);
  }

  window.applySignatureAndPrint = function () {
    if (bypassPdfCheckOnce) {
      bypassPdfCheckOnce = false;
      return proceedPrintAfterCheck.apply(this, arguments);
    }
    const self = this, args = arguments;
    runCheck('pdf', () => {
      proceedPrintAfterCheck.apply(self, args);
    });
  };

  window.openSignatureModal = function () {
    if (currentPV && isSigned(currentPV)) {
      runCheck('pdf', extractAlreadySignedPDF);
      return;
    }
    const self = this, args = arguments;
    runCheck('pdf', () => openUnsignedSignatureModal.apply(self, args));
  };

  /* =========================================================
     4. APERÇU A4 MIS À L'ÉCHELLE + DATES EN « jj mois aaaa »
     ========================================================= */
  let fitMode = 'fit', fitRaf = 0, fitWrap = null;

  function formatDatesInPreviewLongFR(root) {
    if (!root || typeof formatDateLongFR !== 'function') return;
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    const nodes = [];
    let n;
    while ((n = walker.nextNode())) {
      const parent = n.parentElement;
      if (!parent || parent.closest('.pv-identity-table') || parent.closest('.pv-meta-grid')) continue;
      if (/\b\d{2}\/\d{2}\/\d{4}\b/.test(n.nodeValue)) nodes.push(n);
    }
    nodes.forEach((node) => {
      node.nodeValue = node.nodeValue.replace(/\b(\d{2})\/(\d{2})\/(\d{4})\b/g, (m, d, mo, y) => {
        const iso = y + '-' + mo + '-' + d;
        const longStr = formatDateLongFR(iso);
        return (longStr && longStr.indexOf('[') !== 0) ? longStr : m;
      });
    });
  }

  function applyFit() {
    fitRaf = 0;
    const t = $('#pv-render-target');
    const view = $('#view-preview');
    if (!t || !fitWrap || !view || !view.classList.contains('active')) return;
    if (document.body.classList.contains('pdf-exporting')) return;
    const avail = fitWrap.clientWidth, w = t.offsetWidth;
    if (fitMode === 'fit' && w > avail + 1) {
      const k = avail / w;
      t.style.transformOrigin = 'top left';
      t.style.transform = 'scale(' + k + ')';
      fitWrap.style.height = Math.ceil(t.offsetHeight * k) + 'px';
      fitWrap.style.overflow = 'hidden';
    } else {
      t.style.transform = '';
      fitWrap.style.height = '';
      fitWrap.style.overflow = fitMode === 'full' ? 'auto hidden' : '';
    }
  }
  function scheduleFit() { if (!fitRaf) fitRaf = requestAnimationFrame(applyFit); }

  function initPreviewScaling() {
    const t = $('#pv-render-target');
    if (!t || $('#pv-scale-wrap')) return;
    fitWrap = document.createElement('div');
    fitWrap.id = 'pv-scale-wrap';
    t.parentNode.insertBefore(fitWrap, t);
    fitWrap.appendChild(t);
    if (window.ResizeObserver) {
      const ro = new ResizeObserver(scheduleFit);
      ro.observe(t); ro.observe(fitWrap);
    }
    window.addEventListener('resize', scheduleFit);

    const row = $('.preview-bottom-bar > div');
    if (row) {
      const b = document.createElement('button');
      b.type = 'button'; b.className = 'btn'; b.id = 'btn-zoom';
      const label = () => { b.innerHTML = ICON.zoom + ' ' + (fitMode === 'fit' ? 'Taille réelle' : 'Ajuster à l\'écran'); };
      label();
      b.addEventListener('click', () => { fitMode = fitMode === 'fit' ? 'full' : 'fit'; label(); scheduleFit(); });
      row.appendChild(b);
    }

    const banner = document.createElement('div');
    banner.id = 'lock-banner';
    banner.className = 'no-print lock-banner';
    banner.style.display = 'none';
    $('#view-preview').insertBefore(banner, $('#view-preview').firstChild);
    updatePreviewSignatureButtons();
  }

  const _paginate = window.updatePaginationAndContinuationHeaders;
  window.updatePaginationAndContinuationHeaders = function () {
    const t = $('#pv-render-target');
    const prev = t ? t.style.transform : '';
    if (t) t.style.transform = 'none';
    try { return _paginate.apply(this, arguments); }
    finally { if (t) t.style.transform = prev; scheduleFit(); }
  };

  const _render = window.renderPVDocument;
  window.renderPVDocument = function (d) {
    if (d && isSigned(d)) syncGlobalsFromPV(d);
    const r = _render.apply(this, arguments);
    try {
      const target = $('#pv-render-target');
      if (target && d && d.type !== 'planche_photo') {
        formatDatesInPreviewLongFR(target);
      }
      if (d && (d.type === 'transport_constat' || d.type === 'transport_interp')) {
        const lbl = (getExtras().corg || '').trim();
        if (lbl !== OLD_CORG) {
          const w = document.createTreeWalker(target, NodeFilter.SHOW_TEXT);
          const nodes = []; let n;
          while ((n = w.nextNode())) if (n.nodeValue.indexOf(OLD_CORG) >= 0) nodes.push(n);
          nodes.forEach((x) => { x.nodeValue = x.nodeValue.split(OLD_CORG).join(lbl || 'CORG'); });
        }
      }
      updatePreviewSignatureButtons();
    } catch (e) { console.warn('Rendu PV :', e); }
    return r;
  };

  /* =========================================================
     5. ARCHIVES : liste en cartes, recherche, filtre, états
     ========================================================= */
  let listQuery = '', listFilter = 'all';

  function ensureListControls() {
    if ($('#list-controls')) return;
    const c = $('#saved-list-container');
    if (!c) return;
    const box = document.createElement('div');
    box.innerHTML = '<div id="list-controls" class="list-controls">' +
      '<input type="search" id="list-q" placeholder="Rechercher (n° PV, infraction, nom, adresse…)" aria-label="Rechercher un PV">' +
      '<select id="list-filter" aria-label="Filtrer par état"><option value="all">Tous</option>' +
      '<option value="draft">Brouillons</option><option value="final">Archivés (verrouillés)</option>' +
      '<option value="signed">Signés</option></select></div><div id="list-storage" class="helper"></div>';
    while (box.firstChild) c.parentNode.insertBefore(box.firstChild, c);
    $('#list-q').addEventListener('input', (e) => { listQuery = e.target.value; window.renderSavedList(); });
    $('#list-filter').addEventListener('change', (e) => { listFilter = e.target.value; window.renderSavedList(); });
    c.addEventListener('click', (e) => {
      const b = e.target.closest('button[data-act]');
      if (!b) return;
      const id = b.dataset.id;
      if (b.dataset.act === 'preview') window.previewRecord(id);
      else if (b.dataset.act === 'edit') window.editRecord(id);
      else if (b.dataset.act === 'del') window.deleteRecord(id);
    });
  }

  function storageInfo() {
    let n = 0;
    try {
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i);
        n += k.length + (localStorage.getItem(k) || '').length;
      }
    } catch (e) { /* ignore */ }
    return { n: n, pct: Math.min(100, Math.round(n / 5000000 * 100)) };
  }

  window.renderSavedList = function () {
    const c = $('#saved-list-container');
    if (!c) return;
    ensureListControls();
    const all = getAllRecords();
    const q = listQuery.trim().toLowerCase();
    const recs = all.filter((r) => {
      if (listFilter === 'draft' && r.status === 'final') return false;
      if (listFilter === 'final' && r.status !== 'final') return false;
      if (listFilter === 'signed' && !isSigned(r)) return false;
      if (!q) return true;
      return [r.numPv, r.plNumPv, r.annee, r.infraction, r.adresseFaits, r.plAdresse, r.idNom, r.idPrenom,
        r.plAffaire, TYPE_LABELS[r.type], r.dateFaits].join(' ').toLowerCase().indexOf(q) >= 0;
    }).sort((a, b) => String(b.updatedAt || '').localeCompare(String(a.updatedAt || '')));

    const si = storageInfo();
    const st = $('#list-storage');
    if (st) {
      st.className = 'helper' + (si.pct >= 70 ? ' warn' : '');
      st.textContent = all.length + ' document(s) · stockage local ≈ ' + si.pct + ' % de l\'espace disponible' +
        (si.pct >= 70 ? ' — pensez à archiver en PDF puis à supprimer d\'anciens PV avec photos.' : '.');
    }

    if (!all.length) { c.innerHTML = '<p class="helper">Aucun brouillon ni procès-verbal archivé pour le moment.</p>'; return; }
    if (!recs.length) { c.innerHTML = '<p class="helper">Aucun résultat pour cette recherche.</p>'; return; }

    c.innerHTML = recs.map((r) => {
      const fin = r.status === 'final', sig = isSigned(r);
      const num = r.type === 'planche_photo' ? (r.plNumPv || '-') : (r.numPv || '-');
      const badges = (fin ? '<span class="badge badge-lock">' + ICON.lock + ' Archivé</span>' : '<span class="badge badge-draft">Brouillon</span>') +
        (sig ? '<span class="badge badge-signed">' + ICON.check + ' Signé</span>' : '');
      return '<article class="rec-card ' + (fin ? 'is-final ' : 'is-draft ') + (sig ? 'is-signed' : '') + '">' +
        '<div class="rec-main"><div class="rec-top"><span class="rec-type">' + esc(TYPE_LABELS[r.type] || r.type) + '</span>' + badges + '</div>' +
        '<div class="rec-title">PV n° ' + esc(num) + ' / ' + esc(String(r.annee || '')) + '</div>' +
        '<div class="rec-sub">' + esc(formatDateFR(r.dateFaits)) + ' — ' + esc(r.infraction || 'Sans objet') + '</div>' +
        '<div class="rec-meta">Modifié le ' + esc(fmtDT(r.updatedAt)) + (r.lockedAt ? ' · archivé le ' + esc(fmtDT(r.lockedAt)) : '') + '</div></div>' +
        '<div class="rec-actions">' +
        '<button type="button" class="btn btn-sm btn-primary" data-act="preview" data-id="' + esc(r.id) + '">Aperçu / PDF</button>' +
        '<button type="button" class="btn btn-sm" data-act="edit" data-id="' + esc(r.id) + '">' + (fin ? ICON.lock + ' Rouvrir' : 'Modifier') + '</button>' +
        '<button type="button" class="btn btn-sm btn-danger" data-act="del" data-id="' + esc(r.id) + '">Supprimer</button></div></article>';
    }).join('');
  };

  /* =========================================================
     6. BIBLIOTHÈQUE DE PHRASES TYPES
     ========================================================= */
  const CATS = ['Arrivée', 'Mesures prises', 'État des lieux', 'Corps du délit', 'Mesures diverses',
    'Constatations route', 'Interpellation', 'Perquisition', 'Général'];
  const TA_CAT = {
    'tr-arrivee': 'Arrivée', 'tr-mesures': 'Mesures prises', 'tr-etat-lieux': 'État des lieux',
    'tr-corps': 'Corps du délit', 'tr-diverses': 'Mesures diverses', 'pr-constatations': 'Constatations route',
    'pv1-raisons': 'Interpellation', 'pq-lieux-desc': 'Perquisition'
  };
  const DEFAULT_SNIPPETS = [
    ['Arrivée', 'Dès notre arrivée, nous prenons contact avec les personnes présentes et recueillons les premiers renseignements.'],
    ['Arrivée', 'Les services de secours sont déjà présents sur les lieux et prennent en charge la victime.'],
    ['Mesures prises', 'Mise en place d\'un périmètre de sécurité (bouclage) afin de préserver les lieux, les traces et les indices.'],
    ['Mesures prises', 'Faisons défense à toute personne présente de s\'éloigner des lieux jusqu\'à la clôture de nos opérations (article 61 alinéa 1 du Code de procédure pénale).'],
    ['Mesures prises', 'Procédons au contrôle d\'identité des personnes présentes sur les lieux.'],
    ['Mesures prises', 'Enquête de voisinage effectuée : '],
    ['État des lieux', 'Les lieux se situent en zone résidentielle, dans une rue bordée d\'habitations individuelles.'],
    ['État des lieux', 'Aucune trace d\'effraction apparente n\'est relevée sur les accès.'],
    ['État des lieux', 'Constatons un désordre apparent dans la pièce : '],
    ['Corps du délit', 'Les prises de vues photographiques des lieux et des objets découverts sont réalisées avant tout déplacement.'],
    ['Corps du délit', 'Procédons à la saisie de l\'objet suivant, placé sous scellé : '],
    ['Corps du délit', 'Une demande d\'intervention des techniciens en identification criminelle (PTS) est formulée.'],
    ['Mesures diverses', 'Convoquons la victime et les témoins pour audition ultérieure.'],
    ['Mesures diverses', 'Le maire de la commune (ou son adjoint) est avisé de notre intervention.'],
    ['Mesures diverses', 'Rendons compte de nos opérations à l\'autorité judiciaire compétente.'],
    ['Constatations route', 'Conditions de circulation : ciel dégagé, chaussée sèche, visibilité normale, circulation fluide.'],
    ['Constatations route', 'Aucune trace de freinage n\'est visible sur la chaussée.'],
    ['Constatations route', 'Les véhicules sont immobilisés dans la position suivante : '],
    ['Interpellation', 'L\'individu ne présente aucune trace apparente de coups ou de blessures et ne se plaint de rien.'],
    ['Interpellation', 'L\'intéressé n\'oppose aucune résistance à son interpellation.'],
    ['Perquisition', 'Entrée, séjour, cuisine, chambre(s), salle de bain, WC, garage et dépendances.'],
    ['Perquisition', 'Cave, grenier, jardin, abri de jardin et dépendances.'],
    ['Général', 'Avisons l\'OPJ-TC qui nous donne pour instructions : ']
  ].map((x, i) => ({ id: 'd' + i, cat: x[0], text: x[1] }));

  function getSnippets() {
    try {
      const raw = localStorage.getItem(KEY_SNIP);
      if (raw) {
        const a = JSON.parse(raw);
        if (Array.isArray(a)) return a;
      }
    } catch (e) { /* ignore */ }
    return DEFAULT_SNIPPETS.map((x) => Object.assign({}, x));
  }
  function saveSnippets(a) { localStorage.setItem(KEY_SNIP, JSON.stringify(a)); }

  function closeSnippetSheet() { const s = $('#snip-sheet'); if (s) s.remove(); }

  function insertSnippet(taId, text) {
    if (typeof stopDictation === 'function') stopDictation();
    const ta = document.getElementById(taId);
    if (!ta) return;
    const v = ta.value;
    const bullets = /^\s*-\s/.test(v);
    const line = (bullets ? '- ' : '') + text;
    ta.value = v.trim() ? v.replace(/\s+$/, '') + '\n' + line : line;
    ta.dispatchEvent(new Event('input', { bubbles: true }));
    ta.focus();
    ta.setSelectionRange(ta.value.length, ta.value.length);
  }

  function openSnippetSheet(taId) {
    closeSnippetSheet();
    const snips = getSnippets();
    const usable = CATS.filter((c) => snips.some((s) => s.cat === c));
    let active = TA_CAT[taId] || (taId.indexOf('pq-sz-desc') === 0 ? 'Perquisition' : 'Toutes');
    if (active !== 'Toutes' && usable.indexOf(active) < 0) active = 'Toutes';
    const ov = document.createElement('div');
    ov.id = 'snip-sheet';
    ov.className = 'sheet-overlay no-print';
    const draw = () => {
      const list = snips.filter((s) => active === 'Toutes' || s.cat === active);
      ov.innerHTML = '<div class="sheet" role="dialog" aria-modal="true" aria-label="Phrases types">' +
        '<div class="sheet-head"><h3 style="margin:0;">Phrases types</h3><button type="button" class="btn btn-sm" data-close>Fermer</button></div>' +
        '<div class="chips">' + ['Toutes'].concat(usable).map((c) =>
          '<button type="button" class="chip' + (c === active ? ' active' : '') + '" data-cat="' + esc(c) + '">' + esc(c) + '</button>').join('') + '</div>' +
        (list.length ? list.map((s) => '<button type="button" class="snip-item" data-id="' + esc(s.id) + '">' + esc(s.text) + '</button>').join('')
          : '<p class="helper">Aucune phrase dans cette catégorie. Ajoutez-en dans Paramétrage.</p>') + '</div>';
    };
    ov.addEventListener('click', (e) => {
      if (e.target === ov) { closeSnippetSheet(); return; }
      const b = e.target.closest('button');
      if (!b) return;
      if (b.hasAttribute('data-close')) closeSnippetSheet();
      else if (b.dataset.cat) { active = b.dataset.cat; draw(); }
      else if (b.dataset.id) {
        const s = snips.find((x) => x.id === b.dataset.id);
        if (s) insertSnippet(taId, s.text);
        closeSnippetSheet();
      }
    });
    draw();
    document.body.appendChild(ov);
  }

  let snipRaf = 0;
  function decorateSnippets() {
    snipRaf = 0;
    $$('#pv-form textarea').forEach((ta) => {
      if (!ta.id || ta.dataset.snip) return;
      ta.dataset.snip = '1';
      const btn = document.createElement('button');
      btn.type = 'button'; btn.className = 'mic-btn snip-btn';
      btn.innerHTML = ICON.book + ' Phrases';
      btn.addEventListener('click', () => openSnippetSheet(ta.id));
      const holder = ta.closest('.textarea-with-mic');
      const bar = holder ? $('.mic-toolbar', holder) : null;
      if (bar) bar.insertBefore(btn, $('.mic-status', bar));
      else {
        const div = document.createElement('div');
        div.className = 'mic-toolbar';
        div.appendChild(btn);
        ta.insertAdjacentElement('afterend', div);
      }
    });
  }
  function initSnippetObserver() {
    const form = $('#pv-form');
    if (!form) return;
    new MutationObserver(() => { if (!snipRaf) snipRaf = requestAnimationFrame(decorateSnippets); })
      .observe(form, { childList: true, subtree: true });
    decorateSnippets();
  }

  function renderSnippetManager() {
    const host = $('#ex-snip-list');
    if (!host) return;
    const snips = getSnippets();
    host.innerHTML = CATS.map((cat) => {
      const items = snips.filter((s) => s.cat === cat);
      if (!items.length) return '';
      return '<div class="snip-cat"><div class="snip-cat-title">' + esc(cat) + '</div>' + items.map((s) =>
        '<div class="snip-row" data-id="' + esc(s.id) + '"><textarea aria-label="Phrase type">' + esc(s.text) +
        '</textarea><button type="button" class="btn btn-xs btn-danger" data-del>Suppr.</button></div>').join('') + '</div>';
    }).join('') || '<p class="helper">Aucune phrase enregistrée.</p>';
  }

  function buildSettingsExtras() {
    const sec = $('#view-settings');
    if (!sec || $('#extras-card')) return;
    const card = document.createElement('div');
    card.className = 'card';
    card.id = 'extras-card';
    card.innerHTML = '<h2>Options complémentaires</h2>' +
      '<div class="form-row"><div class="form-group"><label for="ex-corg">Libellé du CORG (PV de transport)</label>' +
      '<input type="text" id="ex-corg" placeholder="Ex : CORG de LA ROCHE SUR YON">' +
      '<span class="helper">Remplace le libellé « CORG de … » de la saisine des PV 1 et 2. Laissez vide pour afficher simplement « CORG ».</span></div></div>' +
      '<h3 style="margin-top:1.2rem;">Bibliothèque de phrases types</h3>' +
      '<p class="helper" style="margin-bottom:0.8rem;">Accessibles par le bouton « Phrases » sous chaque zone de texte. Les modèles fournis sont des exemples : relisez-les et adaptez-les aux usages de votre unité. Modifiez directement le texte pour l\'enregistrer.</p>' +
      '<div id="ex-snip-list"></div>' +
      '<div class="snip-add"><div class="form-row" style="margin-bottom:0.5rem;"><div class="form-group"><label for="ex-snip-cat">Catégorie</label>' +
      '<select id="ex-snip-cat">' + CATS.map((c) => '<option>' + esc(c) + '</option>').join('') + '</select></div></div>' +
      '<div class="form-group"><label for="ex-snip-text">Nouvelle phrase</label><textarea id="ex-snip-text" style="min-height:70px;"></textarea></div>' +
      '<div style="margin-top:0.5rem;"><button type="button" class="btn btn-primary btn-sm" id="ex-snip-add">Ajouter la phrase</button></div></div>' +
      '<input type="file" id="ex-snip-file" accept=".json,application/json" style="display:none;">' +
      '<div class="settings-actions-grid" style="margin-top:1rem;"><div class="settings-actions-group">' +
      '<button type="button" class="btn" id="ex-snip-export">Exporter les phrases</button>' +
      '<button type="button" class="btn" id="ex-snip-import">Importer des phrases</button></div>' +
      '<div class="settings-actions-group"><button type="button" class="btn btn-danger" id="ex-snip-reset">Restaurer les modèles par défaut</button></div></div>';
    sec.appendChild(card);

    const corg = $('#ex-corg', card);
    corg.value = getExtras().corg;
    corg.addEventListener('change', () => {
      localStorage.setItem(KEY_EXTRAS, JSON.stringify(Object.assign(getExtras(), { corg: corg.value.trim() })));
      toast('Libellé du CORG enregistré.', 'ok');
    });

    const list = $('#ex-snip-list', card);
    list.addEventListener('change', (e) => {
      const row = e.target.closest('.snip-row');
      if (!row || e.target.tagName !== 'TEXTAREA') return;
      const a = getSnippets(), s = a.find((x) => x.id === row.dataset.id);
      if (s) { s.text = e.target.value.trim(); saveSnippets(a); toast('Phrase enregistrée.', 'ok', 1500); }
    });
    list.addEventListener('click', (e) => {
      const b = e.target.closest('[data-del]');
      if (!b) return;
      const row = b.closest('.snip-row');
      saveSnippets(getSnippets().filter((x) => x.id !== row.dataset.id));
      renderSnippetManager();
    });
    $('#ex-snip-add', card).addEventListener('click', () => {
      const txt = $('#ex-snip-text', card).value.trim();
      if (!txt) { toast('Saisissez le texte de la phrase.', 'error'); return; }
      const a = getSnippets();
      a.push({ id: 'u_' + Date.now(), cat: $('#ex-snip-cat', card).value, text: txt });
      saveSnippets(a);
      $('#ex-snip-text', card).value = '';
      renderSnippetManager();
      toast('Phrase ajoutée.', 'ok', 1500);
    });
    $('#ex-snip-reset', card).addEventListener('click', () => {
      if (!confirm('Remplacer toute votre bibliothèque par les modèles par défaut ?')) return;
      localStorage.removeItem(KEY_SNIP);
      renderSnippetManager();
    });
    $('#ex-snip-export', card).addEventListener('click', () => {
      const blob = new Blob([JSON.stringify({ app: 'LRPGN Mobilité', type: 'phrases', version: 1, snippets: getSnippets() }, null, 2)],
        { type: 'application/json;charset=utf-8' });
      const url = URL.createObjectURL(blob), a = document.createElement('a');
      a.href = url; a.download = 'lrpgn-mobilite-phrases-' + window.getTodayISO() + '.json';
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    });
    const file = $('#ex-snip-file', card);
    $('#ex-snip-import', card).addEventListener('click', () => { file.value = ''; file.click(); });
    file.addEventListener('change', () => {
      const f = (file.files || [])[0];
      if (!f) return;
      const rd = new FileReader();
      rd.onload = (ev) => {
        try {
          const p = JSON.parse(ev.target.result);
          const arr = Array.isArray(p) ? p : p.snippets;
          if (!Array.isArray(arr)) throw new Error('format');
          const clean = arr.filter((x) => x && typeof x.text === 'string' && x.text.trim()).map((x, i) => ({
            id: 'i_' + Date.now() + '_' + i, cat: CATS.indexOf(x.cat) >= 0 ? x.cat : 'Général', text: x.text.trim()
          }));
          if (!clean.length) throw new Error('vide');
          if (!confirm('Remplacer votre bibliothèque par les ' + clean.length + ' phrase(s) du fichier ?')) return;
          saveSnippets(clean);
          renderSnippetManager();
          toast('Phrases importées.', 'ok');
        } catch (err) { toast('Fichier de phrases invalide.', 'error'); }
      };
      rd.readAsText(f, 'utf-8');
    });
    renderSnippetManager();
  }

  /* =========================================================
     7. ERGONOMIE & CHARTE (accueil, navigation, champs)
     ========================================================= */
  function restructureHome() {
    const grid = $('#view-home .pv-grid');
    if (!grid || grid.dataset.done) return;
    grid.dataset.done = '1';
    const FAM = [
      { key: 'constat', title: 'Constatations et transport', icon: 'search', types: ['transport_constat', 'police_route'] },
      { key: 'interp', title: 'Interpellations', icon: 'shield', types: ['transport_interp', 'interpellation'] },
      { key: 'perq', title: 'Perquisitions', icon: 'door', types: ['perquisition'] },
      { key: 'photo', title: 'Photographie', icon: 'camera', types: ['planche_photo'] }
    ];
    const items = $$('.pv-choice', grid);
    const typeOf = (el) => {
      const b = $('button', el), m = b && (b.getAttribute('onclick') || '').match(/startNewPV\('([^']+)'\)/);
      return m ? m[1] : '';
    };
    const used = new Set(), frag = document.createDocumentFragment();
    const mk = (key, title, icon, mine) => {
      if (!mine.length) return;
      const sec = document.createElement('div');
      sec.className = 'pv-family';
      sec.innerHTML = '<h3 class="pv-family-title">' + ICON[icon] + ' ' + esc(title) + '</h3>';
      const g = document.createElement('div');
      g.className = 'pv-grid';
      mine.forEach((el) => { el.classList.add('fam-' + key); g.appendChild(el); used.add(el); });
      sec.appendChild(g);
      frag.appendChild(sec);
    };
    FAM.forEach((f) => mk(f.key, f.title, f.icon, items.filter((el) => f.types.indexOf(typeOf(el)) >= 0)));
    mk('other', 'Autres modèles', 'folder', items.filter((el) => !used.has(el)));
    grid.parentNode.insertBefore(frag, grid);
    grid.remove();
  }

  function decorateChrome() {
    const brand = $('.brand');
    if (brand && !$('small', brand)) {
      brand.innerHTML = '<span>Rédaction de Procès-Verbaux</span><small>Données stockées uniquement sur cet appareil</small>';
    }
    const nav = $('.nav-tabs');
    if (nav) {
      nav.style.display = 'grid';
      nav.style.gridTemplateColumns = 'repeat(2, minmax(0, 1fr))';
      nav.style.visibility = 'visible';
      nav.style.opacity = '1';
    }
    const applyTab = (btn, iconHtml, text) => {
      if (!btn) return;
      if (!btn.querySelector('.tab-label')) {
        btn.innerHTML = iconHtml + '<span class="tab-label">' + esc(text) + '</span>';
      }
      btn.style.display = 'flex';
      btn.style.width = '100%';
      btn.style.visibility = 'visible';
      btn.style.opacity = '1';
    };
    const h = $('#tab-home'), s = $('#tab-settings');
    applyTab(h, ICON.home, 'Accueil & Archives');
    applyTab(s, ICON.sliders, 'Paramétrage');
    const activeView = $('.view.active');
    if (activeView && h && s) {
      const homeActive = activeView.id === 'view-home';
      const settingsActive = activeView.id === 'view-settings';
      h.classList.toggle('active', homeActive);
      s.classList.toggle('active', settingsActive);
      h.style.color = homeActive ? '#0b2a57' : '#334155';
      h.style.backgroundColor = homeActive ? '#e4ecf8' : '#ffffff';
      s.style.color = settingsActive ? '#0b2a57' : '#334155';
      s.style.backgroundColor = settingsActive ? '#e4ecf8' : '#ffffff';
    }
  }

  function decorateDateTime() {
    $$('#pv-form input[type="time"], #pv-form input[type="date"]').forEach((inp) => {
      if (inp.dataset.nowBtn) return;
      inp.dataset.nowBtn = '1';
      const isTime = inp.type === 'time';
      const wrap = document.createElement('div');
      wrap.className = 'input-with-icon';
      inp.parentNode.insertBefore(wrap, inp);
      wrap.appendChild(inp);
      const b = document.createElement('button');
      b.type = 'button'; b.className = 'icon-btn now-btn';
      b.title = isTime ? 'Heure actuelle' : 'Date du jour';
      b.setAttribute('aria-label', b.title);
      b.innerHTML = isTime ? ICON.clock : ICON.calendar;
      b.addEventListener('click', () => {
        inp.value = isTime ? getNowTime() : window.getTodayISO();
        inp.dispatchEvent(new Event('input', { bubbles: true }));
        inp.dispatchEvent(new Event('change', { bubbles: true }));
      });
      wrap.appendChild(b);
    });
  }

  function initCollapsible() {
    $$('#pv-form .form-section-title').forEach((t) => {
      t.setAttribute('role', 'button');
      t.setAttribute('tabindex', '0');
      t.setAttribute('aria-expanded', 'true');
    });
    const toggle = (t) => {
      const sec = t.parentElement;
      sec.classList.toggle('collapsed');
      t.setAttribute('aria-expanded', String(!sec.classList.contains('collapsed')));
    };
    document.addEventListener('click', (e) => {
      const t = e.target.closest('#pv-form .form-section-title');
      if (t && !e.target.closest('button, select, input, a')) toggle(t);
    });
    document.addEventListener('keydown', (e) => {
      if ((e.key === 'Enter' || e.key === ' ') && e.target.matches && e.target.matches('#pv-form .form-section-title')) {
        e.preventDefault(); toggle(e.target);
      }
    });
  }

  function fixTypos() {
    const opt = $('#f-type-enquete option[value="flagrance"]');
    if (opt) opt.textContent = 'Flagrance (OPJ seulement)';
  }

  function init() {
    fixTypos();
    restructureHome();
    renderCnilNotice();
    decorateChrome();
    initPreviewScaling();
    decorateDateTime();
    bindSignatureClearOnFormEdit();
    initCollapsible();
    buildSettingsExtras();
    initSnippetObserver();
    window.renderSavedList();
  }

  window.__pvExtras = { validatePV: validatePV, pdfName: pdfName, getSnippets: getSnippets };

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
