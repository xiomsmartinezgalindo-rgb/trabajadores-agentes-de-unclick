-- Central de la Oficina Unclick. Las tablas tienen RLS sin políticas:
-- solo la función "oficina" (con la llave de servicio) puede leerlas o escribirlas.
create extension if not exists pg_cron;
create extension if not exists pg_net;

create table if not exists oficina_config (clave text primary key, valor text not null);
create table if not exists oficina_estado (mia_user uuid not null, tienda uuid not null, clave text not null, valor jsonb not null, primary key (mia_user, tienda, clave));
create table if not exists oficina_suscripciones (endpoint text primary key, mia_user uuid not null, tienda uuid not null, sub jsonb not null, dispositivo text, creado timestamptz default now());
create table if not exists oficina_sesiones (mia_user uuid not null, tienda uuid not null, refresh text not null, ok boolean default true, error text, actualizado timestamptz default now(), primary key (mia_user, tienda));
create table if not exists oficina_avisos (mia_user uuid not null, tienda uuid not null, clave text not null, dia date not null, creado timestamptz default now(), primary key (mia_user, tienda, clave, dia));

alter table oficina_config enable row level security;
alter table oficina_estado enable row level security;
alter table oficina_suscripciones enable row level security;
alter table oficina_sesiones enable row level security;
alter table oficina_avisos enable row level security;
revoke all on oficina_config, oficina_estado, oficina_suscripciones, oficina_sesiones, oficina_avisos from anon, authenticated;

insert into oficina_config (clave, valor) values ('cron', replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '')) on conflict (clave) do nothing;

-- Cada 15 minutos la central revisa MIA. {{FUNC_URL}} se reemplaza por la dirección de la función.
select cron.unschedule('oficina-revisar') where exists (select 1 from cron.job where jobname = 'oficina-revisar');
select cron.schedule('oficina-revisar', '*/15 * * * *', $$
  select net.http_post(
    url := '{{FUNC_URL}}',
    headers := jsonb_build_object('content-type', 'application/json', 'x-cron', (select valor from oficina_config where clave = 'cron')),
    body := '{"accion":"revisar"}'::jsonb,
    timeout_milliseconds := 60000);
$$);
-- Limpieza de avisos viejos una vez al día
select cron.unschedule('oficina-limpiar') where exists (select 1 from cron.job where jobname = 'oficina-limpiar');
select cron.schedule('oficina-limpiar', '17 9 * * *', $$ delete from oficina_avisos where dia < current_date - 7 $$);
