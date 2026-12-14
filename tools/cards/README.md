# cards — arte animada do catálogo

O catálogo do estúdio usa, em quatro cards, a animação que o site de referência já mostra: o cartaz
desenrola, o banner troca o herói, o e-mail rola e o encarte troca as ofertas. Não existe endpoint
público com esses arquivos — a arte só aparece na tela logada — então o caminho é gravar a tela e
recortar cada card.

O resultado são oito arquivos em `public/estudio/cards/`: um WebP animado e um GIF por card. O app
mostra o WebP dentro de `<picture>` e cai no GIF quando o navegador não lê WebP animado.

## Como foi gravado

A gravação usou o navegador já autenticado (`browse`), não um navegador anônimo: sem sessão a página
aberta é a de marketing e não tem os cards.

1. Abrir `https://social.bestcontent.ai/criar` na aba logada.
2. Fechar o aviso do plano, que fica sobre a grade.
3. Rolar até a grade de formatos e esperar as animações entrarem (`[data-in]` libera os keyframes).
4. Gravar o viewport inteiro por ~13 s a 30 fps — tempo suficiente para dois ciclos de cada card.
5. Salvar em `tools/cards/capture/criar.webm` (ignorado pelo git; só os derivados entram no repo).

O viewport medido foi 1536 × 673,6 CSS px; o arquivo saiu 1524 × 672 (dpr 1,25 no eixo X, arredondado
pelo codificador). O script converte as coordenadas CSS do manifesto para pixels do vídeo sozinho.

## Como os arquivos são gerados

```bash
node tools/cards/build-cards.mjs                    # todos os cards de cards.json
node tools/cards/build-cards.mjs --only encarte     # um card
node tools/cards/build-cards.mjs --manifest outro.json
```

Requisitos: `ffmpeg` no PATH e o `sharp` já instalado no projeto. Nada mais.

`cards.json` é a fonte da verdade:

| campo | significado |
| --- | --- |
| `source` | vídeo de entrada, relativo ao manifesto |
| `viewport` | tamanho CSS da janela durante a gravação |
| `capture` | fps e largura em que os quadros são extraídos |
| `webp` / `gif` | padrões de saída (fps, largura, qualidade ou cores, `hold`) |
| `cards[].crop` | `[x, y, largura, altura]` em CSS, medido com `getBoundingClientRect()` |
| `cards[].start` / `duration` | janela de tempo a manter, em segundos |
| `cards[].boomerang` | repete os quadros de volta para fechar o loop sem salto |
| `cards[].webp` / `cards[].gif` | sobrescrevem os padrões só naquele card |

O script:

1. corta a caixa de cada card (`crop`) já na taxa de captura e reduz para `capture.width`;
2. escreve o WebP animado na taxa e largura de `webp`;
3. reduz o mesmo material para a taxa do GIF, agrupa quadros visualmente iguais (diferença média de
   cinza abaixo de `hold`) e escreve um GIF com duração variável por quadro e paleta própria.

Agrupar os quadros parados é o que mantém o GIF pequeno: o cartaz passa 2 s sem mudar nada depois de
desenrolar, e o encarte repete a mesma oferta por 2,8 s.

## Cards

| id | janela | o que acontece |
| --- | --- | --- |
| `cartaz` | 2,6 s + 3,2 s | o cartaz desenrola de cima para baixo e segura |
| `banner` | 2,6 s + 5,6 s | o herói desliza para a segunda imagem e volta |
| `email` | 0 s + 7 s | a página do e-mail rola devagar |
| `encarte` | 3,3 s + 8,4 s | três ofertas, uma troca a cada 2,8 s |

Medidas da última geração:

| card | WebP | GIF |
| --- | --- | --- |
| cartaz | 7 KB, 17 quadros | 21 KB, 11 quadros |
| banner | 27 KB, 28 quadros | 69 KB, 21 quadros |
| email | 29 KB, 41 quadros | 47 KB, 43 quadros |
| encarte | 96 KB, 33 quadros | 104 KB, 38 quadros |

## Limites

- A fonte não tem mais resolução que a tela: o crop nativo é ~218 px de largura. 300 px no WebP já é
  ampliação; subir mais só engorda o arquivo.
- O GIF não tem canal alfa por quadro a custo baixo. Os cards têm fundo claro, então `dither=none`
  com paleta própria fica melhor que pontilhado.
- O ciclo do e-mail no site é longo (~14 s) e o movimento é sutil; 7 s bastam para mostrar a rolagem.
  Ele não volta ao topo sozinho, então o loop dá um salto — aceitável, porque o salto é de poucos
  pixels na miniatura.
- A gravação é da tela logada. Refazer exige sessão no site; não há caminho anônimo.
