# Upload de mídia e agendamento no painel de posts

Planejamento de 7 de dezembro de 2026, baseado na `main` em `1beb25e`, nos dois anexos de conteúdo equivalente e no guia técnico do Agendador Automa. O resultado esperado é que o dono envie um arquivo do celular, revise o rascunho e decida quando cada destino pode publicá-lo.

## Diagnóstico da base

| Pergunta | Resposta verificada |
| --- | --- |
| O painel já cria posts? | Sim. O formulário recebe URLs, tipo, legenda, hashtags e primeiro comentário. A ação verifica a sessão e a conta e usa o mesmo serviço de rascunhos do coordenador. Há prévia, aprovação e criação por destino. Falta selecionar arquivos e completar um rascunho depois do envio. [Tela](../../src/app/%5Blang%5D/%28app%29/posts/page.tsx) · [Ações](../../src/app/%5Blang%5D/%28app%29/posts/actions.ts) |
| Como a mídia é guardada? | `social_posts.media_urls` guarda uma lista de URLs. O código não traz um serviço de armazenamento de arquivos para esse fluxo. A origem `created_by`, a aprovação, o horário marcado e o horário real da publicação já existem. [Schema](../../db/migrations/0028_social_posts.sql) · [Gravação e validação](../../src/server/posts-write.ts) |
| O dono já agenda pela tela? | Sim. Há seletor, filtro de agendados, data, prévia e cancelamento para `approved`. Um item agendado não oferece editar horário nem publicar agora. Agendar novamente pelo serviço dá 409. O botão de publicação dos aprovados chama o publicador diretamente. A lista do painel carrega até 50 itens por data de criação, insuficiente para conferir um lote de 150. [Tela](../../src/app/%5Blang%5D/%28app%29/posts/page.tsx) · [Consulta](../../src/server/social-posts.ts) · [Agendador](../../src/server/posts-schedule.ts) |
| O que a fila garante? | Busca até cinco vencidos por ciclo, verifica interruptores e aprovação e usa o publicador existente. Aceita qualquer instante futuro e hoje espera cinco minutos entre novas tentativas de falha. O limite da Meta e o processamento de vídeo seguem caminhos próprios. O worker pode publicar posts atrasados quando a conta é religada. [Fila](../../src/server/posts-schedule.ts) · [Publicador](../../src/server/posts-publish.ts) |
| O histórico está visível? | Há eventos em `coordinator_audit` e tentativas em `social_post_attempts`. A leitura de `GET /activity` monta eventos de contatos e CRM e dados de comentários. Os eventos de posts precisam entrar nessa consulta com filtro de conta e dono. [Atividade](../../src/server/coordinator-crm.ts) |

## Da escolha do perfil ao calendário

As 18 capturas do SpeedPost mostram o percurso do operador. A referência para a aparência é o [design do Plugchat](../../DESIGN.md), com os componentes, a tipografia, os tokens de cor e os estados acessíveis do próprio painel.

| Momento | Comportamento planejado no Plugchat |
| --- | --- |
| Escolher para quem trabalhar | Partir da conta aberta. No fluxo de lote, identificar o perfil do negócio e oferecer as contas conectadas autorizadas, agrupadas por rede. Se faltar uma conexão, indicar onde conectá-la. |
| Montar o lote | Escolher os destinos e o tipo compatível, arrastar arquivos no computador ou abrir o seletor no celular. Mostrar progresso individual, total de enviados e quais itens exigem correção. O envio gera rascunhos. |
| Distribuir e revisar | Editar a data inicial, os dias ativos e a lista de horários. Ver imediatamente dia e hora atribuídos a cada arquivo. A legenda e o primeiro comentário do lote têm prévia por arquivo, com edição individual. O resumo acompanha a configuração no desktop e fica acessível antes da confirmação no celular. |
| Confirmar o que vai à fila | Mostrar mídias válidas, destinos e total de publicações. No exemplo das capturas, **144 mídias × 2 destinos = 288 publicações**. Contar os pares efetivamente válidos quando houver rejeições. Exigir revisão explícita do conteúdo, dos destinos e dos horários. Se houver aprovação em lote, registrar a aprovação de cada post e invalidar a revisão se a seleção ou o conteúdo mudar. |
| Acompanhar o resultado | Escolher o perfil no calendário e navegar por mês. Mostrar agendados, publicados hoje, erros e total publicado. Cada dia resume horário, destino e estado e permite abrir os demais itens. O detalhe identifica quais destinos do mesmo conteúdo já publicaram. Os totais de publicações contam destinos; a data de “publicados hoje” vem da publicação real em Brasília. |

**Exemplo de revisão.** Com segunda e quarta às 09:00 e 18:00, o dono consegue ver onde caíram os três vídeos antes de aprovar. Ao trocar apenas a legenda do segundo, o horário do terceiro permanece. Ao remover um vídeo, a prévia mostra a nova distribuição antes da confirmação. Depois do agendamento, cada destino aparece no calendário com o seu próprio resultado.

