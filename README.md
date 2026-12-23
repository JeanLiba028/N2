# Gestão N2

Sistema em português para a escala de suporte N2. O painel mantém o azul da planilha, as cores individuais, as jornadas, a distribuição por plantonista e as abas operacionais. O calendário começa no domingo e exibe seis semanas. A demonstração local e a aplicação conectada usam os mesmos cálculos.

## 1. Abrir no VS Code

Use Node.js 22.12 ou superior com npm. Abra a pasta que contém `package.json` e execute no terminal integrado:

```sh
npm ci
npm run dev
```

Abra o endereço indicado pelo Vite. Nesta máquina, com as dependências já instaladas, também é possível usar `node node_modules/vite/bin/vite.js --host 127.0.0.1`. O projeto usa módulos e requer o servidor de desenvolvimento.

Sem as duas variáveis de ambiente, o servidor de desenvolvimento abre em **Modo local**. Ele lê a cópia local da planilha, se disponível, ou usa `importacao/exemplo.json` com nomes fictícios para o CSC e sem o histórico antigo. Ele grava as edições apenas neste navegador, na chave `n2-preview`. Os registros do protótipo anterior, na chave `gestaoN2Demo`, ficam separados. A demonstração não cria contas nem grava no Supabase. O build de produção exige configuração para entrar e exclui a cópia da planilha do JavaScript público.

O botão **+** inclui um registro. Clique em uma linha, ou selecione-a pelo teclado e pressione Enter, para editar. O administrador pode excluir pelo formulário. Use a rolagem dentro das tabelas em telas menores.

## 2. Criar o banco e o primeiro administrador

