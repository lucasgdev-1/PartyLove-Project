# Plano de evolução do LoveParty

Este documento separa o que já está no produto das propostas para as próximas versões. A ordem é uma recomendação de produto, não um compromisso de prazo. O escopo de cada etapa deve ser confirmado antes da implementação.

## O que já foi implementado

### Produto e experiência

- Página inicial com apresentação do LoveParty, acesso às principais ações e lobby de salas públicas ao vivo.
- Páginas de criação e entrada em salas, login, cadastro, recuperação de senha e edição de perfil.
- Interface responsiva com identidade visual compartilhada, fundos animados leves e respeito à preferência do navegador por movimento reduzido.
- Edição de perfil com nome, e-mail, senha e foto de perfil; a foto é persistida na conta e refletida no avatar da navegação.

### Salas e reprodução

- Criação de sala por conta, entrada por código ou convite e participação com conta ou como convidado, conforme as regras de acesso.
- Salas públicas e privadas; o lobby mostra sessões públicas com participantes conectados. A visibilidade exclusiva para amigos ainda não está disponível.
- Reprodução sincronizada de YouTube e links diretos de MP4, com comandos de reprodução/pausa/posição e referência de tempo compartilhada.
- Recuperação do estado de reprodução ao entrar numa sessão em andamento, reconectar ou atualizar a página, inclusive quando a sala está pausada.
- Busca de vídeos do YouTube dentro da criação da sala; o vídeo segue sendo reproduzido pelo player incorporado do YouTube, sem baixar a mídia.
- Fila compartilhada com inclusão de itens compatíveis, votos e controles de anfitrião para remover ou iniciar o próximo vídeo.

### Interação e administração

- Presença de participantes, chat em tempo real com histórico, indicador de digitação, menções e seletor de emojis.
- Reações animadas sobre o vídeo, com preferência individual para ocultá-las.
- Papéis de anfitrião, conta participante e convidado, com permissões e recursos de moderação no contexto da sala.
- Testes de regressão para sincronização, reconexão, recuperação de estado pausado, autoplay do YouTube e autenticação de participantes.

### Limites atuais que devem orientar o roadmap

- Recuperação de senha tem interface e fluxo de código para desenvolvimento, mas o código fica em memória e ainda não é enviado por e-mail. Para produção, falta configurar envio transacional e armazenamento seguro dos códigos.
- Convites atuais são compartilhados por link/código. Ainda não existe lista de amigos nem envio de convite para uma pessoa dentro do site.
- A visibilidade `friends` está prevista no modelo, mas a API ainda recusa salas exclusivas para amigos até existir um sistema de amizades.
- O player suporta YouTube incorporado e URL direta de MP4. Outros serviços de streaming não estão integrados.
- O histórico de salas recentes no perfil ainda não foi implementado.

## Próximas implementações sugeridas

### 1. Preparação para produção e confiabilidade

**Prioridade recomendada: alta · esforço: médio**

- Enviar recuperação de senha por e-mail, com códigos de uso único, expiração e limites contra abuso.
- Substituir ajustes de esquema feitos na inicialização por migrações versionadas e documentar backup/recuperação do banco.
- Revisar configuração de produção, segredos, CORS, limites de requisição e logs sem dados sensíveis.
- Validar a recuperação de reprodução em testes de ponta a ponta: anfitrião e convidado, play/pausa, F5, nova aba, entrada tardia, reconexão e troca de vídeo.
- Preparar o WebSocket e o estado transitório para mais de uma instância de backend com um mecanismo compartilhado de presença e publicação de eventos.

**Pronto quando:** recuperação de senha chega ao endereço cadastrado; sessões e permissões passam pelos testes automatizados e manuais; reinícios e múltiplas instâncias não deixam a sala em estados divergentes.

### 2. Sistema de amigos

**Prioridade recomendada: alta · esforço: médio/alto**

- Pesquisar pessoas por nome de usuário e enviar solicitações de amizade.
- Aceitar, recusar, cancelar e remover amizades, com estados claros e proteção contra solicitações duplicadas.
- Adicionar bloqueio e controles de privacidade para limitar busca, presença e convites.
- Exibir lista de amigos, presença e salas públicas em que estão, respeitando as configurações escolhidas por cada pessoa.
- Implementar notificações dentro do site para solicitações e respostas.

**Pronto quando:** relações são persistidas por IDs de conta; ações só podem ser executadas por quem participa da relação; privacidade e bloqueios são aplicados também na API e no WebSocket.

### 3. Convite direto para amigos

**Dependência:** sistema de amigos · **esforço: médio**

- Convidar amigos a partir da sala, selecionando destinatários sem copiar o link manualmente.
- Mostrar convites recebidos em um centro de notificações e permitir aceitar ou dispensar.
- Ao aceitar, abrir a sala correta mantendo a identidade autenticada e validando novamente as permissões.
- Permitir ao anfitrião revogar um convite e mostrar estados como enviado, aceito, expirado ou revogado.
- Manter link/código como forma alternativa de convite.

**Pronto quando:** convites não dão acesso acima das permissões da sala, não podem ser reutilizados após revogação/expiração e funcionam em outra aba e após login.

### 4. Streaming e novos provedores

**Prioridade recomendada: explorar após estabilizar os fluxos atuais · esforço: alto e variável por plataforma**

