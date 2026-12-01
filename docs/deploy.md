# Deploy — Cloudflare Pages

O app é publicado em **`/quadro`**, com a raiz (`/`) reservada para uma landing
futura. Não há nada na raiz hoje: quem acessar `/` recebe 404 até a landing
existir, e isso é intencional.

## Como o caminho `/quadro` se sustenta

Três lugares precisam concordar. Se um mudar sozinho, o app quebra de um jeito
que só aparece depois de publicar:

| onde | o quê | para quê |
| --- | --- | --- |
| `vite.config.ts` → `base` | `/quadro/` | o HTML aponta os assets para `/quadro/assets/...` |
| `vite.config.ts` → `build.outDir` | `dist/quadro` | o build sai já no subdiretório certo |
| `src/app/router.tsx` → `basename` | `/quadro` | as rotas do React Router absorvem o prefixo |

Por causa do `basename`, os caminhos declarados no router são **relativos** a
ele: a rota índice é o Quadro (`/quadro`) e `/fila` é a Fila (`/quadro/fila`).
Não existe uma rota `'/quadro'` no arquivo — ela viraria `/quadro/quadro`.

O `dist/_redirects` (escrito por um plugin no `vite.config.ts`, porque precisa
ficar na raiz do publicado e o `outDir` é `dist/quadro`) tem duas linhas por rota
do app, a partir da lista `ROTAS_DO_APP`:

```
/quadro/calendario /quadro/ 200
/quadro/calendario/* /quadro/ 200
```

Sem elas, o Pages devolve 404 em qualquer rota que não seja a inicial, ao abrir
o endereço direto ou dar F5. A raiz fica de fora de propósito, para a landing
poder ocupá-la depois. **Rota nova de primeiro nível entra na lista.**

**Não volte para `/quadro/*`** (24/11/2026). `/quadro/* /quadro/index.html 200`
foi a regra até essa data, e o Cloudflare a ignorava em silêncio como loop
infinito: nenhum endereço de dentro abria direto, em produção. Com destino
`/quadro/` o loop some, mas o curinga passa a pegar os arquivos (as regras valem
antes dos assets) e todo JS e CSS volta como HTML. Para conferir uma mudança no
`_redirects`, rode o build e `npx wrangler pages dev dist`: o aviso de regra
inválida só aparece ali, nunca no deploy.

## Configuração no Cloudflare

O `wrangler.toml` já declara o diretório de saída. No painel, ou na criação do
projeto:

| campo | valor |
| --- | --- |
| Build command | `npm run build` |
| Build output directory | `dist` |

Atenção ao output: é `dist`, **não** `dist/quadro`. O app fica no subdiretório,
mas o que se publica é a raiz — senão o `_redirects` não é lido e o caminho
`/quadro` some.

### Variáveis de ambiente

Precisam existir no ambiente de build do Cloudflare, porque o Vite as embute no
bundle em tempo de build (não são lidas em runtime):

- `VITE_SUPABASE_URL`
- `VITE_SUPABASE_ANON_KEY`

Os valores são os mesmos do `.env` local (que aponta para o remoto). A anon key
ir para o bundle é esperado e seguro: ela é pública por definição, e o que
protege os dados é a RLS mais os GRANTs — auditados por `npm run seguranca`.

**Nunca** configure a `service_role key` aqui. Ela não é usada pelo frontend e
vazaria para qualquer visitante.

Se `VITE_SUPABASE_URL` faltar, o build **falha** com mensagem explícita, em vez
de publicar um app que não fala com banco nenhum.

## Quem publica: o fluxo "Publicar" do GitHub (desde 14/10/2026)

**O Cloudflare não constrói mais sozinho a cada merge.** Em 13/10/2026 o PR #121
entrou na main, o Cloudflare publicou a tela nova na hora, e a migration dela
ainda não estava no banco: o Quadro ficou fora do ar até o `db push` manual. Por
isso a publicação passou para `.github/workflows/publicar.yml`, que só põe o
front no ar quando o banco já tem as migrations dele.

**A cada push na main:**

1. O fluxo roda `supabase db push --dry-run` contra o remoto.
2. **Nenhuma migration pendente** → constrói e publica o front. Pronto.
3. **Há migration pendente e o PR tem a etiqueta `migration`** (desde
   01/12/2026) → o MERGE é a aprovação: o fluxo aplica a migration, publica o
   front e roda `npm run seguranca`, sozinho e nessa ordem. A etiqueta só vale
   para o PR daquele merge e só para as migrations que ele ACRESCENTOU — uma
   migration pendente que veio de outro lugar não passa de carona. A lógica é
   `scripts/aprovacao-das-migrations.sh`.
