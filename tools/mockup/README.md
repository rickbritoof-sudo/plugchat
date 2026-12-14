# generate-mockup

Compõe um mockup em PNG a partir de um JSON: fundo, identidade da marca, frase com tipografia
configurável e figura em camada superior. Sem navegador, sem serviço externo — sharp rasteriza,
AJV valida, e o resultado sai otimizado.

```
tools/mockup/
  generate-mockup.mjs        o script
  schemas/config.json        JSON Schema (draft-07) usado pelo AJV
  schemas/config.example.json exemplo completo, o mesmo do README
  assets/                    logotipo e ilustração de demonstração
  out/                       PNGs gerados (criado na primeira execução)
```

## Requisitos

- Node 18+ (o script usa `structuredClone` e top-level await).
- `sharp` e `ajv` — já estão instalados em `fchat/node_modules`.
- `imagemin` + `imagemin-pngquant` são **opcionais**: se existirem, o script roda um passe extra
  depois do quantizador do sharp. Sem eles, a saída do sharp é a saída final.
- Fontes do sistema. O SVG usa `font-family`, então a fonte precisa estar instalada na máquina;
  `Segoe UI`, `Georgia` e `Arial` existem no Windows 11.

Instalação fora do fchat:

```bash
npm install sharp ajv
# opcional, só para o passe extra de compressão
npm install imagemin imagemin-pngquant
```

## Uso rápido

```bash
# o exemplo completo, 1280x720
node tools/mockup/generate-mockup.mjs --config tools/mockup/schemas/config.example.json

# só valida, não renderiza
node tools/mockup/generate-mockup.mjs --config tools/mockup/schemas/config.example.json --check

# JSON pela stdin + overrides pontuais
cat peca.json | node tools/mockup/generate-mockup.mjs --config - \
  --out out/story.png --set headline.uppercase=true --set headline.size=110

# flags no lugar do JSON (o config ainda define dimensões e paleta)
node tools/mockup/generate-mockup.mjs base.json \
  --headline "Sexta começa com pão quente" --bg "#F2D7B6" --font "Georgia" \
  --logo assets/logo-padaria.svg --figure assets/ilustracao-pao.svg --shadow
```

O resumo em stdout diz onde o arquivo caiu, quantos bytes, quanto tempo e onde cada camada foi
posicionada:

```json
{
  "ok": true,
  "out": "...\\tools\\mockup\\out\\padaria-1280x720.png",
  "width": 1280,
  "height": 720,
  "bytes": 43646,
  "ms": 882,
  "layers": [
    { "name": "logo", "x": 72, "y": 72, "width": 240, "height": 60 },
    { "name": "headline", "x": 72, "y": 197, "width": 710, "height": 203 },
    { "name": "subhead", "x": 72, "y": 426, "width": 710, "height": 97 },
    { "name": "figure", "x": 808, "y": 248, "width": 400, "height": 400 }
  ],
  "warnings": []
}
```

## JSON

O schema está em `schemas/config.json` e é aplicado com `useDefaults`, então todo campo com
`default` pode ser omitido. `additionalProperties: false` em todo objeto: um nome errado falha a
validação em vez de ser ignorado em silêncio.

### Raiz

| Campo | Tipo | Padrão | O que faz |
| --- | --- | --- | --- |
| `width`, `height` | inteiro 64–8192 | — | dimensões do PNG, obrigatórias |
| `palette` | objeto ou array de hex | `ink/surface/accent` | nomes para `@ink`, `@0`, etc. |
| `padding` | inteiro ou `{top,right,bottom,left}` | 64 | margem segura |
| `background` | objeto | sólido branco | `solid`, `gradient` ou `image` |
| `shadow` | objeto | desligado | profundidade padrão das camadas |
| `copy` | objeto | `left`, `middle` | caixa e alinhamento dos textos |
| `headline` | objeto de texto | — | frase principal |
| `subhead` | objeto de texto | — | frase de apoio |
| `logo` | objeto de camada | — | SVG ou PNG transparente |
| `figure` | objeto de camada | — | ilustração, ícone ou recorte |
| `output` | objeto | `out/mockup.png` | caminho e compressão |

### Cores

Aceitam `#rgb`, `#rrggbb`, `#rrggbbaa` ou uma referência à paleta: `@ink`, `@0`, `@marca-clara`.
Se a referência não existir, o script falha com o nome procurado — não cai em preto.

### Texto (`headline`, `subhead`)

| Campo | Padrão | O que faz |
| --- | --- | --- |
| `text` | — | obrigatório |
| `font` | `Segoe UI, Arial, sans-serif` | stack CSS; a fonte precisa existir na máquina |
| `size` | 72 | pixels |
| `weight` | 700 | 100–900 |
| `italic` | `false` | |
| `lineHeight` | 1.1 | múltiplo do tamanho |
| `letterSpacing` | 0 | pixels, pode ser negativo |
| `color` | `#111111` | hex ou `@paleta` |
| `align` | herdado de `copy.anchor` | `left`, `center`, `right` |
| `uppercase` | `false` | transforma antes de medir |
| `maxLines` | 3 | o excesso vira reticências e um aviso |
| `shadow` | herda o global | `false` ou objeto de sombra |

A quebra de linha é medida de verdade: cada linha candidata é rasterizada pelo mesmo motor e
aparada, então o texto nunca passa da caixa por estimativa de largura. Palavra sozinha maior que a
caixa é fatiada por caractere (URL longa não estoura).

