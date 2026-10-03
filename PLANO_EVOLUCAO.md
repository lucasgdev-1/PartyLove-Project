# Plano de evolução do LoveParty

Proposta baseada no código atual. As regras de produto abaixo são recomendações para a implementação e podem ser ajustadas antes de cada etapa. Este documento não implementa as funcionalidades.

**Ponto de partida**

- A barra de progresso já existe em `RoomScreen`, abaixo do vídeo. Mostra tempo local, total e um marcador remoto. O marcador remoto ainda pode representar qualquer participante que enviou um evento, e não necessariamente o anfitrião.
- `ChatPanel` possui mensagens, horário absoluto e envio de texto. Há serviços de persistência e consulta de histórico no backend, mas o WebSocket atual não os integra ao envio/restauração do chat.
- O frontend trata `admin_updated` e exibe a coroa. O backend atual não emite esse evento nem implementa transferência de anfitrião.
- O cliente envia token no WebSocket, mas o endpoint atual classifica o participante pelo nome consultado no banco. A identidade precisa ser validada antes de atribuir votos e poderes administrativos.
- `Media` e `PlaybackState` já existem no banco. O player ainda usa vídeos de exemplo fixos e o WebSocket mantém reprodução em memória.
- O perfil atual edita dados da conta; ainda não consulta salas recentes.

**Ordem proposta:** base da sala → progresso → reações → chat → moderação → fila → salas recentes.

**Ordem ajustada durante a implementação:** após a barra de progresso, o chat (etapa 4) foi antecipado conforme combinado; em seguida, as reações (etapa 3).

1. **Base da sala e contrato de eventos**

   Objetivo: estabelecer identidade, permissões e estado confiáveis para todas as próximas entregas.

   - Validar o JWT da conta no WebSocket, verificar sala e acesso, e identificar convidados por uma sessão emitida pelo servidor. Usar IDs para as regras e nomes apenas para apresentação.
   - Separar criador da sala, anfitrião atual, participante com conta e visitante sem conta. O papel `guest` atual no banco não basta para distinguir todas essas situações.
   - Recomenda-se preservar o comportamento atual: participantes com conta podem controlar reprodução; visitantes sem conta podem assistir, reagir e votar. Apenas o anfitrião administra participantes e a fila. Um modo “somente anfitrião controla” pode ser adicionado depois.
   - Validar tipos e conteúdo dos eventos e rejeitar eventos desconhecidos. O servidor atribui remetente, ID e horário; comandos recebem confirmação ou erro.
   - Consolidar o gerenciador de conexões usado pela aplicação e definir o comportamento de múltiplas abas da mesma conta.
   - Separar comandos de reprodução de relatórios de posição. O relatório de um convidado não deve alterar o estado oficial de play/pause da sala.
   - Enviar, ao entrar/reconectar, um estado completo da sala: identidade do participante, permissões, anfitrião, participantes, reprodução e mídia atual. Acrescentar fila e moderação conforme forem entregues.
   - Persistir reprodução e mídia atual, com atualização periódica e em comandos importantes. Reservar eventos temporários em memória para digitação e reações.
   - Criar uma migração inicial compatível com o banco existente antes das novas colunas; validar atualização em uma cópia do banco.

   Conclusão: conta não ganha poderes por trocar o nome; convidado não controla reprodução; F5 recupera o estado correto; mensagens inválidas não são retransmitidas.

2. **Barra de progresso e tempo da sala**

   Objetivo: melhorar a barra existente e colocá-la no topo do player, sem duplicar informações.

   - Exibir tempo decorrido/total, referência do anfitrião e estado “sincronizado”, “carregando” ou “reconectando”.
   - Calcular a referência com posição e instante de atualização, avançando-a enquanto o vídeo toca. Identificar explicitamente o anfitrião para não tratar qualquer posição remota como posição dele.
   - Diferenciar posição oficial da sala e posição local do espectador quando houver atraso. Durante ausência do anfitrião, apresentar “tempo da sala”.
   - Evitar indicar dessincronização enquanto o player ainda carrega; usar uma tolerância e um pequeno intervalo de confirmação.
   - Permitir busca pela barra apenas a quem tem permissão de controle; disponibilizar teclado e leitura acessível dos tempos.
   - Ajustar layout para celular e modo cinema. Quando a duração for desconhecida, mostrar estado de carregamento em vez de um total inventado.

   Conclusão: referência identificada corretamente, tempos coerentes durante play/pause/seek e convidados sem acesso a comandos pela barra.

3. **Reações sobre o vídeo**

   Objetivo: permitir participação imediata, inclusive de quem está como convidado.

   - Começar com seis reações rápidas: 😂 ❤️ 🔥 👏 😮 😢.
   - Mostrar uma pequena explosão seguida da subida dos emojis. A camada não intercepta cliques nos controles do vídeo.
   - Identificar cada reação para exibi-la uma única vez ao remetente e aos demais. Reações são temporárias e não reaparecem após F5.
   - Aplicar limite por participante e teto de animações simultâneas para manter o vídeo visível e a interface fluida.
   - Oferecer “ocultar reações” por usuário e respeitar preferência por movimento reduzido.
   - Colocar a camada dentro do elemento que entra em tela cheia, para continuar funcionando no modo cinema/fullscreen.

   Conclusão: três participantes veem a mesma reação uma vez; convidado reage sem emitir controle de reprodução; muitas reações não travam o player.

