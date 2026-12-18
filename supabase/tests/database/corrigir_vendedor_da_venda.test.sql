-- pgTAP: corrigir quem vendeu (migration 20261218200001).
--
--   C1 — a gestão troca o vendedor; quem digitou não muda.
--   C2 — o evento guarda o de antes e o de depois, e nunca o valor.
--   C3 — o mesmo vendedor não grava nada.
--   C4 — quem não é gestão não corrige (o caso negativo).
--   C5 — só para quem vende.
--   C6 — o desempenho passa a creditar o vendedor novo.

begin;
select plan(8);

insert into auth.users (id, email, aud, role, created_at, updated_at)
values
  (gen_random_uuid(), 'gestao.cv@clickbaby.test',   'authenticated', 'authenticated', now(), now()),
  (gen_random_uuid(), 'vendedor.cv@clickbaby.test', 'authenticated', 'authenticated', now(), now()),
  (gen_random_uuid(), 'foto.cv@clickbaby.test',     'authenticated', 'authenticated', now(), now());

insert into public.pessoas (nome, auth_user_id, papel_sistema, ativo)
select v.nome, u.id, v.papel::public.papel_sistema, true
from (values ('Gestao CV',   'gestao.cv@clickbaby.test',   'gestao'),
             ('Vendedor CV', 'vendedor.cv@clickbaby.test', 'comercial'),
             ('Foto CV',     'foto.cv@clickbaby.test',     'operador')) as v(nome, email, papel)
join auth.users u on u.email = v.email;

insert into public.maternidades (nome, sigla) values ('Maternidade CV', 'CVTEST');
insert into public.casos (mae_nome, pacote_id, maternidade_id)
values ('Mae CV', (select id from public.pacotes where slug = 'standard'),
        (select id from public.maternidades where sigla = 'CVTEST'));

create function pg_temp.caso() returns uuid language sql as $$
  select id from public.casos where mae_nome = 'Mae CV';
$$;
create function pg_temp.pessoa(p_nome text) returns uuid language sql as $$
  select id from public.pessoas where nome = p_nome;
$$;
create function pg_temp.venda() returns uuid language sql as $$
  select id from public.vendas_do_caso where caso_id = (select id from public.casos where mae_nome = 'Mae CV');
$$;
create function pg_temp.hoje() returns date language sql as $$
  select (now() at time zone 'America/Sao_Paulo')::date;
$$;
grant execute on function pg_temp.caso() to authenticated;
grant execute on function pg_temp.pessoa(text) to authenticated;
grant execute on function pg_temp.venda() to authenticated;
grant execute on function pg_temp.hoje() to authenticated;

create function pg_temp.como(p_email text) returns void language plpgsql as $$
declare v_id uuid;
begin
  select id into v_id from auth.users where email = p_email;
  execute 'set local role authenticated';
  execute format('set local request.jwt.claims = %L', json_build_object('sub', v_id, 'role', 'authenticated')::text);
end;
$$;
create function pg_temp.sair() returns void language plpgsql as $$
begin
  execute 'reset role';
  execute 'set local request.jwt.claims = ''{}''';
end;
$$;

-- A venda nasce no nome da gestão, que digitou sem escolher.
select pg_temp.como('gestao.cv@clickbaby.test');
select public.registrar_venda_do_caso(pg_temp.caso(), 'pacote', 1500);

-- C1
select lives_ok(
  $$ select public.corrigir_vendedor_da_venda(pg_temp.venda(), pg_temp.pessoa('Vendedor CV')) $$,
  'C1: a gestão corrige quem vendeu'
);
select pg_temp.sair();

select is(
  (select vendido_por::text || '/' || registrado_por::text from public.vendas_do_caso where id = pg_temp.venda()),
  pg_temp.pessoa('Vendedor CV')::text || '/' || pg_temp.pessoa('Gestao CV')::text,
  'C1: vendeu o vendedor, digitou a gestão'
);

-- C2
select is(
  (select payload from public.eventos where tipo = 'venda_vendedor_corrigido' and caso_id = pg_temp.caso()),
  jsonb_build_object(
    'venda_id', pg_temp.venda(),
    'item', 'pacote',
    'de', pg_temp.pessoa('Gestao CV'),
    'para', pg_temp.pessoa('Vendedor CV')
  ),
  'C2: o evento diz de quem para quem, e não o valor'
);

-- C3
select pg_temp.como('gestao.cv@clickbaby.test');
select public.corrigir_vendedor_da_venda(pg_temp.venda(), pg_temp.pessoa('Vendedor CV'));
select pg_temp.sair();

select is(
  (select count(*)::int from public.eventos where tipo = 'venda_vendedor_corrigido' and caso_id = pg_temp.caso()),
  1,
  'C3: o mesmo vendedor não grava outro evento'
);

-- C4
select pg_temp.como('vendedor.cv@clickbaby.test');
select throws_ok(
  $$ select public.corrigir_vendedor_da_venda(pg_temp.venda(), pg_temp.pessoa('Vendedor CV')) $$,
  'P0001', 'Corrigir quem vendeu é da gestão (tela Equipe).',
  'C4: o vendedor não corrige a venda'
);
select pg_temp.sair();

-- C5
select pg_temp.como('gestao.cv@clickbaby.test');
select throws_ok(
  $$ select public.corrigir_vendedor_da_venda(pg_temp.venda(), pg_temp.pessoa('Foto CV')) $$,
  'P0001', 'Essa pessoa não vende: precisa estar ativa e ter a tela Comercial.',
  'C5: quem não tem a tela Comercial não recebe a venda'
);

-- C6
select is(
  (select coalesce(sum(vendido), 0) from public.desempenho_do_comercial(pg_temp.hoje(), pg_temp.hoje())
   where pessoa_id = pg_temp.pessoa('Vendedor CV')),
  1500::numeric,
  'C6: o desempenho credita o vendedor corrigido'
);
select is(
  (select coalesce(sum(vendido), 0) from public.desempenho_do_comercial(pg_temp.hoje(), pg_temp.hoje())
   where pessoa_id = pg_temp.pessoa('Gestao CV')),
  0::numeric,
  'C6: e a gestão sai da conta'
);
select pg_temp.sair();

select * from finish();
rollback;
