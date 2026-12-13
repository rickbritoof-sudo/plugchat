# Plugchat: design system

O painel usa superfícies claras, títulos em azul-marinho e ações em azul intenso. A paisagem com o avião de papel identifica o Plugchat no início, no login e na apresentação do produto. As telas de trabalho reservam o espaço para os dados do usuário.

## Cor (tokens em `src/app/tokens.css`)
| Papel | Valor |
|---|---|
| Fundo da página | `#F5F7FC` |
| Cartão | `#FFFFFF` |
| Fundo de apoio | `#EEF2F8` |
| Borda | `#DFE5EF` |
| Texto | `#121E36` |
| Texto suave | `#55647D` |
| Ação principal | `#234FD5` |
| Links | `#1C49C3` |
| Foco | `#325FEB` |

O gradiente do logo (`#1FC8E8`, `#3D5BF5`, `#D6307A`, `#F58A3C`) vive só no símbolo e em pequenos momentos de marca. Nunca em fundo de tela.

Status em pastel, sempre com texto escuro: Novo `#E6EBFE`/`#1F34B0`, Concluído `#DDF3E8`/`#0F5C38`, Atenção `#FDE6DA`/`#8A3410`, Em revisão `#EBE5FB`/`#4A2C9E`, Aguardando `#FBF0C4`/`#6B5200`, Falhou `#FDE3E3`/`#9B1C1C`.

## Tipografia
- Os títulos usam Plus Jakarta Sans 600 a 800 pela variável `--font-heading`.
- Uma palavra de destaque por título: classe `fc-accent` (Instrument Serif itálico). Só em títulos de página e telas vazias, nunca em rótulos.
- Texto: Inter 400/500/600, 14 px na interface, 16 px em leitura.
- Números e códigos: fonte mono do sistema.

## Forma
Use raios de 8 px nos controles pequenos, 11 px nos botões e campos e 16 px nos cartões. Reserve a forma de pílula para filtros e indicadores curtos.

## Componentes
- O botão principal usa texto branco sobre azul. Permita que os rótulos longos ocupem duas linhas.
- Em Postagens, a visão ativa usa texto azul sobre branco. O seletor de contas mostra a rede junto ao nome.
- Na barra lateral, o item ativo tem fundo azul-claro e texto azul escuro.
- **Quadro (Funil):** coluna com título em pílula colorida e contador, cartão branco que levanta e inclina ao arrastar.
- **Fluxo de automação:** caixas brancas ligadas por linha pontilhada. Gatilho (azul), Condição (amarelo, com saídas Sim e Não) e Ação (verde).
- **Tela vazia:** ilustração em traço (linha preta de 3 px, uma cor de destaque, fundo pastel), uma frase e um botão.

## Movimento e leitura
O avião e o gráfico fazem uma entrada curta e param. Com movimento reduzido, mostre diretamente o estado final. Mantenha o texto da apresentação na região clara da ilustração.

Confira conteúdos longos em português, espanhol e inglês a partir de 320 px. Nas listas, preserve os horários, os contadores e os controles. Quando o nome do perfil for abreviado, disponibilize o nome completo no seletor.
