/* Categorias de gasto e palavras-chave usadas quando a IA não está disponível. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.Categorias = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  const LISTA = [
    { nome: 'Alimentação', cor: '#e07a1f', chaves: ['restaurante', 'lanchonete', 'padaria', 'refeição', 'prato', 'suco', 'café', 'pizza', 'mercado', 'supermercado', 'alimento', 'bebida', 'pudim'] },
    { nome: 'Material de escritório', cor: '#2f6fdf', chaves: ['papelaria', 'papel sulfite', 'toner', 'caneta', 'grampeador', 'pasta suspensa', 'cartucho', 'resma', 'escritório'] },
    { nome: 'Internet e telefonia', cor: '#7b4fd6', chaves: ['telecom', 'internet', 'mega', 'fibra', 'banda larga', 'telefonia', 'celular', 'plano empresarial'] },
    { nome: 'Aluguel e condomínio', cor: '#1f9d77', chaves: ['condomínio', 'condominial', 'aluguel', 'locação', 'imobiliária', 'fundo de reserva'] },
    { nome: 'Energia e água', cor: '#d8a800', chaves: ['energia', 'eletricidade', 'kwh', 'saneamento', 'água e esgoto', 'consumo de água'] },
    { nome: 'Serviços contábeis', cor: '#c2416b', chaves: ['contábil', 'contabilidade', 'honorários contábeis', 'escrituração', 'folha de pagamento', 'simples nacional'] },
    { nome: 'Serviços profissionais', cor: '#8a5a44', chaves: ['consultoria', 'advocacia', 'honorários', 'desenvolvimento', 'manutenção', 'assessoria'] },
    { nome: 'Transporte', cor: '#3c8dbc', chaves: ['combustível', 'gasolina', 'etanol', 'diesel', 'posto', 'estacionamento', 'pedágio', 'transporte', 'frete'] },
    { nome: 'Impostos e taxas', cor: '#6b7280', chaves: ['darf', 'das ', 'iptu', 'ipva', 'taxa municipal', 'guia de recolhimento'] },
    { nome: 'Outros', cor: '#9ca3af', chaves: [] }
  ];
  function sugerir(texto) {
    const t = String(texto || '').toLowerCase();
    let melhor = { nome: 'Outros', pontos: 0 };
    for (const c of LISTA) {
      const pontos = c.chaves.reduce((s, k) => s + (t.split(k).length - 1), 0);
      if (pontos > melhor.pontos) melhor = { nome: c.nome, pontos };
    }
    return { categoria: melhor.nome, confianca: melhor.pontos >= 3 ? 0.85 : melhor.pontos >= 1 ? 0.6 : 0.2 };
  }
  const cor = (nome) => (LISTA.find((c) => c.nome === nome) || LISTA[LISTA.length - 1]).cor;
  return { LISTA, nomes: LISTA.map((c) => c.nome), sugerir, cor };
});
