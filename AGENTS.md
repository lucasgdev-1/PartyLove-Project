# Instruções do projeto LoveParty

Este arquivo complementa as instruções globais do Codex. Responda em pt-BR e preserve o comportamento existente antes de ampliar qualquer fluxo.

## Mapa do projeto

- `frontend/`: React, TypeScript, Vite e Tailwind. Rotas em `src/App.tsx`; sala em `src/screens/RoomScreen.tsx`; player e fila em `src/components/`.
- `backend/`: FastAPI, SQLAlchemy e WebSocket. REST em `app/api/`, regras de domínio em `app/services/`, sincronização em `app/ws/rooms.py`.
- `backend/app/workers/drive_media_import.py`: importação e limpeza de cópias temporárias do Google Drive. No Compose, API e worker compartilham `backend/var/media`; em serviços separados é necessário armazenamento privado compartilhado.
- `README.md`, `PLANO_EVOLUCAO.md` e `CHANGELOG.md`: uso, escopo atual e histórico. Atualize os três quando uma funcionalidade mudar de estado.

## Contratos que devem ser preservados

- A API e o WebSocket verificam permissões de anfitrião, participante, convidado, amizade, bloqueio e convite. A interface não substitui essa validação.
- A reprodução oficial da sala é a referência para entrada tardia, pausa, busca e reconexão. Mudanças na fila ou em provedores precisam preservar esses fluxos.
- YouTube e Vimeo usam players incorporados; MP4 direto e arquivos autorizados do Drive seguem validações próprias. Não exponha tokens OAuth, IDs de origem do Drive, chaves de mídia ou URLs internas.
- Preserve a composição visual em 1920×1080 com zoom de 100%. Para responsividade, teste também larguras estreitas, intermediárias e ultrawide, alturas baixas e zoom real quando houver navegador disponível. Não trunque nomes e títulos nos cenários adaptados.

## Verificação local

- Frontend: em `frontend/`, execute `npm test` e `npm run build`.
- Backend: em `backend/`, com as dependências de `requirements.txt` instaladas, execute `python -m unittest discover -s tests`. Com o Compose já iniciado, pode usar `docker compose exec backend python -m unittest discover -s tests`.
- Para QA visual, confirme rolagem horizontal, conteúdo completo e interação por teclado nas páginas públicas e, com contas de teste, nas salas e telas autenticadas. Viewport emulado não substitui teste de zoom real.
- Revise o diff e exclua `.env`, credenciais, mídia temporária, logs e artefatos de navegador antes de criar um commit.
