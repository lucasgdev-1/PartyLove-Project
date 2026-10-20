# Histórico de alterações

As mudanças relevantes de cada versão são registradas neste arquivo. Versões seguem o padrão SemVer (`MAJOR.MINOR.PATCH`); releases publicadas também recebem uma tag Git no formato `vX.Y.Z`.

## [Unreleased]

### Adicionado

- Salas exclusivas para amigos, solicitações de amizade, remoção, bloqueio, presença online e convites diretos para salas.
- Denúncias de sala e participante, com revisão pelo anfitrião.
- Reprodução de vídeos Vimeo públicos ou não listados que permitam incorporação.
- Busca de vídeos do YouTube diretamente no painel da fila e avanço automático opcional.
- Seleção múltipla de vídeos do Google Drive para a fila, mediante consentimento para cópia temporária.
- Histórico de salas recentes no perfil e filtros de descoberta por tipo de mídia.
- Testes de acesso social, convites, denúncias, presença, limite de login, importação de mídia e provedores.

### Ajustado

- Acesso a salas públicas, privadas e de amigos validado na API e no WebSocket; convites e sessões de convidado ficam vinculados à sala.
- Configuração exige chave de sessão válida e limita tentativas repetidas de login.
- Fluxo do Google Drive aceita armazenamento local compartilhado no desenvolvimento e mantém worker, expiração e limpeza das cópias temporárias.
- Lobby, privacidade, cabeçalho da sala, fila, seletores, rolagem e cartões receberam ajustes visuais e de responsividade.
- Em larguras diferentes de 1920 px, nomes e títulos deixam de ser truncados; a composição Full HD existente foi preservada.
