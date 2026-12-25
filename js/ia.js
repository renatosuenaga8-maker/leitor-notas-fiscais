/* Camada de IA: o Claude lê a imagem do documento e devolve os campos em JSON.
   Dois caminhos:
   - "claude": dentro do Claude (página publicada como artifact), usa a conta Claude de quem está vendo. Sem custo de API.
   - "servidor": instalação própria, chama o servidor/ deste projeto, que guarda a chave da API da Anthropic.
   Depois da IA, as conferências matemáticas (CNPJ, linha digitável, chave de acesso) têm a palavra final. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    let instrucoes = null;
    try { instrucoes = require('../config/instrucoes.js'); } catch (e) { /* usa as instruções genéricas */ }
    module.exports = factory(require('./validadores.js'), require('./extrator.js'), require('./categorias.js'), instrucoes);
  } else root.IA = factory(root.Validadores, root.Extrator, root.Categorias, root.InstrucoesIA);
})(typeof self !== 'undefined' ? self : this, function (V, Extrator, Categorias, instrucoesProprias) {
  'use strict';

  // As instruções completas ficam em config/instrucoes.js (fora do repositório). Sem elas, usa estas genéricas.
  const INSTRUCOES = instrucoesProprias || `Leia o documento fiscal brasileiro da imagem (NF-e, NFC-e, NFS-e ou boleto) e devolva os campos pedidos em JSON.
Use null para o que não estiver visível. Datas em DD/MM/AAAA e valores em reais com ponto decimal.
Categorias possíveis: ${Categorias.nomes.join(', ')}.`;

  const anulavel = (tipo) => ({ anyOf: [{ type: tipo }, { type: 'null' }] });
  const ESQUEMA = {
    type: 'object',
    additionalProperties: false,
    required: ['tipo', 'emissor', 'cnpjEmissor', 'destinatario', 'cnpjDestinatario', 'numero', 'serie', 'dataEmissao', 'vencimento', 'valorTotal', 'linhaDigitavel', 'chaveAcesso', 'formaPagamento', 'itens', 'categoria', 'observacao'],
    properties: {
      tipo: { type: 'string', enum: ['NF-e', 'NFC-e', 'NFS-e', 'Boleto', 'Desconhecido'] },
      emissor: anulavel('string'), cnpjEmissor: anulavel('string'),
      destinatario: anulavel('string'), cnpjDestinatario: anulavel('string'),
      numero: anulavel('string'), serie: anulavel('string'),
      dataEmissao: anulavel('string'), vencimento: anulavel('string'),
      valorTotal: anulavel('number'),
      linhaDigitavel: anulavel('string'), chaveAcesso: anulavel('string'),
      formaPagamento: anulavel('string'),
      itens: {
        type: 'array',
        items: {
          type: 'object', additionalProperties: false,
          required: ['descricao', 'quantidade', 'valorUnitario', 'valorTotal'],
          properties: { descricao: { type: 'string' }, quantidade: anulavel('number'), valorUnitario: anulavel('number'), valorTotal: anulavel('number') }
        }
      },
      categoria: { type: 'string', enum: Categorias.nomes },
      observacao: anulavel('string')
    }
  };

  function montarPedido(textoOcr) {
    return `${INSTRUCOES}

Texto lido por OCR (pode ter erros, use só como apoio à imagem):
"""
${String(textoOcr || '').slice(0, 6000)}
"""

Responda apenas com um objeto JSON com estas chaves: ${ESQUEMA.required.join(', ')}.`;
  }

  /** Junta a leitura da IA com a das regras. Onde há prova matemática, ela vence. */
  function combinar(ia, regras) {
    const doc = { origem: 'ia', confianca: {}, avisos: [] };
    const campos = ['tipo', 'emissor', 'cnpjEmissor', 'destinatario', 'cnpjDestinatario', 'numero', 'serie', 'dataEmissao', 'vencimento', 'valorTotal', 'formaPagamento', 'categoria'];
    for (const c of campos) {
      const vIa = ia[c], vR = regras ? regras[c] : null;
      doc[c] = vIa != null && vIa !== '' ? vIa : vR;
      doc.confianca[c] = vIa != null ? (vR != null && String(vR).toLowerCase() === String(vIa).toLowerCase() ? 0.97 : 0.85) : (regras ? regras.confianca[c] || 0 : 0);
    }
    if (doc.cnpjEmissor) doc.cnpjEmissor = V.formatarCnpj(doc.cnpjEmissor);
    if (doc.cnpjDestinatario) doc.cnpjDestinatario = V.formatarCnpj(doc.cnpjDestinatario);
    if (doc.valorTotal != null) doc.valorTotal = Number(doc.valorTotal);
    doc.emissor = Extrator.titulo(doc.emissor); doc.destinatario = Extrator.titulo(doc.destinatario);
    doc.itens = Array.isArray(ia.itens) && ia.itens.length ? ia.itens : (regras ? regras.itens : []);

    // Linha digitável: vale a que passar nos dígitos verificadores (da IA ou das regras).
    const linhas = [ia.linhaDigitavel, regras && regras.linhaDigitavel].filter(Boolean);
    const ld = linhas.map((l) => V.analisarLinhaDigitavel(l)).find((r) => r.valida);
    if (ld) {
      doc.linhaDigitavel = ld.linhaFormatada; doc.codigoBarras = ld.codigoBarras;
      doc.valorTotal = ld.valor; doc.vencimento = V.fatorParaData(ld.fator) || doc.vencimento;
      Object.assign(doc.confianca, { linhaDigitavel: 0.99, valorTotal: 0.99, vencimento: 0.99 });
    } else if (linhas.length) {
      doc.linhaDigitavel = linhas[0];
      doc.confianca.linhaDigitavel = 0.3;
      doc.avisos.push('A linha digitável lida não passou na conferência dos dígitos. Confira no documento.');
    }
    // Chave de acesso: idem, e ela também confirma CNPJ, número e série.
    const chaves = [ia.chaveAcesso, regras && regras.chaveAcesso].filter(Boolean);
    const ch = chaves.map((c) => V.analisarChaveAcesso(c)).find((r) => r.valida);
    if (ch) {
      doc.chaveAcesso = ch.formatada; doc.cnpjEmissor = ch.cnpjEmitente; doc.numero = ch.numero; doc.serie = ch.serie;
      Object.assign(doc.confianca, { chaveAcesso: 0.99, cnpjEmissor: 0.99, numero: 0.99 });
    } else if (chaves.length) {
      doc.chaveAcesso = chaves[0]; doc.confianca.chaveAcesso = 0.3;
    }
    if (ia.observacao) doc.avisos.push(ia.observacao);
    if (regras) doc.avisos.push(...(regras.avisos || []).filter((a) => !/linha digit/i.test(a) || !ld));
    doc.textoLido = regras ? regras.textoLido : '';
    doc.conferencias = Extrator.conferir(doc);
    return doc;
  }

  // ---------- provedores ----------
  let sample = null, provedor = null;

  /** Descobre qual IA está disponível. Chame uma vez ao abrir a página. */
  async function detectar() {
    try {
      if (typeof window !== 'undefined' && window.claude && typeof window.claude.use === 'function') {
        sample = await window.claude.use('sample');
        if (sample) {
          const lim = await sample.limits().catch(() => ({}));
          if (lim && lim.images) { provedor = 'claude'; return provedor; }
          sample = null;
        }
      }
    } catch (e) { sample = null; }
    try {
      const r = await fetch('api/status', { method: 'GET' });
      if (r.ok && (await r.json()).ia) { provedor = 'servidor'; return provedor; }
    } catch (e) { /* sem servidor: modo só regras */ }
    provedor = null;
    return null;
  }

  /** Lê o documento com IA. imagens: Blob[] (uma por página, até 3). */
  async function ler(imagens, regras) {
    if (!provedor) throw Object.assign(new Error('IA indisponível'), { code: 'indisponivel' });
    const pedido = montarPedido(regras ? regras.textoLido : '');
    let bruto;
    if (provedor === 'claude') {
      bruto = await sample.json(pedido, { images: imagens.slice(0, 3), modelTier: 'default', cache: true });
    } else {
      const b64 = await Promise.all(imagens.slice(0, 3).map(blobParaBase64));
      const r = await fetch('api/ler', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ imagens: b64, textoOcr: regras ? regras.textoLido : '' })
      });
      if (!r.ok) throw Object.assign(new Error((await r.json().catch(() => ({}))).erro || 'Falha no servidor de IA'), { code: 'servidor' });
      bruto = await r.json();
    }
    if (!bruto || typeof bruto !== 'object') throw Object.assign(new Error('Resposta da IA fora do formato'), { code: 'formato' });
    return combinar(bruto, regras);
  }

  function blobParaBase64(blob) {
    return new Promise((ok, falha) => {
      const fr = new FileReader();
      fr.onload = () => ok({ media_type: blob.type || 'image/jpeg', data: String(fr.result).split(',')[1] });
      fr.onerror = falha; fr.readAsDataURL(blob);
    });
  }

  return { INSTRUCOES, ESQUEMA, montarPedido, combinar, detectar, ler, get provedor() { return provedor; } };
});