4. **Há migration pendente sem a etiqueta** → o fluxo **para em vermelho**, com a
   lista no resumo da execução, e o front **não** vai ao ar (o site segue na
   versão anterior, que funciona com o banco atual). O GitHub manda e-mail.
   Quem aprova lê o SQL no PR e vai em **Actions → Publicar → Run workflow**,
   marca **"Aplicar as migrations pendentes"** e roda.

A aprovação continua humana, como sempre foi (CLAUDE.md, seções 11 e 12): quem
mergeia um PR com a etiqueta leu o SQL nele, e o botão continua para o resto.
**Quem abre o PR com migration põe a etiqueta**; sem ela, o merge cai no caminho
antigo (vermelho e botão), que é o lado seguro. Até 30/11 só existia o botão, e
todo merge com migration ficava vermelho — o alarme tinha virado rotina.
Subir a migration à mão, do jeito antigo, também vale: depois dele, um "Run
workflow" sem marcar nada só publica o front.

**Edge Functions continuam fora** deste fluxo: deploy manual, só quando mudam
(`npx supabase functions deploy <nome>`). Se uma função nova depender de uma
migration, suba a migration primeiro.

### Configuração, uma vez só

No **GitHub** (Settings → Secrets and variables → Actions):

| tipo | nome | valor |
| --- | --- | --- |
| secret | `SUPABASE_ACCESS_TOKEN` | token pessoal do Supabase (Account → Access Tokens) |
| secret | `SUPABASE_DB_PASSWORD` | a senha do banco do projeto |
| secret | `CLOUDFLARE_API_TOKEN` | token com a permissão **Cloudflare Pages: Edit**, e só ela |
| secret | `CLOUDFLARE_ACCOUNT_ID` | o id da conta — o mesmo valor do `R2_ACCOUNT_ID` do backup |
| variable | `SUPABASE_PROJECT_REF` | `opfplextlmakxsxcufey` |
| variable | `VITE_SUPABASE_URL` | o mesmo do `.env` |
| variable | `VITE_SUPABASE_ANON_KEY` | o mesmo do `.env` (é pública por definição) |

No **Cloudflare** (Workers & Pages → clickbaby → Settings → Build → Branch
control): **desligar "Enable automatic production branch deployments"**. Sem
isso os dois publicam, e o do Cloudflare volta a chegar antes da migration.
Os *previews* de branch podem ficar ligados — não tocam o domínio —, mas eles
também falam com o banco de produção, então uma tela que depende de migration
nova aparece quebrada no preview até ela subir.

**Desligue no Cloudflare só depois de o primeiro "Run workflow" publicar com
sucesso** — assim os segredos estão provados antes de a porta antiga fechar.

## A armadilha que já mordeu

`npm run dev:local` escreve um arquivo de ambiente apontando para o Supabase do
Docker. Ele se chamava `.env.local` — e o Vite carrega `.env.local` em **todo**
modo, build de produção incluído, com precedência sobre o `.env`.

Resultado: numa máquina que já tinha rodado `dev:local`, o `npm run build`
gerava um bundle de produção falando com `http://127.0.0.1:54321`. Build verde,
lint verde, app quebrado para todo mundo que não fosse a máquina que buildou.

Duas correções, e as duas importam:

1. O arquivo passou a ser `.env.development.local`, restrito ao modo de
   desenvolvimento (`scripts/dev-local.mjs`).
2. O `vite.config.ts` recusa buildar produção se `VITE_SUPABASE_URL` apontar
   para `127.0.0.1` ou `localhost` — rede para um `.env.local` esquecido, ou
   para a próxima variante do mesmo erro.

A checagem olha o **valor da variável**, não o texto do bundle: o bundle contém
`127.0.0.1` legitimamente, tanto de dependência quanto do nosso
`src/lib/supabase.ts`, que compara a URL para desenhar o selo LOCAL/REMOTO.

## Testar o build antes de publicar

```
npm run build
npx vite preview
```

