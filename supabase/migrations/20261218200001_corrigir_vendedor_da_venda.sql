-- =============================================================================
-- CORRIGIR QUEM VENDEU (18/12/2026, pedido do gestor)
--
-- "Agora já foi lançada (…) mas eu não sei quem que lançou. Eu queria poder
-- dizer que essa venda aqui é do Gui. Queria ter uma opção de eu corrigir."
--
-- A 20261216000319 deixou a gestão escolher o vendedor NA HORA de lançar. As
-- vendas que já estavam no banco — e as lançadas sem escolher — ficaram no nome
-- de quem digitou, e o único caminho era apagar e lançar de novo. Com as vendas
-- de 2027 sendo passadas a limpo para o relatório mensal, isso vira rotina.
--
-- SÓ O VENDEDOR MUDA. Valor, item e condição continuam sem editar (14/10/2026):
-- um valor errado se corrige apagando e lançando de novo, e o evento de remoção
-- guarda o que era. O vendedor é ATRIBUIÇÃO, não o fato da venda, e o evento
-- daqui guarda o de antes e o de depois (`eventos` é append-only, 3.3).
--
-- QUEM CORRIGE é a gestão (tela Equipe) — a mesma porta de lançar por outra
-- pessoa. Quem RECEBE precisa vender (ativa, com a tela Comercial), como lá.
-- `registrado_por` não muda: quem digitou continua sendo quem digitou.
-- =============================================================================

create function public.corrigir_vendedor_da_venda(p_venda_id uuid, p_vendido_por uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_pessoa_id uuid;
  v_venda     public.vendas_do_caso%rowtype;
begin
  select p.id into v_pessoa_id
  from public.pessoas p
  where p.auth_user_id = auth.uid()
    and p.ativo;

  if v_pessoa_id is null then
    raise exception 'Usuário autenticado não corresponde a nenhuma pessoa ativa.';
  end if;

  if not public.tem_tela('equipe') then
    raise exception 'Corrigir quem vendeu é da gestão (tela Equipe).';
  end if;

  if p_vendido_por is null or not public.pode_receber_lead(p_vendido_por) then
    raise exception 'Essa pessoa não vende: precisa estar ativa e ter a tela Comercial.';
  end if;

  select * into v_venda
  from public.vendas_do_caso v
  where v.id = p_venda_id
  for update;

  if not found then
    raise exception 'Esta venda foi apagada.';
  end if;

  -- O mesmo vendedor: nada a gravar, nem evento.
  if v_venda.vendido_por = p_vendido_por then
    return;
  end if;

  update public.vendas_do_caso
  set vendido_por = p_vendido_por
  where id = p_venda_id;

  -- Ids e o item; o valor nunca (o histórico é lido pela equipe inteira).
  insert into public.eventos (caso_id, pessoa_id, tipo, payload, ocorrido_em)
  values (
    v_venda.caso_id, v_pessoa_id, 'venda_vendedor_corrigido',
    jsonb_build_object(
      'venda_id', p_venda_id,
      'item', v_venda.item,
      'de', v_venda.vendido_por,
      'para', p_vendido_por
    ),
    now()
  );
end;
$$;

comment on function public.corrigir_vendedor_da_venda(uuid, uuid) is
  'Troca quem VENDEU uma linha de venda (o crédito do desempenho). Só a gestão (tela Equipe), e só para quem vende. Valor e item não se editam (18/12/2026).';

revoke all on function public.corrigir_vendedor_da_venda(uuid, uuid) from public;
revoke all on function public.corrigir_vendedor_da_venda(uuid, uuid) from anon;
grant execute on function public.corrigir_vendedor_da_venda(uuid, uuid) to authenticated;
