# Prompt de bootstrap para Codex

Você está trabalhando no projeto de uma plataforma SaaS de aprendizagem gamificada para o ensino superior.

Antes de executar qualquer ação:
1. Leia integralmente `AGENTS.md` e `PROJECT_MEMORY.md`.
2. Leia `docs/00-INDEX.md`.
3. Leia os documentos relacionados à tarefa.
4. Inspecione o repositório e o estado do Git.
5. Identifique decisões confirmadas, propostas e pendentes.

## Objetivo desta primeira execução
Não implemente funcionalidades de negócio ainda. Prepare a fundação documental e técnica do repositório de forma incremental.

## Restrições
- Frontend: React + Vite + TypeScript, mobile-first, PWA.
- Futuro empacotamento nativo: Capacitor para Android/iOS.
- Backend: Python + Flask + JWT.
- Banco: PostgreSQL.
- Containers: Docker Compose.
- Deploy: Dokploy.
- Não usar microsserviços nesta fase.
- Não escolher nome comercial ou disciplina piloto por conta própria.
- Não copiar identidade proprietária do Duolingo.
- Não incluir segredos.

## Entregáveis
1. Validar a estrutura documental.
2. Propor estrutura inicial de monorepo.
3. Propor versões estáveis compatíveis das dependências e registrar ADR.
4. Criar arquivos de configuração mínimos.
5. Criar Docker Compose local com healthchecks e volumes.
6. Criar testes e CI básicos.
7. Documentar comandos de desenvolvimento.
8. Não fazer deploy de produção sem aprovação.

Ao final, informe:
- O que foi criado.
- Decisões que exigem aprovação.
- Comandos executados e resultados.
- Riscos e pendências.
- Próximo passo recomendado.


## Autonomia operacional autorizada
O responsável autorizou o agente a conduzir o desenvolvimento de ponta a ponta, incluindo implementação, testes, revisões, correções, documentação, commits, pushes para GitHub e deploy no Dokploy até colocar o sistema no ar. Não interrompa o fluxo para pedir confirmação de tarefas rotineiras. Siga rigorosamente `docs/21-AUTONOMY-GIT-DELIVERY.md`: cada entrega atômica validada deve ser commitada e enviada ao GitHub. Não invente credenciais, não exponha segredos, não faça ações destrutivas sem salvaguarda e continue tudo que não depender de um bloqueio.


## Regra de produto sobre conteúdo
- Desenvolva uma plataforma genérica, sem escolher ou exigir uma disciplina piloto.
- A instalação deve poder iniciar vazia; disciplinas e conteúdos reais serão cadastrados posteriormente pelo usuário no painel administrativo.
- Priorize um Content Builder completo, visual e utilizável por administradores/professores, sem exigir alterações no código ou acesso direto ao banco.
- Utilize apenas dados demonstrativos para testes e demonstrações, identificados claramente como exemplos.
