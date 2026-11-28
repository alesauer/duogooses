# Workflow de trabalho com Codex

## Princípio
Codex deve usar documentação versionada como contexto durável. A conversa é transitória; o repositório é a fonte de verdade.

## Início de tarefa
Prompt sugerido:
> Leia AGENTS.md, PROJECT_MEMORY.md, docs/00-INDEX.md e os documentos relevantes. Inspecione o estado real do código e do Git. Resuma o estado atual, dependências, riscos e plano antes de alterar arquivos. Não assuma que documentação equivale a implementação.

## Implementação
- Uma issue/épico por vez.
- Plano curto antes de mudanças maiores.
- Implementar fatias verticais.
- Testar antes de avançar.
- Não alterar escopo silenciosamente.
- Pedir decisão quando encontrar conflito ou pendência material.

## Finalização
Prompt sugerido:
> Execute os testes relevantes e reporte os comandos e resultados reais. Atualize PROJECT_MEMORY.md, SESSION-HANDOFF.md, CHANGELOG.md e ADRs quando aplicável. Liste arquivos alterados, decisões, pendências e próximo passo para outra máquina.

## Revisão
- Verificar diff.
- Verificar migrations.
- Verificar segredos.
- Verificar testes.
- Verificar permissões/tenant.
- Verificar acessibilidade e mobile.
- Verificar documentação.


## Autonomia e publicação
O responsável autorizou execução autônoma até produção. Siga `docs/21-AUTONOMY-GIT-DELIVERY.md`. Não peça confirmação para etapas rotineiras. Cada entrega atômica concluída deve passar pelos testes, revisão, atualização da memória, commit e push. Não faça push de código quebrado ou com segredos. Ações destrutivas, custos externos, falta de credenciais ou mudanças arriscadas em produção são bloqueios específicos; continue as tarefas independentes.
