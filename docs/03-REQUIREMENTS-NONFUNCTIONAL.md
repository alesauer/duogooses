# Requisitos não funcionais

## Usabilidade e responsividade
- RNF-001: abordagem mobile-first, começando por viewport de smartphone.
- RNF-002: layouts adaptáveis para tablet e desktop.
- RNF-003: interações essenciais não dependem de hover.
- RNF-004: alvos de toque confortáveis e navegação consistente.
- RNF-005: preservar estado de atividade em interrupções previsíveis.

## Acessibilidade
- RNF-010: buscar conformidade WCAG 2.2 AA.
- RNF-011: navegação por teclado e foco visível.
- RNF-012: contraste suficiente e não depender apenas de cor.
- RNF-013: rótulos acessíveis e semântica correta.
- RNF-014: respeitar preferência por redução de movimento.
- RNF-015: mídia relevante com alternativa textual/legenda.

## Desempenho
- RNF-020: metas de Core Web Vitals definidas e medidas em dispositivos reais.
- RNF-021: code splitting por rota/funcionalidade.
- RNF-022: paginação e limites em consultas.
- RNF-023: evitar N+1 e consultas sem índice.
- RNF-024: tarefas demoradas fora do request HTTP.
- RNF-025: imagens responsivas e formatos eficientes.

## Segurança
- RNF-030: TLS em produção.
- RNF-031: senhas com algoritmo moderno de hash (Argon2id recomendado).
- RNF-032: access token curto e refresh token rotativo/revogável.
- RNF-033: autorização no servidor e princípio do menor privilégio.
- RNF-034: rate limit em autenticação e endpoints sensíveis.
- RNF-035: proteção contra CSRF quando autenticação usar cookies.
- RNF-036: segredos fora do Git.
- RNF-037: auditoria de operações administrativas e pontuação.

## Confiabilidade e operação
- RNF-040: healthchecks.
- RNF-041: backups testados e procedimento de restauração.
- RNF-042: logs estruturados sem segredos/dados sensíveis desnecessários.
- RNF-043: monitoramento de erros e disponibilidade.
- RNF-044: migrations reproduzíveis e revisadas.
- RNF-045: deploy com rollback documentado.

## PWA/offline
- RNF-050: app shell disponível após primeira visita bem-sucedida.
- RNF-051: cache não deve servir dados privados a usuário errado.
- RNF-052: fila offline com identificadores idempotentes.
- RNF-053: resolver conflito de sincronização sem perder respostas.
- RNF-054: não prometer background sync universal; testar suporte real por navegador/plataforma.

## Privacidade e conformidade
- RNF-060: projetar em conformidade com LGPD.
- RNF-061: minimização de dados.
- RNF-062: política de retenção e exclusão.
- RNF-063: exportação e atendimento aos direitos dos titulares.
- RNF-064: contratos e permissões para conteúdo de terceiros.
- RNF-065: dados de menores exigem avaliação específica antes de suportar esse público.
