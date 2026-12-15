<div align="center">
  <img src="frontend/public/cinema-party-hero-v2.png" alt="Amigos em uma sessão de cinema do LoveParty" width="100%" />
  <h1>LoveParty</h1>
  <p><strong>Assista junto. Sinta junto.</strong></p>
  <p>Escolham o próximo vídeo, deem play e comentem a mesma cena, mesmo a quilômetros de distância.</p>
  <p><a href="#sessao">Uma sessão em três passos</a> · <a href="#local">Rodar localmente</a> · <a href="#testes">Testes</a> · <a href="https://lucasgdev-1.github.io/PartyLove-Project/">Privacidade</a></p>
</div>

<a id="sessao"></a>
## Uma sessão em três passos

| 01 · Abra a sala | 02 · Chame a turma | 03 · Aperte o play |
| --- | --- | --- |
| Escolha YouTube, Vimeo, um MP4 ou um vídeo do Drive. | Defina a privacidade e compartilhe o convite, o link ou o código. | Conversem pelo chat, reajam à cena e votem no próximo vídeo. |

**Chegou no meio do filme?** A sala mantém o estado da reprodução. Ao entrar ou reconectar, o player usa a posição e a pausa da sessão para retomar junto com o grupo.

### LoveParty Connect · Em testes

A extensão em desenvolvimento aproxima o LoveParty dos players de streaming. A proposta é vincular o vídeo que você já abriu, acompanhar a sessão e conversar sem trocar de aba. Cada pessoa precisa de acesso próprio ao conteúdo. A extensão ainda não está disponível na loja do Edge.

> A versão de desenvolvimento do Connect está em validação separada. O guia abaixo descreve os recursos presentes na `main`.

<details>
<summary><strong>Explorar recursos da sala, da fila e do perfil</strong></summary>

### Recursos do produto

- **Salas e convites:** crie uma sala pública, privada ou somente para amigos; compartilhe código/link ou convide um amigo diretamente. A API e o WebSocket verificam as permissões de entrada.
- **Reprodução sincronizada:** controles compartilhados de play, pausa e posição para YouTube e MP4, com recuperação de estado ao reconectar ou atualizar a página.
- **YouTube dentro do app:** pesquise vídeos na criação da sala ou no painel da fila e adicione-os sem sair do LoveParty. A reprodução continua no player incorporado do YouTube.
- **Vimeo:** use vídeos públicos ou não listados que permitam incorporação, com player e validação de URL próprios.
- **Google Drive (opcional):** OAuth e seletor oficial, com importação em worker persistente para armazenamento temporário. No desenvolvimento local, os arquivos ficam em disco compartilhado pela API e pelo worker, sem exigir bucket pago.
- **Fila colaborativa:** adicione vídeos compatíveis à sessão, inclusive seleção múltipla do Google Drive com consentimento para cópia temporária; vote no próximo, controle a ordem e use avanço automático opcional.
- **Chat ao vivo:** histórico da sala, indicador de digitação, menções a participantes e seletor de emojis.
- **Reações no vídeo:** reações animadas compartilhadas, com opção individual para ocultá-las.
- **Amigos e presença:** envie e aceite solicitações, remova ou bloqueie pessoas, veja presença online e gerencie convites de sala recebidos.
- **Anfitrião e moderação:** gerenciamento de participantes, privacidade da sala, denúncias de sala/participante e revisão dos relatos pelo anfitrião.
- **Conta e perfil:** cadastro, login, recuperação de senha, edição de nome/e-mail/senha e foto de perfil.
- **Descoberta e histórico:** filtros por provedor e atividade no lobby, além de salas visitadas recentemente no perfil.
- **Interface responsiva:** conteúdo adaptado a larguras estreitas, intermediárias e ultrawide, com nomes e títulos completos fora da composição Full HD existente.

> A integração com Google Drive depende de credenciais e de um worker configurados. A incorporação do Vimeo depende das permissões do próprio vídeo. Veja limites e próximas etapas no [plano de evolução](PLANO_EVOLUCAO.md).

</details>

## Tecnologias

| Camada | Tecnologias |
|:---|:---|
| Interface | React 18, TypeScript, Vite, Tailwind CSS e Lucide |
| API e tempo real | Python, FastAPI e WebSockets |
| Persistência | SQLAlchemy, PostgreSQL e SQLite para desenvolvimento |
| Vídeo | Players incorporados do YouTube e Vimeo, MP4 por URL direta e importação temporária opcional do Google Drive |

<a id="local"></a>
## Rodar localmente

