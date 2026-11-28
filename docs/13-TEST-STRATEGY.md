# Estratégia de testes

## Objetivo
Garantir correção pedagógica, integridade de pontuação, segurança multi-tenant, confiabilidade offline e experiência responsiva.

## Frontend
- Vitest para funções, hooks e componentes.
- Testing Library para interações acessíveis.
- Playwright para fluxos E2E.
- Testes de viewport mobile, tablet e desktop.
- Testes de PWA, cache, atualização e modo offline.
- Testes com `prefers-reduced-motion`.

## Backend
- Pytest.
- Testes unitários dos serviços de domínio.
- Testes de integração com PostgreSQL real/test container.
- Testes de API e contratos OpenAPI.
- Testes de migrations em banco vazio e banco atualizado.
- Testes de autorização e isolamento de tenant.

## Casos críticos obrigatórios
1. Usuário A não lê/edita dados da organização B.
2. Cliente não consegue conceder XP manipulando payload.
3. Reenvio de uma mesma conclusão não duplica XP.
4. Gabarito não é exposto antes da submissão.
5. Resposta offline repetida é sincronizada uma única vez.
6. Logout não deixa dados privados acessíveis no dispositivo compartilhado.
7. Refresh token revogado não pode ser reutilizado.
8. Conteúdo versionado preserva a referência usada na tentativa.
9. Streak considera timezone configurado.
10. Erro de rede não apaga resposta já registrada localmente.

## Testes de acessibilidade
- Teclado.
- Leitor de tela em fluxos principais.
- Contraste.
- Foco.
- Labels e mensagens de erro.
- Redução de movimento.

## Testes de performance
- Bundle e carregamento inicial.
- Consultas lentas e N+1.
- Carga em submissão de atividade.
- Concorrência em concessão de XP.
- Métricas Core Web Vitals.

## Ambientes
- Local: Docker Compose.
- CI: testes automatizados.
- Staging: deploy equivalente ao Dokploy.
- Produção: smoke tests pós-deploy.

## Evidência
Relatar comandos executados, resultado, testes omitidos e motivo. Nunca alegar teste executado sem evidência.
