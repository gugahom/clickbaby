-- =============================================================================
-- A AUTORIZAÇÃO DA MATERNIDADE (10/12/2026, pedido do gestor)
-- =============================================================================
--
-- "No campo de editar caso / novo caso, eu preciso de mais um campo quando for
-- um caso do Hospital das Graças (…) para pôr link. E o nome desse campo vai ser
-- autorização maternidade."
--
-- 1. QUAL MATERNIDADE PEDE É CADASTRO, NÃO CÓDIGO: `maternidades.pede_autorizacao`,
--    ligada aqui para a HNSG. A tela mostra o campo quando a maternidade escolhida
--    tem a marca; a próxima maternidade que passar a exigir é um UPDATE, não um
--    deploy.
--
-- 2. O LINK MORA NUMA TABELA PRÓPRIA (`autorizacoes_da_maternidade`, um por
--    caso), no desenho de `contratos_dos_casos`: o documento tem dados da família
--    (seção 10), e `casos` é lido por toda pessoa ativa pela view do Quadro.
--    Lê quem abre o formulário do caso — atendimento, adm, a tela Comercial e a
--    tela Calendário; escreve quem salva o formulário — atendimento, adm e a tela
--    Comercial, como o contrato.
--
-- 3. O LINK NÃO VAI PARA `eventos`: o evento diz que a autorização foi
--    informada, trocada ou tirada, e mais nada.
--
-- 4. O BANCO NÃO AMARRA O LINK À MARCA DA MATERNIDADE: trocar a maternidade de
--    um caso não apaga um documento que alguém informou. A regra de quando o
--    campo aparece é da tela.
-- =============================================================================

alter table public.maternidades
  add column pede_autorizacao boolean not null default false;

comment on column public.maternidades.pede_autorizacao is
  'O caso desta maternidade leva o link da autorização da maternidade (10/12/2026: a HNSG). O formulário do caso mostra o campo quando a marca está ligada.';

update public.maternidades set pede_autorizacao = true where sigla = 'HNSG';


create table public.autorizacoes_da_maternidade (
  caso_id      uuid primary key references public.casos (id) on delete restrict,
  url          text not null check (url ~* '^https?://\S+$'),
  definido_por uuid not null references public.pessoas (id) on delete restrict,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);

comment on table public.autorizacoes_da_maternidade is
  'O link da autorização da maternidade de cada caso (10/12/2026). Documento com dados da família: legível por atendimento, adm e as telas Comercial e Calendário, fora de eventos e de log. Escrita só por definir_autorizacao_da_maternidade.';

create index autorizacoes_da_maternidade_definido_por_idx
  on public.autorizacoes_da_maternidade (definido_por);

create trigger autorizacoes_da_maternidade_set_updated_at
  before update on public.autorizacoes_da_maternidade
  for each row execute function public.set_updated_at();

alter table public.autorizacoes_da_maternidade enable row level security;

create policy autorizacoes_da_maternidade_select
  on public.autorizacoes_da_maternidade
  for select
  to authenticated
  using (
    (select public.eh_atendimento())
    or (select public.eh_adm())
    or (select public.tem_tela('comercial'))
    or (select public.tem_tela('calendario'))
  );

grant select on public.autorizacoes_da_maternidade to authenticated;


create function public.definir_autorizacao_da_maternidade(p_caso_id uuid, p_url text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_pessoa_id uuid;
  v_url       text := nullif(btrim(coalesce(p_url, '')), '');
  v_antes     text;
begin
  select p.id into v_pessoa_id
  from public.pessoas p
  where p.auth_user_id = auth.uid()
    and p.ativo;

  if v_pessoa_id is null then
    raise exception 'Usuário autenticado não corresponde a nenhuma pessoa ativa.';
  end if;

  if not (public.eh_atendimento() or public.eh_adm() or public.tem_tela('comercial')) then
    raise exception 'Quem informa a autorização da maternidade é o atendimento, a gestão ou quem tem a tela Comercial.';
  end if;

  if not exists (select 1 from public.casos c where c.id = p_caso_id) then
    raise exception 'caso % não encontrado.', p_caso_id;
  end if;

  if v_url is not null and v_url !~* '^https?://\S+$' then
    raise exception 'O link da autorização precisa começar com http:// ou https:// e não ter espaço.';
  end if;

  select a.url into v_antes
  from public.autorizacoes_da_maternidade a
  where a.caso_id = p_caso_id
  for update;

  if v_antes is not distinct from v_url then
    return;
  end if;

  if v_url is null then
    delete from public.autorizacoes_da_maternidade where caso_id = p_caso_id;
  else
    insert into public.autorizacoes_da_maternidade (caso_id, url, definido_por)
    values (p_caso_id, v_url, v_pessoa_id)
    on conflict (caso_id) do update
      set url = excluded.url,
          definido_por = excluded.definido_por;
  end if;

  -- Sem o link: ele abre um documento com dados da família (seção 10).
  insert into public.eventos (caso_id, pessoa_id, tipo, payload, ocorrido_em)
  values (
    p_caso_id, v_pessoa_id,
    case when v_url is null then 'autorizacao_maternidade_removida' else 'autorizacao_maternidade_definida' end,
    jsonb_build_object('trocou', v_antes is not null and v_url is not null),
    now()
  );
end;
$$;

comment on function public.definir_autorizacao_da_maternidade(uuid, text) is
  'Grava, troca ou (em branco) tira o link da autorização da maternidade do caso. O link não vai para eventos. Atendimento, adm ou quem tem a tela Comercial.';

revoke all on function public.definir_autorizacao_da_maternidade(uuid, text) from public;
revoke all on function public.definir_autorizacao_da_maternidade(uuid, text) from anon;
grant execute on function public.definir_autorizacao_da_maternidade(uuid, text) to authenticated;