O preview sobe em `http://localhost:4173/quadro/` e serve o build real, contra o
Supabase remoto. Vale conferir três coisas: a tela carrega, navegar para a Fila
muda a URL para `/quadro/fila`, e recarregar nessa URL continua funcionando.

---

## Quando produção não muda depois de um merge

O sintoma é sempre o mesmo — "mergeei e o site continua igual" — e as causas
são poucas. Verifique nesta ordem, que vai da mais provável para a menos.

### 1. O deploy realmente aconteceu?

Compare o que está no ar com o que o `main` produz. O nome do arquivo carrega
um hash do conteúdo, então **hash igual significa bundle idêntico**:

```bash
curl -s https://clickbaby.com.br/quadro/ | grep -oE '/quadro/assets/index-[^"]+\.js'
npm run build   # o nome aparece na saída
```

Se batem, produção **é** o `main` e o problema está em outro lugar (dado, sessão,
aba antiga). Se não batem, siga.

### 2. O build falhou por causa da variável de ambiente

É o caso mais comum, e o log diz:

```
VITE_SUPABASE_URL nao definida.
```

O Vite **embute** o valor no bundle em tempo de build. Uma variável de *runtime*
nunca chega lá: quando o site roda, o build já aconteceu. As duas listas moram na
mesma tela do painel e têm nomes parecidos — é daí que vem a confusão.

- A variável tem que estar nas variáveis de **build**.
- **Production** e **Preview** são listas separadas. Preencher só uma faz o
  deploy de branch quebrar e o de `main` passar, ou o contrário.
- **Adicionar variável não dispara build.** O último deploy verde continua
  servindo o bundle antigo, e a tela fica atrasada sem erro nenhum visível.
  Depois de mexer nas variáveis, use *Retry deployment* ou publique de novo.

Desde `fix/build-diz-onde-esta-a-variavel`, todo build verde imprime para onde
ele vai falar:

```
[clickbaby] build apontando para opfplextlmakxsxcufey.supabase.co
```

Se essa linha não aparece no log, o build não chegou até ali.

### 3. Publicar à mão

Não depende do painel nem da integração com o git. Serve para destravar na hora
e para provar que o problema é do gatilho, não do código:

```bash
npm run build
npx wrangler pages deploy dist --project-name=clickbaby --branch=main
```

`dist`, não `dist/quadro` — mesma razão do *Build output directory*: o
`_redirects` mora na raiz do publicado. O `--branch=main` é o que faz o deploy
virar produção; sem ele vira preview, com URL própria e sem tocar o domínio.

O `wrangler` pede login na primeira vez (`npx wrangler login`), e as variáveis
de build **não** se aplicam aqui: quem constrói é a sua máquina, com o seu
`.env`. É por isso que este caminho funciona mesmo com o painel mal configurado —
e por isso ele não corrige a causa.

### 4. O fluxo "Publicar" parou

Desde 14/10/2026 o `main` NÃO constrói sozinho no Cloudflare — de propósito (ver
"Quem publica", acima). Olhe a última execução em **Actions → Publicar**:
vermelha no passo "Parar se há migration…" é migration esperando aprovação;
vermelha em outro passo é segredo faltando ou build quebrado, e o log diz qual.

## Homologação — `homolog.clickbaby.pages.dev` (24/11/2026)

Para testar uma tela em uso real antes de soltá-la para a equipe (começou com o CRM do comercial):
**Actions → Homologação → Run workflow**, com o branch no campo. O fluxo builda o branch e publica
no Cloudflare Pages como prévia fixa (`--branch=homolog`): **https://homolog.clickbaby.pages.dev/quadro**.
O site da equipe não muda.

- **O banco é o da produção.** O fluxo nunca aplica migration; se o branch tiver migration que o
  banco não recebeu, ele para. O caminho é sempre: PR de BANCO pela main e pelo Publicar (tabela nova
  sem tela é inofensiva) e a TELA pela homologação, até ser liberada pela main.
- **Tudo o que se faz lá é de verdade** — lead criado na homologação é lead no banco de produção.
- **Quem entra:** qualquer conta da produção, com login; o endereço só não é divulgado. Para trancar
  de vez, no painel da Cloudflare: Zero Trust → Access → Applications → Add → Self-hosted, domínio
  `homolog.clickbaby.pages.dev`, política "Allow" só com o seu e-mail (gratuito até 50 pessoas).
- **Liberar para a equipe** é mergear o branch da tela na main: o Publicar faz o resto.
