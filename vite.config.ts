import { fileURLToPath, URL } from 'node:url'
import { mkdirSync, writeFileSync } from 'node:fs'
import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

// O app vive sob /quadro/ para deixar a raiz livre para uma landing futura.
// Tres coisas precisam concordar, e estao comentadas uma na outra:
//   - `base`, para o HTML apontar os assets para /quadro/assets/...
//   - `outDir`, para o build sair ja dentro de dist/quadro/
//   - o `basename` do React Router, em src/app/router.tsx
const BASE = '/quadro/'

/**
 * As rotas do app, uma por linha do dist/_redirects.
 *
 * O PRIMEIRO TRECHO de cada `path` do router (src/app/router.tsx). Rota nova de
 * primeiro nivel entra AQUI tambem -- esquecer nao quebra nada no uso normal,
 * mas abrir o endereco direto (link colado, F5) da 404.
 */
const ROTAS_DO_APP = [
  'login',
  'perfil',
  'equipe',
  'relatorios',
  'despesas',
  'calendario',
  'comercial',
]

/**
 * Escreve dist/_redirects depois do build.
 *
 * Precisa ficar na RAIZ do diretorio publicado, e o outDir e dist/quadro -- ou
 * seja, fora do alcance de public/, que o Vite copia para dentro do outDir.
 * Dai o plugin em vez de um arquivo estatico.
 *
 * As regras existem porque /quadro/calendario nao e um arquivo: sem elas o Pages
 * devolve 404 ao abrir o endereco direto ou dar F5. A raiz fica de fora de
 * proposito, para a landing poder ocupa-la depois.
 *
 * POR QUE UMA LISTA E NAO `/quadro/*` (24/11/2026). A regra era
 * `/quadro/* /quadro/index.html 200`, e o Cloudflare a JOGAVA FORA em silencio
 * ("Infinite loop detected": ele tira o `index.html` do destino, e /quadro/ casa
 * de novo com /quadro/*) -- o deploy nao avisa, so o `wrangler pages dev`. Toda
 * rota de dentro dava 404 ao abrir direto, em producao, desde sempre.
 * Trocar o destino por `/quadro/` acaba com o loop e cria um defeito pior: o
 * curinga pega tambem os ARQUIVOS (as regras valem antes dos assets), e todo JS,
 * CSS e icone passaria a ser respondido com o HTML -- o site inteiro em branco.
 * Com uma regra por rota, os arquivos nao casam com nada. Conferido no
 * `wrangler pages dev`: rotas 200 em HTML, assets com o tipo certo.
 */
function redirectsDoPages() {
  return {
    name: 'clickbaby:redirects-do-pages',
    apply: 'build' as const,
    closeBundle() {
      const regras = ROTAS_DO_APP.flatMap((rota) => [
        `/quadro/${rota} /quadro/ 200`,
        `/quadro/${rota}/* /quadro/ 200`,
      ])
      mkdirSync('dist', { recursive: true })
      writeFileSync('dist/_redirects', `${regras.join('\n')}\n`)
    },
  }
}

/**
 * Recusa buildar producao apontando para o Supabase local.
 *
 * O modo de falha ja aconteceu: `npm run dev:local` escrevia `.env.local`, o
 * Vite carrega esse arquivo em TODO modo (build de producao incluido) e ele
 * vence o `.env`. Resultado: bundle de producao falando com
 * http://127.0.0.1:54321, endereco que nao existe no navegador de quem acessa
 * o site. Build verde, lint verde, app quebrado -- e so se descobre publicando.
 *
 * A causa foi corrigida em scripts/dev-local.mjs, que hoje escreve
 * `.env.development.local` (restrito ao modo de desenvolvimento). Isto e a
 * rede: pega um `.env.local` esquecido na maquina de alguem, ou a proxima
 * variante do mesmo erro.
 *
 * Checa o VALOR da variavel, nao o texto do bundle: o bundle contem
 * "127.0.0.1" legitimamente, tanto de dependencia quanto do nosso proprio
 * src/lib/supabase.ts, que compara a URL para desenhar o selo LOCAL/REMOTO.
 */
