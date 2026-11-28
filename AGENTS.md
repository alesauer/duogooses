# Instruções do projeto para Codex

## Missão

Construir uma plataforma SaaS de aprendizagem gamificada para disciplinas de graduação. A experiência deve ser mobile-first, inspirada em padrões de engajamento do Duolingo, mas com identidade visual, mascote, textos e ilustrações originais. Não copiar ativos proprietários do Duolingo.

## Antes de qualquer tarefa

1. Leia `PROJECT_MEMORY.md`.
2. Leia `docs/00-INDEX.md`.
3. Leia o documento funcional/técnico relacionado à tarefa.
4. Verifique o estado real do repositório; não presuma que a documentação já foi implementada.
5. Consulte `docs/15-DECISIONS-ADRS.md` antes de alterar decisões arquiteturais.

## Regras de execução

- Trabalhe em mudanças pequenas, revisáveis e coerentes.
- Não implemente funcionalidades fora do escopo solicitado sem explicar o motivo.
- Não introduza dependências de produção sem justificar necessidade, licença, manutenção e impacto no bundle/containers.
- Não migre para microsserviços sem ADR aprovado.
- Não substitua React/Vite, Flask, PostgreSQL, Docker Compose ou Dokploy sem autorização explícita.
- Não confie no frontend para corrigir respostas, conceder XP, definir domínio ou validar permissões.
- Nunca exponha segredos, tokens, senhas ou dados pessoais em código, logs, exemplos ou documentação.
- Não altere contratos de API ou esquema de dados sem atualizar documentação, migrations e testes.
- Prefira acessibilidade, semântica HTML, navegação por teclado e alvos de toque adequados.
- Interface deve ser mobile-first; desktop é uma adaptação, não o ponto de partida.
- PWA e futura compatibilidade com Capacitor devem ser consideradas nas decisões de frontend.
- Offline deve ser explícito e seguro: o servidor é a autoridade final para correção, XP e domínio.

## Qualidade obrigatória

- Adicione ou atualize testes para cada mudança comportamental.
- Execute os testes relevantes, lint, typecheck e build disponíveis.
- Não afirme que testes passaram se não foram executados.
- Registre limitações, comandos não executados e riscos no resumo final.
- Atualize documentação quando alterar comportamento, arquitetura, comandos ou decisões.
- Nunca marque tarefa como concluída se houver critérios de aceite não verificados.

## Memória e continuidade

Ao final de cada tarefa significativa:
1. Atualize `PROJECT_MEMORY.md` se decisões, estado, riscos ou próximos passos mudaram.
2. Atualize `docs/16-SESSION-HANDOFF.md` com o estado necessário para outra máquina/sessão.
3. Atualize `docs/17-CHANGELOG.md` para mudanças relevantes.
4. Registre decisões arquiteturais em `docs/15-DECISIONS-ADRS.md` ou em ADR individual.

Não registre conjecturas como fatos. Use os rótulos `CONFIRMADO`, `PROPOSTO`, `PENDENTE` e `DEPRECADO`.

## Definition of Done

Uma tarefa só está concluída quando:
- Os critérios de aceite foram atendidos.
- Testes relevantes foram adicionados/atualizados e executados, ou a impossibilidade foi explicada.
- Segurança, acessibilidade e responsividade foram consideradas.
- Documentação e memória foram atualizadas.
- Não há segredos ou arquivos locais indevidos no commit.
- O resumo informa arquivos alterados, testes executados, riscos e próximo passo.


## Autonomia de execução e continuidade

O responsável autorizou o agente a conduzir autonomamente o desenvolvimento de ponta a ponta, incluindo implementação, testes, revisões, correções, documentação, commits, pushes para GitHub e deploy até colocar o sistema em produção.

- Não interrompa o trabalho para pedir confirmação de tarefas rotineiras já previstas no escopo.
- Planeje e execute sequencialmente os requisitos, sem aguardar autorização a cada arquivo, componente, teste ou etapa.
- Ao concluir cada requisito ou entrega atômica, execute verificações, registre a conclusão, faça commit e push para o GitHub, conforme `docs/21-AUTONOMY-GIT-DELIVERY.md`.
- Não faça push de código quebrado, inseguro, com testes críticos falhando ou com segredos.
- Se um requisito depender de outro, conclua a dependência primeiro e registre o estado.
- Continue com tarefas independentes quando houver bloqueio localizado.

### Limites obrigatórios da autonomia

A autorização para executar autonomamente não autoriza:
- inventar ou adivinhar credenciais, tokens, domínios, dados ou configurações;
- expor segredos em commits, logs ou mensagens;
- desabilitar controles de segurança, testes ou validações para acelerar o deploy;
- apagar dados, volumes, bancos, backups ou recursos existentes sem salvaguarda e confirmação explícita;
- assumir custos pagos, contratar serviços ou alterar planos;
- publicar dados pessoais ou conteúdo sem direitos/permissão;
- substituir decisões de produto marcadas como pendentes por suposições irreversíveis.

Para ações destrutivas, perda potencial de dados, custos externos relevantes, mudança de domínio/DNS, alteração de recursos existentes ou conflito de produção, pare somente essa ação, explique o risco e peça a informação/autorização específica necessária. Continue o restante do trabalho que não dependa dela.

### GitHub obrigatório

- GitHub é o repositório remoto oficial quando `origin` estiver configurado e autenticado.
- Após cada requisito/entrega atômica concluída e validada, criar commit claro e fazer push.
- Não agrupar muitos requisitos concluídos em um único commit tardio.
- Nunca incluir `.env`, chaves, tokens, certificados privados, dumps com dados pessoais ou arquivos locais sensíveis.
- Se não houver remote, autenticação ou permissão, continuar localmente, registrar o bloqueio e solicitar apenas o necessário para habilitar o push.
- Verificar `git status`, branch e diff antes de cada commit/push.
- Não sobrescrever histórico remoto compartilhado com force push. Não usar `--force` sem autorização específica.
