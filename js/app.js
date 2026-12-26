/* Interface do leitor: envio, revisão, lançamentos e painel. Os dados ficam no navegador (localStorage). */
{
  const V = window.Validadores, E = window.Extrator, C = window.Categorias, IA = window.IA, L = window.Leitura;
  const CHAVE = 'leitor-notas:v1';
  const EXEMPLOS = ['01-nfe-papelaria.pdf', '02-nfce-restaurante-foto.jpg', '03-boleto-internet.pdf', '04-boleto-condominio-foto.jpg', '05-nfse-contabilidade-digitalizada.jpg'];
  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const brl = (v) => (v == null || isNaN(v) ? '—' : Number(v).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' }));
  const paraData = (s) => { const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(s || ''); return m ? new Date(+m[3], +m[2] - 1, +m[1]) : null; };
  const hoje = () => { const d = new Date(); d.setHours(0, 0, 0, 0); return d; };
  const MESES = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
  const competencia = (d) => { const x = paraData(d.vencimento) || paraData(d.dataEmissao); return x ? `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}` : 'sem-data'; };
  const nomeMes = (k) => k === 'sem-data' ? 'Sem data' : `${MESES[+k.slice(5) - 1]}/${k.slice(0, 4)}`;

  // ------------------------------------------------------------ estado
  let docs = [];
  let atual = 0;
  try { docs = JSON.parse(localStorage.getItem(CHAVE) || '[]'); } catch (e) { docs = []; }
  const salvar = () => { try { localStorage.setItem(CHAVE, JSON.stringify(docs)); } catch (e) { /* armazenamento cheio ou bloqueado: segue só na memória */ } };
  const precisaRevisar = (d) => d.situacao !== 'confirmado' && ((d.conferencias || []).some((c) => !c.ok) || (d.avisos || []).length > 0 || ['emissor', 'valorTotal', 'dataEmissao'].some((k) => d[k] == null || d[k] === ''));

  // ------------------------------------------------------------ navegação
  const VISTAS = ['enviar', 'revisao', 'lancamentos', 'painel'];
  function mostrar() {
    const v = VISTAS.includes(location.hash.slice(1)) ? location.hash.slice(1) : 'enviar';
    document.querySelectorAll('.vista').forEach((s) => { s.hidden = s.dataset.vista !== v; });
    document.querySelectorAll('.abas a').forEach((a) => { if (a.dataset.aba === v) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current'); });
    if (v === 'revisao') renderRevisao();
    if (v === 'lancamentos') renderLancamentos();
    if (v === 'painel') renderPainel();
  }
  addEventListener('hashchange', mostrar);
  function atualizarContador() {
    const n = docs.filter(precisaRevisar).length, el = $('cont-revisar');
    el.hidden = !n; el.textContent = n;
  }

  // ------------------------------------------------------------ modo de IA
  const modo = $('modo-ia'), modoTxt = $('modo-ia-texto');
  IA.detectar().then((p) => {
    modo.classList.add(p ? 'ia' : 'regras');
    modoTxt.textContent = p === 'claude' ? 'Leitura com IA ligada, pela sua conta Claude.' : p === 'servidor' ? 'Leitura com IA ligada pelo servidor.' : 'Leitura automática no seu navegador: nenhum arquivo sai do seu computador.';
  });

  // ------------------------------------------------------------ envio e leitura
  const fila = $('fila');
  function itemFila(nome) {
    const li = document.createElement('li');
    li.innerHTML = '<span class="nome"></span><span class="etapa">Na fila</span><progress max="1" value="0"></progress>';
    li.querySelector('.nome').textContent = nome;
    fila.prepend(li);
    return {
      etapa: (t, p) => { li.querySelector('.etapa').textContent = t; if (p != null) li.querySelector('progress').value = p; },
      fim: (classe, t) => { li.className = classe; li.querySelector('.etapa').textContent = t; li.querySelector('progress').remove(); }
    };
  }

  async function miniatura(blob) {
    if (!blob) return '';
    const url = URL.createObjectURL(blob);
    try {
      const img = await new Promise((ok, falha) => { const i = new Image(); i.onload = () => ok(i); i.onerror = falha; i.src = url; });
      const s = Math.min(1, 900 / Math.max(img.width, img.height)), c = document.createElement('canvas');
      c.width = Math.round(img.width * s); c.height = Math.round(img.height * s);
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      return c.toDataURL('image/jpeg', 0.72);
    } finally { URL.revokeObjectURL(url); }
  }

  let ocupado = Promise.resolve();
  function processar(arquivos) {
    const lista = [...arquivos];
    const itens = lista.map((a) => itemFila(a.name));
    lista.forEach((arq, i) => {
      ocupado = ocupado.then(() => lerUm(arq, itens[i])).catch(() => {});
    });
    ocupado.then(() => {
      if (docs.length && location.hash !== '#revisao') { atual = docs.findIndex(precisaRevisar); if (atual < 0) atual = docs.length - 1; }
      mostrarProximo();
    });
  }

  function mostrarProximo() {
    if (!docs.length) return;
    const n = docs.filter(precisaRevisar).length, total = docs.length;
    $('proximo-texto').textContent = n
      ? `Pronto: ${total} ${total === 1 ? 'documento lido' : 'documentos lidos'}. ${n === 1 ? '1 pede' : n + ' pedem'} uma olhada antes de confirmar.`
      : `Pronto: ${total} ${total === 1 ? 'documento lido e conferido' : 'documentos lidos e conferidos'}.`;
    const rev = $('proximo-revisar');
    rev.textContent = n ? (n === 1 ? 'Revisar 1 documento' : `Revisar ${n} documentos`) : 'Ver a revisão';
    $('proximo').hidden = false;
  }

  async function lerUm(arq, ui) {
    const t0 = performance.now();
    try {
      const lido = await L.lerArquivo(arq, (t, p) => ui.etapa(t, p));
      ui.etapa('Extraindo os campos', 0.9);
      const regras = E.extrair(lido.linhas);
      let doc = regras;
      if (IA.provedor) {
        ui.etapa('Lendo com IA', 0.95);
        try { doc = await IA.ler(lido.imagens, regras); }
        catch (e) { doc.avisos = [...(doc.avisos || []), e.code === 'not_granted' ? 'A leitura com IA não foi autorizada. Usei OCR e regras.' : 'A leitura com IA falhou desta vez. Usei OCR e regras.']; }
      }
      doc.id = Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
      doc.arquivo = arq.name;
      doc.modoLeitura = lido.modo;
      doc.previa = await miniatura(lido.imagens[0]);
      doc.segundos = Math.round((performance.now() - t0) / 100) / 10;
      doc.situacao = precisaRevisar(doc) ? 'revisar' : 'conferido';
      docs.push(doc); salvar(); atualizarContador();
      ui.fim(doc.situacao === 'revisar' ? 'revisar' : 'feito', `${doc.tipo} · ${brl(doc.valorTotal)} · ${doc.situacao === 'revisar' ? 'revisar' : 'conferido'} em ${doc.segundos.toLocaleString('pt-BR')} s`);
    } catch (e) {
      console.error(e);
      ui.fim('erro', e.message || 'Não consegui ler este arquivo.');
    }
  }

  const soltar = $('soltar');
  $('arquivos').addEventListener('change', (e) => { if (e.target.files.length) processar(e.target.files); e.target.value = ''; });
  ['dragenter', 'dragover'].forEach((t) => soltar.addEventListener(t, (e) => { e.preventDefault(); soltar.classList.add('sobre'); }));
  ['dragleave', 'drop'].forEach((t) => soltar.addEventListener(t, (e) => { e.preventDefault(); soltar.classList.remove('sobre'); }));
  soltar.addEventListener('drop', (e) => { if (e.dataTransfer.files.length) processar(e.dataTransfer.files); });
  $('btn-exemplos').addEventListener('click', async (e) => {
    e.target.disabled = true;
    try {
      const arquivos = await Promise.all(EXEMPLOS.map(async (n) => {
        const r = await fetch('exemplos/' + n);
        if (!r.ok) throw new Error('Exemplo não encontrado: ' + n);
        const b = await r.blob();
        return new File([b], n, { type: n.endsWith('.pdf') ? 'application/pdf' : 'image/jpeg' });
      }));
      processar(arquivos);
    } catch (err) { itemFila('Exemplos').fim('erro', err.message); }
    finally { setTimeout(() => { e.target.disabled = false; }, 1500); }
  });

  // ------------------------------------------------------------ revisão
  const CAMPOS = ['tipo', 'categoria', 'emissor', 'cnpjEmissor', 'numero', 'dataEmissao', 'vencimento', 'valorTotal', 'formaPagamento', 'destinatario', 'linhaDigitavel', 'chaveAcesso'];
  $('f-categoria').innerHTML = C.nomes.map((n) => `<option>${esc(n)}</option>`).join('');

  function renderRevisao() {
    const vazio = !docs.length;
    $('rev-vazio').hidden = !vazio; $('rev-corpo').hidden = vazio;
    $('rev-ant').disabled = $('rev-prox').disabled = docs.length < 2;
    if (vazio) { $('rev-pos').textContent = ''; return; }
    atual = Math.max(0, Math.min(atual, docs.length - 1));
    const d = docs[atual];
    $('rev-titulo').textContent = d.emissor || 'Documento sem emissor';
    $('rev-pos').textContent = `${atual + 1} de ${docs.length}`;
    $('rev-img').src = d.previa || '';
    $('rev-arquivo').textContent = `${d.arquivo} · ${d.modoLeitura || ''}`;
    for (const c of CAMPOS) {
      const el = $('f-' + c);
      el.value = c === 'valorTotal' ? (d.valorTotal == null ? '' : Number(d.valorTotal).toFixed(2).replace('.', ',')) : (d[c] ?? '');
      const conf = d.confianca && d.confianca[c];
      el.classList.toggle('baixa', (conf != null && conf < 0.7 && d[c] != null) || (['emissor', 'valorTotal', 'dataEmissao'].includes(c) && (d[c] == null || d[c] === '')));
    }
    $('rev-selos').innerHTML = (d.conferencias || []).map((c) => `<span class="selo${c.ok ? '' : ' falha'}">${esc(c.texto)}</span>`).join('');
    $('rev-avisos').innerHTML = (d.avisos || []).map((a) => `<li>${esc(a)}</li>`).join('');
    $('rev-itens').innerHTML = d.itens && d.itens.length ? `<h3>Itens (${d.itens.length})</h3><div class="scroll"><table><thead><tr><th>Descrição</th><th>Qtd.</th><th>Unitário</th><th>Total</th></tr></thead><tbody>${d.itens.map((i) => `<tr><td>${esc(i.descricao)}</td><td>${esc(i.quantidade == null ? '' : Number(i.quantidade).toLocaleString('pt-BR'))}</td><td>${esc(brl(i.valorUnitario))}</td><td>${esc(brl(i.valorTotal))}</td></tr>`).join('')}</tbody></table></div>` : '';
    $('rev-origem').textContent = `${d.origem === 'ia' ? 'Lido com IA e conferido' : 'Lido por OCR e regras'} · ${d.situacao === 'confirmado' ? 'confirmado' : d.situacao === 'revisar' ? 'precisa de revisão' : 'conferido automaticamente'}`;
    $('rev-texto').textContent = d.textoLido || '';
  }

  function lerFormulario(d) {
    for (const c of CAMPOS) {
      const v = $('f-' + c).value.trim();
      if (c === 'valorTotal') d.valorTotal = v ? Number(v.replace(/[^\d,.-]/g, '').replace(/\.(?=\d{3}(\D|$))/g, '').replace(',', '.')) : null;
      else d[c] = v || null;
    }
    if (d.cnpjEmissor) d.cnpjEmissor = V.formatarCnpj(d.cnpjEmissor);
    d.conferencias = E.conferir(d);
  }
  $('rev-form').addEventListener('input', () => { const d = docs[atual]; if (!d) return; lerFormulario(d); salvar(); });
  $('rev-form').addEventListener('change', () => { const d = docs[atual]; if (!d) return; $('rev-selos').innerHTML = (d.conferencias || []).map((c) => `<span class="selo${c.ok ? '' : ' falha'}">${esc(c.texto)}</span>`).join(''); });
  $('rev-form').addEventListener('submit', (e) => {
    e.preventDefault();
    const d = docs[atual]; if (!d) return;
    lerFormulario(d); d.situacao = 'confirmado'; d.avisos = []; salvar(); atualizarContador();
    const prox = docs.findIndex(precisaRevisar);
    if (prox >= 0) { atual = prox; renderRevisao(); } else location.hash = '#lancamentos';
  });
  $('rev-ant').addEventListener('click', () => { atual = (atual - 1 + docs.length) % docs.length; renderRevisao(); });
  $('rev-prox').addEventListener('click', () => { atual = (atual + 1) % docs.length; renderRevisao(); });
  $('rev-excluir').addEventListener('click', async () => {
    if (!(await confirmar('Excluir este documento da lista?', 'Excluir'))) return;
    docs.splice(atual, 1); salvar(); atualizarContador(); renderRevisao();
  });
  addEventListener('keydown', (e) => {
    if (location.hash !== '#revisao' || /INPUT|SELECT|TEXTAREA/.test(document.activeElement.tagName) || docs.length < 2) return;
    if (e.key === 'ArrowLeft') $('rev-ant').click();
    if (e.key === 'ArrowRight') $('rev-prox').click();
  });

  // ------------------------------------------------------------ períodos e filtros
  function opcoesPeriodo(sel) {
    const meses = [...new Set(docs.map(competencia))].sort();
    const antes = sel.value;
    sel.innerHTML = '<option value="todos">Todos</option>' + meses.map((m) => `<option value="${esc(m)}">${esc(nomeMes(m))}</option>`).join('');
    sel.value = meses.includes(antes) ? antes : 'todos';
  }
  $('filtro-categoria').innerHTML = '<option value="todas">Todas</option>' + C.nomes.map((n) => `<option>${esc(n)}</option>`).join('');
  const filtrados = (periodo, categoria) => docs.filter((d) => (periodo === 'todos' || competencia(d) === periodo) && (!categoria || categoria === 'todas' || d.categoria === categoria));

  // ------------------------------------------------------------ lançamentos
  function renderLancamentos() {
    opcoesPeriodo($('filtro-periodo'));
    const lista = filtrados($('filtro-periodo').value, $('filtro-categoria').value)
      .map((d) => ({ d, i: docs.indexOf(d) }))
      .sort((a, b) => (paraData(a.d.vencimento) || paraData(a.d.dataEmissao) || 0) - (paraData(b.d.vencimento) || paraData(b.d.dataEmissao) || 0));
    $('lanc-vazio').hidden = docs.length > 0;
    $('lanc-caixa').hidden = $('lanc-acoes').hidden = !docs.length;
    $('lanc-tabela').tBodies[0].innerHTML = lista.map(({ d, i }) => `<tr data-i="${i}">
      <td class="name">${esc(d.emissor || '—')}<span class="sub">${esc(d.cnpjEmissor || '')}</span></td>
      <td>${esc(d.tipo)}${d.numero ? `<span class="sub">nº ${esc(d.numero)}</span>` : ''}</td>
      <td>${esc(d.dataEmissao || '—')}</td><td>${esc(d.vencimento || '—')}</td>
      <td class="num">${esc(brl(d.valorTotal))}</td>
      <td><span class="cat"><i style="background:${C.cor(d.categoria)}"></i>${esc(d.categoria || 'Outros')}</span></td>
      <td>${precisaRevisar(d) ? '<span class="tag rev">Revisar</span>' : d.situacao === 'confirmado' ? '<span class="tag ok">Confirmado</span>' : '<span class="tag ok">Conferido</span>'}</td></tr>`).join('');
    $('lanc-total').textContent = brl(lista.reduce((s, x) => s + (Number(x.d.valorTotal) || 0), 0));
  }
  $('lanc-tabela').tBodies[0].addEventListener('click', (e) => { const tr = e.target.closest('tr'); if (!tr) return; atual = +tr.dataset.i; location.hash = '#revisao'; });
  $('filtro-periodo').addEventListener('change', renderLancamentos);
  $('filtro-categoria').addEventListener('change', renderLancamentos);

  // exportação
  const COLUNAS = [['tipo', 'Tipo'], ['numero', 'Número'], ['emissor', 'Emissor'], ['cnpjEmissor', 'CNPJ do emissor'], ['destinatario', 'Destinatário'], ['dataEmissao', 'Emissão'], ['vencimento', 'Vencimento'], ['valorTotal', 'Valor'], ['categoria', 'Categoria'], ['formaPagamento', 'Pagamento'], ['linhaDigitavel', 'Linha digitável'], ['chaveAcesso', 'Chave de acesso'], ['situacao', 'Situação']];
  const linhasExport = () => filtrados($('filtro-periodo').value, $('filtro-categoria').value);
  const msg = (t) => { $('lanc-msg').textContent = t; setTimeout(() => { if ($('lanc-msg').textContent === t) $('lanc-msg').textContent = ''; }, 5000); };
  async function baixar(nome, blob) {
    try {
      const dl = window.claude && window.claude.use ? await window.claude.use('downloads') : null;
      if (dl) { await dl.save({ filename: nome, data: blob }); msg('Arquivo enviado para download.'); return; }
    } catch (e) { msg('O download foi cancelado.'); return; }
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = nome; document.body.appendChild(a); a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
  }
  $('btn-csv').addEventListener('click', () => {
    const cel = (v) => { const s = typeof v === 'number' ? v.toFixed(2).replace('.', ',') : String(v ?? ''); return /[";\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
    const csv = '\ufeff' + [COLUNAS.map((c) => c[1]).join(';'), ...linhasExport().map((d) => COLUNAS.map(([k]) => cel(d[k])).join(';'))].join('\r\n');
    baixar('lancamentos.csv', new Blob([csv], { type: 'text/csv;charset=utf-8' }));
  });
  $('btn-excel').addEventListener('click', async (e) => {
    e.target.disabled = true;
    try {
      if (!window.XLSX) await new Promise((ok, falha) => { const s = document.createElement('script'); s.src = 'https://cdnjs.cloudflare.com/ajax/libs/xlsx/0.18.5/xlsx.full.min.js'; s.onload = ok; s.onerror = falha; document.head.appendChild(s); });
      const dados = linhasExport().map((d) => Object.fromEntries(COLUNAS.map(([k, n]) => [n, k === 'valorTotal' ? Number(d[k]) || 0 : k === 'dataEmissao' || k === 'vencimento' ? paraData(d[k]) || d[k] || '' : d[k] ?? ''])));
      const ws = window.XLSX.utils.json_to_sheet(dados, { cellDates: true, dateNF: 'dd/mm/yyyy' });
      ws['!cols'] = COLUNAS.map(([k]) => ({ wch: /linha|chave/.test(k) ? 50 : k === 'emissor' || k === 'destinatario' ? 36 : 14 }));
      const wb = window.XLSX.utils.book_new(); window.XLSX.utils.book_append_sheet(wb, ws, 'Lançamentos');
      const buf = window.XLSX.write(wb, { type: 'array', bookType: 'xlsx' });
      await baixar('lancamentos.xlsx', new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
    } catch (err) { msg('Não consegui gerar o Excel. Use o CSV ou copie a tabela.'); }
    finally { e.target.disabled = false; }
  });
  $('btn-copiar').addEventListener('click', async () => {
    const tsv = [COLUNAS.map((c) => c[1]).join('\t'), ...linhasExport().map((d) => COLUNAS.map(([k]) => (typeof d[k] === 'number' ? d[k].toFixed(2).replace('.', ',') : d[k] ?? '')).join('\t'))].join('\n');
    try { await navigator.clipboard.writeText(tsv); msg('Tabela copiada. Cole no Excel ou no Google Planilhas.'); } catch (e) { msg('Não consegui copiar.'); }
  });
  $('btn-limpar').addEventListener('click', async () => {
    if (!(await confirmar('Apagar todos os lançamentos deste navegador?', 'Apagar tudo'))) return;
    docs = []; salvar(); atualizarContador(); renderLancamentos();
  });

  function confirmar(texto, rotulo) {
    const dlg = $('dialogo');
    $('dialogo-texto').textContent = texto; $('dialogo-sim').textContent = rotulo;
    if (typeof dlg.showModal !== 'function') return Promise.resolve(true);
    dlg.showModal();
    return new Promise((ok) => dlg.addEventListener('close', () => ok(dlg.returnValue === 'sim'), { once: true }));
  }

  // ------------------------------------------------------------ painel
  function barras(el, pares, cor) {
    const max = Math.max(...pares.map((p) => p[1]), 1);
    el.innerHTML = pares.map(([nome, v]) => `<div class="barra"><span>${esc(nome)}</span><span class="trilho"><i style="width:${(100 * v / max).toFixed(1)}%;background:${cor ? cor(nome) : 'var(--ink)'}"></i></span><span class="v">${esc(brl(v))}</span></div>`).join('');
  }
  function renderPainel() {
    opcoesPeriodo($('painel-periodo'));
    const periodo = $('painel-periodo').value, lista = filtrados(periodo);
    $('painel-vazio').hidden = docs.length > 0; $('painel-corpo').hidden = !docs.length;
    if (!docs.length) return;
    const total = lista.reduce((s, d) => s + (Number(d.valorTotal) || 0), 0);
    const h = hoje(), em15 = new Date(h.getTime() + 15 * 864e5);
    const aVencer = lista.filter((d) => { const v = paraData(d.vencimento); return v && v >= h && v <= em15 && d.tipo !== 'NFC-e'; });
    const vencidos = lista.filter((d) => { const v = paraData(d.vencimento); return v && v < h; });
    const conferidos = lista.filter((d) => !precisaRevisar(d)).length;
    $('painel-titulo').textContent = periodo === 'todos' ? 'Painel de gastos' : `Gastos de ${nomeMes(periodo)}`;
    $('painel-numeros').innerHTML = [
      ['', brl(total), `total em ${lista.length} documento${lista.length === 1 ? '' : 's'}`],
      ['destaque', brl(aVencer.reduce((s, d) => s + (Number(d.valorTotal) || 0), 0)), `a vencer nos próximos 15 dias (${aVencer.length})`],
      ['', String(vencidos.length), vencidos.length === 1 ? 'conta vencida' : 'contas vencidas'],
      ['', lista.length ? `${Math.round((100 * conferidos) / lista.length)}%` : '—', 'conferidos sem ajuste manual']
    ].map(([cl, n, t]) => `<div class="numero ${cl}"><b>${esc(n)}</b><span>${esc(t)}</span></div>`).join('');
    const porCat = {};
    lista.forEach((d) => { porCat[d.categoria || 'Outros'] = (porCat[d.categoria || 'Outros'] || 0) + (Number(d.valorTotal) || 0); });
    barras($('painel-categorias'), Object.entries(porCat).sort((a, b) => b[1] - a[1]), C.cor);
    const porForn = {};
    lista.forEach((d) => { const n = d.emissor || 'Sem emissor'; porForn[n] = (porForn[n] || 0) + (Number(d.valorTotal) || 0); });
    barras($('painel-fornecedores'), Object.entries(porForn).sort((a, b) => b[1] - a[1]).slice(0, 5));
    const prox = lista.filter((d) => paraData(d.vencimento) && d.tipo !== 'NFC-e').sort((a, b) => paraData(a.vencimento) - paraData(b.vencimento)).slice(0, 6);
    $('painel-venc').innerHTML = prox.length ? prox.map((d) => {
      const v = paraData(d.vencimento), dias = Math.round((v - h) / 864e5);
      const quando = dias < 0 ? `vencida há ${-dias} dia${dias === -1 ? '' : 's'}` : dias === 0 ? 'vence hoje' : `em ${dias} dia${dias === 1 ? '' : 's'}`;
      return `<li class="${dias <= 15 ? 'perto' : ''}"><span class="d">${esc(d.vencimento.slice(0, 5))}</span><span>${esc(d.emissor || '—')}<span class="quando">${esc(quando)} · ${esc(d.tipo)}</span></span><span class="v">${esc(brl(d.valorTotal))}</span></li>`;
    }).join('') : '<li>Nenhum vencimento no período.</li>';
  }
  $('painel-periodo').addEventListener('change', renderPainel);

  // ------------------------------------------------------------ início
  atualizarContador();
  mostrar();
  // aquece o OCR em segundo plano para o primeiro arquivo ler mais rápido
  setTimeout(() => { L.obterOcr().catch(() => {}); }, 1500);
}