function exigirSupabaseRemoto(url: string | undefined) {
  if (!url) {
    throw new Error(
      `VITE_SUPABASE_URL nao definida.

Esta mensagem aparece no log do build, e quase sempre em UM destes dois casos:

1. LOCAL -- nao existe .env. Ele e gitignorado de proposito; copie o
   .env.example e preencha.

2. CLOUDFLARE PAGES -- a variavel esta no lugar errado, ou o deploy e mais
   velho que ela.

   O Vite EMBUTE o valor no bundle em tempo de BUILD. Variavel de runtime
   (a lista que o Workers/Pages usa para o codigo em execucao) nunca chega
   aqui: quando o site roda, o build ja aconteceu ha muito tempo. As duas
   listas convivem na mesma tela e tem nomes parecidos -- e essa e a
   confusao que da nesta mensagem.

   Ela precisa estar nas variaveis de BUILD, no ambiente Production
   (Preview e uma lista separada; preencher so uma faz o deploy de branch
   quebrar e o de main passar, ou o contrario).

   E depois REIMPLANTE. Adicionar variavel nao dispara build sozinha: o
   ultimo deploy verde continua servindo o bundle antigo, e a tela fica
   "atrasada" sem nenhum erro visivel.

Ver docs/deploy.md.`,
    )
  }
  if (url.includes('127.0.0.1') || url.includes('localhost')) {
    throw new Error(`Build de producao apontando para o Supabase LOCAL (${url}).

Algum .env.local ou .env.production.local esta vencendo o .env.
Apague-o e rode de novo. Ver scripts/dev-local.mjs.`)
  }
}

// https://vite.dev/config/
export default defineConfig(({ command, mode }) => {
  // Prefixo '' de proposito: assim o loadEnv devolve tambem o que veio do
  // process.env, que e como a variavel chega no Cloudflare (la nao ha .env --
  // ele e gitignorado). Com o prefixo padrao 'VITE_' funcionaria igual; o ''
  // esta aqui para o dia em que uma variavel sem prefixo precisar ser lida.
  const env = loadEnv(mode, process.cwd(), '')

  if (command === 'build') {
    exigirSupabaseRemoto(env.VITE_SUPABASE_URL)
    // Uma linha no log do build dizendo para ONDE este bundle vai falar.
    // Sem ela, descobrir que um deploy saiu apontando para o lugar errado
    // exige baixar o bundle e procurar dentro -- foi o que precisou ser feito
    // uma vez. So o host: a anon key nao entra em log nem sendo publica.
    console.log(`[clickbaby] build apontando para ${new URL(env.VITE_SUPABASE_URL!).host}`)
  }

  // PORT MANDA, QUANDO VEM (22/09/2026). O Vite ignora essa variavel sozinho --
  // ela e convencao de CRA --, e quem a define e quem hospeda o dev server (o
  // painel do Claude Code, por exemplo) esperando que ele obedeca. Sem isto o
  // Vite via a 5173 ocupada, pulava para a 5174 por conta propria, e quem
  // chamou ficava batendo numa porta vazia. Sem PORT, nada muda.
  const porta = Number(process.env.PORT)

  return {
    base: BASE,
    // A hora do build, que a tela mostra como "versão" -- ver src/lib/versao.ts.
    define: { __FEITO_EM__: JSON.stringify(new Date().toISOString()) },
    ...(Number.isInteger(porta) && porta > 0
      ? { server: { port: porta, strictPort: true } }
      : {}),
    build: {
      outDir: 'dist/quadro',
      emptyOutDir: true,
    },
    plugins: [react(), tailwindcss(), redirectsDoPages()],
    resolve: {
      alias: {
        '@': fileURLToPath(new URL('./src', import.meta.url)),
      },
    },
  }
})
