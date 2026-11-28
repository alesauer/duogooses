# Quality gates e Definition of Done

## Antes de abrir PR/merge
- [ ] Código formatado.
- [ ] Lint sem erros relevantes.
- [ ] Typecheck frontend.
- [ ] Testes unitários.
- [ ] Testes de integração relevantes.
- [ ] Build de produção.
- [ ] Migrações revisadas.
- [ ] Sem segredos ou dados reais.
- [ ] Documentação atualizada.
- [ ] Acessibilidade/responsividade consideradas.
- [ ] Segurança e permissões testadas.

## Backend
Ferramentas a selecionar/configurar: Ruff, Pytest, coverage, type checking (mypy ou pyright, se adotado).
Não impor metas de cobertura arbitrárias sem contexto; exigir cobertura dos fluxos críticos.

## Frontend
Ferramentas a selecionar/configurar: ESLint, Prettier, TypeScript strict, Vitest, Playwright.
Evitar `any` sem justificativa e componentes excessivamente complexos.

## Banco
- Toda mudança de schema por migration.
- Migration testada em banco limpo e banco com dados.
- Índices e constraints avaliados.
- Rollback/estratégia de recuperação documentados quando aplicável.

## Segurança
- Sem segredo no código.
- Sem autorização baseada apenas em UI.
- Sem XP/domínio calculado como autoridade no cliente.
- Sem dados privados em cache público.
- Dependências verificadas.

## Definition of Done
Uma tarefa está pronta quando critérios de aceite passam, testes relevantes executam, documentação/memória atualizam, limitações são relatadas e não há regressões conhecidas não comunicadas.
