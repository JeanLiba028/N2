-- Executar uma vez, em um projeto Supabase novo.
begin;
create schema if not exists privado_n2;
revoke all on schema privado_n2 from public;
grant usage on schema privado_n2 to authenticated;

create table public.perfis (
 id uuid primary key references auth.users(id) on delete cascade,
 email text not null unique,
 nome text not null default '',
 papel text not null default 'visualizador' check(papel in ('administrador','editor','visualizador')),
 ativo boolean not null default false
);
create table public.colaboradores (
 id bigint generated always as identity primary key,
 nome text not null unique check (btrim(nome)<>'' and nome<>'Definir'),
 jornada text not null, fim_semana text not null,
 regra text not null check (regra in ('terça','sexta','sem plantão'))
);
create table public.plantoes (
 id bigint generated always as identity primary key,
 data date not null unique check(extract(dow from data) in (0,6)),
 p1 text references public.colaboradores(nome) on update cascade,
 p2 text references public.colaboradores(nome) on update cascade,
 check(p2 is null or (extract(dow from data)=6 and p2 is distinct from p1))
);
create table public.feriados (
 id bigint generated always as identity primary key,
 data date not null unique, nome text not null check(btrim(nome)<>''),
 pessoa text references public.colaboradores(nome) on update cascade
);
create table public.csc (
 id bigint generated always as identity primary key, data date not null unique, nome text not null
);
create table public.rodizios (
 id bigint generated always as identity primary key, semana text not null unique,
 telegram1 text not null references public.colaboradores(nome) on update cascade,
 portabilidade text not null references public.colaboradores(nome) on update cascade,
 telegram2 text not null references public.colaboradores(nome) on update cascade,
 redmine text not null references public.colaboradores(nome) on update cascade
);
create table public.funcoes (
 id bigint generated always as identity primary key, nome text not null unique, descricao text not null
);
create table public.ferias (
 id bigint generated always as identity primary key,
 pessoa text not null references public.colaboradores(nome) on update cascade,
 periodo text not null, inicio date not null, fim date not null, vencimento date not null, tarefa text,
 check (extract(isodow from inicio) between 1 and 4 and inicio<=fim and inicio<=vencimento),
 exclude using gist (daterange(inicio,fim,'[]') with &&)
);
create table public.folgas (
 id bigint generated always as identity primary key, data date not null,
 pessoa text not null references public.colaboradores(nome) on update cascade,
 tipo text not null check(tipo in ('Banco de Horas','Compensação','Abono')),
 periodo text not null check(periodo in ('Dia Inteiro','Manhã','Tarde')),
 observacoes text, unique(data,pessoa,tipo,periodo)
);
create table public.historico (
 id bigint generated always as identity primary key, sabado date unique, p1 text,p2 text,
 domingo date,pessoa text,folga text,feriado text unique,responsavel text,nome text,
 check(sabado is not null or feriado is not null)
);
create table public.auditoria (
 id bigint generated always as identity primary key, instante timestamptz not null default clock_timestamp(),
 autor uuid, email text, tabela text not null, operacao text not null, antes jsonb, depois jsonb
);
-- Só este sinal sem dados pessoais é publicado, inclusive para exclusões.
create table public.sincronizacao (id int primary key check(id=1), versao bigint not null);
insert into public.sincronizacao values(1,0);
alter publication supabase_realtime add table public.sincronizacao;

create function privado_n2.papel() returns text language sql stable security definer
 set search_path='' as $$
 select papel from public.perfis where id=auth.uid() and ativo
$$;
revoke all on function privado_n2.papel() from public;
grant execute on function privado_n2.papel() to authenticated;

create function privado_n2.registrar() returns trigger language plpgsql security definer
 set search_path='' as $$
begin
 insert into public.auditoria(autor,email,tabela,operacao,antes,depois)
 values(auth.uid(),coalesce((select email from public.perfis where id=auth.uid()),current_setting('role')),
 tg_table_name,tg_op,to_jsonb(old),to_jsonb(new));
 update public.sincronizacao set versao=versao+1 where id=1;
 return null;
end $$;
revoke all on function privado_n2.registrar() from public;

