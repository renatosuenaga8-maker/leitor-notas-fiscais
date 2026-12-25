// Confere o formato do pedido enviado à API e o tratamento da resposta, sem gastar créditos (fetch simulado).
import Anthropic from '@anthropic-ai/sdk';
import { lerComClaude } from '../servidor/servidor.mjs';
let pedido = null;
const respostaFalsa = { id: 'msg_teste', type: 'message', role: 'assistant', model: 'claude-opus-5-6', stop_reason: 'end_turn', stop_sequence: null,
  usage: { input_tokens: 1, output_tokens: 1 }, content: [{ type: 'text', text: JSON.stringify({ tipo: 'Boleto', emissor: 'Teste Ltda', valorTotal: 10 }) }] };
const cliente = new Anthropic({ apiKey: 'sk-teste', fetch: async (url, init) => { pedido = { url: String(url), headers: init.headers, corpo: JSON.parse(init.body) }; return new Response(JSON.stringify(respostaFalsa), { status: 200, headers: { 'content-type': 'application/json' } }); } });
const r = await lerComClaude([{ media_type: 'image/png', data: 'AAAA' }], 'texto', { cliente });
const h = pedido.headers instanceof Headers ? Object.fromEntries(pedido.headers) : pedido.headers;
console.log('url', pedido.url); console.log('beta', h['anthropic-beta']); console.log('modelo', pedido.corpo.model, 'fallbacks', pedido.corpo.fallbacks, 'formato', pedido.corpo.output_config.format.type, 'conteudo', pedido.corpo.messages[0].content.map((c) => c.type).join(','));
console.log('resposta', r);
