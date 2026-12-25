/* Copie este arquivo para config/instrucoes.js e escreva as suas instruções para a IA.
   config/instrucoes.js fica fora do repositório (.gitignore). Sem ele, o leitor usa instruções genéricas. */
(function (root) {
  const texto = `Escreva aqui as instruções de leitura para o seu caso: tipos de documento, regras de cada campo,
como escolher a categoria e o que fazer quando algo estiver ilegível.`;
  if (typeof module === 'object' && module.exports) module.exports = texto; else root.InstrucoesIA = texto;
})(typeof self !== 'undefined' ? self : this);
