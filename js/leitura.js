/* Leitura do arquivo no navegador: PDF (pdf.js) e imagem (Tesseract.js, em português).
   Nada sai do computador de quem usa: as bibliotecas vêm da CDN (ou da pasta vendor/) e o arquivo é lido localmente. */
(function (root) {
  'use strict';
  const E = root.Extrator, Img = root.Imagem;
  let pdfjs = null, worker = null, workerPromessa = null;
  // Bibliotecas com versão fixa pela CDN. Defina window.LEITOR_LOCAL = true para usar uma cópia na pasta vendor/.
  const LOCAL = !!root.LEITOR_LOCAL, base = (p) => new URL(p, document.baseURI).href;
  const ORIGEM = LOCAL ? {
    pdf: base('vendor/pdfjs/pdf.min.mjs'), pdfWorker: base('vendor/pdfjs/pdf.worker.min.mjs'),
    tesseract: 'vendor/tesseract/tesseract.min.js', worker: base('vendor/tesseract/worker.min.js'), core: base('vendor/tesseract/core'), lang: base('vendor/tesseract/lang')
  } : {
    pdf: 'https://cdn.jsdelivr.net/npm/pdfjs-dist@6.5.438/build/pdf.min.mjs', pdfWorker: 'https://cdn.jsdelivr.net/npm/pdfjs-dist@6.5.438/build/pdf.worker.min.mjs',
    tesseract: 'https://cdn.jsdelivr.net/npm/tesseract.js@7.0.0/dist/tesseract.min.js', worker: 'https://cdn.jsdelivr.net/npm/tesseract.js@7.0.0/dist/worker.min.js',
    core: 'https://cdn.jsdelivr.net/npm/tesseract.js-core@7.0.0', lang: 'https://cdn.jsdelivr.net/npm/@tesseract.js-data/por@1.0.0/4.0.0_best_int'
  };

  async function carregarPdfjs() {
    if (pdfjs) return pdfjs;
    pdfjs = await import(ORIGEM.pdf);
    pdfjs.GlobalWorkerOptions.workerSrc = ORIGEM.pdfWorker;
    return pdfjs;
  }

  function carregarScript(src) {
    return new Promise((ok, falha) => {
      const s = document.createElement('script');
      s.src = src; s.onload = ok; s.onerror = () => falha(new Error('Não carregou ' + src));
      document.head.appendChild(s);
    });
  }

  async function obterOcr(progresso) {
    if (worker) return worker;
    if (!workerPromessa) workerPromessa = (async () => {
      if (!root.Tesseract) await carregarScript(ORIGEM.tesseract);
      const w = await root.Tesseract.createWorker('por', 1, {
        workerPath: ORIGEM.worker, corePath: ORIGEM.core, langPath: ORIGEM.lang,
        workerBlobURL: !LOCAL, cacheMethod: LOCAL ? 'none' : 'write',
        logger: (m) => progresso && m.status && progresso(m.status === 'recognizing text' ? 'Lendo o texto' : 'Preparando o leitor', m.progress)
      });
      await w.setParameters({ preserve_interword_spaces: '1' });
      worker = w;
      return w;
    })();
    return workerPromessa;
  }

  function canvasParaBlob(canvas, tipo, qualidade) {
    return new Promise((ok) => canvas.toBlob(ok, tipo || 'image/jpeg', qualidade || 0.88));
  }

  function reduzir(fonte, ladoMax) {
    const w = fonte.naturalWidth || fonte.width, h = fonte.naturalHeight || fonte.height;
    const s = Math.min(1, ladoMax / Math.max(w, h));
    const c = document.createElement('canvas');
    c.width = Math.round(w * s); c.height = Math.round(h * s);
    c.getContext('2d').drawImage(fonte, 0, 0, c.width, c.height);
    return c;
  }

  async function ocrDe(fonte, progresso) {
    const w = fonte.naturalWidth || fonte.width, h = fonte.naturalHeight || fonte.height;
    const s = Img.escalaIdeal(w, h);
    const c = document.createElement('canvas');
    c.width = Math.round(w * s); c.height = Math.round(h * s);
    const ctx = c.getContext('2d', { willReadFrequently: true });
    ctx.drawImage(fonte, 0, 0, c.width, c.height);
    const dados = ctx.getImageData(0, 0, c.width, c.height);
    Img.prepararPixels(dados.data, c.width, c.height);
    ctx.putImageData(dados, 0, 0);
    const ocr = await obterOcr(progresso);
    const { data } = await ocr.recognize(c, {}, { blocks: true });
    return E.linhasDeTesseract(data);
  }

  function abrirImagem(arquivo) {
    return new Promise((ok, falha) => {
      const url = URL.createObjectURL(arquivo), img = new Image();
      img.onload = () => ok(img);
      img.onerror = () => { URL.revokeObjectURL(url); falha(new Error('Não consegui abrir a imagem. Use JPG, PNG ou WebP.')); };
      img.src = url;
    });
  }

  /**
   * Lê um arquivo (PDF ou imagem).
   * @returns {{linhas, modo, imagens: Blob[], previa: string}}
   */
  async function lerArquivo(arquivo, progresso) {
    const ehPdf = arquivo.type === 'application/pdf' || /\.pdf$/i.test(arquivo.name);
    if (ehPdf) {
      progresso && progresso('Abrindo o PDF', 0);
      const lib = await carregarPdfjs();
      const pdf = await lib.getDocument({ data: new Uint8Array(await arquivo.arrayBuffer()) }).promise;
      let linhas = [], desloc = 0;
      const imagens = [];
      const paginas = Math.min(pdf.numPages, 5);
      for (let p = 1; p <= paginas; p++) {
        const pg = await pdf.getPage(p), vp1 = pg.getViewport({ scale: 1 }), tc = await pg.getTextContent();
        linhas = linhas.concat(E.linhasDePdf(tc.items, vp1.height, desloc)); desloc += vp1.height;
        if (p <= 3) {
          const vp = pg.getViewport({ scale: 2 }), c = document.createElement('canvas');
          c.width = vp.width; c.height = vp.height;
          const ctx = c.getContext('2d'); ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, c.width, c.height);
          await pg.render({ canvasContext: ctx, viewport: vp }).promise;
          imagens.push(c);
        }
      }
      if (linhas.map((l) => l.texto).join('').length > 80) {
        return { linhas, modo: 'Texto do PDF', imagens: await Promise.all(imagens.map((c) => canvasParaBlob(reduzir(c, 1800)))) };
      }
      // PDF digitalizado (só imagem): faz OCR das páginas
      linhas = [];
      for (const c of imagens) linhas = linhas.concat(await ocrDe(c, progresso));
      return { linhas, modo: 'OCR do PDF digitalizado', imagens: await Promise.all(imagens.map((c) => canvasParaBlob(reduzir(c, 1800)))) };
    }
    if (!/^image\//.test(arquivo.type) && !/\.(jpe?g|png|webp)$/i.test(arquivo.name)) throw new Error('Formato não aceito. Envie PDF, JPG, PNG ou WebP.');
    progresso && progresso('Abrindo a imagem', 0);
    const img = await abrirImagem(arquivo);
    const linhas = await ocrDe(img, progresso);
    const blob = await canvasParaBlob(reduzir(img, 1800));
    URL.revokeObjectURL(img.src);
    return { linhas, modo: 'OCR da imagem', imagens: [blob] };
  }

  root.Leitura = { lerArquivo, obterOcr };
})(typeof self !== 'undefined' ? self : this);
