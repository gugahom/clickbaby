-- =============================================================================
-- O "EDITAR CASO" TAMBÉM TIRA O NEW BORN E O FOTO/LIVRO (30/11/2026, pedido do gestor)
-- =============================================================================
--
-- "Ela fez um downgrade do pacote. Desistiu do fotolivro. Eu consigo alterar o
-- pacote, mas não consigo excluir o fotolivro (…) Quero que tenha essa
-- possibilidade, da gente fazer também os downgrades do pacote."
--
-- Até aqui os dois adicionais SÓ MARCAVAM no "Editar caso" (20260930192224): a
-- caixa ficava presa e a tela dizia "dispense na seção". O motivo continua de
-- pé — a etapa pode ter trabalho feito —, mas a desistência é uma venda que
-- mudou, e quem a registra é quem mexe na venda, no mesmo formulário.
--
-- O QUE MUDA, e só em `editar_caso` (mesma assinatura, os privilégios ficam):
--
--   * DESMARCAR DISPENSA a etapa (`dispensar_etapa`, com o motivo "desistência"),
--     e o New Born também desliga `casos.click_home` — é ela que põe o
--     "+ NEW BORN" no título do Google, e a trigger `marcar_caso_para_o_google`
--     já leva a mudança para lá. Sem isso o título voltaria a marcar o adicional
--     no ciclo seguinte do sync.
--   * O QUE JÁ FOI ENTREGUE NÃO SE TIRA: etapa concluída é trabalho que
--     aconteceu, e a recusa diz isso por extenso. `dispensar_etapa` já recusa,
--     mas com uma frase sobre "reabrir" que aqui não serve.
--   * O FOTO/LIVRO DO PACOTE NÃO SE TIRA: no MASTER + ÁLBUM ele é o produto. O
--     downgrade de verdade é trocar o pacote e, aí sim, desmarcar.
--   * MARCAR DE NOVO TRAZ DE VOLTA a etapa dispensada (`reabrir_etapa`), em vez
--     de deixar o caso com o adicional marcado e a etapa sumida: as duas criações
--     (a trigger do New Born e `adicionar_etapa`) não criam a segunda.
--
-- Quem pode continua igual: `eh_adm()`, como sempre foi editar o caso.
-- =============================================================================

create or replace function public.editar_caso(
  p_caso_id        uuid,
  p_mae_nome       text,
  p_bebe_nome      text,
  p_pacote_id      uuid,
  p_maternidade_id uuid,
  p_previsao_em    timestamptz,
  p_click_home     boolean default false,
  p_sem_hora       boolean default false,
  p_cesarea_em     timestamptz default null,
  p_observacao     text default null,
  p_fotolivro      boolean default false,
  p_dpp            date default null
)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_pessoa_id uuid;
  v_caso      public.casos%rowtype;
  v_mae       text := upper(btrim(coalesce(p_mae_nome, '')));
  v_bebe      text := nullif(upper(btrim(coalesce(p_bebe_nome, ''))), '');
  v_click     boolean := coalesce(p_click_home, false);
  v_livro     boolean := coalesce(p_fotolivro, false);
  v_campos    text[] := '{}';
  v_sem_hora  boolean := coalesce(p_sem_hora, false);
  v_previsao  timestamptz := public.previsao_do_dia(p_previsao_em, coalesce(p_sem_hora, false));
  v_obs       text := nullif(btrim(coalesce(p_observacao, '')), '');
  v_album         public.caso_etapas%rowtype;
  v_ensaio        public.caso_etapas%rowtype;
  v_livro_no_pacote  boolean;
  v_ensaio_no_pacote boolean;
  v_livro_aberto  boolean;
  v_ensaio_aberto boolean;
