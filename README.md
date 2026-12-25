# Leitor de notas fiscais e boletos

![Leitor de notas fiscais e boletos: um boleto fotografado e os dados lidos e conferidos ao lado](docs/capa.png)

Foto ou PDF de uma nota fiscal ou boleto vira dados conferidos numa tabela e num painel de gastos.

**Vídeo da demonstração (39 s):** [docs/demo.mp4](docs/demo.mp4)

Pequenas empresas recebem notas e boletos em papel, foto de WhatsApp e PDF. Alguém digita tudo numa planilha, erra valores e perde vencimentos. Este leitor faz a digitação sozinho e confere o que dá para conferir matematicamente, antes de qualquer pessoa olhar.

## O que ele faz

- Lê **NF-e (DANFE), NFC-e (cupom), NFS-e e boleto bancário**, em PDF digital, PDF digitalizado ou foto de celular.
- Extrai tipo, emissor, CNPJ, número, data de emissão, vencimento, valor total, linha digitável, chave de acesso, itens, forma de pagamento e categoria de gasto.
- **Confere sem depender da IA:**
  - dígitos verificadores do CNPJ;
  - linha digitável do boleto (módulo 10 e 11) e, a partir dela, o valor e o vencimento (fator de vencimento já na base nova de 22/02/2025);
  - chave de acesso de 44 dígitos da NF-e/NFC-e, que também confirma CNPJ, número e série;
  - soma dos itens contra o total.
- Corrige dígitos que o OCR leu errado quando a matemática permite (um dígito ilegível na linha digitável, um dígito trocado ou a mais na chave de acesso, conferido contra o CNPJ lido na própria nota).
- Marca para revisão tudo o que não passou numa conferência.
- Telas: envio, revisão campo a campo ao lado da imagem, tabela de lançamentos (filtro, Excel, CSV) e painel de gastos (total, a vencer, por categoria, próximos vencimentos, maiores fornecedores).

## Como funciona

```
arquivo ──► leitura ─────────────► extração por regras ──► IA (opcional) ──► conferências ──► tabela e painel
           PDF: texto do pdf.js     posição das palavras     Claude lê a       CNPJ, linha
           foto: Tesseract.js       embaixo de cada rótulo   imagem e devolve  digitável, chave,
           (correção de sombra)                              JSON              soma dos itens
```

- **Sem servidor e sem custo por uso:** PDF e OCR rodam no navegador. Nenhum arquivo sai do computador de quem usa. As bibliotecas (pdf.js e Tesseract.js) vêm da CDN com versão fixa.
- **IA opcional, em dois modos:**
  - dentro do Claude (página publicada como artifact), a IA usa a conta Claude de quem está vendo;
  - em instalação própria, o `servidor/` chama a API da Anthropic com a sua credencial, que nunca vai para o navegador.
- Onde existe prova matemática (linha digitável, chave de acesso), ela tem a palavra final sobre o que a IA ou o OCR leram.

## Precisão medida (só regras, sem IA)

`npm test` roda a leitura completa (OCR real) e compara campo a campo com o gabarito.

| Conjunto | Documentos | Campos certos |
|---|---|---|
| Exemplos usados para ajustar as regras (`exemplos/`) | 5 (2 PDFs, 2 fotos, 1 digitalizado) | 41 de 41 |
| Documentos novos, não usados no ajuste (`teste/documentos-novos/`) | 5 (4 fotos/digitalizados, 1 PDF) | 38 de 41 (93%) |

Os 3 erros do segundo conjunto são de foto: uma chave de acesso cortada na leitura, uma data de emissão que o OCR não leu e um número de NFS-e. Nos três casos o leitor não inventa: deixa o campo vazio ou marca para revisão. A camada de IA cobre exatamente esse tipo de caso.

Todos os documentos de teste são **fictícios**: empresas com nomes de "Exemplo", CNPJs criados para o projeto, "Banco Exemplo" (código 999) e marca d'água de demonstração. O gerador está em `ferramentas/gerador-exemplos/`.

## A tabela gerada com os 5 exemplos

![Tabela de lançamentos com os cinco documentos de exemplo](docs/tabela.png)

## Rodar

Só a página (OCR e regras):

```bash
npx serve .            # ou qualquer servidor de arquivos estáticos
```

Com IA pela API da Anthropic:

```bash
npm install
ant auth login   # or set ANTHROPIC_API_KEY, ant CLI: https://platform.claude.com/docs/en/cli-sdks-libraries/cli/quickstart
npm start        # http://localhost:8080
```

As instruções completas da IA ficam em `config/instrucoes.js`, fora do repositório; veja `config/instrucoes.exemplo.js`. Sem esse arquivo, o leitor usa instruções genéricas.

O modelo padrão é `claude-opus-5-6` (exige retenção de dados de 30 dias; em contas com retenção zero use `LEITOR_MODELO=claude-opus-5-5`). O pedido usa saída estruturada em JSON e reserva automática de modelo caso um recuse.

Testes:

```bash
npm install
npm test
```

## Estrutura

```
index.html, css/app.css     interface
js/validadores.js           CNPJ, boleto, chave de acesso (sem dependências)
js/extrator.js              extração por regras a partir do texto posicionado
js/imagem.js                correção de sombra e contraste antes do OCR
js/ia.js                    pedido à IA, esquema JSON e combinação com as regras
config/                     instruções da IA (o arquivo real fica fora do repositório)
js/leitura.js               pdf.js e Tesseract.js no navegador
js/app.js                   telas, armazenamento local, exportação
servidor/servidor.mjs       servidor opcional com a API da Anthropic
docs/                       capa, vídeo e imagem da tabela
teste/                      avaliação de precisão e teste do servidor
exemplos/                   documentos fictícios e gabarito
```

## Limites desta versão

- A conferência é matemática; não consulta SEFAZ, prefeitura nem banco.
- Boletos de arrecadação (contas de consumo com código começando em 8) ainda não são decodificados pela linha digitável.
- Os dados ficam no navegador (localStorage). Integração com ERP ou sistema contábil é o próximo passo natural.
