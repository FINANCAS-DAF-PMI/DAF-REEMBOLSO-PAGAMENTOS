# Repasse do DAF ao PMI-MG

## Ambiente e responsabilidades

A equipe usa uma única URL HTTPS e uma única instância Node.js. O portal consulta o servidor a cada segundo com a aba visível e ao retornar à aba. Só publica na lista o que o armazenamento confirmou e respeita as permissões por usuário. A latência da gravação, a rede e a inicialização do servidor afetam o tempo total. O botão Atualizar faz nova leitura. Os detalhes já abertos precisam ser reabertos para revisar uma decisão recente.

| Componente | Responsável | Controle |
|---|---|---|
| Código e versões | TI | Repositório público sem dados ou segredos |
| Base de chamados | TI | Um único arquivo cifrado em repositório privado ou bucket restrito |
| Usuários, aprovadores e prazos | DAF | Perfis no portal e grupo de acesso institucional |
| Drive, Gmail e Apps Script | Administrador Workspace | Pasta restrita, conta institucional e destinatários autorizados |
| Aceite | DAF e BPO | Conferência em dois dispositivos, histórico e recibos de entrega |

## Caminho sugerido para uso interno eventual

1. Em projeto institucional com faturamento autorizado, definir região conforme as regras do PMI, alertas de custo, responsáveis e retenção. Alertas não bloqueiam despesas. Revisar custos de requisições, tráfego, imagens, versões, backups e armazenamento.
2. Provisionar conta de serviço exclusiva para o Cloud Run. Guardar DATA_KEY, GAS_SECRET e, quando aplicável, GITHUB_TOKEN no Secret Manager. Conceder leitura somente desses segredos à identidade de execução. Usar a chave de dados existente para uma base existente. Nunca enviar chaves por chat, inserir em Dockerfile ou publicar o arquivo .env.
3. Para iniciar sem mudar de base, definir DATA_PROVIDER=github, DATA_REPO e DATA_FILE com os valores da base privada existente. Usar um token refinado restrito ao repositório de dados. Rotacionar credenciais expostas antes da operação. Não executar --init sobre a base existente.
4. Para usar Google Cloud Storage, seguir a seção de migração abaixo. Não conectar duas bases graváveis em paralelo.
5. Construir o Dockerfile na raiz do código revisado com Cloud Build. No Cloud Run, usar a imagem gerada, porta 8080, CPU sob demanda, mínimo 0, máximo 1 instância, memória inicial de 1 GiB e timeout de 600 segundos. Validar com o maior documento previsto. Os limites de requisição da plataforma e a codificação em base64 podem reduzir o tamanho efetivo permitido.
6. Exigir autenticação e selecionar [Identity-Aware Proxy](https://docs.cloud.google.com/run/docs/securing/identity-aware-proxy-cloud-run). Conceder acesso somente ao grupo ou às contas aprovadas pelo PMI. Verificar que um usuário externo é bloqueado. O login DAF continua necessário para as permissões internas. Não conceder acesso anônimo.
7. Configurar ORIGIN com a URL HTTPS exata do serviço, sem barra final. Deixar REMOTE_ORIGIN vazio. Manter o portal e a API na mesma origem. Definir GAS_URL com a implantação aprovada do Apps Script e conferir DAF_APPROVER_EMAILS. O adaptador padrão usa as regras do portal e as permissões do Apps Script. Listas locais adicionais do Mac não acompanham a imagem. Revisar as permissões antes de testar.
8. O Apps Script em uso pode ser mantido se já estiver compatível. Para reinstalar o código deste repositório, preencher DAF_ACCOUNT, DAF_FOLDER_ID, GAS_SECRET, DAF_ALLOWED_EMAILS e DAF_BPO_ENABLED nas propriedades do script antes da implantação. Manter BPO desativado até o aceite.
9. Iniciar com uma base de homologação sem dados reais. Só liberar a base de operação após validar o roteiro de aceite. A URL do serviço permanece estável enquanto o serviço for mantido. Após inatividade, o primeiro acesso pode levar mais tempo.

## Migração para Google Cloud Storage

- Interromper envios e finalizar as operações pendentes no servidor anterior. Conferir a revisão e fazer backup da base mais recente, baixando o arquivo binário privado original, sem decifrá-lo. Não usar uma cópia antiga do Mac. Guardar a chave separadamente.
- Criar bucket dedicado com acesso uniforme e prevenção de acesso público ativada. Conceder à conta de serviço a função Storage Object User somente nesse bucket. Configurar retenção de versões e recuperação conforme as regras institucionais. Cada salvamento substitui o objeto inteiro. Limitar o número e a idade das versões.
- Enviar o arquivo cifrado para um nome novo, sem sobrescrever objetos existentes. Conferir tamanho e integridade do arquivo de retorno. Configurar DATA_PROVIDER=gcs, GCS_BUCKET apenas com o nome do bucket e DATA_FILE com o nome do arquivo terminado em .bin. Manter DATA_KEY. Remover o token GitHub do serviço quando ele não for mais usado.
- A aplicação usa a identidade do Cloud Run. As [precondições de geração](https://docs.cloud.google.com/storage/docs/request-preconditions) bloqueiam gravações sobre revisões divergentes. Se houver conflito, atualizar antes de repetir.
- Conferir revisão, chamados, usuários, projetos, anexos e histórico antes de liberar. Na reversão, parar a nova instância, preservar as alterações posteriores à migração e reconciliá-las antes de voltar à anterior. Nunca iniciar dois servidores de escrita.
- O utilitário server/transfer.mjs serve apenas para importar uma cópia local cifrada para um arquivo novo do GitHub privado. Não é necessário na migração de GitHub para Google.

## Aceite e operação assistida

1. Rodar `node --test tests/*.test.mjs` com Node 24. Os testes de nuvem, Gmail e Drive usam simulações. Para a interface, usar Chrome com Playwright e definir LIBS para uma pasta com as bibliotecas JavaScript referenciadas nos formulários. Executar `node tests/ui.cjs` em ambiente isolado.
2. Em dois computadores de redes diferentes, abrir o mesmo endereço com perfis distintos. Criar uma despesa e um pagamento fictícios. Verificar atualização sem recarregar, filtro C2, exportação Excel e bloqueio para diretoria não autorizada.
3. Conferir os três arquivos do ZIP, pastas no Drive e recebimento na caixa do solicitante e da DAF. Usar destinatários controlados e autorização expressa. Validar aprovação com BPO inativo e depois com BPO autorizado. Conferir recusa pelo BPO, entrega do motivo e limite de uma correção.
4. Reiniciar o serviço e conferir persistência. A sessão fica em memória e exige novo login após reinício. Não dividir tráfego entre revisões. Verificar reconexão, rascunhos, falhas de envio e retomada sem duplicação.
5. Registrar protocolo, horário, versão, resultado e responsável por cada cenário. Não incluir tokens, anexos financeiros ou senhas no registro de suporte.
6. Monitorar crescimento e latência. O adaptador GitHub limita o arquivo cifrado a 70 MB. Anexos e rascunhos afetam o tamanho. Planejar a separação dos anexos da base antes desse limite. Falha ao salvar exige conferir o controle antes de novo envio.
