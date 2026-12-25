// Servidor opcional para instalação própria: serve a página e faz a leitura com a API da Anthropic,
// para a chave nunca ir ao navegador.
// Uso:  ant auth login   (ou defina ANTHROPIC_API_KEY)
//       npm install && npm start        -> http://localhost:8080
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import Anthropic from '@anthropic-ai/sdk';

const require = createRequire(import.meta.url);
const IA = require('../js/ia.js');
const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PORTA = Number(process.env.PORT || 8080);
// Claude Opus 5.6 exige retenção de dados de 30 dias; em contas com retenção zero use claude-opus-5-5.
const MODELO = process.env.LEITOR_MODELO || 'claude-opus-5-6';
const TIPOS = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.wasm': 'application/wasm', '.gz': 'application/gzip', '.pdf': 'application/pdf' };
const IMAGENS_ACEITAS = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/gif']);

let cliente = null;
// Confere a credencial uma vez ao iniciar (listar modelos não gera custo). Sem credencial, a página usa só OCR e regras.
const pronto = (async () => {
  try { const c = new Anthropic(); await c.models.list({ limit: 1 }); cliente = c; }
  catch (e) { console.warn('IA desligada: nenhuma credencial válida da Anthropic (rode "ant auth login" ou defina ANTHROPIC_API_KEY).'); }
})();

/** Lê um documento com o Claude e devolve os campos no formato do ESQUEMA. */
export async function lerComClaude(imagens, textoOcr, opcoes = {}) {
  const c = opcoes.cliente || cliente;
  const resposta = await c.beta.messages.create({
    model: MODELO,
    max_tokens: 16000,
    betas: ['server-side-fallback-2026-07-01'],
    fallbacks: 'default', // se um modelo recusar, a API repete o pedido num modelo de reserva
    output_config: { effort: 'medium', format: { type: 'json_schema', schema: IA.ESQUEMA } },
    system: IA.INSTRUCOES,
    messages: [{
      role: 'user',
      content: [
        ...imagens.map((img) => ({ type: 'image', source: { type: 'base64', media_type: img.media_type, data: img.data } })),
        { type: 'text', text: IA.montarPedido(textoOcr) }
      ]
    }]
  });
  if (resposta.stop_reason === 'refusal') throw Object.assign(new Error('O modelo recusou ler este documento.'), { status: 422 });
  if (resposta.stop_reason === 'schema_enforcement_failed') throw Object.assign(new Error('A resposta saiu fora do formato. Tente de novo.'), { status: 502 });
  if (resposta.stop_reason === 'max_tokens') throw Object.assign(new Error('A resposta ficou longa demais.'), { status: 502 });
  const texto = resposta.content.filter((b) => b.type === 'text').map((b) => b.text).join('');
  return JSON.parse(texto);
}

function lerCorpo(req, limite = 25 * 1024 * 1024) {
  return new Promise((ok, falha) => {
    let tam = 0; const partes = [];
    req.on('data', (p) => { tam += p.length; if (tam > limite) { falha(Object.assign(new Error('Arquivo grande demais'), { status: 413 })); req.destroy(); } else partes.push(p); });
    req.on('end', () => ok(Buffer.concat(partes).toString('utf8')));
    req.on('error', falha);
  });
}
const json = (res, status, obj) => { res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' }); res.end(JSON.stringify(obj)); };

const servidor = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, 'http://localhost');
    if (url.pathname.startsWith('/api/')) await pronto;
    if (url.pathname === '/api/status') return json(res, 200, { ia: Boolean(cliente), modelo: cliente ? MODELO : null });
    if (url.pathname === '/api/ler' && req.method === 'POST') {
      if (!cliente) return json(res, 503, { erro: 'IA não configurada no servidor.' });
      const corpo = JSON.parse(await lerCorpo(req));
      const imagens = (corpo.imagens || []).slice(0, 3).filter((i) => i && IMAGENS_ACEITAS.has(i.media_type) && typeof i.data === 'string');
      if (!imagens.length) return json(res, 400, { erro: 'Envie ao menos uma imagem (JPG, PNG ou WebP).' });
      return json(res, 200, await lerComClaude(imagens, String(corpo.textoOcr || '').slice(0, 6000)));
    }
    // arquivos estáticos, só dentro da pasta do projeto
    const alvo = path.normalize(path.join(RAIZ, decodeURIComponent(url.pathname === '/' ? '/index.html' : url.pathname)));
    if (!alvo.startsWith(RAIZ + path.sep) || alvo.includes(`${path.sep}servidor${path.sep}`) || !fs.existsSync(alvo) || fs.statSync(alvo).isDirectory()) return json(res, 404, { erro: 'Não encontrado' });
    res.writeHead(200, { 'Content-Type': TIPOS[path.extname(alvo)] || 'application/octet-stream' });
    fs.createReadStream(alvo).pipe(res);
  } catch (e) {
    const status = e.status && e.status < 600 ? e.status : 500;
    if (status >= 500) console.error(e);
    json(res, status, { erro: status === 500 ? 'Erro interno ao ler o documento.' : e.message });
  }
});

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  servidor.listen(PORTA, async () => { await pronto; console.log(`Leitor de notas em http://localhost:${PORTA} (IA: ${cliente ? MODELO : 'desligada'})`); });
}
