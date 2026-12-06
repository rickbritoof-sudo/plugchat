# Contrato do motor de automação

Documento de comportamento, não de implementação. Serve para reconstruir o motor sem copiar o código de origem: descreve o que entra, o que sai e o que nunca pode acontecer.

## 1. Unidades

- **Grafo**: `{ start: string, nodes: Node[] }`. O grafo é imutável durante uma execução.
- **Nó**: um de `send_message`, `check_follow`, `collect`, `condition`, `actions`.
- **Execução (run)**: um contato percorrendo um grafo. Guarda o nó atual, o nó esperado, o status e o contador de voltas.
- **Evento**: comentário, mensagem, toque em botão/resposta rápida, eco. Vem de `webhook_events`.

## 2. Normalização (`cleanGraph`)

Contrato fechado, implementado em `src/server/engine/clean.ts` e testado em `clean.independent.test.ts`.

Entrada: qualquer valor. Saída: `Graph` ou `null`.

Invariantes:

1. `null` quando: não há nós; `start` vazio; algum nó sem id após limpeza; algum nó com tipo desconhecido; mais de 60 nós (corta o excedente, não invalida).
2. Ids: texto até 40, apenas `\w` e `-`. `start` é texto até 60, sem limpeza.
3. Textos: cortados no limite do campo; campos fora do contrato são descartados.
4. `pos`: só existe com `x` e `y` finitos, arredondados.
5. Botões: `postback` (com `next` opcional), `url` (com `url` até 500), `profile`. Sem id, o botão some. Tipo desconhecido vira `postback`.
6. Respostas rápidas: até o limite do canal, sem id somem.
7. `max_loops`: inteiro de 1 a 10; ausente/zero não liga o limite; valor inválido vira 1.
8. `actions`: até 8 itens; tipos conhecidos apenas; `set_field` mantém só caracteres de palavra no nome do campo.
9. `condition`: tipo desconhecido vira `has_field` com `phone`; `origin` mantém só canais conhecidos; `office_hours` aceita dias inteiros de 0 a 6.
10. `collect`: `max_asks` entre 1 e 5, padrão 3; extras até 5, cada um precisa de `field`; consentimento de e-mail só existe com pergunta preenchida, e os botões padrão são "Sim"/"Não".

## 3. Seleção de gatilho (comentário)

Quando chega um comentário:

1. Só contam automações ativas da mesma conta e do mesmo tipo de canal.
2. O comentário precisa casar com o escopo do post (post específico, próximo post, qualquer post).
3. Casar palavra-chave vence casar "qualquer comentário"; entre iguais, a automação mais antiga vence.
4. Palavras de exclusão impedem o disparo mesmo com palavra-chave presente.
5. Comentário do próprio negócio nunca dispara.
6. Um comentário gera no máximo uma automação.

## 4. Janelas

- Resposta privada a comentário: até 7 dias do comentário.
- Conversa contínua: 24 horas desde a última mensagem da pessoa.
- Fora da janela, o motor não envia; registra o motivo e encerra a execução.

## 5. Execução

- Cada evento é marcado como processado **antes** do trabalho; no máximo uma vez.
- Falha transitória (limite de taxa, 5xx da Meta) mantém a execução pendente para nova tentativa, sem repetir mensagem já enviada.
- Falha definitiva encerra a execução como `failed` com o motivo.
- Execução sem interação por tempo demais expira.
- Avanço é otimista: o nó esperado precisa bater com o atual, senão a execução não anda (evita toque duplicado).

## 6. Nós

- `send_message`: envia texto, botões ou respostas rápidas. Se tem botão de postback ou resposta rápida, espera um toque. Pode marcar etapa do funil, limitar voltas (`max_loops`) e passar a conversa para a equipe (`handoff`).
- `check_follow`: consulta se a pessoa segue o negócio; segue para `yes` ou `no`.
- `collect`: pergunta dados, aceita resposta digitada ou resposta rápida, salva no contato e repete para o que faltar até `max_asks`; depois segue para `next`, ou para a equipe se continuar faltando dado obrigatório. Extras opcionais podem ser pulados.
- `condition`: avalia fato do contato (campo, etiqueta, origem, horário) e segue por `yes` ou `no`. Sem IA.
- `actions`: aplica etiquetas, define campo e move a etapa do funil; não envia mensagem e vai direto para `next`.

## 7. Deduplicação

- Um mesmo evento de webhook não pode gerar dois envios.
- Um mesmo toque não pode avançar duas vezes.
- Reenvio de mensagem já enviada é proibido; a chave é a execução + passo.

## 8. Fora do escopo deste contrato

- Textos e prompts da IA (`src/server/ai/*`) têm contrato próprio.
- Regras de publicação, anúncios e CRM não passam pelo motor.
- A interface do editor visual não depende deste contrato além do formato do grafo.

## 9. Progresso da reconstrução

| Peça | Estado |
| --- | --- |
| `cleanGraph` | Reimplementado e testado |
| `graph.ts` (tipos e tradução) | Reimplementado; mesmas exportações e payloads |
| `conditions`, `actions`, `answer`, `lead`, `validate`, `compile` | Reimplementado; testes antigos passando |
| `engine.ts` (laço, gatilhos, janelas, retentativas) | Reimplementado; testes antigos do motor passando |
| `ingest.ts` | Reimplementado; mesmas chaves de deduplicação |
| `engine.test.ts` (teste antigo do motor) | Ainda derivado; a reescrever |
