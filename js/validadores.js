/* Validadores de documentos brasileiros: CNPJ, boleto bancário e chave de acesso de NF-e/NFC-e.
   Tudo é cálculo local (dígitos verificadores). Nenhuma consulta externa. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.Validadores = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const soDigitos = (s) => String(s || '').replace(/\D/g, '');

  // ---------- CNPJ ----------
  function cnpjValido(valor) {
    const d = soDigitos(valor);
    if (d.length !== 14 || /^(\d)\1{13}$/.test(d)) return false;
    const calc = (base, pesos) => {
      const r = pesos.reduce((s, p, i) => s + Number(base[i]) * p, 0) % 11;
      return r < 2 ? 0 : 11 - r;
    };
    const d1 = calc(d, [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]);
    const d2 = calc(d, [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]);
    return d1 === Number(d[12]) && d2 === Number(d[13]);
  }
  const formatarCnpj = (v) => {
    const d = soDigitos(v);
    return d.length === 14 ? `${d.slice(0, 2)}.${d.slice(2, 5)}.${d.slice(5, 8)}/${d.slice(8, 12)}-${d.slice(12)}` : v;
  };

  // ---------- Módulos 10 e 11 (FEBRABAN) ----------
  function mod10(num) {
    let soma = 0, peso = 2;
    for (let i = num.length - 1; i >= 0; i--) {
      const p = Number(num[i]) * peso;
      soma += Math.floor(p / 10) + (p % 10);
      peso = peso === 2 ? 1 : 2;
    }
    return (10 - (soma % 10)) % 10;
  }
  function mod11Boleto(num) {
    let soma = 0, peso = 2;
    for (let i = num.length - 1; i >= 0; i--) {
      soma += Number(num[i]) * peso;
      peso = peso === 9 ? 2 : peso + 1;
    }
    const dv = 11 - (soma % 11);
    return dv === 0 || dv === 10 || dv === 11 ? 1 : dv;
  }
  function mod11Chave(num) {
    let soma = 0, peso = 2;
    for (let i = num.length - 1; i >= 0; i--) {
      soma += Number(num[i]) * peso;
      peso = peso === 9 ? 2 : peso + 1;
    }
    const r = soma % 11;
    return r < 2 ? 0 : 11 - r;
  }

  // ---------- Boleto: fator de vencimento ----------
  // Base nova da FEBRABAN: fator 1000 = 22/02/2025 (o ciclo anterior terminou em 9999 = 21/02/2025).
  const BASE_NOVA = Date.UTC(2025, 1, 22);
  const BASE_ANTIGA = Date.UTC(1997, 9, 7);
  const DIA = 86400000;
  function fatorParaData(fator, referencia) {
    const f = Number(fator);
    if (!f) return null; // fator 0000 = sem vencimento
    const ref = referencia ? referencia.getTime() : Date.now();
    const candidatos = [BASE_NOVA + (f - 1000) * DIA, BASE_ANTIGA + f * DIA];
    // escolhe a data mais próxima da data de referência (hoje)
    candidatos.sort((a, b) => Math.abs(a - ref) - Math.abs(b - ref));
    const d = new Date(candidatos[0]);
    return `${String(d.getUTCDate()).padStart(2, '0')}/${String(d.getUTCMonth() + 1).padStart(2, '0')}/${d.getUTCFullYear()}`;
  }
  function dataParaFator(ddmmaaaa) {
    const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(ddmmaaaa || '');
    if (!m) return null;
    const t = Date.UTC(+m[3], +m[2] - 1, +m[1]);
    if (t >= BASE_NOVA) return 1000 + Math.round((t - BASE_NOVA) / DIA);
    return Math.round((t - BASE_ANTIGA) / DIA);
  }

  // ---------- Boleto: linha digitável (47 dígitos) e código de barras (44) ----------
  function linhaParaBarras(linha) {
    const d = soDigitos(linha);
    if (d.length !== 47) return null;
    return d.slice(0, 4) + d[32] + d.slice(33, 47) + d.slice(4, 9) + d.slice(10, 20) + d.slice(21, 31);
  }
  function barrasParaLinha(barras) {
    const b = soDigitos(barras);
    if (b.length !== 44) return null;
    const c1 = b.slice(0, 4) + b.slice(19, 24), c2 = b.slice(24, 34), c3 = b.slice(34, 44);
    const f1 = c1 + mod10(c1), f2 = c2 + mod10(c2), f3 = c3 + mod10(c3);
    return `${f1.slice(0, 5)}.${f1.slice(5)} ${f2.slice(0, 5)}.${f2.slice(5)} ${f3.slice(0, 5)}.${f3.slice(5)} ${b[4]} ${b.slice(5, 19)}`;
  }

  /** Confere uma linha digitável de boleto bancário. Retorna os dados lidos da própria linha. */
  function analisarLinhaDigitavel(linha, referencia) {
    const d = soDigitos(linha);
    const r = { valida: false, campos: [], motivo: '' };
    if (d.length !== 47) { r.motivo = `tem ${d.length} dígitos (deveriam ser 47)`; return r; }
    const campos = [[d.slice(0, 9), d[9]], [d.slice(10, 20), d[20]], [d.slice(21, 31), d[31]]];
    r.campos = campos.map(([num, dv]) => mod10(num) === Number(dv));
    const barras = linhaParaBarras(d);
    const dvGeral = mod11Boleto(barras.slice(0, 4) + barras.slice(5));
    r.dvGeralOk = dvGeral === Number(barras[4]);
    r.valida = r.campos.every(Boolean) && r.dvGeralOk;
    if (!r.valida) r.motivo = 'os dígitos verificadores não conferem';
    r.banco = d.slice(0, 3);
    r.codigoBarras = barras;
    r.linhaFormatada = barrasParaLinha(barras);
    const fator = d.slice(33, 37), valor = Number(d.slice(37, 47)) / 100;
    r.fator = fator;
    r.vencimento = fatorParaData(fator, referencia);
    r.valor = valor;
    return r;
  }

  /** Confere se valor e vencimento lidos no texto batem com o DV geral do boleto
      (útil quando o último bloco da linha digitável foi cortado na foto). */
  function conferirValorVencimentoComDv(linhaParcial, valor, vencimento) {
    const d = soDigitos(linhaParcial);
    if (d.length < 33) return false;
    const fator = dataParaFator(vencimento);
    if (fator == null || valor == null) return false;
    const valorCent = String(Math.round(valor * 100)).padStart(10, '0');
    const barras = d.slice(0, 4) + d[32] + String(fator).padStart(4, '0') + valorCent + d.slice(4, 9) + d.slice(10, 20) + d.slice(21, 31);
    return mod11Boleto(barras.slice(0, 4) + barras.slice(5)) === Number(d[32]);
  }

  // ---------- Chave de acesso NF-e / NFC-e (44 dígitos) ----------
  const UFS = { 11: 'RO', 12: 'AC', 13: 'AM', 14: 'RR', 15: 'PA', 16: 'AP', 17: 'TO', 21: 'MA', 22: 'PI', 23: 'CE', 24: 'RN', 25: 'PB', 26: 'PE', 27: 'AL', 28: 'SE', 29: 'BA', 31: 'MG', 32: 'ES', 33: 'RJ', 35: 'SP', 41: 'PR', 42: 'SC', 43: 'RS', 50: 'MS', 51: 'MT', 52: 'GO', 53: 'DF' };
  function analisarChaveAcesso(chave) {
    const d = soDigitos(chave);
    const r = { valida: false, motivo: '' };
    if (d.length !== 44) { r.motivo = `tem ${d.length} dígitos (deveriam ser 44)`; return r; }
    r.valida = mod11Chave(d.slice(0, 43)) === Number(d[43]);
    if (!r.valida) r.motivo = 'o dígito verificador não confere';
    r.uf = UFS[d.slice(0, 2)] || '?';
    r.anoMes = `${d.slice(4, 6)}/20${d.slice(2, 4)}`;
    r.cnpjEmitente = formatarCnpj(d.slice(6, 20));
    r.modelo = d.slice(20, 22) === '65' ? 'NFC-e' : d.slice(20, 22) === '55' ? 'NF-e' : d.slice(20, 22);
    r.serie = String(Number(d.slice(22, 25)));
    r.numero = String(Number(d.slice(25, 34)));
    r.formatada = d.match(/.{4}/g).join(' ');
    return r;
  }

  return { soDigitos, cnpjValido, formatarCnpj, mod10, mod11Boleto, mod11Chave, fatorParaData, dataParaFator,
    linhaParaBarras, barrasParaLinha, analisarLinhaDigitavel, conferirValorVencimentoComDv, analisarChaveAcesso };
});
