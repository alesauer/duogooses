# Stack tecnológica

## Diretriz
Preservar a stack escolhida pelo responsável. Fixar versões exatas somente durante a inicialização do repositório, usando versões estáveis compatíveis e registrando a decisão.

## Frontend
| Camada | Tecnologia proposta | Uso |
|---|---|---|
| UI | React + TypeScript | Aplicação |
| Build | Vite | Desenvolvimento/build |
| CSS | Tailwind CSS | Estilização |
| Primitivos | Radix UI + shadcn/ui | Acessibilidade e componentes-base |
| Animação | Motion | Transições e feedback |
| Ícones | Lucide React | Ícones |
| Ilustração animada | Lottie e/ou Rive | Mascote/celebrações |
| Drag/drop | dnd-kit | Associação/ordenação |
| Rotas | React Router | Navegação |
| Server state | TanStack Query | Cache e API |
| Client state | Zustand | Estado local/global limitado |
| Forms | React Hook Form + Zod | Formulários |
| Rich text | TipTap | Editor de conteúdo |
| Charts | Recharts | Indicadores |
| Math | KaTeX | Fórmulas |
| PWA | vite-plugin-pwa + Workbox | Manifest/cache |
| Offline DB | IndexedDB (biblioteca a selecionar) | Conteúdo/respostas offline |
| Nativo futuro | Capacitor | Android/iOS |

## Backend
| Camada | Tecnologia proposta | Uso |
|---|---|---|
| Framework | Flask | API |
| API docs | Flask-Smorest/OpenAPI a validar | Contratos |
| Auth | Flask-JWT-Extended | JWT |
| ORM | SQLAlchemy 2 | Persistência |
| Migrations | Alembic | Evolução do schema |
| Validation | Pydantic e/ou schemas Flask-Smorest | Validação |
| Server | Gunicorn | Produção |
| Jobs | Celery | Tarefas assíncronas |
| Broker/cache | Redis | Filas/cache |
| Tests | Pytest | Testes |

## Dados e infraestrutura
- PostgreSQL como banco principal.
- pgvector somente quando RAG/busca semântica for necessário.
- Docker Compose para ambiente local e implantação.
- Dokploy para deploy e gestão de containers.
- Traefik gerenciado pelo ambiente Dokploy.
- Nginx para servir build estático do frontend.
- Storage S3-compatible para arquivos quando necessário.
- Cloudflare pode atuar em DNS/proteção, conforme ambiente.

## Decisões a evitar
- Não iniciar com microsserviços.
- Não adicionar Kubernetes.
- Não usar Redis como banco de dados principal.
- Não colocar arquivos binários grandes no PostgreSQL.
- Não usar H5P como motor central sem prova de integração/licença/segurança.
- Não confiar no cliente para pontuação ou correção.

## Política de dependências
Antes de adicionar dependência: avaliar manutenção, licença, vulnerabilidades, bundle, compatibilidade mobile/PWA, alternativa nativa e custo operacional.