-- A versão evita que um formulário antigo sobrescreva uma edição mais recente.
create function privado_n2.versionar() returns trigger language plpgsql
 set search_path='' as $$
begin
 new.versao:=old.versao+1;
 return new;
end $$;
revoke all on function privado_n2.versionar() from public;

do $$
declare t text;
begin
 foreach t in array array['perfis','colaboradores','plantoes','feriados','csc','rodizios','funcoes','ferias','folgas','historico','auditoria','sincronizacao'] loop
  execute format('alter table public.%I enable row level security',t);
  execute format('revoke all on public.%I from public, anon, authenticated',t);
  execute format('grant select on public.%I to authenticated',t);
  if t in ('auditoria','sincronizacao') then continue; end if;
  execute format('alter table public.%I add column versao bigint not null default 1',t);
  execute format('create trigger versionar before update on public.%I for each row execute function privado_n2.versionar()',t);
  execute format('create trigger registrar after insert or update or delete on public.%I for each row execute function privado_n2.registrar()',t);
  if t='perfis' then continue; end if;
  execute format('create policy consultar on public.%I for select to authenticated using ((select privado_n2.papel()) is not null)',t);
  execute format('grant insert on public.%I to authenticated',t);
  if t='historico' then
    execute 'create policy importar on public.historico for insert to authenticated with check ((select privado_n2.papel())=''administrador'')';
    continue;
  end if;
  execute format('grant update, delete on public.%I to authenticated',t);
  execute format('create policy inserir on public.%I for insert to authenticated with check ((select privado_n2.papel()) in (''editor'',''administrador''))',t);
  execute format('create policy editar on public.%I for update to authenticated using ((select privado_n2.papel()) in (''editor'',''administrador'')) with check ((select privado_n2.papel()) in (''editor'',''administrador''))',t);
  execute format('create policy excluir on public.%I for delete to authenticated using ((select privado_n2.papel())=''administrador'')',t);
 end loop;
end $$;
create policy ler_perfis on public.perfis for select to authenticated
 using (id=(select auth.uid()) or (select privado_n2.papel())='administrador');
grant update(nome,papel,ativo) on public.perfis to authenticated;
create policy gerenciar on public.perfis for update to authenticated
 using (id<>(select auth.uid()) and (select privado_n2.papel())='administrador')
 with check(id<>(select auth.uid()) and (select privado_n2.papel())='administrador');
create policy consultar_log on public.auditoria for select to authenticated
 using ((select privado_n2.papel())='administrador');
create policy receber_sinal on public.sincronizacao for select to authenticated
 using (exists(select 1 from public.perfis where id=(select auth.uid())));

create function privado_n2.nova_conta() returns trigger language plpgsql security definer
 set search_path='' as $$
begin
 insert into public.perfis(id,email) values(new.id,new.email)
 on conflict(id) do update set email=excluded.email;
 return new;
end $$;
revoke all on function privado_n2.nova_conta() from public;
create trigger conta_n2 after insert or update of email on auth.users
 for each row execute function privado_n2.nova_conta();
insert into public.perfis(id,email) select id,email from auth.users where email is not null;

-- Uma única transação. Chaves naturais existentes têm prioridade.
create function public.importar_n2(dados jsonb) returns int language plpgsql security invoker
 set search_path='' as $$
declare
 t text;
 colunas text;
 quantidade int;
 total int:=0;
begin
 if privado_n2.papel() is distinct from 'administrador' then
  raise exception 'Apenas o administrador pode importar.';
 end if;
 foreach t in array array['colaboradores','plantoes','feriados','csc','rodizios','funcoes','ferias','folgas','historico'] loop
  if not (dados ? t) then continue; end if;
  select string_agg(quote_ident(column_name),',' order by ordinal_position) into colunas
   from information_schema.columns where table_schema='public' and table_name=t and column_name not in ('id','versao');
  execute format('insert into public.%I (%s) select %s from jsonb_populate_recordset(null::public.%I,$1) on conflict do nothing',t,colunas,colunas,t)
  using dados->t;
  get diagnostics quantidade=row_count;
  total:=total+quantidade;
 end loop;
 return total;
end $$;
revoke all on function public.importar_n2(jsonb) from public,anon;
grant execute on function public.importar_n2(jsonb) to authenticated;
commit;
