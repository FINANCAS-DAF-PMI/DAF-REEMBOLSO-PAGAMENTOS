# Sistema Integrado DAF — PMI-MG

Portal de pagamentos e reembolsos do PMI-MG. Para a operação assistida, consulte o [guia de implantação e aceite](OPERACAO.md). O código é público. As bases cifradas, credenciais e anexos ficam fora deste repositório.

## Homologação no Render

[Configurar serviço gratuito no Render](https://render.com/deploy?repo=https://github.com/FINANCAS-DAF-PMI/DAF-REEMBOLSO-PAGAMENTOS)

Usar o workspace institucional e revisar o plano Free antes de confirmar. O arquivo render.yaml configura uma instância Docker. O Render fornece a origem HTTPS automaticamente. O endereço final está no painel do serviço. O teste /healthz confirma que o processo subiu após a primeira leitura da base.

Preencher os valores protegidos apenas no painel do provedor. Usar DATA_REPO no formato organização/repositório privado, GITHUB_TOKEN restrito a Contents nesse repositório, DATA_KEY da base existente, GAS_URL da implantação vigente, GAS_SECRET correspondente e as listas de e-mails DAF_APPROVER_EMAILS e DAF_REQUESTER_EMAILS separadas por vírgulas. O BPO segue as permissões do Apps Script e a configuração do portal. O arquivo de dados é daf-operacao.bin. Nunca executar --init para esta implantação.

Para a troca de servidor, encerrar gravações no servidor local antes de liberar a URL para a equipe. Conferir login, dois perfis, atualização automática e persistência após reinício. O plano gratuito entra em repouso e pode perder sessões. A base fica no GitHub privado. O Render recomenda este plano apenas para testes. As atualizações de código são manuais no painel.

## O que está nesta pasta

O portal está em public/index.html. O arquivo index.html da raiz encaminha para ele. A pasta server contém a API Node.js e a integração com o GitHub. A pasta google contém o código do Apps Script. Consulte OPERACAO.md antes de iniciar a homologação. Não publique o conteúdo da pasta privado.

## Configuração inicial pela equipe técnica

1. Use um computador autorizado com Node.js 24. Não é necessário instalar pacotes para executar o servidor. Mantenha uma única instância ligada durante os testes. Abrir o HTML por duplo clique não inicia a API.
2. No GitHub da instituição, crie um repositório **privado separado**, inicializado com um README, por exemplo DAF-DADOS-HOMOLOGACAO. Não ative Pages nele. Restrinja o acesso à equipe autorizada. Crie um token de acesso refinado com prazo curto e acesso de leitura e escrita em Contents apenas nesse repositório. O adaptador aceita também um token de instalação de GitHub App com renovação gerenciada externamente.
3. Copie .env.example para .env no servidor, fora de public. Restrinja a leitura ao operador. DATA_REPO recebe organização/nome e o processo Node deve receber GITHUB_TOKEN pelo cofre do servidor. O nome anterior GH_TOKEN continua aceito quando GITHUB_TOKEN está ausente ou vazio. Se usar o cofre, deixe os campos de token no .env vazios. Reinicie a API após disponibilizar a variável. Para DATA_KEY gere 32 bytes aleatórios em hexadecimal. Execute o comando abaixo **duas vezes**, guardando um valor em DATA_KEY e o outro em GAS_SECRET. Mantenha cópia segura separada da chave. A perda dela impede recuperar o arquivo criptografado.

```sh
node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"
```

4. Somente em instalação vazia, defina DRIVE_FOLDER_ID com o ID da pasta restrita. Informe ADMIN_EMAIL e uma senha exclusiva de pelo menos 8 caracteres em ADMIN_PASSWORD, somente para a primeira execução. Não use a senha do Google. Na pasta do projeto execute uma vez o primeiro comando. Depois apague ADMIN_PASSWORD do .env e inicie a aplicação com o segundo.

```sh
node --env-file=.env server/main.mjs --init
node --env-file=.env server/main.mjs
```

5. Abra [o portal local](http://127.0.0.1:8080). Use o endereço exato configurado em ORIGIN, sem barra final. Entre como administrador. Em **Alterar orçamentação**, importe examples/orcamento.json numa base vazia. A importação substitui a base. Em **Controle de usuários**, cadastre os demais perfis. Para login por diretoria escolha o perfil Diretoria, a diretoria padrão e os módulos permitidos. Para reativar usuário migrado, redefina a senha antes de ativá-lo.

## Autorizar o Google Workspace

1. Entre com a conta institucional autorizada no [Apps Script](https://script.google.com/home) e abra um novo projeto dedicado aos testes. Defina DAF_ACCOUNT com o e-mail da conta e DAF_FOLDER_ID com a pasta restrita nas propriedades do script. Cole google/Code.gs, escolha o fuso America/Sao_Paulo e salve. Nas propriedades do script, crie GAS_SECRET com o mesmo valor do servidor. Restrinja os editores do projeto.
2. Verifique se a pasta principal permite escrita pela conta e tem acesso restrito. Revise inclusive os membros e grupos herdados. Execute authorize no editor e conceda as permissões do Gmail e Drive.
3. Com autorização da administração do Workspace, implante como aplicativo da Web executado pelo proprietário. A API Node precisa conseguir fazer POST sem login interativo. O script verifica assinatura HMAC, horário e identificador de cada requisição. Se a política do domínio proibir esse tipo de implantação, mantenha o envio desativado e solicite à TI um canal autenticado aprovado. Não contorne a política.
4. Copie a URL terminada em /exec para GAS_URL e reinicie a API. Em **Configurações do Sistema**, teste gravação e e-mail. O teste de gravação cria um TXT temporário e o envia à lixeira. As configurações são salvas automaticamente. Alterar a pasta também testa a gravação. É possível abrir o Drive e colar o link ou ID escolhido.
5. Configure DAF_ALLOWED_EMAILS com os endereços de validação controlados antes de testar o Gmail. A verificação de e-mail usa a conta do administrador conectado. Deixe DAF_BPO_ENABLED desligado. Se a lista estiver vazia, nenhum envio será autorizado. Cada grupo de destinatários é verificado por inteiro. No primeiro envio do mês, o sistema cria a pasta MM_AAAA e as duas subpastas MM-AAAA Prestadores e MM-AAAA Reembolso. Por exemplo, Pagamentos → 01_2027 → 01-2027 Prestadores. Os próximos envios reutilizam as pastas existentes.

## Como operar

- Selecione o módulo, confira projeto e TAG, preencha os dados e anexe os documentos. No acesso por diretoria, informe o e-mail do solicitante. Aguarde a indicação de salvamento automático antes de sair. Use Recuperar rascunho ao voltar. Há um rascunho por login e modalidade, compartilhado entre pessoas que usam a mesma diretoria.
- Clique em **Enviar solicitação** e revise a confirmação. Anote o número. O ZIP pode ser baixado sem novo envio. O sistema diferencia aceitação pelo Gmail e entrega.
- Em **Controle de chamados**, a lista é atualizada automaticamente enquanto a aba está visível. O botão Atualizar permite consultar a base novamente. Em falhas, use Retomar ou Retomar notificação no registro existente. Uma confirmação incerta requer conferência na caixa Enviados pelo marcador DAF da operação. Na ausência de evidência, não reenvie às cegas. O administrador deve reconciliar a propriedade pendente no Apps Script com os registros do Gmail antes de liberar nova tentativa.
- Para recusa, informe uma justificativa. Após a aprovação, somente o perfil BPO pode recusar. O status passa a **Recusado pelo BPO** e o solicitante recebe o motivo. Nos dois tipos de recusa, o chamado só pode ser refeito uma vez. Use **Refazer solicitação** para corrigir e gerar outro número vinculado ao original. Use Cancelar com justificativa para interromper o processamento preservando o registro e o arquivo.
- O limite preventivo para anexo é 18 MB decimais. Entre 18 e 30 MB, o administrador pode liberar somente o arquivamento. O envio ao BPO ficará bloqueado. O sistema não concede acesso ao arquivo automaticamente. Acima de 30 MB a operação é interrompida. Cotas e limites do servidor e da conta também podem impedir o envio.

## Migração

O botão Migrar navegador lê apenas os usuários, a orçamentação e os chamados acessíveis na mesma origem do portal. Exibe contagens e exige confirmação. Não apaga dados. Senhas de usuário são descartadas e os cadastros entram inativos. TAG, login ou número repetido interrompe o lote. O navegador não permite que o Pages leia o armazenamento de um HTML aberto como arquivo local. Para origens diferentes, use as exportações originais e revise a conversão com a TI. Não importe dados reais neste piloto. Os chamados legados permanecem para consulta e reserva da numeração.

Para usar Google Cloud Storage, selecione DATA_PROVIDER=gcs e siga OPERACAO.md. Preserve identificadores, referências do Drive, numeração, histórico e versão. Em banco relacional, separe usuários, permissões, orçamentos, chamados, operações, rascunhos, eventos, arquivos e fila de notificações. Use transações e restrições únicas para número e operação. Congele escritas na mudança, faça backup cifrado, confira contagens e sequências por ano, valide permissões em duas sessões e mantenha a base anterior disponível para reversão até a homologação.

## Aprovação única e envio ao BPO

Em Configurações → Destinatários de e-mail, edite cada grupo separadamente. Use ponto e vírgula para incluir várias caixas. Desmarque um endereço para suspendê-lo. Antes de fechar, confira a indicação de salvamento automático.

| Grupo | Quando recebe | Campos |
|---|---|---|
| BPO | Após Aprovar em qualquer módulo, se habilitado | Para, CC, CCO |
| Despesas e reembolsos | Na abertura de reembolso, com ZIP | Para, CC |
| Pagamento de prestadores | Na abertura de pagamento, com ZIP | Para, CC |

A confirmação individual continua indo ao endereço informado na solicitação. Os destinatários internos devem ser aprovadores ativos autorizados no servidor. Cada endereço precisa de liberação no Google. Alterar os grupos não exige republicar código. Na migração, a lista interna anterior é copiada para os dois módulos e o BPO inicia desligado para revisão.

O administrador do Google deve autorizar os endereços em DAF_ALLOWED_EMAILS e definir DAF_BPO_ENABLED como true depois de obter autorização para os envios. Enquanto essa propriedade estiver desativada, o Apps Script bloqueia o envio mesmo se a opção de envio ao aprovar estiver marcada.

Os novos ZIPs contêm o PDF unificado com os comprovantes em ordem, um segundo PDF apenas com os comprovantes na mesma ordem e o XML. Os comprovantes originais continuam disponíveis na ficha do chamado. Aprovar registra a decisão e solicita o envio desse ZIP ao BPO. Casos aprovados antes da ativação não são enviados retroativamente. Quando houver falha, confira a pendência em Controle de chamados, corrija a configuração e use Retomar notificação. O sistema ignora mensagens já aceitas. Recusar e Cancelar continuam disponíveis conforme as permissões.
