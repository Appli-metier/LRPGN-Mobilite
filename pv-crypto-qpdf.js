(function () {
  'use strict';

  let modulePromise = null;

  function loadScriptOnce(src) {
    return new Promise((resolve, reject) => {
      const existing = document.querySelector('script[data-pv-crypto="' + src + '"]');
      if (existing) {
        if (existing.dataset.loaded === '1') return resolve();
        existing.addEventListener('load', () => resolve(), { once: true });
        existing.addEventListener('error', reject, { once: true });
        return;
      }
      const s = document.createElement('script');
      s.src = src;
      s.dataset.pvCrypto = src;
      s.addEventListener('load', () => {
        s.dataset.loaded = '1';
        resolve();
      }, { once: true });
      s.addEventListener('error', reject, { once: true });
      document.head.appendChild(s);
    });
  }

  async function getQpdfModule() {
    if (modulePromise) return modulePromise;

    modulePromise = (async () => {
      if (typeof window.createQpdfModule !== 'function') {
        await loadScriptOnce('vendor/qpdf.js');
      }
      const factory = window.createQpdfModule;
      if (typeof factory !== 'function') {
        throw new Error('Factory qpdf introuvable dans vendor/qpdf.js');
      }
      return await factory({
        locateFile: (path) => 'vendor/' + path,
        noInitialRun: true
      });
    })().catch((err) => {
      modulePromise = null;
      throw err;
    });

    return modulePromise;
  }

  window.__pvEncryptPdf = async function (rawBuffer, password) {
    const userPwd = String(password || '');
    if (!userPwd) return null;

    const qpdf = await getQpdfModule();
    const inPath = '/pv_input.pdf';
    const outPath = '/pv_output.pdf';

    try {
      qpdf.FS.writeFile(inPath, new Uint8Array(rawBuffer));

      const args = [
        inPath,
        '--encrypt',
        userPwd,
        userPwd + '_owner',
        '256',
        '--',
        outPath
      ];

      if (typeof qpdf.callMain === 'function') {
        qpdf.callMain(args);
      } else {
        throw new Error('qpdf.callMain indisponible');
      }

      const encrypted = qpdf.FS.readFile(outPath);
      return new Uint8Array(encrypted);
    } finally {
      try { qpdf.FS.unlink(inPath); } catch (e) { /* ignore */ }
      try { qpdf.FS.unlink(outPath); } catch (e) { /* ignore */ }
    }
  };
})();