begin
  select p.id into v_pessoa_id
  from public.pessoas p
  where p.auth_user_id = auth.uid() and p.ativo;

  if v_pessoa_id is null or not public.eh_adm() then
    raise exception 'Só a gestão, a coordenação, o comercial e o financeiro editam o caso.';
  end if;

  select * into v_caso from public.casos c where c.id = p_caso_id for update;
  if not found then
    raise exception 'Caso não encontrado.';
  end if;

  if v_caso.status_operacional = 'cancelado' then
    raise exception 'Caso cancelado não se edita.';
  end if;

  if v_mae = '' then
    raise exception 'Informe o nome da mãe.';
  end if;

  if strpos(v_mae, '/') > 0 or strpos(coalesce(v_bebe, ''), '/') > 0 then
    raise exception 'O nome não pode ter barra (/).';
  end if;

  if p_previsao_em is null then
    raise exception 'Informe o dia previsto.';
  end if;

  if length(coalesce(v_obs, '')) > 4000 then
    raise exception 'As observações passam de 4.000 caracteres.';
  end if;

  if not exists (
    select 1 from public.pacotes pc
    where pc.id = p_pacote_id and (pc.ativo or pc.id = v_caso.pacote_id)
  ) or not exists (
    select 1 from public.maternidades m
    where m.id = p_maternidade_id and (m.ativo or m.id = v_caso.maternidade_id)
  ) then
    raise exception 'Escolha um pacote e uma maternidade do cadastro.';
  end if;

  if v_bebe is null and v_caso.bebe_nome = 'BEBÊ' then
    v_bebe := v_caso.bebe_nome;
  end if;

  -- As etapas dos dois adicionais, como estão agora. Uma de cada no máximo:
  -- as duas só existem na rodada 1.
  select * into v_album from public.caso_etapas ce
   where ce.caso_id = p_caso_id and ce.tipo = 'album'
   order by ce.rodada limit 1;
  select * into v_ensaio from public.caso_etapas ce
   where ce.caso_id = p_caso_id and ce.tipo = 'click_home'
   order by ce.rodada limit 1;

  v_livro_aberto  := v_album.id is not null and v_album.status <> 'dispensada';
  v_ensaio_aberto := v_ensaio.id is not null and v_ensaio.status <> 'dispensada';

  select exists (
    select 1 from public.pacote_etapas pe
    where pe.pacote_id = p_pacote_id and pe.etapa_tipo = 'album'
  ) into v_livro_no_pacote;
  -- O pacote NEWBORN traz o ensaio: ali ele é o produto, não um adicional.
  select exists (
    select 1 from public.pacote_etapas pe
    where pe.pacote_id = p_pacote_id and pe.etapa_tipo = 'click_home'
  ) into v_ensaio_no_pacote;

  -- O QUE JÁ FOI ENTREGUE NÃO SE TIRA.
  if not v_livro and v_livro_aberto and not v_livro_no_pacote and v_album.status = 'concluida' then
    raise exception 'O Foto/Livro deste caso já foi entregue — não dá para tirá-lo.';
  end if;
  if not v_click and v_ensaio_aberto and not v_ensaio_no_pacote and v_ensaio.status = 'concluida' then
    raise exception 'O New Born deste caso já foi entregue — não dá para tirá-lo.';
  end if;

  if v_mae is distinct from v_caso.mae_nome then v_campos := array_append(v_campos, 'mae_nome'); end if;
  if v_bebe is distinct from v_caso.bebe_nome then v_campos := array_append(v_campos, 'bebe_nome'); end if;
  if p_pacote_id is distinct from v_caso.pacote_id then v_campos := array_append(v_campos, 'pacote_id'); end if;
  if p_maternidade_id is distinct from v_caso.maternidade_id then v_campos := array_append(v_campos, 'maternidade_id'); end if;
  if v_previsao is distinct from v_caso.previsao_em then v_campos := array_append(v_campos, 'previsao_em'); end if;
  if v_sem_hora is distinct from v_caso.previsao_sem_hora then v_campos := array_append(v_campos, 'previsao_sem_hora'); end if;
  if p_cesarea_em is distinct from v_caso.cesarea_em then v_campos := array_append(v_campos, 'cesarea_em'); end if;
  if v_obs is distinct from v_caso.observacao_calendar then v_campos := array_append(v_campos, 'observacao_calendar'); end if;
  if p_dpp is distinct from v_caso.dpp then v_campos := array_append(v_campos, 'dpp'); end if;

  if v_livro and not v_livro_aberto then
    v_campos := array_append(v_campos, 'fotolivro');
  elsif not v_livro and v_livro_aberto and not v_livro_no_pacote then
    v_campos := array_append(v_campos, 'fotolivro_retirado');
  end if;

  -- O New Born "está no caso" pela marca OU pela etapa aberta: a etapa também
  -- nasce da venda no modo comercial do relatório, sem passar pela marca.
  if v_click and not (v_caso.click_home and v_ensaio_aberto) then
    v_campos := array_append(v_campos, 'click_home');
  elsif not v_click and (v_caso.click_home or v_ensaio_aberto) and not v_ensaio_no_pacote then
    v_campos := array_append(v_campos, 'click_home_retirado');
  end if;

  if cardinality(v_campos) = 0 then
    return 'sem_efeito';
  end if;

  update public.casos
     set mae_nome       = v_mae,
         bebe_nome      = v_bebe,
         pacote_id      = p_pacote_id,
         maternidade_id = p_maternidade_id,
         previsao_em    = v_previsao,
         previsao_sem_hora = v_sem_hora,
         cesarea_em     = p_cesarea_em,
         observacao_calendar = v_obs,
         dpp            = p_dpp,
         -- No pacote NEWBORN a marca não se mexe: o ensaio é o pacote.
         click_home     = case when v_ensaio_no_pacote then v_caso.click_home else v_click end
   where id = p_caso_id;

  insert into public.eventos (caso_id, pessoa_id, tipo, payload, ocorrido_em)
  values (
    p_caso_id, v_pessoa_id, 'caso_editado',
    jsonb_build_object(
      'caso_id', p_caso_id,
      'origem', 'calendario',
      'campos', to_jsonb(v_campos),
      'previsao_anterior', v_caso.previsao_em,
      'previsao_nova', v_previsao,
      'sem_hora', v_sem_hora,
      'pacote_anterior', v_caso.pacote_id,
      'pacote_novo', p_pacote_id,
      'maternidade_anterior', v_caso.maternidade_id,
      'maternidade_nova', p_maternidade_id
    ),
    now()
  );

  -- O FOTO/LIVRO: entra, volta ou sai.
  if 'fotolivro' = any (v_campos) then
    if v_album.id is not null then
      perform public.reabrir_etapa(v_album.id, 'Foto/Livro vendido de novo.');
    else
      perform public.adicionar_etapa(p_caso_id, 'album');
    end if;
  elsif 'fotolivro_retirado' = any (v_campos) then
    perform public.dispensar_etapa(v_album.id, 'Desistência do Foto/Livro.');
  end if;

  -- O NEW BORN: a etapa nasce da trigger quando `click_home` liga; se ela já
  -- existia dispensada, a trigger não cria outra, e quem a traz é o reabrir.
  if 'click_home' = any (v_campos) and v_ensaio.id is not null and v_ensaio.status = 'dispensada' then
    perform public.reabrir_etapa(v_ensaio.id, 'New Born vendido de novo.');
  elsif 'click_home_retirado' = any (v_campos) and v_ensaio_aberto then
    perform public.dispensar_etapa(v_ensaio.id, 'Desistência do New Born.');
  end if;

  return 'editado';
end;
$$;

comment on function public.editar_caso(uuid, text, text, uuid, uuid, timestamptz, boolean, boolean, timestamptz, text, boolean, date) is
  'Edita um caso pelo calendário: nomes, pacote, maternidade, previsão (ou só o dia), DPP, observações, New Born e Foto/Livro. Desde 20261130120001 os dois adicionais também SAEM: desmarcar dispensa a etapa (desistência) e o New Born desliga click_home; marcar de novo reabre a etapa dispensada. Etapa já entregue recusa, e o Foto/Livro de um pacote que o traz não sai. Cancelado recusa. Grava caso_editado sem os textos; o Google acompanha pela trigger. Só adm (eh_adm).';
