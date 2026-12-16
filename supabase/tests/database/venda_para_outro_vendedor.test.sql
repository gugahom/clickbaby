-- pgTAP: a venda lançada para outra pessoa (migration 20261216000319).
--
--   V1 — sem vendedor, a venda é de quem lança (como sempre).
--   V2 — a gestão (tela Equipe) lança no nome de quem vende; quem digitou continua registrado.
--   V3 — quem não é gestão não lança no nome de outra pessoa (o caso negativo).
--   V4 — só para quem vende: pessoa sem a tela Comercial é recusada.
--   V5 — o desempenho credita quem VENDEU, não quem digitou.
--   V6 — o "Fechou" do CRM passa o vendedor de cada linha.
--   V7 — o evento leva o id do vendedor, e nunca o valor.

begin;
select plan(11);

insert into auth.users (id, email, aud, role, created_at, updated_at)
values
  (gen_random_uuid(), 'gestao.vo@clickbaby.test',    'authenticated', 'authenticated', now(), now()),
  (gen_random_uuid(), 'vendedor.vo@clickbaby.test',  'authenticated', 'authenticated', now(), now()),
  (gen_random_uuid(), 'vendedor2.vo@clickbaby.test', 'authenticated', 'authenticated', now(), now()),
  (gen_random_uuid(), 'atend.vo@clickbaby.test',     'authenticated', 'authenticated', now(), now()),
  (gen_random_uuid(), 'foto.vo@clickbaby.test',      'authenticated', 'authenticated', now(), now());

insert into public.pessoas (nome, auth_user_id, papel_sistema, ativo)
select v.nome, u.id, v.papel::public.papel_sistema, true
from (values ('Gestao VO',    'gestao.vo@clickbaby.test',    'gestao'),
             ('Vendedor VO',  'vendedor.vo@clickbaby.test',  'comercial'),
             ('Vendedor2 VO', 'vendedor2.vo@clickbaby.test', 'comercial'),
             ('Atend VO',     'atend.vo@clickbaby.test',     'atendimento'),
             ('Foto VO',      'foto.vo@clickbaby.test',      'operador')) as v(nome, email, papel)
join auth.users u on u.email = v.email;

insert into public.maternidades (nome, sigla) values ('Maternidade VO', 'VOTEST');
insert into public.casos (mae_nome, pacote_id, maternidade_id)
values ('Mae VO', (select id from public.pacotes where slug = 'standard'),
        (select id from public.maternidades where sigla = 'VOTEST'));

create function pg_temp.caso() returns uuid language sql as $$
  select id from public.casos where mae_nome = 'Mae VO';
$$;
create function pg_temp.pessoa(p_nome text) returns uuid language sql as $$
  select id from public.pessoas where nome = p_nome;
$$;
create function pg_temp.hoje() returns date language sql as $$
  select (now() at time zone 'America/Sao_Paulo')::date;
$$;
grant execute on function pg_temp.caso() to authenticated;
grant execute on function pg_temp.pessoa(text) to authenticated;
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

-- V1
select pg_temp.como('gestao.vo@clickbaby.test');
select public.registrar_venda_do_caso(pg_temp.caso(), 'pacote', 1000);
select pg_temp.sair();

select is(
  (select vendido_por from public.vendas_do_caso where caso_id = pg_temp.caso() and valor = 1000),
  pg_temp.pessoa('Gestao VO'),
  'V1: sem vendedor, a venda é de quem lança'
);

-- V2
select pg_temp.como('gestao.vo@clickbaby.test');
select lives_ok(
  $$ select public.registrar_venda_do_caso(pg_temp.caso(), 'reels', 300, p_vendido_por => pg_temp.pessoa('Vendedor VO')) $$,
  'V2: a gestão lança no nome de quem vende'
);
select pg_temp.sair();

select is(
  (select vendido_por::text || '/' || registrado_por::text from public.vendas_do_caso
   where caso_id = pg_temp.caso() and valor = 300),
  pg_temp.pessoa('Vendedor VO')::text || '/' || pg_temp.pessoa('Gestao VO')::text,
  'V2: vendeu o vendedor, digitou a gestão'
);