Na revisão, manter visíveis o nome do arquivo, o horário local, o destino e o que ainda impede agendar. Permitir conferir também os itens 41 a 150 por navegação na lista, mantendo só os primeiros 40 na prévia inicial. A referência mostra a opção de salvar horários para reutilizar; ela pode ser acrescentada depois que a distribuição da fase 4 estiver validada. A seleção do perfil usa a organização de contas do Plugchat. O aspecto visual vem dos tokens de [interface do projeto](../../src/app/tokens.css).

## Sequência de entrega

Cada fase deve passar pelos testes e pela revisão funcional antes de iniciar a seguinte. Textos novos entram em português, espanhol e inglês. Registrar em [API_COORDENADOR.md](../../API_COORDENADOR.md) os contratos efetivamente afetados. Commit, push e publicação dependem da autorização do dono.

### 1. Upload único e edição do rascunho

Implementado localmente. Na Vercel, o botão é habilitado pela conexão do Blob privado via OIDC (`BLOB_STORE_ID` e `BLOB_WEBHOOK_PUBLIC_KEY`). A migração [0047](../../db/migrations/0047_post_uploads.sql) vincula cada envio à conta e registra o rascunho criado, para que uma nova tentativa de finalização devolva o mesmo post. O ciclo de manutenção limpa envios abandonados após dois dias. A prévia, a seleção de arquivo inválido e a edição do rascunho foram conferidas no navegador em duas larguras. Antes de habilitar em produção, validar o fluxo com um Vercel Blob privado da instalação e uma conta de teste.

