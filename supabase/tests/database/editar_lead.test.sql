-- pgTAP: editar o lead e o telefone com o nono dígito (migration 20261201055733).
--
--   E1 — o telefone: celular sem o 9 ganha o nono dígito; fixo fica com oito; o 55 do país sai.
--   E2 — editar muda cada campo e o evento diz QUE campos mudaram (era "malformed array literal").
--   E3 — editar sem mudar nada não grava evento.
--   E4 — o mesmo celular, com e sem o 9, é o mesmo lead.
--   E5 — quem não tem a tela Comercial não edita.

begin;
select plan(17);

insert into auth.users (id, email, aud, role, created_at, updated_at)
values
  (gen_random_uuid(), 'comercial.el@clickbaby.test', 'authenticated', 'authenticated', now(), now()),
  (gen_random_uuid(), 'foto.el@clickbaby.test',      'authenticated', 'authenticated', now(), now());

insert into public.pessoas (nome, auth_user_id, papel_sistema, ativo)
select v.nome, u.id, v.papel::public.papel_sistema, true
from (values ('Comercial EL', 'comercial.el@clickbaby.test', 'comercial'),
             ('Foto EL',      'foto.el@clickbaby.test',      'operador')) as v(nome, email, papel)
join auth.users u on u.email = v.email;

insert into public.maternidades (nome, sigla) values ('Maternidade EL', 'ELMAT');

create function pg_temp.lead(p_mae text) returns uuid language sql as $$
  select id from public.leads where mae_nome = p_mae;
$$;
create function pg_temp.mat() returns uuid language sql as $$
  select id from public.maternidades where sigla = 'ELMAT';
$$;
grant execute on function pg_temp.lead(text) to authenticated, anon;
grant execute on function pg_temp.mat() to authenticated, anon;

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

-- E1 — o telefone
select is(public.normalizar_telefone('41 9719-5953'), '+5541997195953', 'E1: celular sem o 9 ganha o nono dígito');
select is(public.normalizar_telefone('41997195953'), '+5541997195953', 'E1: celular com o 9 fica como está');
select is(public.normalizar_telefone('+55 41 9719-5953'), '+5541997195953', 'E1: com o 55 do país e sem o 9');
select is(public.normalizar_telefone('(41) 3333-4444'), '+554133334444', 'E1: fixo continua com oito dígitos');
select is(public.normalizar_telefone('55 9876-5432'), '+5555998765432', 'E1: o DDD 55 não é confundido com o código do país');
select is(public.normalizar_telefone('9719-5953'), null, 'E1: sem DDD não dá para ler');

-- E2 — editar cada campo
select pg_temp.como('comercial.el@clickbaby.test');
select public.criar_lead('Mae EL', '41 99555-0001', '2029-05-10', pg_temp.mat(), 'cupom');

select lives_ok(
  $$ select public.editar_lead(pg_temp.lead('Mae EL'), 'Mae EL', '41 99555-0001', '2029-05-20', null,
                               'indicacao', 'Bebe EL', 'quem indicou', true, 'nota secreta') $$,
  'E2: editar com vários campos mudando funciona'
);
select pg_temp.sair();

select is(
  (select payload -> 'campos' from public.eventos
   where lead_id = pg_temp.lead('Mae EL') and tipo = 'lead_editado'),
  '["bebe_nome", "dpp", "maternidade", "origem", "origem_detalhe", "interesse_new_born", "observacao"]'::jsonb,
  'E2: o evento lista os campos que mudaram'
);
select ok(
  (select dpp = '2029-05-20' and maternidade_id is null and origem = 'indicacao' and bebe_nome = 'Bebe EL'
          and interesse_new_born and observacao = 'nota secreta'
   from public.leads where id = pg_temp.lead('Mae EL')),
  'E2: os dados mudaram'
);
select ok(
  (select not (payload::text ~ '(Bebe EL|99555|secreta|quem indicou)') from public.eventos
   where lead_id = pg_temp.lead('Mae EL') and tipo = 'lead_editado'),
  'E2: o evento não leva valor nenhum'
);

select pg_temp.como('comercial.el@clickbaby.test');
select lives_ok(
  $$ select public.editar_lead(pg_temp.lead('Mae EL'), 'Mae EL Nova', '41 9555-0001', '2029-05-20', null,
                               'indicacao', 'Bebe EL', 'quem indicou', true, 'nota secreta') $$,
  'E2: mudar só o nome funciona'
);
select pg_temp.sair();

select is(
  (select count(*)::int from public.eventos where lead_id = pg_temp.lead('Mae EL Nova') and tipo = 'lead_editado'),
  2,
  'E2: o segundo evento — e o telefone sem o 9 é o mesmo número, não conta como mudança'
);

-- E3 — sem mudança, sem evento
select pg_temp.como('comercial.el@clickbaby.test');
select public.editar_lead(pg_temp.lead('Mae EL Nova'), 'Mae EL Nova', '+55 41 99555-0001', '2029-05-20', null,
                          'indicacao', 'Bebe EL', 'quem indicou', true, 'nota secreta');
select pg_temp.sair();

select is(
  (select count(*)::int from public.eventos where lead_id = pg_temp.lead('Mae EL Nova') and tipo = 'lead_editado'),
  2,
  'E3: editar sem mudar nada não grava evento'
);

-- E4 — com e sem o 9, o mesmo lead
select pg_temp.como('comercial.el@clickbaby.test');
select is(
  (select public.criar_lead('Mae EL Repetida', '41 9555-0001')->>'id'),
  pg_temp.lead('Mae EL Nova')::text,
  'E4: o celular escrito sem o 9 acha o lead aberto que já existe'
);
select public.criar_lead('Mae EL Outra', '41 99555-0002');
select throws_ok(
  $$ select public.editar_lead(pg_temp.lead('Mae EL Outra'), 'Mae EL Outra', '41 9555-0001', null, null, 'cupom') $$,
  'Já existe um lead aberto com esse telefone.',
  'E4: editar para o telefone de outro lead aberto é recusado, com ou sem o 9'
);
select pg_temp.sair();

-- E5 — sem a tela Comercial
select pg_temp.como('foto.el@clickbaby.test');
select throws_ok(
  $$ select public.editar_lead(pg_temp.lead('Mae EL Outra'), 'X', '41 99555-0002', null, null, 'cupom') $$,
  'Só quem tem a tela Comercial mexe nos leads.',
  'E5: a fotógrafa não edita lead'
);
select pg_temp.sair();

select is(
  (select mae_nome from public.leads where telefone = '+5541995550002'),
  'Mae EL Outra',
  'E5: e o lead ficou como estava'
);

select * from finish();
rollback;