### 1. API e banco de dados

Com Docker Desktop instalado e aberto:

```powershell
cd backend
docker compose up --build
```

A API ficará em `http://localhost:8000` e a documentação em `http://localhost:8000/docs`.

### 2. Interface

Em outro terminal:

```powershell
cd frontend
npm ci
npm run dev
```

Abra `http://localhost:5173`. Durante o desenvolvimento, o Vite encaminha `/api` e `/ws` para a API local na porta 8000.
Para usar a porta mostrada nos exemplos de Google Drive, inicie com `npm run dev -- --port 3003` e inclua `http://localhost:3003` em `CORS_ORIGINS`.

### Configuração

Para executar a API fora do Docker, instale as dependências de `backend/requirements.txt` e crie `backend/.env` com base em `backend/.env.example`. O exemplo seleciona `MEDIA_STORAGE_DRIVER=local`, que salva temporariamente em `backend/var/media`; esse modo é para desenvolvimento e testes na mesma máquina. Configure uma chave secreta própria e nunca envie `.env` ou credenciais ao GitHub. Os valores do Compose são apenas para desenvolvimento local.

### Habilitar Google Drive (opcional)

O recurso não fica ativo até as credenciais Google serem preenchidas. Para desenvolvimento, crie um projeto no Google Cloud, habilite a Google Drive API e a Google Picker API, configure a tela de consentimento e o cliente OAuth Web, e adicione seu usuário à lista de teste. O uso padrão da Drive API não tem custo adicional, respeitando as cotas. Restrinja a chave do Picker ao domínio do app e a `https://docs.google.com/*`, e use o escopo mínimo `drive.file`. O fluxo usa OAuth de servidor com state e PKCE; tokens de atualização ficam criptografados no banco. O Picker recebe apenas um access token curto em memória.

Preencha no `backend/.env` `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_PICKER_API_KEY` e `GOOGLE_CLOUD_PROJECT_NUMBER`. Para o frontend em `http://localhost:3003`, use `GOOGLE_OAUTH_REDIRECT_URI=http://localhost:8000/api/integrations/google-drive/callback` e inclua a origem em `CORS_ORIGINS`. Gere `OAUTH_TOKEN_ENCRYPTION_KEY` conforme o comando no próprio `.env.example`. O modo `local` dispensa endpoint, token e bucket S3; a pasta `backend/var/media` é compartilhada entre a API e o worker no Compose e fica ignorada pelo Git. Nunca coloque credenciais no frontend, no Git ou em URLs públicas. Para uma hospedagem com API e worker separados, será necessário trocar para um armazenamento compartilhado S3 compatível privado; verifique custos antes de habilitá-lo.

O anfitrião confirma que pode compartilhar o vídeo. O backend valida tipo, permissão de download e tamanho; uma fila no banco registra a importação, e o worker baixa para arquivo temporário, valida codecs com `ffprobe`, grava no modo configurado e remove cópias vencidas. Com Docker Compose, suba API, banco e worker juntos com `docker compose up --build`. Em Render, o worker deve ser criado como serviço separado com as mesmas variáveis e banco da API; armazenamento local não serve entre serviços separados. Sem credenciais Google ou `ffprobe`, a importação informa o problema e não simula reprodução.

Referências oficiais: [Google Picker para Web](https://developers.google.com/workspace/drive/picker/guides/web-picker), [modelo de OAuth para apps web](https://developers.google.com/identity/oauth2/web/guides/use-code-model), [download de arquivos do Drive](https://developers.google.com/workspace/drive/api/guides/manage-downloads), [limites da API Drive](https://developers.google.com/workspace/drive/api/guides/limits) e [upload de objetos R2](https://developers.cloudflare.com/r2/objects/upload-objects/).

## Testes

```powershell
cd frontend
npm test
npm run build
```

Os testes do backend ficam em `backend/tests`. Com os serviços do Compose iniciados, execute:

```powershell
cd backend
docker compose exec backend python -m unittest discover -s tests
```

## Documentação

- [Política de privacidade do LoveParty e Connect](https://lucasgdev-1.github.io/PartyLove-Project/) · [Fonte da página](docs/index.html)

- [Plano de evolução](PLANO_EVOLUCAO.md) — entregas existentes, prioridades e ideias futuras.
- [Histórico de alterações](CHANGELOG.md).
- [API local](http://localhost:8000/docs) — disponível depois de iniciar o backend.

<div align="center">
  <sub>LoveParty · JogaeStudio</sub>
</div>
