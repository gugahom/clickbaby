#!/usr/bin/env bash
# QUEM APROVOU AS MIGRATIONS PENDENTES — o passo "Aprovação" do fluxo Publicar
# (.github/workflows/publicar.yml, 01/12/2026).
#
# Escreve `aprovado=true|false` em $GITHUB_OUTPUT e uma linha no resumo. Nunca
# falha: toda dúvida vira "não aprovado", e quem para o fluxo é o passo seguinte.
#
#   * Execução pelo BOTÃO (workflow_dispatch): vale a caixa "Aplicar as
#     migrations pendentes".
#   * PUSH na main: vale se este commit é o MERGE de um PR com a etiqueta
#     `migration` E toda migration pendente foi ACRESCENTADA por esse PR. A
#     segunda condição é o que impede um PR com etiqueta de aprovar, de carona,
#     uma migration que chegou à main por outro caminho.
#
# Entradas (o Actions já fornece as do GitHub):
#   GITHUB_EVENT_NAME, GITHUB_REPOSITORY, GITHUB_SHA, GITHUB_OUTPUT,
#   GITHUB_STEP_SUMMARY, GH_TOKEN
#   APLICAR             a caixa do botão ("true" quando marcada)
#   PENDENTES_ARQUIVO   a lista de migrations pendentes, uma por linha
#                       (padrão: pendentes.txt, escrito pelo passo do dry-run)
#   ETIQUETA            padrão: migration
#
# Para testar localmente, contra um PR real e sem escrever nada:
#   GITHUB_EVENT_NAME=push GITHUB_REPOSITORY=dono/repo GITHUB_SHA=<merge> \
#   GITHUB_OUTPUT=/dev/stdout GITHUB_STEP_SUMMARY=/dev/stdout \
#   PENDENTES_ARQUIVO=lista.txt bash scripts/aprovacao-das-migrations.sh

set -u

ETIQUETA="${ETIQUETA:-migration}"
PENDENTES_ARQUIVO="${PENDENTES_ARQUIVO:-pendentes.txt}"

aprovar() {
  echo "aprovado=true" >> "$GITHUB_OUTPUT"
  printf '\n%s\n' "$1" >> "$GITHUB_STEP_SUMMARY"
  exit 0
}

recusar() {
  echo "aprovado=false" >> "$GITHUB_OUTPUT"
  printf '\n%s\n' "$1" >> "$GITHUB_STEP_SUMMARY"
  exit 0
}

if [ "${GITHUB_EVENT_NAME:-}" = "workflow_dispatch" ]; then
  [ "${APLICAR:-}" = "true" ] && aprovar "Aprovado pelo botão (Run workflow com **Aplicar as migrations pendentes**)."
  recusar "Execução pelo botão sem **Aplicar as migrations pendentes** marcado."
fi

[ "${GITHUB_EVENT_NAME:-}" = "push" ] || recusar "Evento \`${GITHUB_EVENT_NAME:-?}\` não aprova migration."
[ -s "$PENDENTES_ARQUIVO" ] || recusar "A lista de migrations pendentes não chegou a este passo."

# O PR cujo MERGE é este commit. Um PR aberto também tem merge_commit_sha (o
# merge de teste), mas esse commit nunca é o topo da main.
if ! pr=$(gh api "repos/$GITHUB_REPOSITORY/commits/$GITHUB_SHA/pulls" \
            --jq "[.[] | select(.merge_commit_sha == \"$GITHUB_SHA\" and .merged_at != null)
                       | select(any(.labels[]; .name == \"$ETIQUETA\"))][0].number // empty"); then
  recusar "Não deu para consultar no GitHub o PR deste commit."
fi
[ -n "$pr" ] || recusar "Este push não é o merge de um PR com a etiqueta \`$ETIQUETA\`."

if ! acrescentados=$(gh api "repos/$GITHUB_REPOSITORY/pulls/$pr/files" --paginate \
                       --jq '.[] | select(.status == "added") | .filename'); then
  recusar "Não deu para listar os arquivos do PR #$pr."
fi

fora=""
while IFS= read -r migration; do
  [ -n "$migration" ] || continue
  printf '%s\n' "$acrescentados" | grep -qxF "supabase/migrations/$migration" || fora="$fora $migration"
done < "$PENDENTES_ARQUIVO"

[ -z "$fora" ] || recusar "O PR #$pr tem a etiqueta, mas não acrescentou estas migrations pendentes:$fora"

aprovar "Aprovado pelo merge do PR #$pr, com a etiqueta \`$ETIQUETA\`."
