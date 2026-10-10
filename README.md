# PartyLove

PartyLove é uma aplicação para assistir a vídeos em salas sincronizadas, com chat em tempo real e recursos sociais para anfitriões e convidados.

## Tecnologias

- **Frontend:** React, TypeScript, Vite e Tailwind CSS.
- **Backend:** FastAPI, SQLAlchemy, Alembic e WebSockets.
- **Banco de dados:** PostgreSQL no Docker Compose; SQLite também é suportado pela configuração do backend.

## Executar localmente

### Backend e banco de dados

Com Docker Desktop em execução:

```powershell
cd backend
docker compose up --build
```

A API ficará disponível em `http://localhost:8000`, com a documentação interativa em `http://localhost:8000/docs`.

Para executar o backend fora do Docker, crie um ambiente virtual, instale `backend/requirements.txt` e configure `backend/.env` com base em `backend/.env.example`. Não envie o arquivo `.env` ao GitHub.

### Frontend

Em outro terminal:

```powershell
cd frontend
npm ci
npm run dev
```

Abra `http://localhost:5173`. O Vite encaminha as chamadas `/api` e `/ws` para o backend local na porta 8000.

### Busca de vídeos do YouTube na criação da sala

Em **Criar sala → YouTube**, busque pelo nome do vídeo e selecione um resultado sem sair do LoveParty. O backend usa `yt-dlp` somente para ler resultados de busca públicos, sem baixar o vídeo e sem chave de API. A reprodução continua no player incorporado do YouTube. A opção **Já tenho o link de um vídeo** permanece como alternativa caso a busca esteja temporariamente indisponível.

Após atualizar as dependências, na pasta `backend`, rode `docker compose up -d --build backend` para instalar `yt-dlp` no container.

## Testes e build

```powershell
cd frontend
npm test
npm run build
```

Os testes do backend ficam em `backend/tests`. Com o Docker em execução, rode `docker compose exec backend python -m unittest discover -s tests` a partir da pasta `backend`.

## Recursos

- Salas públicas e privadas com código de convite.
- Reprodução sincronizada de vídeos MP4 e do YouTube.
- Busca e seleção de vídeos do YouTube dentro da criação da sala.
- Presença, chat em tempo real, menções e reações.
- Fila de vídeos com votação para o próximo item.
- Controles de anfitrião, moderação e retomada de sessão.

## Configuração e segurança

Use arquivos `.env` locais para credenciais e segredos. Os arquivos de exemplo contêm valores de desenvolvimento; substitua-os por valores próprios antes de qualquer implantação. Nunca publique tokens, senhas ou chaves reais.
