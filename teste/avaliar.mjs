// Mede a precisão da leitura por regras (sem IA) nos documentos de exemplo.
// Uso: node teste/avaliar.mjs <pasta-exemplos> <pasta-dados-ocr>
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';
import { createWorker } from 'tesseract.js';
import { createCanvas, loadImage } from '@napi-rs/canvas';
import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs';
const require = createRequire(import.meta.url);
const Extrator = require('../js/extrator.js');
const Imagem = require('../js/imagem.js');

const [pasta, langPath] = process.argv.slice(2);
const gab = JSON.parse(fs.readFileSync(path.join(pasta, 'gabarito.json'), 'utf8'));
const worker = await createWorker('por', 1, { langPath, cacheMethod: 'none' });
await worker.setParameters({ preserve_interword_spaces: '1' });

async function ocrCanvas(canvas) {
  const { data } = await worker.recognize(canvas.toBuffer('image/png'), {}, { blocks: true });
  return Extrator.linhasDeTesseract(data);
}
function preparar(img) {
  const s = Imagem.escalaIdeal(img.width, img.height), w = Math.round(img.width * s), h = Math.round(img.height * s);
  const c = createCanvas(w, h), x = c.getContext('2d'); x.drawImage(img, 0, 0, w, h);
  const id = x.getImageData(0, 0, w, h); Imagem.prepararPixels(id.data, id.width, id.height); x.putImageData(id, 0, 0);
  return c;
}
async function ler(arquivo) {
  if (arquivo.endsWith('.pdf')) {
    const pdf = await pdfjs.getDocument({ data: new Uint8Array(fs.readFileSync(arquivo)), useSystemFonts: true }).promise;
    let linhas = [], desloc = 0;
    for (let p = 1; p <= pdf.numPages; p++) {
      const pg = await pdf.getPage(p), vp = pg.getViewport({ scale: 1 }), tc = await pg.getTextContent();
      linhas = linhas.concat(Extrator.linhasDePdf(tc.items, vp.height, desloc)); desloc += vp.height;
    }
    if (linhas.map((l) => l.texto).join('').length > 80) return { linhas, modo: 'texto do PDF' };
    throw new Error('PDF sem texto: OCR de PDF não incluído neste teste');
  }
  return { linhas: await ocrCanvas(preparar(await loadImage(arquivo))), modo: 'OCR da imagem' };
}

const CAMPOS = [['tipo', 'tipo'], ['emissor', 'emissor'], ['cnpjEmissor', 'cnpj_emissor'], ['numero', 'numero'], ['dataEmissao', 'data_emissao'],
  ['valorTotal', 'valor_total'], ['vencimento', 'vencimento'], ['linhaDigitavel', 'linha_digitavel'], ['chaveAcesso', 'chave_acesso'], ['categoria', 'categoria']];
const normaliza = (campo, v) => {
  if (v == null) return '';
  if (campo === 'valorTotal') return typeof v === 'number' ? v.toFixed(2) : Number(String(v).replace(/[^\d,]/g, '').replace(',', '.')).toFixed(2);
  if (campo === 'tipo') return String(v).split(' ')[0].replace('Boleto', 'Boleto');
  if (/linha|chave|cnpj|numero/i.test(campo)) return String(v).replace(/\D/g, '').replace(/^0+/, '');
  return String(v).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]/g, '');
};
let totalOk = 0, total = 0;
const resultado = [];
const docsGerados = [];
for (const [arq, g] of Object.entries(gab)) {
  const t0 = Date.now();
  const { linhas, modo } = await ler(path.join(pasta, arq));
  const doc = Extrator.extrair(linhas, { hoje: new Date('2026-12-25T12:00:00') });
  const linhaRes = { arquivo: arq, modo, ms: Date.now() - t0, campos: [], conferencias: doc.conferencias };
  for (const [c, cg] of CAMPOS) {
    if (!(cg in g) && !(c === 'tipo')) continue;
    const esperado = c === 'tipo' ? g.tipo.split(' ')[0].replace('Boleto', 'Boleto') : g[cg];
    const ok = normaliza(c, doc[c]) === normaliza(c, esperado);
    total++; if (ok) totalOk++;
    linhaRes.campos.push({ campo: c, ok, lido: doc[c] ?? null, esperado });
  }
  resultado.push(linhaRes);
  if (process.env.DOCS) {
    // miniatura para a pré-visualização das telas
    let img;
    if (arq.endsWith('.pdf')) {
      const pdf = await pdfjs.getDocument({ data: new Uint8Array(fs.readFileSync(path.join(pasta, arq))) }).promise;
      const pg = await pdf.getPage(1), vp = pg.getViewport({ scale: 1.2 });
      img = createCanvas(vp.width, vp.height); const cx = img.getContext('2d'); cx.fillStyle = '#fff'; cx.fillRect(0, 0, vp.width, vp.height);
      await pg.render({ canvasContext: cx, viewport: vp }).promise;
    } else img = await loadImage(path.join(pasta, arq));
    const s = Math.min(1, 900 / Math.max(img.width, img.height)), c = createCanvas(Math.round(img.width * s), Math.round(img.height * s));
    c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
    docsGerados.push(Object.assign(doc, { id: 'd' + docsGerados.length, arquivo: arq, modoLeitura: modo, previa: 'data:image/jpeg;base64,' + c.toBuffer('image/jpeg', 72).toString('base64'), segundos: linhaRes.ms / 1000 }));
  }
  console.log(`\n${arq} (${modo}, ${linhaRes.ms} ms): ${linhaRes.campos.filter((x) => x.ok).length}/${linhaRes.campos.length}`);
  for (const x of linhaRes.campos) console.log(`  ${x.ok ? 'ok ' : 'ERR'} ${x.campo}: ${JSON.stringify(x.lido)}${x.ok ? '' : '  (esperado ' + JSON.stringify(x.esperado) + ')'}`);
  for (const c of doc.conferencias) console.log(`  [${c.ok ? 'v' : '!'}] ${c.texto}`);
  if (doc.itens?.length) console.log(`  itens: ${doc.itens.length}`);
}
console.log(`\nTOTAL: ${totalOk}/${total} campos (${Math.round((100 * totalOk) / total)}%)`);
fs.writeFileSync(path.join(path.dirname(new URL(import.meta.url).pathname), process.env.SAIDA || 'resultado-regras.json'), JSON.stringify({ totalOk, total, resultado }, null, 2));
if (process.env.DOCS) fs.writeFileSync(process.env.DOCS, JSON.stringify(docsGerados));
await worker.terminate();
