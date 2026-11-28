# Registro de decisões arquiteturais (ADR)

Use ADR para decisões que alteram estrutura, dependências centrais, segurança, dados, deploy ou contratos.

## ADR-001 — Monólito modular Flask
Status: PROPOSTO
Decisão: iniciar com um backend Flask modular, sem microsserviços.
Motivo: menor custo operacional e velocidade de validação.
Consequência: manter limites de domínio claros e evitar acoplamento.

## ADR-002 — React/Vite como frontend único
Status: CONFIRMADO
Decisão: React + Vite + TypeScript para web/PWA e futura base para Capacitor.
Consequência: componentes responsivos e adaptadores para APIs nativas.

## ADR-003 — PWA no MVP, Capacitor depois
Status: CONFIRMADO
Decisão: entregar PWA no MVP; avaliar empacotamento Capacitor após validação.
Consequência: testar comportamento real em Safari iOS e Chrome Android.

## ADR-004 — PostgreSQL como banco principal
Status: CONFIRMADO
Decisão: PostgreSQL como fonte de verdade.
Consequência: Redis não substitui persistência relacional.

## ADR-005 — XP separado de domínio
Status: CONFIRMADO
Decisão: gamificação e domínio acadêmico são modelos distintos.
Consequência: ledger de XP e registros de mastery separados.

## ADR-006 — Docker Compose e Dokploy
Status: CONFIRMADO
Decisão: containers orquestrados por Docker Compose e deploy via Dokploy.
Consequência: não introduzir Kubernetes sem ADR.

## ADRs pendentes
- Estratégia JWT web vs Capacitor.
- Multi-tenancy: tenant_id por linha, RLS ou combinação.
- Identificadores UUID e convenção de timestamps.
- Offline sync: eventos, conflitos e idempotência.
- Storage de arquivos.
- Provedor de IA.
- Estratégia de e-mail/notificações.
- Tipos de conteúdo e versionamento.
- Política de XP/streak.
- Estratégia de backup/restore.

## Template de novo ADR
### ADR-NNN — Título
- Status: PROPOSTO | APROVADO | REJEITADO | SUPERSEDIDO
- Data:
- Contexto:
- Opções consideradas:
- Decisão:
- Consequências:
- Riscos:
- Referências:
