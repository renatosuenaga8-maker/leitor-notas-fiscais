/* Extração por regras: transforma o texto lido (PDF ou OCR) nos campos do documento.
   Funciona sem IA. Usa a posição das palavras para achar o valor que fica embaixo de cada rótulo,
   como nas caixas de um DANFE ou de um boleto. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./validadores.js'), require('./categorias.js'));
  else root.Extrator = factory(root.Validadores, root.Categorias);
})(typeof self !== 'undefined' ? self : this, function (V, Categorias) {
  'use strict';

  // ---------------------------------------------------------------- linhas com posição
  /** Converte os itens de texto do pdf.js (uma página) em linhas com palavras posicionadas. */
  function linhasDePdf(itens, alturaPagina, deslocY) {
    const pedacos = [];
    for (const it of itens) {
      if (!it.str || !it.str.trim()) continue;
      const x = it.transform[4], h = Math.abs(it.transform[3]) || 8, y = alturaPagina - it.transform[5] + (deslocY || 0);
      const larguraCar = it.width / Math.max(it.str.length, 1);
      let pos = 0;
      for (const parte of it.str.split(/(\s+)/)) {
        if (parte.trim()) pedacos.push({ t: parte, x0: x + pos * larguraCar, x1: x + (pos + parte.length) * larguraCar, y0: y - h, y1: y });
        pos += parte.length;
      }
    }
    return agruparEmLinhas(pedacos);
  }

  /** Converte o resultado do Tesseract.js (blocks) em linhas com palavras posicionadas. */
  function linhasDeTesseract(data) {
    const linhas = [];
    for (const b of data.blocks || []) for (const p of b.paragraphs || []) for (const l of p.lines || []) {
      const palavras = (l.words || []).filter((w) => w.text.trim()).map((w) => ({ t: w.text, x0: w.bbox.x0, x1: w.bbox.x1, y0: w.bbox.y0, y1: w.bbox.y1, conf: w.confidence }));
      if (palavras.length) linhas.push(fecharLinha(palavras));
    }
    linhas.sort((a, b) => a.y0 - b.y0 || a.x0 - b.x0);
    return linhas;
  }

  function agruparEmLinhas(pedacos) {
    pedacos.sort((a, b) => a.y1 - b.y1 || a.x0 - b.x0);
    const linhas = [];
    for (const p of pedacos) {
      const alt = p.y1 - p.y0;
      const l = linhas.find((l) => Math.abs(l.y1 - p.y1) < alt * 0.45);
      if (l) l.palavras.push(p); else linhas.push({ y1: p.y1, palavras: [p] });
    }
    return linhas.map((l) => fecharLinha(l.palavras.sort((a, b) => a.x0 - b.x0))).sort((a, b) => a.y0 - b.y0);
  }

  function fecharLinha(palavras) {
    return {
      texto: palavras.map((w) => w.t).join(' '),
      palavras,
      x0: Math.min(...palavras.map((w) => w.x0)), x1: Math.max(...palavras.map((w) => w.x1)),
      y0: Math.min(...palavras.map((w) => w.y0)), y1: Math.max(...palavras.map((w) => w.y1))
    };
  }

  /** Para texto puro (sem posição), cria linhas sem coordenadas úteis. */
  function linhasDeTexto(texto) {
    return String(texto).split(/\n/).filter((s) => s.trim()).map((s, i) => fecharLinha(s.trim().split(/\s+/).map((t, j) => ({ t, x0: j * 10, x1: j * 10 + 9, y0: i * 12, y1: i * 12 + 10 }))));
  }

  // ---------------------------------------------------------------- utilidades
  const semAcento = (s) => String(s).normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  const norm = (s) => semAcento(s).toUpperCase();
  const RE_DINHEIRO = /\d{1,3}(?:\.\d{3})*,\d{2}(?!\d)/;
  const RE_DATA = /\b(\d{2})\/(\d{2})\/(\d{4})\b/;
  const paraNumero = (s) => Number(String(s).replace(/\./g, '').replace(',', '.'));
  const dataValida = (s) => {
    const m = RE_DATA.exec(s || '');
    if (!m) return false;
    const d = new Date(Date.UTC(+m[3], +m[2] - 1, +m[1]));
    return d.getUTCDate() === +m[1] && +m[3] > 2000 && +m[3] < 2100;
  };

  // Troca letras que o OCR confunde com números, só dentro de trechos que já são quase todos números.
  function corrigirDigitos(trecho) {
    return trecho.replace(/[º°ª]/g, '').replace(/[Oo]/g, '0').replace(/[Il|!]/g, '1').replace(/S/g, '5').replace(/B/g, '8').replace(/Z/g, '2').replace(/[gqG]/g, '?');
  }
  function textoNumerico(linha) {
    return linha.replace(/[\dOoIl|!SBZgqGº°ª.\-/]{4,}/g, (m) => ((m.match(/\d/g) || []).length >= m.length * 0.6 ? corrigirDigitos(m) : m));
  }

  // Acha o valor que fica à direita, na mesma linha, ou logo abaixo do rótulo, na mesma coluna.
  function valorDoRotulo(linhas, reRotulo, reValor, opcoes) {
    const op = Object.assign({ abaixo: 3, larguraMin: 60, direita: true }, opcoes);
    const achados = [];
    for (let i = 0; i < linhas.length; i++) {
      const L = linhas[i], tn = norm(L.texto), m = reRotulo.exec(tn);
      if (!m) continue;
      // posição do rótulo dentro da linha (pela contagem de caracteres até as palavras)
      let acum = 0, x0 = L.x0, x1 = L.x1, idxFim = -1;
      for (let k = 0; k < L.palavras.length; k++) {
        const w = L.palavras[k], ini = acum, fim = acum + w.t.length;
        if (fim > m.index && x0 === L.x0 && ini <= m.index) x0 = w.x0;
        if (ini < m.index + m[0].length) { x1 = w.x1; idxFim = k; }
        acum = fim + 1;
      }
      if (op.direita) {
        const resto = L.palavras.slice(idxFim + 1).map((w) => w.t).join(' ');
        const v = reValor.exec(textoNumerico(resto));
        if (v) { achados.push({ valor: v[0], linha: i, modo: 'direita' }); continue; }
      }
      const largura = Math.max(x1 - x0, op.larguraMin);
      for (let j = i + 1; j <= Math.min(i + op.abaixo, linhas.length - 1); j++) {
        const cand = linhas[j].palavras.filter((w) => w.x1 > x0 - largura * 0.15 && w.x0 < x0 + largura * 1.4);
        const v = reValor.exec(textoNumerico(cand.map((w) => w.t).join(' ')));
        if (v) { achados.push({ valor: v[0], linha: j, modo: 'abaixo' }); break; }
      }
    }
    return achados;
  }

  const SUFIXO_EMPRESA = /\b(LTDA|ME|EPP|EIRELI|S\.?\/?A\.?|CONDOM[IÍ]NIO)\b/i;
  function titulo(nome) {
    if (!nome) return nome;
    const n = nome.replace(/\s+/g, ' ').trim();
    if (n !== n.toUpperCase()) return n;
    const minus = ['de', 'da', 'do', 'das', 'dos', 'e'];
    return n.toLowerCase().split(' ').map((p, i) => {
      if (/^(ltda|me|epp|eireli)$/.test(p)) return p === 'ltda' ? 'Ltda' : p.toUpperCase();
      if (/^s\.?\/?a\.?$/.test(p)) return 'S.A.';
      if (i > 0 && minus.includes(p)) return p;
      return p.charAt(0).toUpperCase() + p.slice(1);
    }).join(' ');
  }
  const limparRuido = (s) => String(s || '').trim().replace(/^(?:[^\wÀ-ú]*[A-Za-zÀ-ú\d]?[^\wÀ-ú]+)(?=[A-Za-zÀ-ú]{2})/, '').replace(/(?:\s+(?:[^\wÀ-ú]+|[\wÀ-ú]))+$/, '').trim();
  const limparNome = (s) => titulo(limparRuido(s).replace(/CNPJ.*$/i, '').replace(/CNP\).*$/i, '').replace(/\d{2}\.\d{3}\.\d{3}\/\d{4}-\d{2}.*/, '').replace(/^[^A-Za-zÀ-ú]+/, '').replace(/[^A-Za-zÀ-ú.)]+$/, '').trim());

  // ---------------------------------------------------------------- campos específicos
  function detectarTipo(T) {
    if (/CONSUMIDOR ELETRONICA|NFC-E/.test(T)) return 'NFC-e';
    if (/SERVICOS ELETRONICA|NFS-E/.test(T)) return 'NFS-e';
    if (/DANFE|NOTA FISCAL ELETRONICA/.test(T)) return 'NF-e';
    if (/FICHA DE COMPENSACAO|LINHA DIGITAVEL|BENEFICIARIO|PAGAVEL/.test(T)) return 'Boleto';
    return 'Desconhecido';
  }

  // Resolve dígitos ilegíveis ("?") de um campo da linha digitável usando o dígito verificador.
  function resolverCampo(campo) {
    const q = campo.indexOf('?');
    if (q < 0) return campo;
    if (campo.indexOf('?', q + 1) >= 0) return null;
    for (let d = 0; d <= 9; d++) {
      const c = campo.slice(0, q) + d + campo.slice(q + 1);
      if (V.mod10(c.slice(0, -1)) === Number(c.slice(-1))) return c;
    }
    return null;
  }

  function acharLinhaDigitavel(linhas) {
    const re = /([\d?]{5})\.?([\d?]{5})\s+([\d?]{5})\.?([\d?]{6})\s+([\d?]{5})\.?([\d?]{6})\s+([\d?])(?:\s+(\d{1,14}))?/;
    let parcial = null;
    for (const L of linhas) {
      const m = re.exec(textoNumerico(L.texto).replace(/(\d{6})\s+[qgG?]\s+(\d{14})/, '$1 ? $2'));
      if (!m) continue;
      const c1 = resolverCampo(m[1] + m[2]), c2 = resolverCampo(m[3] + m[4]), c3 = resolverCampo(m[5] + m[6]);
      if (!c1 || !c2 || !c3) continue;
      const ultimo = m[8] || '';
      if (ultimo.length === 14) {
        // o dígito geral (campo 4) ilegível é recuperado pelo módulo 11 do código de barras
        for (const dv of m[7] === '?' ? '0123456789' : m[7]) {
          const linha = c1 + c2 + c3 + dv + ultimo, r = V.analisarLinhaDigitavel(linha);
          if (r.valida) return { completa: true, linha, analise: r };
        }
      }
      if (m[7] === '?') continue;
      if (!parcial) parcial = { completa: false, linha: c1 + c2 + c3 + m[7], ultimoLido: ultimo };
    }
    return parcial;
  }

  function acharChaveAcesso(linhas, cnpjsValidos, dataEmissao) {
    const reparos = [];
    // junta linhas seguidas formadas só por grupos de 4 dígitos (a chave costuma quebrar em 2 linhas)
    const textos = linhas.map((L) => textoNumerico(L.texto));
    for (let i = 0; i < textos.length; i++) {
      let acum = '';
      for (let j = i; j < Math.min(i + 3, textos.length); j++) {
        const grupos = textos[j].match(/\b\d{4}(?:\s+\d{4})+\b|\b\d{44}\b/g);
        if (!grupos) break;
        acum += grupos.join('').replace(/\s/g, '');
        for (let k = 0; k + 44 <= acum.length; k += 4) {
          const cand = acum.slice(k, k + 44), r = V.analisarChaveAcesso(cand);
          if (r.valida) return { chave: cand, analise: r };
          reparos.push(cand);
        }
      }
    }
    // Reparo: o OCR inseriu um dígito a mais. Junta as linhas de grupos numéricos e tenta tirar um dígito;
    // só aceita se a chave resultante for válida E trouxer um CNPJ que também aparece conferido no documento.
    const cnpjsD = (cnpjsValidos || []).map(V.soDigitos);
    for (let i = 0; i < linhas.length; i++) {
      let acum = '';
      for (let j = i; j < Math.min(i + 3, linhas.length); j++) {
        const toks = textoNumerico(linhas[j].texto).split(/\s+/), nums = toks.filter((t) => /^\d{3,5}$/.test(t));
        if (nums.length < 3 || nums.length < toks.length * 0.6) break;
        acum += nums.join('');
        if (acum.length === 45) for (let k = 0; k < 45; k++) {
          const cand = acum.slice(0, k) + acum.slice(k + 1), r = V.analisarChaveAcesso(cand);
          if (r.valida && cnpjsD.includes(cand.slice(6, 20))) return { chave: cand, analise: r, reparada: true };
        }
        if (acum.length === 44) reparos.push(acum);
      }
    }
    // Reparo: um dígito trocado pelo OCR. A chave carrega o CNPJ do emitente (posições 7 a 20) e o ano/mês
    // de emissão (3 a 6); se esses dados foram lidos e conferidos em outra parte do documento, usa-os.
    const aamm = dataEmissao ? dataEmissao.slice(8, 10) + dataEmissao.slice(3, 5) : null;
    for (const cand of reparos) for (const cnpj of cnpjsValidos || []) {
      const d = V.soDigitos(cnpj);
      let novo = cand.slice(0, 6) + d + cand.slice(20);
      if (aamm) novo = novo.slice(0, 2) + aamm + novo.slice(6);
      const r = V.analisarChaveAcesso(novo);
      if (r.valida && novo !== cand) return { chave: novo, analise: r, reparada: true };
    }
    return null;
  }

  function acharCnpjs(linhas) {
    const re = /\d{2}\.?\d{3}\.?\d{3}\s?\/?\s?\d{4}\s?-?\s?\d{2}/g;
    const lista = [];
    linhas.forEach((L, i) => {
      for (const m of textoNumerico(L.texto).matchAll(re)) {
        const d = V.soDigitos(m[0]);
        if (d.length === 14) lista.push({ cnpj: V.formatarCnpj(d), valido: V.cnpjValido(d), linha: i });
      }
    });
    // papel de cada CNPJ pelo rótulo de seção mais próximo acima
    for (const c of lista) {
      c.papel = 'emissor';
      for (let k = c.linha; k >= Math.max(0, c.linha - 6); k--) {
        const t = norm(linhas[k].texto);
        if (/DESTINAT|TOMADOR|PAGADOR|CONSUMIDOR/.test(t)) { c.papel = 'destinatario'; break; }
        if (/PRESTADOR|BENEFICIARIO|EMITENTE|RECEBEMOS/.test(t)) { c.papel = 'emissor'; break; }
      }
    }
    return lista;
  }

  function acharNome(linhas, tipo, T, cnpjs, emi) {
    const res = { emissor: null, destinatario: null };
    // 0) no boleto, o nome do beneficiário costuma estar na mesma linha do CNPJ dele, antes do número
    if (tipo === 'Boleto' && emi && emi.linha != null) {
      for (const c of cnpjs.filter((x) => x.cnpj === emi.cnpj)) {
        const antes = textoNumerico(linhas[c.linha].texto).split(/\d{2}\.?\d{3}\.?\d{3}/)[0];
        const nome = limparNome(antes.replace(/\bCNP[J)]\b/i, ''));
        if (nome && nome.split(' ').length >= 2 && !/BENEFICI|PAGADOR/i.test(semAcento(nome))) { res.emissor = nome.charAt(0).toUpperCase() + nome.slice(1); break; }
      }
    }
    // 1) "Razão social:" nas seções (NFS-e)
    linhas.forEach((L, i) => {
      const m = /Raz[aã]o social:\s*(.+)/i.exec(L.texto);
      if (!m) return;
      let papel = 'emissor';
      for (let k = i; k >= Math.max(0, i - 3); k--) { const t = norm(linhas[k].texto); if (/TOMADOR/.test(t)) { papel = 'destinatario'; break; } if (/PRESTADOR/.test(t)) break; }
      if (!res[papel]) res[papel] = limparNome(m[1]);
    });
    // 2) canhoto do DANFE
    const rec = /RECEBEMOS DE (.+?) OS PRODUTOS/i.exec(linhas.map((l) => l.texto).join(' '));
    if (rec && !res.emissor) res.emissor = limparNome(rec[1]);
    // 3) valor embaixo dos rótulos
    const qualquer = /[A-Za-zÀ-ú][A-Za-zÀ-ú .&/-]{4,}/;
    if (!res.emissor && tipo === 'Boleto') {
      const v = valorDoRotulo(linhas, /BENEFICIARIO(?!\s*\/)/, qualquer, { direita: false, abaixo: 2, larguraMin: 200 });
      const ok = v.map((x) => limparNome(x.valor)).find((n) => n && !/AGENCIA|CODIGO|CNPJ/i.test(semAcento(n)) && n.length > 4);
      if (ok) res.emissor = ok;
    }
    if (!res.destinatario) {
      const v = valorDoRotulo(linhas, /NOME \/ RAZAO SOCIAL|^PAGADOR|\sPAGADOR$/, qualquer, { direita: false, abaixo: 2, larguraMin: 200 });
      const ok = v.map((x) => limparNome(x.valor)).find((n) => n && n.length > 4);
      if (ok) res.destinatario = ok;
    }
    // 4) primeira linha com sufixo de empresa antes do primeiro CNPJ (cupons)
    if (!res.emissor) {
      const limite = cnpjs.length ? cnpjs[0].linha : Math.min(8, linhas.length);
      for (let i = 0; i <= limite && i < linhas.length; i++) {
        if (SUFIXO_EMPRESA.test(linhas[i].texto) && !/DESTINAT|TOMADOR|PAGADOR/.test(norm(linhas[i].texto))) { res.emissor = limparNome(linhas[i].texto); break; }
      }
    }
    return res;
  }

  function acharItens(linhas, tipo) {
    const itens = [];
    if (tipo === 'NF-e') {
      const re = /^(\d{3,})\s+(.+?)\s+(\d{8})\s+(\d{4})\s+([A-Z]{1,3})\s+([\d.,]+)\s+([\d.,]+)\s+([\d.,]+)$/;
      for (const L of linhas) {
        const m = re.exec(limparRuido(L.texto.replace(/\s[—–-]\s/g, ' ')).replace(/^\S\s+(?=\d{3,}\s)/, ''));
        if (m) itens.push({ descricao: m[2], quantidade: paraNumero(m[6]), valorUnitario: paraNumero(m[7]), valorTotal: paraNumero(m[8]) });
      }
    } else if (tipo === 'NFC-e') {
      const re = /(\d+(?:,\d+)?)\s*UN\s*[xX]{1,2}\s*(\d[\d.,]*)\s+(\d[\d.,]*)/i;
      linhas.forEach((L, i) => {
        const m = re.exec(textoNumerico(L.texto));
        if (m && i > 0) itens.push({ descricao: limparRuido(linhas[i - 1].texto), quantidade: paraNumero(m[1]), valorUnitario: paraNumero(m[2]), valorTotal: paraNumero(m[3]) });
      });
    }
    return itens;
  }

  // ---------------------------------------------------------------- principal
  /**
   * @param {Array} linhas linhas posicionadas (linhasDePdf / linhasDeTesseract / linhasDeTexto)
   * @returns documento com campos, confiança por campo e conferências
   */
  function extrair(linhas, opcoes) {
    const ref = (opcoes && opcoes.hoje) || new Date();
    const textoTodo = linhas.map((l) => l.texto).join('\n');
    const T = norm(textoTodo);
    const doc = { origem: 'regras', confianca: {}, avisos: [] };
    const conf = (campo, v) => { doc.confianca[campo] = v; };

    doc.tipo = detectarTipo(T); conf('tipo', doc.tipo === 'Desconhecido' ? 0.2 : 0.9);

    // boleto
    const ld = doc.tipo === 'Boleto' || doc.tipo === 'Desconhecido' ? acharLinhaDigitavel(linhas) : null;
    if (ld && doc.tipo === 'Desconhecido') doc.tipo = 'Boleto';
    if (ld && ld.completa) {
      doc.linhaDigitavel = ld.analise.linhaFormatada; doc.codigoBarras = ld.analise.codigoBarras;
      doc.vencimento = V.fatorParaData(ld.analise.fator, ref); doc.valorTotal = ld.analise.valor;
      conf('linhaDigitavel', 0.99); conf('vencimento', 0.99); conf('valorTotal', 0.99);
    } else if (ld) {
      doc._linhaParcial = ld.linha;
      doc.avisos.push('A linha digitável foi lida só em parte. Valor e vencimento vieram do texto.');
    }

    // CNPJs e data de emissão (a chave de acesso usa os dois para se autocorrigir)
    const cnpjs = acharCnpjs(linhas).filter((c) => c.valido);
    const rotEmissao = /DATA DA EMISSAO|DATA DE EMISSAO|EMISSAO|DATA DO DOCUMENTO|DATA PROCESS/;
    const emis = valorDoRotulo(linhas, rotEmissao, RE_DATA).find((x) => dataValida(x.valor));
    if (emis) { doc.dataEmissao = emis.valor; conf('dataEmissao', 0.85); }
    else { const d = (textoTodo.match(new RegExp(RE_DATA.source, 'g')) || []).find(dataValida); if (d) { doc.dataEmissao = d; conf('dataEmissao', 0.5); } }

    // chave de acesso
    const ch = /NF-e|NFC-e/.test(doc.tipo) || doc.tipo === 'Desconhecido' ? acharChaveAcesso(linhas, cnpjs.map((c) => c.cnpj), doc.dataEmissao) : null;
    if (ch) {
      doc.chaveAcesso = ch.analise.formatada; conf('chaveAcesso', ch.reparada ? 0.9 : 0.99);
      if (ch.reparada) doc.avisos.push('Um dígito da chave de acesso estava ilegível e foi corrigido com o CNPJ e a data da nota.');
      doc.numero = ch.analise.numero; doc.serie = ch.analise.serie; conf('numero', 0.99);
      if (doc.tipo === 'Desconhecido') doc.tipo = ch.analise.modelo;
    }

    const emi = ch ? { cnpj: ch.analise.cnpjEmitente, linha: (cnpjs.find((c) => c.cnpj === ch.analise.cnpjEmitente) || {}).linha } : cnpjs.find((c) => c.papel === 'emissor');
    const dest = cnpjs.find((c) => c.papel === 'destinatario' && (!emi || c.cnpj !== emi.cnpj));
    if (emi) { doc.cnpjEmissor = emi.cnpj; conf('cnpjEmissor', ch ? 0.99 : 0.9); }
    if (dest) { doc.cnpjDestinatario = dest.cnpj; conf('cnpjDestinatario', 0.85); }

    // nomes
    const nomes = acharNome(linhas, doc.tipo, T, cnpjs, emi);
    if (nomes.emissor) { doc.emissor = nomes.emissor; conf('emissor', 0.75); }
    if (nomes.destinatario) { doc.destinatario = nomes.destinatario; conf('destinatario', 0.7); }

    // número e série (se a chave não deu)
    if (!doc.numero) {
      const m = /(?:N[º°O]\.?|NUM[A-Z]{0,3}RO DA NOT[AE])\s*:?\s*([\d.]{3,15})/.exec(T.replace(/\n/g, ' '));
      if (m) { doc.numero = String(Number(m[1].replace(/\./g, ''))); conf('numero', 0.7); }
      else {
        const v = valorDoRotulo(linhas, /NUM[A-Z]{0,3}RO DA NOT[AE]|N[ºO°] DO DOCUMENTO/, /\b(?=[\w-]*\d)[\dA-Z][\w-]{2,19}\b/);
        if (v.length) { doc.numero = v[0].valor.replace(/^0+(?=\d)/, ''); conf('numero', 0.65); }
      }
    }
    if (!doc.serie) { const m = /SERIE\s*:?\s*(\d{1,3})/.exec(T); if (m) doc.serie = String(Number(m[1])); }

    // vencimento
    if (!doc.vencimento) {
      const v = valorDoRotulo(linhas, /VENCIMENTO|VENCIM\b/, RE_DATA).find((x) => dataValida(x.valor));
      if (v) { doc.vencimento = v.valor; conf('vencimento', 0.8); }
    }

    // valor total
    if (doc.valorTotal == null) {
      const rotulos = {
        'NF-e': /VALOR TOTAL DA NOTA/, 'NFC-e': /VALOR TOTAL/, 'NFS-e': /VALOR TOTAL DA NOTA|VALOR LIQUIDO/,
        Boleto: /VALOR DO DOCUMENTO/, Desconhecido: /VALOR TOTAL|TOTAL A PAGAR|VALOR DO DOCUMENTO/
      };
      const v = valorDoRotulo(linhas, rotulos[doc.tipo] || rotulos.Desconhecido, RE_DINHEIRO);
      if (v.length) {
        // o mais frequente entre os achados (ex.: recibo e ficha do boleto)
        const cont = {};
        v.forEach((x) => { cont[x.valor] = (cont[x.valor] || 0) + 1; });
        const melhor = Object.keys(cont).sort((a, b) => cont[b] - cont[a] || paraNumero(b) - paraNumero(a))[0];
        doc.valorTotal = paraNumero(melhor); conf('valorTotal', 0.8);
      }
    }

    // forma de pagamento
    const fp = /CARTAO DE CREDITO|CARTAO DE DEBITO|PIX|DINHEIRO|BOLETO/.exec(T);
    if (fp) doc.formaPagamento = { 'CARTAO DE CREDITO': 'Cartão de crédito', 'CARTAO DE DEBITO': 'Cartão de débito', PIX: 'PIX', DINHEIRO: 'Dinheiro', BOLETO: 'Boleto' }[fp[0]];
    if (doc.tipo === 'Boleto') doc.formaPagamento = 'Boleto';

    // itens
    doc.itens = acharItens(linhas, doc.tipo);

    // categoria
    const cat = Categorias.sugerir(textoTodo);
    doc.categoria = cat.categoria; conf('categoria', cat.confianca);

    doc.conferencias = conferir(doc);
    doc.textoLido = textoTodo;
    return doc;
  }

  /** Conferências automáticas, usadas tanto no resultado das regras quanto no da IA. */
  function conferir(doc) {
    const c = [];
    const add = (id, ok, texto) => c.push({ id, ok, texto });
    if (doc.cnpjEmissor) add('cnpj', V.cnpjValido(doc.cnpjEmissor), V.cnpjValido(doc.cnpjEmissor) ? 'CNPJ do emissor válido' : 'CNPJ do emissor com dígito inválido');
    if (doc.linhaDigitavel) {
      const r = V.analisarLinhaDigitavel(doc.linhaDigitavel);
      add('linha', r.valida, r.valida ? 'Linha digitável válida' : 'Linha digitável inválida: ' + r.motivo);
      if (r.valida && doc.valorTotal != null) {
        const bate = Math.abs(r.valor - doc.valorTotal) < 0.005 && (!doc.vencimento || r.vencimento === doc.vencimento);
        add('linha-valor', bate, bate ? 'Valor e vencimento conferem com a linha digitável' : 'Valor ou vencimento diferente do que está na linha digitável');
      }
    } else if (doc._linhaParcial) {
      const bate = V.conferirValorVencimentoComDv(doc._linhaParcial, doc.valorTotal, doc.vencimento);
      add('linha-valor', bate, bate ? 'Valor e vencimento conferem com o dígito do código de barras' : 'Não consegui confirmar valor e vencimento pelo código de barras: revise');
    }
    if (doc.chaveAcesso) {
      const r = V.analisarChaveAcesso(doc.chaveAcesso);
      add('chave', r.valida, r.valida ? `Chave de acesso válida (${r.modelo}, ${r.uf})` : 'Chave de acesso inválida: ' + r.motivo);
      if (r.valida && doc.cnpjEmissor) add('chave-cnpj', V.soDigitos(r.cnpjEmitente) === V.soDigitos(doc.cnpjEmissor), V.soDigitos(r.cnpjEmitente) === V.soDigitos(doc.cnpjEmissor) ? 'CNPJ confere com a chave de acesso' : 'CNPJ diferente do que está na chave de acesso');
    }
    if (doc.itens && doc.itens.length && doc.valorTotal != null) {
      const soma = Math.round(doc.itens.reduce((s, i) => s + (Number(i.valorTotal) || 0), 0) * 100) / 100;
      const ok = Math.abs(soma - doc.valorTotal) < 0.01;
      add('soma', ok, ok ? `Soma dos ${doc.itens.length} itens confere com o total` : `Soma dos itens (${soma.toFixed(2).replace('.', ',')}) diferente do total`);
    }
    if (doc.dataEmissao && doc.vencimento) {
      const [d1, d2] = [doc.dataEmissao, doc.vencimento].map((s) => { const m = RE_DATA.exec(s); return m ? Date.UTC(+m[3], +m[2] - 1, +m[1]) : NaN; });
      if (!isNaN(d1) && !isNaN(d2)) add('datas', d2 >= d1, d2 >= d1 ? 'Vencimento depois da emissão' : 'Vencimento antes da emissão');
    }
    return c;
  }

  return { linhasDePdf, linhasDeTesseract, linhasDeTexto, extrair, conferir, paraNumero, titulo };
});