### Camada (`logo`, `figure`)

| Campo | Padrão | O que faz |
| --- | --- | --- |
| `src` | — | caminho relativo ao JSON (ou ao cwd), SVG ou PNG |
| `width`, `height` | figura: 30% da largura | um dos dois basta; o outro sai pela proporção |
| `anchor` | logo: `top-left`, figura: `bottom-right` | `top-left`, `center`, `bottom-right`, … |
| `opacity` | 1 | 0–1 |
| `bleed` | `false` | ancora na borda do canvas, ignorando o padding |
| `tint` | — | pinta o asset mantendo o alpha (bom para logo monocromático) |
| `shadow` | herda o global | `false` ou objeto de sombra |
| `layer` | `above` (só figura) | `below` coloca a figura atrás do texto |
| `fit` | `contain` (só figura) | `cover` preenche a caixa e corta o excesso |

`logo.width` é o nome do campo mesmo quando a altura manda: o ajuste é sempre dentro da caixa
`width`×`height` com `fit: contain`, sem distorcer.

### Fundo

| Tipo | Campos |
| --- | --- |
| `solid` | `color` |
| `gradient` | `from`, `to`, `angle` (0–360) |
| `image` | `src`, `fit` (`cover`/`contain`/`fill`), `position`, `blur`, `overlay` |

O gradiente é calculado pixel a pixel com um LSB de dither Bayer — um degradê 8 bits de 1280 px
sem isso vira faixas diagonais visíveis. `angle` segue a convenção CSS: 0° aponta para cima,
90° para a direita, 135° desce na diagonal.

`overlay` aceita alpha (`#2B1B1266`), útil para manter o texto legível sobre foto.

### Sombra

```json
{ "enabled": true, "color": "#2B1B12", "opacity": 0.16, "blur": 22, "offsetX": 0, "offsetY": 16 }
```

A sombra é construída do canal alpha da própria camada, deslocada, borrada e composta embaixo.
Funciona igual para texto, logo e figura, sem depender de filtros SVG.

### Saída

`output.path` é relativo ao diretório de execução. `optimize: true` (padrão) converte para PNG de
8 bits com paleta e dithering total, o mesmo tipo de compressão que o pngquant faz — no exemplo,
**119.497 → 43.646 bytes (-63%)** em 1280×720. `quality` (1–100) e `colours` (2–256) controlam o
quantizador. `--no-optimize` mantém RGBA de 8 bits por canal.

## Exemplo mínimo

```json
{
  "width": 1080,
  "height": 1080,
  "padding": 80,
  "background": { "type": "solid", "color": "#101418" },
  "palette": { "ink": "#F5F1E8", "accent": "#E8A33D" },
  "copy": { "anchor": "center", "vertical": "middle", "width": 780 },
  "headline": {
    "text": "Toda sexta, pão quente",
    "size": 92,
    "weight": 800,
    "color": "@ink",
    "align": "center"
  },
  "subhead": { "text": "Do forno às 6h", "size": 36, "color": "@accent", "align": "center" },
  "output": { "path": "out/quadrado-1080.png" }
}
```

```bash
node tools/mockup/generate-mockup.mjs peca.json
```

O resultado da demonstração está em `tools/mockup/out/quadrado-1080.png` (1080×1080, 8,6 KB).

## Uso programático

O script exporta `gerarMockup` e `validarConfig`; a CLI só roda quando o arquivo é executado
diretamente.

```js
import { gerarMockup, validarConfig } from "./tools/mockup/generate-mockup.mjs"

validarConfig({ width: 1280, height: 720 }) // lança ErroDeConfig se algo estiver errado

const resumo = await gerarMockup(
  {
    width: 1280,
    height: 720,
    background: { type: "solid", color: "#F2D7B6" },
    headline: { text: "Pão quente às 6h", size: 90, color: "#2B1B12" },
    output: { path: "out/programatico.png" },
  },
  { baseDir: process.cwd() },
)
console.log(resumo.bytes)
```

## Como a composição decide o espaço

1. A área segura é `padding` para dentro do canvas.
2. A figura é rasterizada primeiro. Se estiver ancorada à esquerda ou à direita, a coluna dela
   (largura + `copy.gap`) sai da largura disponível do texto.
3. `copy.width: "auto"` usa essa sobra; um número fixa a caixa (limitada à área segura).
4. Os blocos são empilhados com `copy.gap` e ancorados por `copy.vertical`.
5. Se a caixa de texto ficar menor que 120 px, o resumo traz um aviso; se o padding consumir o
   canvas, a validação falha antes de renderizar.

## Limites conhecidos

- 8 bits de paleta no modo otimizado: para ilustração chapada é o caso ideal; para foto com
  gradiente fino, use `--no-optimize` ou `quality: 100`.
- Fontes: não há carregamento de `.ttf` por caminho. O nome precisa resolver no sistema; se a
  fonte não existir, o librsvg cai no padrão dele e a medida acompanha esse fallback (medida e
  desenho usam o mesmo motor, então a linha continua dentro da caixa).
- SVG é rasterizado a 384 dpi e depois reduzido; detalhes de 1 px em um SVG minúsculo podem
  desaparecer.
- O script não baixa imagem de lugar nenhum: `src` é sempre um arquivo local.
- `imagemin` é detectado em tempo de execução. Se estiver instalado mas falhar, o erro é engolido
  e o PNG do sharp é usado.
