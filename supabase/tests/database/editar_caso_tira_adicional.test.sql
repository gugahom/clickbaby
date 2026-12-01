-- pgTAP: o "Editar caso" tira o New Born e o Foto/Livro (migration 20261130120001).
--
-- O QUE ESTE ARQUIVO PROTEGE:
--   F — o downgrade do pacote: MASTER + ÁLBUM vira MASTER, e desmarcar o
--       Foto/Livro dispensa a etapa; marcar de novo a traz de volta.
--   P — o Foto/Livro do PACOTE não sai só desmarcando.
--   N — o New Born: desmarcar desliga a marca (o título do Google) e dispensa a
--       etapa; marcar de novo reabre a mesma etapa, sem criar outra.
--   E — o que já foi entregue não se tira.

begin;
select plan(12);

insert into auth.users (id, email, aud, role, created_at, updated_at)
values (gen_random_uuid(), 'gestao.downgrade@clickbaby.test', 'authenticated', 'authenticated', now(), now());

insert into public.pessoas (nome, auth_user_id, papel_sistema, ativo)
select 'Gestao Downgrade', u.id, 'gestao', true
  from auth.users u where u.email = 'gestao.downgrade@clickbaby.test';

insert into public.maternidades (nome, sigla) values ('Maternidade Downgrade', 'DWNTEST');

insert into public.casos (mae_nome, bebe_nome, pacote_id, maternidade_id, previsao_em, click_home)
select 'MAE DOWNGRADE', 'BEBE', (select id from public.pacotes where slug = 'master-album'),
       (select id from public.maternidades where sigla = 'DWNTEST'), '2026-12-26 10:00-03', true;

create function pg_temp.como_gestao() returns void language plpgsql as $$
declare v_id uuid;
begin
  select id into v_id from auth.users where email = 'gestao.downgrade@clickbaby.test';
  execute 'set local role authenticated';
  execute format('set local request.jwt.claims = %L',
    json_build_object('sub', v_id, 'role', 'authenticated')::text);
end;
$$;

create function pg_temp.caso() returns uuid language sql as $$
  select id from public.casos where mae_nome = 'MAE DOWNGRADE';
$$;

create function pg_temp.etapa(p_tipo text) returns public.caso_etapas language sql as $$
  select * from public.caso_etapas where caso_id = pg_temp.caso() and tipo = p_tipo::public.etapa_tipo;
$$;

-- Salva o caso pelo "Editar caso" com o pacote e os dois adicionais escolhidos.
create function pg_temp.editar(p_pacote text, p_click boolean, p_livro boolean) returns text language sql as $$
  select public.editar_caso(
    pg_temp.caso(), 'MAE DOWNGRADE', 'BEBE',
    (select id from public.pacotes where slug = p_pacote),
    (select id from public.maternidades where sigla = 'DWNTEST'),
    '2026-12-26 10:00-03', p_click, false, null, null, p_livro
  );
$$;


-- =============================================================================
-- P. O Foto/Livro do pacote não sai só desmarcando
-- =============================================================================

select pg_temp.como_gestao();
select pg_temp.editar('master-album', true, false);
reset role;

select is(
  (pg_temp.etapa('album')).status::text, 'pendente',
  'P1: no MASTER + ÁLBUM, desmarcar o Foto/Livro não o tira — ele é o pacote'
);


-- =============================================================================
-- F. O downgrade: o pacote troca e o Foto/Livro sai
-- =============================================================================

select pg_temp.como_gestao();
select pg_temp.editar('master', true, false);
reset role;

select is(
  (pg_temp.etapa('album')).status::text, 'dispensada',
  'F1: MASTER + ÁLBUM virou MASTER e o Foto/Livro desmarcado foi dispensado'
);

select ok(
  exists (
    select 1 from public.eventos
     where caso_id = pg_temp.caso() and tipo = 'etapa_dispensada'
       and payload->>'tipo' = 'album' and payload->>'motivo' = 'Desistência do Foto/Livro.'
  ),
  'F2: a dispensa fica em eventos com o motivo da desistência'
);

select ok(
  (select payload->'campos' ? 'fotolivro_retirado' from public.eventos
    where caso_id = pg_temp.caso() and tipo = 'caso_editado'
    order by ocorrido_em desc, id desc limit 1),
  'F3: o caso_editado diz que o Foto/Livro saiu'
);

select pg_temp.como_gestao();
select pg_temp.editar('master', true, true);
reset role;

select is(
  (pg_temp.etapa('album')).status::text, 'pendente',
  'F4: marcar de novo traz de volta a MESMA etapa'
);

select is(
  (select count(*)::int from public.caso_etapas where caso_id = pg_temp.caso() and tipo = 'album'),
  1,
  'F5: e não cria uma segunda'
);


-- =============================================================================
-- N. O New Born
-- =============================================================================

select pg_temp.como_gestao();
select pg_temp.editar('master', false, true);
reset role;

select ok(
  (select not click_home and google_versao >= 0 from public.casos where id = pg_temp.caso()),
  'N1: desmarcar desliga a marca — é ela que põe o "+ NEW BORN" no título do Google'
);

select is(
  (pg_temp.etapa('click_home')).status::text, 'dispensada',
  'N2: e dispensa a etapa do ensaio'
);

select pg_temp.como_gestao();
select pg_temp.editar('master', true, true);
reset role;

select is(
  (pg_temp.etapa('click_home')).status::text, 'pendente',
  'N3: marcar de novo reabre a etapa dispensada'
);

select is(
  (select count(*)::int from public.caso_etapas where caso_id = pg_temp.caso() and tipo = 'click_home'),
  1,
  'N4: sem criar outra'
);


-- =============================================================================
-- E. O que já foi entregue não se tira
-- =============================================================================

update public.caso_etapas set status = 'concluida', iniciado_em = now(), concluido_em = now()
 where caso_id = pg_temp.caso() and tipo = 'album';

select pg_temp.como_gestao();
select throws_ok(
  $$ select pg_temp.editar('master', true, false) $$,
  'P0001',
  'O Foto/Livro deste caso já foi entregue — não dá para tirá-lo.',
  'E1: Foto/Livro entregue não sai'
);
reset role;

select is(
  (pg_temp.etapa('album')).status::text, 'concluida',
  'E2: e continua concluído'
);

select * from finish();
rollback;
