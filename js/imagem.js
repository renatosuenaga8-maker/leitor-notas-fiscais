/* Preparação da imagem antes do OCR: tons de cinza e contraste automático.
   Recebe e devolve pixels RGBA (mesmo formato do canvas), por isso roda no navegador e no Node. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.Imagem = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  /** Tamanho alvo: o lado maior fica entre 1800 e 2600 px, onde o OCR acerta mais. */
  function escalaIdeal(w, h) {
    const lado = Math.max(w, h);
    if (lado < 1800) return Math.min(2600 / lado, 3);
    if (lado > 2600) return 2600 / lado;
    return 1;
  }
  /** Corrige sombra e iluminação desigual (foto de celular): divide cada pixel pelo fundo estimado
      com um desfoque grande, depois estica o contraste. */
  function prepararPixels(px, w, h) {
    const n = px.length / 4, cinza = new Float32Array(n);
    for (let i = 0; i < n; i++) cinza[i] = (px[i * 4] * 299 + px[i * 4 + 1] * 587 + px[i * 4 + 2] * 114) / 1000;
    let plano = cinza;
    if (w && h) {
      // imagem integral para média em janela grande (estimativa do fundo do papel)
      const r = Math.max(8, Math.round(Math.max(w, h) / 40)), integ = new Float64Array((w + 1) * (h + 1));
      for (let y = 0; y < h; y++) {
        let linha = 0;
        for (let x = 0; x < w; x++) { linha += cinza[y * w + x]; integ[(y + 1) * (w + 1) + x + 1] = integ[y * (w + 1) + x + 1] + linha; }
      }
      plano = new Float32Array(n);
      for (let y = 0; y < h; y++) {
        const y0 = Math.max(0, y - r), y1 = Math.min(h, y + r + 1);
        for (let x = 0; x < w; x++) {
          const x0 = Math.max(0, x - r), x1 = Math.min(w, x + r + 1);
          const soma = integ[y1 * (w + 1) + x1] - integ[y0 * (w + 1) + x1] - integ[y1 * (w + 1) + x0] + integ[y0 * (w + 1) + x0];
          const media = soma / ((y1 - y0) * (x1 - x0));
          // o fundo é o papel (claro): usa a média um pouco puxada para cima
          plano[y * w + x] = Math.min(255, (cinza[y * w + x] / Math.max(media * 1.08, 1)) * 255);
        }
      }
    }
    const hist = new Uint32Array(256);
    for (let i = 0; i < n; i++) hist[Math.min(255, plano[i] | 0)]++;
    let baixo = 0, alto = 255, acum = 0;
    for (; baixo < 255; baixo++) { acum += hist[baixo]; if (acum > n * 0.01) break; }
    acum = 0;
    for (; alto > 0; alto--) { acum += hist[alto]; if (acum > n * 0.05) break; }
    const faixa = Math.max(alto - baixo, 1);
    for (let i = 0; i < n; i++) {
      const v = ((plano[i] - baixo) * 255) / faixa;
      px[i * 4] = px[i * 4 + 1] = px[i * 4 + 2] = v; px[i * 4 + 3] = 255;
    }
    return px;
  }
  return { escalaIdeal, prepararPixels };
});