- Criar uma camada de provedores para separar os comandos comuns da sala das particularidades de cada player.
- Avaliar uma integração por vez, começando por plataformas com player incorporável e controles de reprodução documentados. O YouTube já funciona no app; links MP4 diretos também são suportados.
- Para transmissões ao vivo, avaliar provedores como Twitch, começando por compatibilidade de player, estado de live, atraso e limites de sincronização antes de anunciar suporte.
- Preservar uma experiência clara quando o player do provedor bloqueia incorporação, autoplay ou reprodução na região do participante.
- Não prometer que um serviço pode ser reproduzido dentro do LoveParty antes de validar a integração oficial, os requisitos de conta e os termos aplicáveis.

#### Netflix: etapa de viabilidade antes de desenvolver

A Netflix deve ser tratada como uma investigação separada, não como um simples tipo novo de URL. O primeiro passo é validar o que é permitido e tecnicamente compatível. Uma alternativa a estudar seria uma extensão complementar que sincronize comandos/tempo enquanto cada participante assiste pela própria sessão da Netflix; isso não significa incorporar ou retransmitir o catálogo dentro do LoveParty. A experiência deve ser anunciada somente depois de um protótipo e de uma análise dos requisitos da plataforma e do navegador. Consulte os [navegadores e requisitos oficiais da Netflix](https://help.netflix.com/en/node/30081) como ponto de partida para a investigação.

**Pronto quando:** cada integração tem escopo e limitações documentados, falhas são recuperáveis e o aplicativo nunca tenta baixar ou retransmitir conteúdo protegido.

### 5. Descoberta e vida social

**Esforço: médio**

- Adicionar filtros úteis ao lobby, como tipo de conteúdo, título, atividade e quantidade de pessoas, mantendo os dados de presença atualizados.
- Dar contexto melhor aos cartões de sala: mídia atual, estado reproduzindo/pausado, anfitrião e política de acesso.
- Criar salas recentes no perfil, com última visita e ação para continuar uma sessão ainda acessível.
- Permitir denunciar sala/participante e aprimorar ferramentas de moderação, com motivo, confirmação e trilha de auditoria.
- Considerar notificações de amigos online e de início de uma sala somente após controles de privacidade e preferências de notificação.

### 6. Evolução da fila e da sessão

**Esforço: médio**

- Oferecer avanço automático opcional ao fim do vídeo, com contagem regressiva e cancelamento pelo anfitrião.
- Melhorar detalhes de itens da fila: miniatura, duração, pessoa que sugeriu e motivo de falha de reprodução.
- Definir limites e regras de votação para salas grandes, sem permitir votos duplicados por participante.
- Adicionar controles de qualidade de vida à sala, como preferências de notificações, legenda de estado de sincronização e acessibilidade por teclado.

## Sequência proposta

1. Finalizar a base operacional: e-mail de recuperação, migrações, configuração segura e matriz de testes de sala.
2. Implementar amizades com privacidade e bloqueios.
3. Adicionar convites diretos e notificações dentro do site.
4. Entregar salas recentes e melhorar a descoberta pública.
5. Criar a arquitetura de provedores e prototipar integrações de streaming uma a uma.
6. Fazer a investigação técnica e de compatibilidade da Netflix antes de decidir se haverá extensão complementar.

## Google Drive — primeira implementação

- Criado fluxo opcional de OAuth de servidor com state de uso único e PKCE, conexão por usuário e refresh token criptografado no banco.
- Adicionado seletor oficial do Google Picker na tela existente de criação, mantendo o fluxo de YouTube e a navegação para entrar em sala.
- Adicionado consentimento explícito antes de copiar temporariamente a mídia, validação no servidor de tipo, acesso e tamanho e criação imediata da sala.
- Adicionada fila persistida para importação, worker separado, validação de codecs via `ffprobe`, bucket S3 compatível privado, URL de reprodução assinada e remoção por prazo.
- Player acompanha a preparação e só monta o vídeo após o armazenamento ficar pronto. A API nunca serializa o identificador de origem do Drive ou a chave do objeto.
- A integração permanece indisponível até configurar OAuth, criptografia, bucket privado, limite e prazo de retenção. Nenhum segredo ou recurso pago foi provisionado nesta implementação.

**Próximas etapas para habilitar e endurecer:** configurar as APIs e credenciais Google e o bucket no ambiente; provisionar worker separado no host de produção; validar o fluxo completo com vídeos autorizados de diferentes codecs/tamanhos; adicionar testes de contrato e concorrência para OAuth, permissão, expiração e recuperação de jobs interrompidos; monitorar erros e custo de armazenamento/tráfego; definir políticas de uso e retenção compatíveis com os termos de cada provedor.

## Princípios para cada entrega

- Permissões são verificadas no servidor; esconder um botão não substitui autorização na API ou no WebSocket.
- A reprodução oficial da sala continua sendo a referência para quem entra ou reconecta.
- Novas integrações preservam a experiência atual de YouTube e MP4 e explicam claramente quando o provedor não permite tocar.
- Cada entrega inclui testes dos papéis de anfitrião, conta participante e convidado, além de atualização/reconexão quando pertinente.
- Funcionalidades sociais têm controles de privacidade, bloqueio e denúncia desde o desenho inicial.
