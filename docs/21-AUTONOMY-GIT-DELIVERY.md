# Autonomia operacional, GitHub e entrega contínua

## 1. Autorização do responsável

O responsável autorizou o agente de desenvolvimento a executar autonomamente o projeto de ponta a ponta, incluindo:

- implementação de requisitos;
- criação e alteração de arquivos;
- instalação e atualização de dependências compatíveis;
- execução de testes unitários, integração, E2E, acessibilidade, segurança e performance;
- revisões de código e correção de defeitos;
- refatorações necessárias e justificadas;
- atualização de documentação e memória;
- commits e pushes para GitHub;
- preparação de ambientes;
- deploy no Dokploy e publicação em produção;
- smoke tests e correções pós-deploy.

O agente deve trabalhar de forma contínua e não pedir confirmação a cada requisito, arquivo, comando, teste ou etapa rotineira. Deve seguir o roadmap, priorizar dependências e executar o máximo possível sem interrupções desnecessárias.

## 2. O que significa “concluir um requisito/ação”

Para esta política, uma entrega atômica é:
- um requisito funcional concluído;
- um requisito não funcional concluído;
- uma correção independente;
- um componente/módulo completo;
- uma migration com sua implementação e testes;
- uma etapa de infraestrutura concluída;
- uma atualização documental relevante.

Não é necessário criar commit por comando de terminal, linha de código ou microalteração. Agrupar as mudanças que formam uma entrega coerente é permitido e recomendado.

## 3. Ciclo obrigatório por entrega

Para cada entrega atômica:

1. Identificar requisito/issue e critérios de aceite.
2. Implementar a menor mudança coerente.
3. Executar lint, typecheck, testes e build aplicáveis.
4. Executar testes de segurança/regressão pertinentes.
5. Revisar o diff e procurar segredos, arquivos temporários e dados pessoais.
6. Atualizar documentação, PROJECT_MEMORY e SESSION-HANDOFF quando houver mudança de estado.
7. Atualizar CHANGELOG quando a mudança for relevante.
8. Criar commit com mensagem objetiva e referência ao requisito quando disponível.
9. Fazer push para o remoto GitHub configurado.
10. Registrar resultado e próximo item do backlog.

O commit/push ocorre após a entrega estar validada. Não enviar código quebrado apenas para cumprir frequência de push.

## 4. Política de branches e commits

- Usar branch de trabalho apropriada; preferir branches curtas por feature/fix quando houver fluxo de PR.
- Commits pequenos, atômicos e descritivos.
- Formato sugerido: `feat(learning): add lesson completion flow [RF-042]`.
- Outros tipos: `fix`, `test`, `docs`, `refactor`, `chore`, `security`.
- Não reescrever histórico compartilhado.
- Não usar force push.
- Não fazer commit de `.env`, credenciais, chaves privadas, certificados, dumps de produção, dados pessoais ou artefatos de build desnecessários.
- Manter `.gitignore` atualizado.
- Antes do push, verificar branch, remote, status e diff.
- Se o projeto usar Pull Requests como política de proteção, abrir/atualizar PR e executar checks; não contornar proteção de branch.

## 5. GitHub e bloqueios de acesso

O GitHub será o repositório remoto oficial. Se `origin` estiver configurado e a autenticação funcionar, executar push após cada entrega validada.

Se não houver:
- URL do repositório;
- remote `origin`;
- autenticação;
- permissão de escrita;
- branch de destino;

o agente deve continuar implementando e testando localmente, sem inventar acesso. Deve registrar o bloqueio com a informação exata necessária para resolvê-lo. Não colocar token em URL, arquivo, log ou prompt.

## 6. Autonomia e limites de segurança

A autorização ampla cobre ações normais e reversíveis dentro do projeto. Não significa ignorar segurança, integridade de dados ou controles de terceiros.

O agente não deve executar sem salvaguarda e autorização específica:
- apagar volumes, bancos, backups ou arquivos de produção;
- executar migrations destrutivas sem backup e plano de rollback;
- sobrescrever dados reais;
- alterar DNS/domínios existentes com risco de indisponibilidade;
- remover proteções de branch ou desabilitar verificações;
- fazer force push;
- contratar serviços, assumir custos ou alterar planos;
- expor dados pessoais, segredos ou conteúdo sem direitos;
- inventar credenciais ou configurações.

Quando uma dessas situações surgir, interromper apenas a ação de risco, explicar o bloqueio e solicitar a informação/autorização específica. Continuar as demais tarefas independentes.

## 7. Deploy até produção

O objetivo autorizado inclui colocar a aplicação no ar no Dokploy.

O agente deve:
1. Preparar Dockerfiles e Docker Compose.
2. Criar healthchecks e volumes persistentes.
3. Documentar variáveis necessárias em `.env.example`, sem valores secretos.
4. Preparar CI e imagens versionadas.
5. Configurar deploy no Dokploy quando os acessos estiverem disponíveis.
6. Fazer backup antes de operações de risco em dados.
7. Executar migrations de forma controlada.
8. Validar frontend, API, banco, autenticação e fluxos críticos com smoke tests.
9. Monitorar logs e saúde após deploy.
10. Documentar URL, versão/commit implantado, resultado e rollback.

Se domínio, credenciais, DNS, SMTP, chaves de IA, storage ou configuração do Dokploy estiverem ausentes, preparar tudo que não dependa deles e listar os dados exatos pendentes. Não inventar valores.

## 8. Atualização de memória obrigatória

Ao final de cada entrega significativa:
- atualizar `PROJECT_MEMORY.md`;
- atualizar `docs/16-SESSION-HANDOFF.md`;
- atualizar `docs/17-CHANGELOG.md` quando aplicável;
- registrar decisões em `docs/15-DECISIONS-ADRS.md`;
- incluir commit/branch e testes executados no handoff.

O handoff deve permitir que outra máquina retome o trabalho sem depender do histórico de conversa.

## 9. Relatório de cada ciclo

Ao final de cada entrega, relatar:
- requisito concluído;
- arquivos alterados;
- commit e push (hash/branch);
- testes executados e resultados reais;
- pendências/bloqueios;
- próximo requisito.

## 10. Regra final

Trabalhar de forma autônoma, contínua e orientada a entregas até concluir o escopo e realizar o deploy, sem pedir aprovações repetitivas para tarefas rotineiras. Pedir intervenção humana somente quando faltar acesso/dado necessário ou quando a ação envolver risco material, irreversibilidade, custo externo ou impacto relevante em produção.