-- V3
select pg_temp.como('vendedor.vo@clickbaby.test');
select throws_ok(
  $$ select public.registrar_venda_do_caso(pg_temp.caso(), 'outro', 50, 'ensaio', p_vendido_por => pg_temp.pessoa('Vendedor2 VO')) $$,
  'P0001', 'Lançar a venda no nome de outra pessoa é da gestão (tela Equipe).',
  'V3: o vendedor não lança no nome de outro'
);
select lives_ok(
  $$ select public.registrar_venda_do_caso(pg_temp.caso(), 'new_born', 400, p_vendido_por => pg_temp.pessoa('Vendedor VO')) $$,
  'V3: mas pode se nomear (é ele mesmo)'
);
select pg_temp.sair();

select pg_temp.como('atend.vo@clickbaby.test');
select throws_ok(
  $$ select public.registrar_venda_do_caso(pg_temp.caso(), 'foto_livro', 900, p_vendido_por => pg_temp.pessoa('Vendedor VO')) $$,
  'P0001', 'Lançar a venda no nome de outra pessoa é da gestão (tela Equipe).',
  'V3: o atendimento lança venda, mas não no nome de outro'
);
select pg_temp.sair();

-- V4
select pg_temp.como('gestao.vo@clickbaby.test');
select throws_ok(
  $$ select public.registrar_venda_do_caso(pg_temp.caso(), 'foto_livro', 900, p_vendido_por => pg_temp.pessoa('Foto VO')) $$,
  'P0001', 'Essa pessoa não vende: precisa estar ativa e ter a tela Comercial.',
  'V4: quem não tem a tela Comercial não recebe venda'
);
select pg_temp.sair();

-- V5
select pg_temp.como('gestao.vo@clickbaby.test');
select is(
  (select coalesce(sum(vendido), 0) from public.desempenho_do_comercial(pg_temp.hoje(), pg_temp.hoje())
   where pessoa_id = pg_temp.pessoa('Vendedor VO')),
  700::numeric,
  'V5: o desempenho credita ao vendedor o que a gestão lançou por ele (300 + 400)'
);
select is(
  (select coalesce(sum(vendido), 0) from public.desempenho_do_comercial(pg_temp.hoje(), pg_temp.hoje())
   where pessoa_id = pg_temp.pessoa('Gestao VO')),
  1000::numeric,
  'V5: e à gestão só o que ela mesma vendeu'
);

-- V6
select public.criar_lead('Mae FECHOU VO', '41 99777-0001', pg_temp.hoje() + 60);
select public.fechar_lead(
  (select id from public.leads where mae_nome = 'Mae FECHOU VO'),
  'Mae FECHOU VO', null,
  (select id from public.pacotes where slug = 'standard'),
  (select id from public.maternidades where sigla = 'VOTEST'),
  now() + interval '60 days',
  jsonb_build_array(jsonb_build_object('item', 'pacote', 'valor', 2000, 'vendido_por', pg_temp.pessoa('Vendedor2 VO'))),
  'https://contrato.test/vo'
);
select pg_temp.sair();

select is(
  (select v.vendido_por from public.vendas_do_caso v
   join public.leads l on l.caso_id = v.caso_id
   where l.mae_nome = 'Mae FECHOU VO'),
  pg_temp.pessoa('Vendedor2 VO'),
  'V6: o Fechou do CRM grava o vendedor escolhido'
);

-- V7
select is(
  (select payload from public.eventos
   where tipo = 'venda_registrada'
     and payload ->> 'venda_id' = (select id::text from public.vendas_do_caso where caso_id = pg_temp.caso() and valor = 300)),
  jsonb_build_object(
    'venda_id', (select id from public.vendas_do_caso where caso_id = pg_temp.caso() and valor = 300),
    'item', 'reels',
    'vendido_por', pg_temp.pessoa('Vendedor VO')
  ),
  'V7: o evento diz quem vendeu, e não o valor'
);

select * from finish();
rollback;