4. **Chat com mais interação**

   Objetivo: manter a experiência em `ChatPanel`, com estado e eventos compartilhados pela sala.

   - Adicionar seletor compacto de emojis, com categorias, recentes e inserção na posição do cursor.
   - Mostrar “fulano está digitando…” e agrupar vários nomes. Enviar sinal com intervalo mínimo e expiração, removendo-o ao enviar, sair ou parar de digitar.
   - Exibir “agora”, “há 2 min” e atualizar esses rótulos; mostrar data e hora exatas ao passar o mouse ou focar.
   - Oferecer sugestões ao digitar `@`; vincular a menção ao ID do participante para nomes alterados não confundirem a referência. Destacar a mensagem para o mencionado e atualizar seu indicador de mensagens não lidas.
   - Preservar texto como texto ao renderizar emojis e menções.
   - Integrar os serviços existentes de histórico: mensagens confirmadas pelo servidor têm ID e horário estáveis; restaurar o histórico sem duplicar o envio otimista.
   - Manter a regra atual de visibilidade do histórico a partir da primeira entrada, até que seja decidida uma mudança de produto.
   - Rolar automaticamente quando a pessoa estiver no final. Se estiver lendo mensagens antigas, mostrar “novas mensagens” sem mudar a posição de leitura.

   Conclusão: digitação expira, menções chegam ao participante correto, histórico sobrevive ao F5 e convidados continuam sem poder enviar texto.

5. **Anfitrião e moderação**

   Objetivo: implementar os poderes administrativos no servidor e expô-los no menu dos participantes.

   - Transferir a coroa para uma conta presente na sala, mantendo separado quem criou a sala. Garantir um único anfitrião atual, persistir a transferência e atualizar todos os clientes.
   - Manter a coroa durante uma breve desconexão para F5 não causar transferência involuntária. Na primeira versão, sem sucessão automática: após ausência prolongada, mostrar “anfitrião ausente”.
   - Remover participante, encerrar todas as suas conexões na sala e impedir reconexão automática. Para contas, o bloqueio de reentrada usa o ID; para convidados, vale para a sessão identificada e não garante bloquear uma nova identidade anônima.
   - Silenciar e dessilenciar texto no chat sem interromper o vídeo. Recomenda-se manter reações e votação disponíveis, pois são permissões distintas.
   - Permitir ao anfitrião reverter bloqueios da sala. Usar confirmação na interface para remoção e transferência de coroa.
   - Registrar ações administrativas com autor, alvo e horário; enviar mensagens de sistema e erros claros ao participante afetado.

   Conclusão: comandos administrativos são recusados para os demais; transferência persiste após F5; remoção vale para todas as abas; silenciamento é reversível.

6. **Fila e votação do próximo vídeo**

   Objetivo: transformar a sala em uma sessão com vários vídeos, começando pelas mídias que o player suporta.

   - Primeiro substituir os vídeos fixos por uma mídia oficial da sala. Começar com URLs MP4 diretas compatíveis; integrações com outras plataformas ficam em entregas próprias.
   - Todos recebem o mesmo identificador e URL da mídia. Uma falha local não deve trocar o filme por outro vídeo de exemplo.
   - Persistir itens da fila, autor da sugestão, ordem e votos. Exibir “A seguir” no rodapé do player e uma lista expansível.
   - Recomenda-se permitir sugestões por contas, votos por contas e convidados, e gestão da fila pelo anfitrião.
   - Cada participante tem um voto ativo para o próximo vídeo e pode alterá-lo. Ordenar por votos; desempatar pela ordem de inclusão. Reconexões não duplicam votos.
   - Na primeira entrega, o anfitrião inicia o próximo item manualmente. Depois, oferecer avanço automático opcional com contagem regressiva e cancelamento pelo anfitrião.
   - Fazer a transição no servidor, uma única vez: atualizar mídia, fila e posição inicial e transmitir o novo estado. Versionar a reprodução para rejeitar eventos atrasados do vídeo anterior.
   - Tratar fila vazia, remoção do item votado, URL inválida, fim do vídeo e autoplay bloqueado.

   Conclusão: fila e votos coincidem em três abas; trocar vídeo mantém todos na mesma mídia; eventos atrasados não alteram o novo vídeo; recarregar recupera a sessão.

7. **Salas recentes no perfil**

   Objetivo: permitir retornar à sessão com contexto suficiente para reconhecer a sala.

   - Registrar última visita por conta e sala e consultar as dez mais recentes, ordenadas por último acesso.
   - Exibir nome, anfitrião atual, código, última visita e mídia em reprodução, com miniatura quando disponível.
   - Usar “Continuar assistindo” para salas ainda acessíveis e “Salas recentes” para o histórico geral.
   - Revalidar acesso ao reentrar; sinalizar sala indisponível, expirada ou com acesso revogado. Permitir remover uma sala do histórico pessoal.
   - Ao reentrar em uma sala ativa, seguir a posição atual da sala. Retomada individual de um filme fora da sessão é uma funcionalidade separada.

   Conclusão: o histórico persiste entre dispositivos da conta, não duplica visitas e não permite contornar regras de acesso.

**Validação e organização das entregas**

Implementar cada etapa em uma entrega pequena, preservando os testes de reprodução existentes. Verificar anfitrião, conta participante e convidado; entrada tardia, F5, reconexão, carregamento lento, múltiplas abas e autoplay bloqueado quando aplicável. Testar em celular e modo cinema as mudanças de interface. Para a fila, incluir concorrência de votos e transição de mídia; para moderação, incluir tentativa de comando sem permissão.

Usar o servidor como autoridade para identidade, permissões, votos e mudanças da sala. Manter apresentação, animações e preferências individuais no frontend. Evitar concentrar as novas funcionalidades em `RoomScreen` e `rooms.py`: extrair componentes, contratos de eventos e serviços conforme cada etapa for entregue.

Não há prazo fechado neste plano. O esforço relativo é baixo a médio para progresso e reações, médio para chat e salas recentes, e alto para a base, moderação e fila. Cada etapa deve terminar com critérios de conclusão verificados antes da seguinte.