1. Crie um projeto novo no [Supabase](https://supabase.com/dashboard). Abra **SQL Editor → New query**, cole o conteúdo completo de `supabase/schema.sql` e execute uma vez. O script transacional pressupõe o ambiente padrão do Supabase, incluindo Auth e a publicação `supabase_realtime`.
2. Em **Authentication → Providers**, habilite o login por e-mail e senha. Desabilite a inscrição pública se o acesso for apenas por convite. Em **URL Configuration**, defina **Site URL** com a página inicial que receberá os convites e inclua cada endereço completo de retorno em **Redirect URLs**, por exemplo `http://127.0.0.1:5173/` e, posteriormente, a URL HTTPS de produção com barra final. Configure SMTP para enviar mensagens à equipe.
3. Em **Authentication → Users → Add user**, crie a sua própria conta com um e-mail real, defina uma senha exclusiva no painel e confirme o e-mail. Copie o UUID da conta. Um gatilho cria o perfil inicialmente inativo.
4. No SQL Editor, substitua o UUID e o nome pelos seus dados. Execute e confira que uma única linha voltou com seu e-mail e o papel correto.

```sql
update public.perfis
set nome = 'Seu nome', papel = 'administrador', ativo = true
where id = 'COLE_AQUI_O_UUID_DA_CONTA'::uuid
returning id, email, papel, ativo;
```

5. Copie `.env.example` para `.env.local` na raiz. Preencha `VITE_SUPABASE_URL` com a URL do projeto e `VITE_SUPABASE_PUBLISHABLE_KEY` com a chave pública publishable ou anon do mesmo projeto. Reinicie o Vite e entre com sua conta. As variáveis VITE são públicas. O arquivo local é ignorado pelo Git e a configuração recusa chaves privadas nesse campo.
6. Em **Database → Publications**, confira se `public.sincronizacao` está em `supabase_realtime`. Cada alteração confirmada atualiza esse sinal. Os clientes recebem o aviso e consultam os dados com as próprias políticas de acesso. A reconexão, a volta à aba e uma verificação a cada minuto recuperam avisos perdidos. Os dados das linhas excluídas ficam no log restrito.

Referências do Supabase sobre [segurança por linha](https://supabase.com/docs/guides/database/postgres/row-level-security), [mudanças no Postgres](https://supabase.com/docs/guides/realtime/postgres-changes) e [recuperação de senha](https://supabase.com/docs/reference/javascript/auth-resetpasswordforemail).

## 3. Habilitar os convites e gerenciar a equipe

Na raiz do projeto, com npm e acesso à conta do Supabase, autentique a CLI e publique a função. Substitua o identificador pelo Project Reference do painel.

```sh
npx supabase login
npx supabase functions deploy convidar --project-ref SEU_PROJECT_REF --no-verify-jwt
```

A função faz a verificação do token diretamente no Auth com `getUser`, confere o perfil ativo de administrador e só então usa a credencial administrativa que o Supabase fornece no servidor para enviar o convite. Isso permite usar as chaves de assinatura atuais. O perfil é ativado com a sessão do administrador sob RLS. Se o convite tiver sido enviado e a ativação falhar, complete a edição em **Usuários**. [Autenticação de funções](https://supabase.com/docs/guides/functions/auth) e [convites](https://supabase.com/docs/reference/javascript/auth-admin-inviteuserbyemail).

1. Em **Usuários → +**, informe nome, e-mail e perfil. A pessoa abre o link recebido e define a própria senha na URL principal.
2. Use **Editar** para alterar nome, papel e situação. A desativação bloqueia o acesso aos dados pelo banco, inclusive com sessão ainda válida. A conta do Auth é preservada para reativação. Cada administrador gerencia outras contas. Para mudar o próprio papel, solicite a outro administrador.
3. Para recuperar a senha, saia, selecione **Esqueci minha senha**, informe o e-mail e abra o link mais recente. Defina uma nova senha e teste um novo login.

| Acesso | Consultar escalas e histórico | Incluir e alterar dados | Excluir dados | Importar, ver auditoria e gerenciar contas |
| --- | --- | --- | --- | --- |
| Administrador | Sim | Sim | Sim | Sim |
| Editor | Sim | Sim | Não | Não |
| Visualizador | Sim | Não | Não | Não |
| Desativado | Não | Não | Não | Não |

A escala histórica é somente para consulta após a importação. O log guarda autor, e-mail, instante, tabela, ação e valores anteriores e novos. **Auditoria** mostra as últimas 100 ações. Operações externas executadas diretamente pelo SQL Editor podem aparecer sem UUID de usuário. Os eventos de autenticação ficam nos logs do Auth.

## 4. Importar os dados

1. Como administrador, clique em **Escala → Importar**. Para iniciar um banco vazio, escolha `importacao/planilha.json`, extraído das seis abas em 23/12/2026. O arquivo completo contém dados pessoais e fica fora do Git. Use a cópia local fornecida com o projeto ou escolha `importacao/exemplo.json` para testar em um banco de demonstração.
2. Confira a prévia e confirme. A carga completa tem 107 linhas, incluindo 5 colaboradores com horários, 54 plantões, 11 feriados, 13 registros CSC, 4 rodízios, 5 funções e 15 linhas históricas. Férias e folgas manuais começam vazias. O JSON pode ser importado de novo. As chaves já existentes são ignoradas e o sistema informa a quantidade inserida.
3. Para acrescentar dados do modelo original, baixe **Escala 2026** como CSV UTF-8, sem deslocar os blocos de células. O leitor usa B9:D75 para domingos, B77:D85 para sábados, F9:H13 para colaboradores, J9:L21 para feriados e B91:C em diante para o CSC. As folgas automáticas são recalculadas. Datas brasileiras de um ou dois dígitos são aceitas.
4. Uma escala com a mesma data já cadastrada é preservada, mesmo se o plantonista estiver vazio. Para substituir a atribuição, edite a linha na tela. Um erro de formato ou de vínculo interrompe a operação. A gravação no banco é transacional. Mudanças no Google Sheets após a extração exigem nova importação ou edição. A sincronização automática ocorre entre clientes do mesmo banco.

## 5. Regras conferidas na planilha

- **Escala 2026** procura as datas mais próximas a partir de hoje, inclusive, no fuso de Brasília. O próximo domingo pode estar sem responsável. A próxima folga usa a coluna calculada. Feriados sem pessoa contam como “Definir”.
- Para Ana, teste terça, quinta e sexta anteriores ao domingo. Para os demais, sexta, quinta e terça. Pule os feriados e mostre “Revisar” se as três datas estiverem ocupadas. Jean tem a regra “sem plantão” e fica fora do placar. A preferência fica no cadastro de horário. A ausência de responsável deixa a folga vazia.
- O placar conta domingos, as duas posições de sábado e feriados por pessoa. A maior soma corresponde à barra cheia. Plantões e folgas automáticas que coincidam com férias do colaborador recebem um alerta. O CSC é independente.
- **Funções e Rodízio** mantém os dois postos de Telegram, Cargo/Portabilidade, Cargo/Redmine e as cinco descrições. As semanas preservam o texto original sem inferir um ano.
- **Ferias** impede início de sexta a domingo e intervalos sobrepostos, inclusive nas datas-limite. Como o arquivo cita o vencimento sem fornecer o campo, o sistema pede a data e compara com o início das férias. Essa interpretação pode ser revista pela equipe.
- **Registro de Folgas** conta os lançamentos manuais, os três tipos e os dias inteiros. Os períodos permitidos são Dia Inteiro, Manhã e Tarde. **Calendário Visual** reúne as duas origens de folgas, os plantões, os sábados e os feriados. A seleção inclui 2026 e 2027 e permite navegar para outros anos.
- A sexta aba estava oculta. Seus registros de 2024 e da virada do ano ficam em **Histórico**, fora dos cálculos atuais. A exportação não indicou filtros automáticos de tabela. A tela inclui um filtro adicional por plantonista.

## 6. Publicar

### GitHub Pages

Para evitar uma segunda publicação automática da raiz, o proprietário pode escolher **GitHub Actions** em **Settings → Pages → Build and deployment → Source**. Enquanto a origem for a branch, o fluxo aguarda a publicação padrão terminar antes de enviar o site compilado. O fluxo em `.github/workflows/pages.yml` testa o projeto, compila com `npm run build:pages` e publica somente `dist/` em [Gestão N2](https://jeanliba028.github.io/N2/). O caminho base é `/N2/`.

Sem variáveis, essa publicação usa exclusivamente `importacao/exemplo.json` em demonstração de leitura. Para habilitar a autenticação real, cadastre `VITE_SUPABASE_URL` e `VITE_SUPABASE_PUBLISHABLE_KEY` em **Settings → Secrets and variables → Actions → Variables**. Inclua `https://jeanliba028.github.io/N2/` nos redirecionamentos do Supabase e use esse endereço como Site URL se for o site principal. Execute **Actions → Publicar Gestão N2 → Run workflow** depois de alterar as variáveis. Cada push na main também inicia a publicação.

### Outras hospedagens

1. Execute `npm test` e `npm run build` com as variáveis públicas configuradas. Confira a versão de produção com `npm run preview`. Adicione sua URL às URLs permitidas para testar a recuperação.
2. Para publicação estática, envie apenas o conteúdo de `dist/` para a raiz do domínio HTTPS. No Netlify, por exemplo, use o envio manual da pasta `dist`. Se a hospedagem estiver ligada ao repositório privado, use Node 22.12 ou superior, comando `npm run build`, saída `dist` e as duas variáveis públicas nas configurações de build.
3. Atualize **Site URL** para a URL principal publicada e inclua cada endereço HTTPS em **Redirect URLs**. Em cada site adicional, compile com o mesmo par URL/chave. Um novo build é necessário sempre que essas variáveis mudarem.
4. Abra a página em janela privada. Deve aparecer o login. Uma mensagem de configuração indica que as variáveis estavam ausentes durante a compilação.

## 7. Conferência após a publicação

- Faça login com a conta administradora e convide um editor e um visualizador. Teste também a recuperação de senha com um e-mail que você controla.
- Abra duas sessões independentes, por exemplo editor no computador e visualizador no celular. Confira **Ao vivo** nas duas. Cadastre uma folga de teste como editor, depois altere o período. Confira a linha, os totais e o calendário na outra sessão sem recarregar.
- O visualizador deve ver os dados sem ações de edição. O editor não deve ter acesso à exclusão, importação, usuários ou auditoria. Desative o editor como administrador e confira o bloqueio na sessão aberta. Reative para repetir.
- Exclua a folga de teste como administrador. Confira o desaparecimento nas demais sessões e os três eventos em **Auditoria**, com autor e valores. Se o indicador ficar em “Reconectando”, confira a publicação e a conexão WebSocket.
- Com a carga inicial, confira o placar de Hugo, Leonardo, Ana e Felipe, respectivamente 5, 4, 5 e 3. Confira também os 9 feriados pendentes entre 11 e a folga de Leonardo em 24/12/2026 por causa do Natal.
