# generate-deck

Monta uma apresentação `.pptx` a partir de um JSON: valida o config, esboça os slides, distribui o
conteúdo e escreve o pacote OOXML. Sem PowerPoint, sem LibreOffice, sem template externo — o zip é
escrito com `zlib` e os slides são shapes de texto geradas pelo próprio script.

```
tools/deck/
  generate-deck.mjs          o script
  schemas/config.json        JSON Schema (draft-07) usado pelo AJV
  schemas/config.example.json exemplo completo, o mesmo do README
  out/                       PPTX gerados (criado na primeira execução)
  validate-pptx.py           leitor opcional com python-pptx (prova independente)
```

## Requisitos

- Node 18+.
- `ajv` — já está instalado em `fchat/node_modules`.
- Nenhuma outra dependência: `zlib` e `fs` são do Node.
- `python-pptx` só para rodar `validate-pptx.py` (`pip install python-pptx`); o gerador não usa.

## O contrato: `slideCount`

`slideCount` é o número **exato** de slides do arquivo, não uma sugestão. Default **10**.

| `slideCount` | O que sai |
| --- | --- |
| `1` | só a capa |
| `2` | capa + fecho |
| `3` ou mais | capa + `slideCount - 2` slides de corpo + fecho |

O corpo é montado a partir do `brief`:

- **Brief maior que o corpo** — ideias vizinhas são fundidas; quando a soma passa de
  `content.maxBullets`, os bullets são amostrados de forma uniforme (preserva a primeira linha de
  cada ideia) e o resumo informa quantos foram cortados.
- **Brief menor que o corpo** — um slide com vários bullets é dividido em dois (`Título (2)`,
  `Título (3)`); quando não há mais o que dividir, entra um divisor de seção. O resumo informa.
- **Brief vazio** — o corpo vira divisores de seção. Nunca inventa texto de conteúdo.

Se o esboço não fechar a conta, o script falha em vez de entregar um deck com número diferente do
pedido. É a única coisa da ferramenta que não é negociável.

A validação é a mesma na CLI e na API: inteiro, `>= 1`, `<= 200`. `--slides 2.5`, `--slides 0`,
`--slides abc` e `--slides 201` saem com código 2 e a mensagem do campo, antes de renderizar.

## Uso rápido

```bash
# o exemplo completo: 10 slides
node tools/deck/generate-deck.mjs --config tools/deck/schemas/config.example.json

# só valida e mostra o esboço, sem escrever o arquivo
node tools/deck/generate-deck.mjs --config tools/deck/schemas/config.example.json --check

# o mesmo brief em 7 slides
node tools/deck/generate-deck.mjs --config tools/deck/schemas/config.example.json \
  --slides 7 --out out/padaria-7.pptx

# JSON pela stdin
cat deck.json | node tools/deck/generate-deck.mjs --config - --slides 12

# qualquer campo aninhado
node tools/deck/generate-deck.mjs deck.json --set theme.accent=#2F855A --set content.maxBullets=4
```

O resumo em stdout:

```json
{
  "ok": true,
  "out": "...\\tools\\deck\\out\\padaria-10-slides.pptx",
  "slides": 10,
  "slideCount": 10,
  "bytes": 19011,
  "ms": 34,
  "kinds": ["cover", "content", "...", "closing"],
  "titles": ["Sexta começa com pão quente", "Onde a padaria está hoje", "..."],
  "warnings": []
}
```

## `--check`

Não escreve arquivo: monta o pacote em memória, mede e devolve o plano. É o teste rápido de
`slideCount` — `slides` e `kinds` têm que ter exatamente o tamanho pedido.

```json
{
  "ok": true,
  "valid": true,
  "slideCount": 7,
  "slides": 7,
  "output": "tools/deck/out/padaria-10-slides.pptx",
  "kinds": ["cover", "content", "content", "content", "content", "content", "closing"],
  "titles": ["Sexta começa com pão quente", "Onde a padaria está hoje", "A oferta", "O que medir", "Riscos", "Próximos 30 dias", "Sexta, 6h, forno aceso"],
  "bytes": 14870,
  "warnings": ["3 bullets cortados para caber em 7 slides (teto de 5 por slide)"]
}
```

## JSON

O schema está em `schemas/config.json`, aplicado com `useDefaults`, e `additionalProperties: false`
em todo objeto — nome errado falha a validação em vez de ser ignorado.

### Raiz

| Campo | Tipo | Padrão | O que faz |
| --- | --- | --- | --- |
| `title` | string 1–140 | — | título da capa, obrigatório |
| `subtitle` | string | — | linha de apoio da capa e do fecho |
| `author` | string | — | sobretítulo da capa |
| `closing` | string | `Obrigado` | título do último slide |
| `closingNote` | string | herda `subtitle` | linha de apoio do fecho |
| `date` | string | hoje (ISO) | data mostrada na capa |
| `slideCount` | inteiro 1–200 | `10` | número exato de slides |
| `slideSize` | `"16:9"`, `"4:3"` ou `{width,height}` | `"16:9"` | tamanho em polegadas quando objeto |
| `brief` | string, lista de strings ou de objetos | — | matéria-prima do corpo |
| `content` | objeto | `{maxBullets: 5}` | teto de bullets por slide |
| `theme` | objeto | papel e terracota | cores e fontes |
| `output` | objeto | `out/apresentacao.pptx` | caminho relativo ao cwd |

### `brief`

Três formas, todas válidas no mesmo array:

```json
{
  "brief": [
    "Uma frase vira título: e o resto vira bullet. Outra frase vira outro bullet.",
    { "title": "Ideia com estrutura", "bullets": ["primeiro ponto", "segundo ponto"] },
    { "title": "Ideia com corpo", "body": "Primeira frase. Segunda frase." }
  ]
}
```

- string com `:` até 90 caracteres → o antes é título, o depois é fatiado em frases (bullets).
- string sem `:` → a primeira frase vira título; o resto vira bullets.
- string com parágrafos separados por linha em branco → cada parágrafo é uma ideia.
- objeto → `title` + `bullets`, ou `title` + `body` fatiado em frases.

### `theme`

| Campo | Padrão |
| --- | --- |
| `background` | `#F5F1E8` |
| `ink` | `#1B1B1F` |
| `accent` | `#C05621` |
| `muted` | `#6B6259` |
| `font` | `Segoe UI` |
| `titleFont` | `Segoe UI Semibold` |

Aceita `#rgb`, `#rrggbb` e `#rrggbbaa`; o alfa é descartado no PPTX (o formato não usa alfa em
`srgbClr`). Fonte é **nome instalado**, não caminho de arquivo: quem abrir o PPTX precisa ter a
fonte, senão o PowerPoint substitui.

## Uso programático

O script exporta as peças separadas, então dá para inspecionar cada estágio do pipeline:

```js
import {
  validarConfig, montarEsboco, montarConteudo, renderizar,
  comporApresentacao, gerarApresentacao, validarSlideCount,
} from "./tools/deck/generate-deck.mjs"

validarSlideCount(8)      // 8
validarSlideCount("8")    // 8
validarSlideCount(0)      // lança ErroDeConfig

const config = validarConfig({ title: "Reunião", slideCount: 6, brief: ["Pauta: um. dois."] })
const esboco = montarEsboco(config)          // capa, conteudos[], fecho
const slides = montarConteudo(config, esboco) // lista final, com index/qtd
const pptx = renderizar(slides, config)       // Buffer do .pptx

// pipeline inteiro, em memória
const { buffer, slides: lista } = comporApresentacao({ title: "Reunião", slideCount: 6 })

// pipeline inteiro, gravando
const resumo = await gerarApresentacao({ title: "Reunião", slideCount: 6 })
console.log(resumo.slides, resumo.bytes)
```

`montarEsboco` e `montarConteudo` lançam `ErroDeRender` se o total não fechar; `renderizar` recusa
qualquer lista cujo tamanho difira de `config.slideCount`.

## Estrutura do PPTX

Um slide por `<p:sld>`, sem placeholders vazios, sem notas. Cada slide tem fundo chapado, shapes de
texto e o rodapé `NN / TT`. O pacote tem 31 partes para 10 slides:

```
[Content_Types].xml
_rels/.rels
docProps/core.xml, docProps/app.xml
ppt/presentation.xml, ppt/_rels/presentation.xml.rels
ppt/slideMasters/slideMaster1.xml (+ rels)
ppt/slideLayouts/slideLayout1.xml (+ rels)
ppt/theme/theme1.xml
ppt/slides/slide1..N.xml (+ rels)
```

O texto usa `a:normAutofit`, então o PowerPoint encolhe a fonte quando o bullet é longo em vez de
estourar a caixa. O tamanho de fonte escolhido já parte de 20 pt (17 pt com 5 bullets).

## Prova de que o arquivo abre

`validate-pptx.py` lê com `python-pptx` — implementação independente — e imprime o número de
slides, o tamanho da tela e o primeiro texto de cada slide:

```bash
pip install python-pptx
python tools/deck/validate-pptx.py tools/deck/out/padaria-10-slides.pptx
```

```text
tools/deck/out/padaria-10-slides.pptx: slides=10 13.33x7.50in
  01 Padaria do Bairro | shapes=5
  02 Onde a padaria está hoje | shapes=4
  ...
  10 Sexta, 6h, forno aceso | shapes=4
```

## Números medidos nesta máquina

| Pedido | Arquivo | Bytes | Slides |
| --- | --- | --- | --- |
| `--slides 1` | `padaria-1-slides.pptx` | 6.032 | 1 |
| `--slides 3` | `padaria-3-slides.pptx` | 8.882 | 3 |
| default (10) | `padaria-10-slides.pptx` | 19.012 | 10 |
| `--slides 14` | `padaria-14-slides.pptx` | 24.323 | 14 |

Tempo de 10 slides: **34 ms**. O pacote é descomprimido por `tar -xf` e lido por `python-pptx` sem
aviso; os 10 XMLs de slide fecham com `sldIdLst` de 10 entradas.

## Limites conhecidos

- Sem imagens: o deck é tipográfico. Foto exigiria embutir mídia no pacote e relacionamento por
  slide — outro ticket.
- Sem notas do apresentador, sem animação, sem transição.
- `slideCount` máximo 200: acima disso o zip não usa Zip64 e o custo deixa de fazer sentido para
  uma apresentação.
- Quando o brief é muito maior que o corpo, bullets são **amostrados**, não resumidos — o script
  não chama modelo. Para 3 slides com brief de 8 ideias, 20 bullets ficam de fora; o aviso diz
  quantos.
- Fonte por nome; `titleFont` e `font` precisam existir na máquina de quem abre.
- O `.pptx` gerado não foi aberto no PowerPoint nesta bancada (não há Office instalado): a prova é
  `python-pptx` + validação de todos os XMLs + `tar` lendo o zip.