- Adicionar **Enviar conteúdo** ao painel da conta, com seleção no celular, prévia, progresso e causa de falha. Manter a criação por link. Após finalizar um upload válido, criar exatamente um `draft` por meio de `createDraft`. Permitir completar tipo, legenda, hashtags e primeiro comentário enquanto estiver em rascunho. A aprovação incide sobre o conteúdo revisado.
- Infraestrutura: Vercel Blob privado com upload direto do navegador. A sessão autoriza um objeto específico da conta. O servidor confere os metadados antes de gravar a referência privada. A prévia autentica o dono e assina acesso de leitura por cinco minutos. Na execução da publicação, o worker assina uma URL para a Meta com uma hora de validade. A referência guardada no banco continua sem assinatura. [Upload direto](https://vercel.com/docs/vercel-blob/client-upload) · [Links temporários](https://vercel.com/docs/vercel-blob/vercel-signed-urls) · [Requisitos de publicação](https://developers.facebook.com/documentation/instagram-platform/content-publishing)
- Validar formato, tamanho, duração e requisitos por destino antes do envio e conferir o arquivo real na finalização. O guia aceita MP4, MOV e WebM, mas o validador atual do Plugchat só aceita URLs de vídeo MP4/MOV com extensão conhecida. Rejeitar WebM com motivo onde o destino não o aceita. Conversão, se desejada, precisa de escopo próprio. 1080 × 1920 é orientação do guia. Preservar os limites específicos de cada plataforma.
- Tornar a finalização idempotente para que reconexão ou retorno duplicado do armazenamento não criem outro rascunho. Limpar objetos abandonados sem remover mídia ainda usada por outro destino. Registrar o evento de upload com conta, post e ator do painel. O coordenador continua recebendo links pelo contrato existente.
- **Aceite:** arquivo válido enviado do celular gera um único rascunho editável e zero chamadas de publicação. Arquivo inválido mostra o motivo. Conta alheia recebe 404. Retomar após falha da rede mantém o envio já confirmado.

### 2. Completar o agendamento e validar o relógio de produção

Implementado localmente: edição do horário, fila para **Publicar agora**, ordenação e paginação no filtro Agendados, antecedência de um minuto e eventos na atividade. A ação imediata aciona o worker para o post selecionado. A suíte completa passou com 749 testes, e os 21 testes de agendamento passaram após restringir o acionamento imediato ao post selecionado. Tipos, lint e build passaram. O navegador confirmou edição e cancelamento no fuso de Brasília em desktop e celular. O limite de atraso e a cadência real do cron em produção seguem como decisões desta fase.

- Manter o filtro atual e ordenar os agendados por horário, com paginação. Acrescentar **Editar horário** em uma operação atômica, mantendo o agendamento anterior se a nova data for inválida. Acrescentar **Publicar agora** aos agendados. Um clique explícito antecipa a entrada na mesma fila. A tela indica que o post está na fila até receber o resultado da Meta. Preservar o contrato atual de publicação do coordenador.
- Aplicar `America/Sao_Paulo` na entrada sem fuso e na apresentação. Agendamento manual exige ao menos 60 segundos, inclusive no servidor. A ação imediata tem semântica própria. Armazenar instantes absolutos e usar `published_at` para “Publicados hoje”.
- Validar aprovação, permissão, conta e os dois interruptores no pedido e ao assumir o envio. A atualização que assume o post deve conferir **estado e horário ainda elegíveis**. Hoje a seleção de vencidos e a tomada do post são separadas e o publicador também aceita `approved`. Se o dono cancelar ou adiar entre essas etapas, o worker precisa observar o novo estado. Registrar separadamente quem pediu a ação (`panel`) e quem a executou (`scheduler`).
- O repositório declara `0 12 * * *` em UTC e o worker não mantém intervalo no ambiente Vercel. Verificar se produção tem uma chamada externa a `/api/cron`, sua cadência e o uso de `CRON_SECRET`. Sem segredo, a rota limita chamadas a uma por dez minutos. Reutilizar o ciclo existente e medir atraso com o painel fechado. Considerar o custo do ciclo completo, que também roda tarefas de outros módulos. Uma expressão diária sozinha não entrega os horários do guia. [Configuração](../../vercel.json) · [Worker](../../src/server/worker.ts) · [Rota](../../src/app/api/cron/route.ts) · [Cadência por plano Vercel](https://vercel.com/docs/schedules/cron-jobs/usage-and-pricing)
- **Aceite:** testar 59 s, 60 s, virada do dia em Brasília, agendamento sem aprovação (422), cancelamento para `approved` e interruptores desligados (`publishing_disabled` ou `posts_disabled`). Simular dois workers, cancelamento ou edição entre seleção e envio, e clique duplo. Só um envio pode chegar à Meta, no horário autorizado. Confirmar que contas bloqueadas não ocupam todos os cinco lugares e impedem outra conta elegível de publicar.

A documentação do coordenador menciona um cron externo de dez em dez minutos. A configuração implantada precisa ser medida. Se esse for o único acionamento regular, uma tentativa liberada após 60 segundos só será atendida no próximo ciclo e poderá perder a janela. Medir também um horário com mais de cinco destinos vencidos.

### 3. Lote e carrossel

Implementado localmente. A tela aceita até 150 arquivos, mostra 40 por página e envia um arquivo por vez. Um rascunho separado não depende do sucesso dos demais. Um carrossel do Instagram reaproveita os arquivos enviados caso uma mídia seja removida, finaliza todos os itens numa transação e abre a prévia do rascunho na ordem de seleção. O navegador confirmou os limites de seleção e de prévia, as falhas por arquivo e o carrossel misto em desktop e celular, usando armazenamento simulado. Esta fase usa a migração 0047 já existente e os mesmos serviços de rascunho e aprovação.

Validação local da fase 3: TypeScript e build passaram. O lint registrou zero erros e 93 avisos da base. Os 751 testes passaram em 92 arquivos.

- Antes de enviar, escolher **um post por arquivo** ou **agrupar como carrossel**. Aceitar até 150 arquivos, pré-visualizar os primeiros 40 e acompanhar o resultado de todos. Enviar com concorrência limitada no celular. Preservar a ordem de seleção mesmo se os envios terminarem em outra ordem.
- Em posts separados, cada arquivo tem resultado independente. Para carrossel, aplicar a regra presente no Plugchat de 2 a 10 itens no Instagram. Se um item falhar, preservar os envios válidos e permitir corrigir ou remover o item antes de confirmar a composição. Não publicar nem criar silenciosamente um carrossel incompleto.
- **Aceite:** dois arquivos válidos e um inválido geram dois rascunhos e um erro no modo separado. Testar 40/41 e 150/151, carrossel misto e falha intermediária. A soma do relatório corresponde à seleção inteira.

### 4. Distribuição por dias e destinos, com retentativas

- Uma função de distribuição usa amanhã como início padrão, todos os dias habilitados e horários 09:00, 12:00, 15:00, 18:00 e 21:00. Ordena os horários, percorre os dias habilitados e atribui um horário a cada arquivo na ordem original. Todos os destinos escolhidos para aquele arquivo recebem o mesmo instante, cada qual com sua conta e aprovação.
- Reaproveitar o `group_id` por conteúdo e o vínculo já existente entre destinos. A conta aberta é o destino inicial. Um destino adicional exige seleção explícita, vínculo autorizado com o negócio e validações de conta, tipo e interruptores. O modelo atual admite até cinco destinos por grupo. A criação atual percorre os destinos em sequência; uma falha após a primeira gravação exige retomada sem duplicatas ou transação por conteúdo.
- Atualizações normais preservam os valores manuais. Alterar início, dias ou horários, ou remover um arquivo, recalcula a distribuição temporal. Preservar textos individuais. Distinguir legenda vazia de legenda não definida; no primeiro comentário, vazio usa o padrão. Testar também o limite conjunto de legenda e hashtags pelo destino.
- Até três tentativas totais para falhas temporárias, com esperas mínimas de 60 s e 300 s, persistidas entre ciclos. Falha definitiva registra o motivo. Respeitar o tempo informado pela plataforma em limites de uso. Vídeo em processamento retoma o contêiner já criado. Resposta incerta após envio requer reconciliação antes de repetir a publicação. Aplicar a janela autorizada a toda tentativa automática.
- **Aceite:** segunda e quarta, 09:00 e 18:00, três vídeos e dois destinos geram seis registros, nos horários segunda 09:00, segunda 18:00 e quarta 09:00. Simular redistribuição, textos vazios, falha em um destino, reinício entre tentativas e vencimento da janela.

### 5. Calendário e logs

- Calendário mensal por perfil autorizado, com data local e detalhe do dia agrupado por conteúdo e horário. Mostrar estado por texto e cor: publicado em verde, erro em vermelho e demais estados em âmbar. Consultar o intervalo do mês diretamente para incluir registros além dos 50 cartões do painel.
- Permitir excluir um destino e limpar do dia apenas os registros pendentes ou com erro previstos no guia. A operação no banco deve verificar novamente o estado, preservando publicados e em processamento. Logs mostram arquivo, destino, horário previsto e real, erro, tentativas e link público quando disponível.
- **Tentar de novo** limpa o erro e reinicia o contador, mantendo o histórico e o horário original. Se a janela já venceu, pedir novo horário ou uma decisão explícita de publicar agora. **Aceite:** virada de mês em Brasília, limpeza concorrente com o worker, isolamento entre contas e histórico após repetição.

## Banco e compatibilidade

1. **Origem e mídia.** Reutilizar `created_by='panel'`, `media_urls`, `scheduled_at`, `attempts` e `published_at`. Nenhuma nova coluna é necessária apenas para a origem. Para idempotência do upload, prever um identificador único e durável de finalização vinculado ao dono e à conta, se o armazenamento não fornecer uma garantia equivalente.
2. **Grupos e lotes.** [A migração 0039](../../db/migrations/0039_social_post_groups.sql) já agrupa destinos do mesmo conteúdo. Se for necessário reabrir um lote ou reconstruir sua distribuição, acrescentar identificador de lote e ordem do item em migração aditiva. Posts anteriores continuam operando com campos opcionais.
3. **Fila.** Manter separados o horário original e a próxima tentativa elegível. Um campo opcional como `next_attempt_at` permite medir esperas sem mover o post no calendário. A política de janela precisa prever os agendamentos antigos e a compatibilidade com o coordenador.
4. **API e testes.** Reaproveitar os serviços da sessão do painel, sem expor chaves do coordenador ao navegador. Cobrir `403 read_only_key`, `503 coordinator_not_configured`, o contrato por URL e a leitura de eventos por conta. Validar migrações em PGlite e Postgres. Por fase, executar tipos, lint, build, suíte completa e o cenário funcional da fase.

## Decisões para a implementação

- **Tolerância de atraso.** O dono escolheu permitir publicação após religar o interruptor apenas dentro de uma tolerância. O limite em minutos precisa ser explícito. Enquanto desligado, o registro continua agendado. Proposta após expirar: mantê-lo visível para reagendamento e excluí-lo da seleção automática. A regra de janela controla o início do envio ao provedor; o instante em que a Meta torna o post público pode depender do processamento externo.
- **Armazenamento.** A indicação de Vercel Blob é uma proposta. A análise do repositório não confirma um armazenamento já provisionado na instalação.
- **Documentação consultada.** O arquivo externo `PROMPT_PAINEL_POSTS.md` não foi localizado nos caminhos pesquisados. As conclusões sobre a interface e a API vêm do checkout e foram cruzadas com o guia original encontrado em Downloads.

## Validação local da base

Checkout de `main` inicialmente limpo em `1beb25e`. Dependências instaladas a partir do repositório. A análise e o planejamento acrescentam apenas este documento.

| Verificação | Resultado local |
| --- | --- |
| TypeScript | Passou após `next typegen`. No checkout recém-aberto, antes da geração dos tipos do Next, faltavam `PageProps` e `LayoutProps`. |
| Lint | Zero erros e 93 avisos, a mesma contagem registrada na auditoria da base. |
| Build | Passou com Node 22.23.2, um worker do Next e `WORKER=off` durante a compilação. A tentativa inicial encontrou bloqueio de rede no download de fontes e a seguinte falhou no subprocesso CSS com Node 24. |
| Vitest | 745 testes passaram em 91 arquivos (15 min 35 s), com Node 22.23.2, heap de 3072 MiB, threads e execução sequencial de arquivos. A primeira execução no Node 24.14.0 foi interrompida por uma falha nativa do V8. |
