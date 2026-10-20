# Plano de evolução do LoveParty

Este documento registra o escopo atual e as próximas decisões de produto. A preparação para produção fica adiada; as prioridades abaixo tratam da experiência e da confiabilidade do aplicativo em desenvolvimento.

## Escopo implementado

- **Salas e acesso:** salas públicas, privadas e somente para amigos; entrada por código ou convite, convite direto entre amigos e troca de visibilidade pelo anfitrião. A API e o WebSocket verificam identidade, vínculo de amizade e permissões.
- **Vídeo sincronizado:** YouTube, Vimeo incorporável, MP4 por URL direta e mídia autorizada do Google Drive importada temporariamente. O estado de play, pausa e posição é recuperado ao entrar, atualizar ou reconectar.
- **Fila:** busca de vídeos do YouTube na criação e dentro da sala, inclusão de links compatíveis, seleção múltipla do Drive com consentimento, votos, remoção/início pelo anfitrião e avanço automático opcional.
- **Comunidade:** solicitações de amizade, remoção, bloqueio, presença online, convites recebidos e histórico de salas recentes.
- **Moderação:** controles de participantes e chat, denúncia de sala ou participante e revisão pelo anfitrião.
- **Descoberta e interface:** lobby com busca, filtros por provedor/atividade e ordenação; componentes e barras de rolagem estilizados; adaptações de layout e texto para larguras estreitas, intermediárias e ultrawide.
- **Segurança aplicada:** chave de sessão obrigatória e validada, limite de tentativas de login, tokens de convidado e convites vinculados à sala e regras de acesso verificadas no servidor.

## Limites conhecidos

- A recuperação de senha ainda usa código em memória para desenvolvimento; não há envio de e-mail transacional.
- Os ajustes de esquema feitos na inicialização precisam ser substituídos por migrações versionadas antes de uso em produção.
- Presença, eventos de sala e estado transitório ainda exigem uma estratégia compartilhada para múltiplas instâncias da API.
- Google Drive requer credenciais Google, criptografia, worker e armazenamento configurados. O modo local compartilha disco entre API e worker no Compose; serviços separados precisam de armazenamento privado compartilhado. A importação também depende de vídeo autorizado e codecs aceitos por ffprobe.
- A incorporação do Vimeo depende das permissões de cada vídeo. Catálogos protegidos de serviços de streaming não são reproduzidos pelo LoveParty.
- A verificação responsiva automatizada ainda não cobre, com contas de teste, todos os estados autenticados, zoom real, dispositivos e navegadores.

## Próximas entregas sugeridas

### 1. Testes de ponta a ponta e acessibilidade

- Criar contas e salas de teste descartáveis para validar anfitrião, amigo, participante e convidado em todos os tipos de sala.
- Cobrir reprodução, fila, convite, denúncia, troca de privacidade e reconexão em duas sessões de navegador.
- Testar teclado, leitor de tela, zoom real e tamanhos de viewport, incluindo telas baixas e monitores ultrawide.
- Corrigir regressões encontradas sem alterar a composição existente em 1920×1080 a 100%.

### 2. Confiabilidade da sessão e da mídia

- Medir recuperação após perda de rede, troca de mídia e reinício do worker de importação.
- Exibir erros de provedor, permissão, codec e expiração da mídia com ações úteis ao usuário.
- Definir limites de fila e voto para salas com muitos participantes e evitar duplicidade sob concorrência.

### 3. Evolução social e da descoberta

- Oferecer preferências de presença e de notificações antes de enviar novos avisos.
- Melhorar a busca e os cartões do lobby sem expor salas restritas ou dados privados.
- Considerar transmissões ao vivo somente após validar player, atraso e sincronização do provedor.

### 4. Preparação para produção — adiada

- Envio e armazenamento seguro dos códigos de recuperação de senha.
- Migrações versionadas, backup/restauração e observabilidade sem dados sensíveis.
- Estratégia de presença e publicação de eventos para múltiplas instâncias.
- Revisão de custos e configuração do armazenamento privado e do worker hospedado.

### 5. Netflix e outros catálogos protegidos — investigação de viabilidade

Estudar APIs oficiais, requisitos de conta, limites do navegador e termos do serviço antes de criar qualquer integração. Uma extensão que sincronize comandos entre sessões próprias dos participantes é apenas uma hipótese; o LoveParty não deve incorporar, baixar ou retransmitir conteúdo protegido sem autorização.

## Princípios de implementação

- Permissões são verificadas na API e no WebSocket; ocultar um botão não concede segurança.
- O estado oficial da sala continua sendo a referência para quem entra ou reconecta.
- Novos provedores preservam os fluxos existentes e informam com clareza quando a mídia não pode tocar.
- Toda funcionalidade social respeita vínculo, bloqueio e privacidade.
- Atualizar README, este plano, histórico e testes ao concluir mudanças de escopo.
