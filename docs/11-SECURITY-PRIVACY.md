# Segurança, privacidade e LGPD

## Autenticação
- Hash de senha Argon2id recomendado.
- Access JWT de curta duração.
- Refresh token rotativo e revogável.
- Avaliar cookie HttpOnly/Secure/SameSite para web.
- Se usar cookie, implementar proteção CSRF.
- Capacitor pode exigir estratégia de armazenamento/troca de token distinta; não assumir que o fluxo web serve sem adaptação.

## Autorização
- RBAC e verificação de tenant no servidor.
- Menor privilégio.
- Testes negativos para acesso cruzado entre organizações.
- Ações administrativas auditadas.

## Dados
- Minimização e finalidade explícita.
- Política de retenção.
- Exportação e exclusão conforme obrigações legais.
- Evitar dados sensíveis em logs.
- Criptografia em trânsito e proteção de backups.
- Controle de acesso a arquivos privados.

## IA
- Não enviar dados pessoais desnecessários.
- Não misturar contexto de diferentes organizações/alunos.
- Definir retenção e fornecedor.
- Limitar conteúdo de entrada e saída.
- Tratar prompt injection em materiais importados como conteúdo não confiável.
- Registrar consumo/custo sem armazenar dados além do necessário.

## PWA/offline
- Cache público e privado separados.
- Limpar dados locais no logout quando apropriado.
- Não cachear respostas de API privadas indiscriminadamente.
- Proteger dados em dispositivos compartilhados.
- Sincronização autenticada e idempotente.

## Operação
- Segredos no gerenciador de variáveis do Dokploy, nunca no Git.
- PostgreSQL e Redis sem exposição pública.
- Atualizar imagens e dependências.
- Backup criptografado e teste de restauração.
- Rate limiting e monitoramento.
- Plano de resposta a incidentes.

## Pendências legais
Revisar política de privacidade, termos, base legal, contratos com instituições, direitos autorais de conteúdo e eventual tratamento de dados de menores com assessoria apropriada.
