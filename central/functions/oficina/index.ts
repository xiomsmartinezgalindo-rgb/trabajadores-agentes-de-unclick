// Central de la Oficina Unclick (Supabase Edge Function "oficina").
// - Guarda lo aprobado, descartado y las órdenes para verlo igual en todos tus aparatos.
// - Cada hora (pg_cron) revisa MIA y manda avisos al celular aunque la app esté cerrada.
// Seguridad: cada pedido trae tu sesión de MIA y se comprueba con MIA. Solo la primera cuenta
// de MIA que la usa (la dueña) puede entrar. Las tablas no son accesibles con la clave pública.
import webpush from "npm:web-push@3.6.7";
import postgres from "npm:postgres@3.4.5";

const MIA_URL = Deno.env.get("OFICINA_MIA_URL") || "https://blgjrcqikkezsreqfurf.supabase.co";
const MIA_KEY = "sb_publishable_EaCdXQ1y5nNiMgXNKpVp5w_Fok3gKcV";
const APP_URL = "https://xiomsmartinezgalindo-rgb.github.io/trabajadores-agentes-de-unclick/";
const GOAL = { base: 20, crec: 0.10, roas: 3 };
const OFF = -5; // hora de Perú

const sql = postgres(Deno.env.get("SUPABASE_DB_URL")!, { prepare: false, max: 3 });
const CORS = { "access-control-allow-origin": "*", "access-control-allow-headers": "content-type, authorization, apikey, x-client-info", "access-control-allow-methods": "POST, OPTIONS" };
const json = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { ...CORS, "content-type": "application/json" } });
const n = (x: unknown) => Number(x) || 0;


// Se instala sola: crea tablas, permisos y la revisión cada hora la primera vez que se usa.
const FUNC_URL = (Deno.env.get("SUPABASE_URL") || "") + "/functions/v1/oficina";
const SCHEMA = `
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
`;
const CRON = `
create extension if not exists pg_cron with schema pg_catalog;
create extension if not exists pg_net with schema extensions;
select cron.schedule('oficina-revisar', '0 * * * *', $c$
  select net.http_post(url := '${FUNC_URL}',
    headers := jsonb_build_object('content-type', 'application/json', 'x-cron', (select valor from public.oficina_config where clave = 'cron')),
    body := '{"accion":"revisar"}'::jsonb, timeout_milliseconds := 60000);
$c$);
select cron.schedule('oficina-asesora', '2-59/5 * * * *', $c$
  select net.http_post(url := '${FUNC_URL}',
    headers := jsonb_build_object('content-type', 'application/json', 'x-cron', (select valor from public.oficina_config where clave = 'cron')),
    body := '{"accion":"asesora"}'::jsonb, timeout_milliseconds := 60000);
$c$);
select cron.schedule('oficina-limpiar', '17 9 * * *', $c$ delete from public.oficina_avisos where dia < current_date - 7 $c$);
`;
const INST = FUNC_URL + "#2"; // sube el número cuando cambie SCHEMA o CRON, para que se reinstale
let ready: Promise<void> | null = null;
function instalar() {
  if (!ready) ready = (async () => {
    const hecho = await sql`select to_regclass('public.oficina_config') as t`.then(r => r[0].t && sql`select valor from oficina_config where clave = 'instalado'`).catch(() => null);
    if (hecho && hecho.length && hecho[0].valor === INST) return;
    await sql.unsafe(SCHEMA);
    if (!Deno.env.get("OFICINA_SIN_CRON")) await sql.unsafe(CRON);
    await setCfg("instalado", INST);
  })().catch(e => { ready = null; throw e; });
  return ready;
}

async function cfg(k: string) { const r = await sql`select valor from oficina_config where clave = ${k}`; return r[0]?.valor as string | undefined; }
async function setCfg(k: string, v: string) { await sql`insert into oficina_config (clave, valor) values (${k}, ${v}) on conflict (clave) do update set valor = excluded.valor`; }

async function vapid() {
  let pub = await cfg("vapid_public"), priv = await cfg("vapid_private");
  if (!pub || !priv) { const k = webpush.generateVAPIDKeys(); pub = k.publicKey; priv = k.privateKey; await setCfg("vapid_public", pub!); await setCfg("vapid_private", priv!); }
  webpush.setVapidDetails(APP_URL, pub!, priv!);
  return pub;
}

// ---- MIA
async function mia(path: string, token: string, init: RequestInit = {}) {
  const r = await fetch(MIA_URL + path, { ...init, headers: { apikey: MIA_KEY, authorization: `Bearer ${token}`, "content-type": "application/json", ...(init.headers || {}) } });
  const t = await r.text(); let d: any = null; try { d = t ? JSON.parse(t) : null; } catch { d = t; }
  if (!r.ok) throw new Error(`MIA ${r.status}: ${typeof d === "object" ? (d?.message || d?.msg || d?.error_description || JSON.stringify(d)) : d}`);
  return { d, h: r.headers };
}
const rpc = (tok: string, f: string, args: unknown) => mia(`/rest/v1/rpc/${f}`, tok, { method: "POST", body: JSON.stringify(args) }).then(x => x.d);
async function rows(tok: string, q: string) {
  const out: any[] = [];
  for (let i = 0; ; i += 1000) { const { d } = await mia(`/rest/v1/${q}`, tok, { headers: { range: `${i}-${i + 999}` } }); out.push(...d); if (d.length < 1000) break; }
  return out;
}
async function miaUser(tok: string) { const { d } = await mia("/auth/v1/user", tok); return d?.id as string; }
async function refresh(rt: string) {
  const r = await fetch(`${MIA_URL}/auth/v1/token?grant_type=refresh_token`, { method: "POST", headers: { apikey: MIA_KEY, "content-type": "application/json" }, body: JSON.stringify({ refresh_token: rt }) });
  const d = await r.json(); if (!r.ok) throw new Error(d?.error_description || d?.msg || "No se pudo renovar la sesión de MIA");
  return { access: d.access_token as string, refresh: d.refresh_token as string, user: d.user?.id as string };
}

// ---- Avisos
async function pushTo(user: string, tienda: string, title: string, body: string, go = "", url = "") {
  await vapid();
  const subs = await sql`select endpoint, sub from oficina_suscripciones where mia_user = ${user} and tienda = ${tienda}`;
  let sent = 0;
  for (const s of subs) {
    try { await webpush.sendNotification(s.sub, JSON.stringify({ title, body, url: url || APP_URL + (go ? "#" + go : "") }), { TTL: 3600 }); sent++; }
    catch (e: any) { if (e?.statusCode === 404 || e?.statusCode === 410) await sql`delete from oficina_suscripciones where endpoint = ${s.endpoint}`; else console.warn("push", e?.statusCode, e?.body, e?.message); }
  }
  return sent;
}
const dayOf = (x: string | null | undefined) => { if (!x) return null; x = String(x); return x.length <= 10 ? x : new Date(new Date(x).getTime() + OFF * 36e5).toISOString().slice(0, 10); };
const PRG_OK = ["en_ruta", "en_destino", "en_agencia", "por_entregar", "entregado"], PRG_NO = ["rechazado", "devuelto", "cancelado", "anulado", "no_despachado"];
const isProg = (p: any) => (p.confirmado === true || p.gestion === "confirmado" || p.gestion === "programado") && p.gestion !== "duplicado" && !PRG_NO.includes(String(p.estado_logistico)) && (p.gestion === "programado" || PRG_OK.includes(String(p.estado_logistico)));
function progMap(x: any): Record<string, string> { if (!x) return {}; if (Array.isArray(x)) { const m: Record<string, string> = {}; x.forEach((r: any) => { const id = r.pedido_id ?? r.id, f = r.fecha ?? r.fecha_programada ?? r.fecha_entrega; if (id && f) m[id] = f; }); return m; } return typeof x === "object" ? x : {}; }

async function revisar(row: any) {
  const { mia_user: user, tienda } = row;
  let s;
  try { s = await refresh(row.refresh); await sql`update oficina_sesiones set refresh = ${s.refresh}, ok = true, error = null, actualizado = now() where mia_user = ${user} and tienda = ${tienda}`; }
  catch (e: any) {
    await sql`update oficina_sesiones set ok = false, error = ${String(e.message || e)}, actualizado = now() where mia_user = ${user} and tienda = ${tienda}`;
    await pushTo(user, tienda, "Oficina Unclick", "Se cerró la conexión de la central con MIA. Abre la oficina y vuelve a activar los avisos.");
    return { tienda, error: String(e.message || e) };
  }
  const tok = s.access, now = new Date(Date.now() + OFF * 36e5), hora = now.getUTCHours();
  const dia = now.toISOString().slice(0, 10), ayer = new Date(now.getTime() - 864e5).toISOString().slice(0, 10), d14 = new Date(now.getTime() - 13 * 864e5).toISOString().slice(0, 10);
  const desde = new Date(Date.parse(ayer + "T00:00:00Z") - OFF * 36e5).toISOString();
  const A: { k: string; t: string }[] = [];
  const soft = async <T>(f: () => Promise<T>, def: T) => { try { return await f(); } catch (e) { console.warn(String(e)); return def; } };

  const [P, PF, GA, INV, MK, CAMP, EST] = await Promise.all([
    soft(() => rows(tok, `pedidos?select=id,fecha_creacion,fecha_confirmacion,gestion,confirmado,estado_logistico,monto_cobrar,adelanto&tienda_id=eq.${tienda}&updated_at=gte.${encodeURIComponent(desde)}&order=id`), [] as any[]),
    soft(() => rpc(tok, "programados_fechas", { _tienda: tienda }).then(progMap), {} as Record<string, string>),
    soft(() => rpc(tok, "gasto_ads_por_dia", { _tienda_id: tienda, _desde: dia, _hasta: dia }), [] as any[]),
    soft(() => rpc(tok, "inventario", { _tienda_id: tienda }), [] as any[]),
    soft(() => rpc(tok, "marketing_campanas", { _tienda: tienda, _desde: d14, _hasta: dia }), [] as any[]),
    soft(() => rows(tok, `campanas?select=id,nombre&tienda_id=eq.${tienda}`), [] as any[]),
    sql`select valor from oficina_estado where mia_user = ${user} and tienda = ${tienda} and clave = 'unclick-ordenes'`,
  ]);
  const pd = (p: any) => dayOf(PF[p.id] || p.fecha_confirmacion || p.fecha_creacion);
  const prog = P.filter(p => isProg(p) && pd(p) === dia).length, progA = P.filter(p => isProg(p) && pd(p) === ayer).length;
  // Con meta del mes (pestaña Metas), la meta del día es meta del mes ÷ días del mes.
  const MT = await sql`select valor from oficina_estado where mia_user = ${user} and tienda = ${tienda} and clave = 'unclick-metas'`;
  let mt: any = MT[0]?.valor?.v; if (typeof mt === "string") { try { mt = JSON.parse(mt); } catch { mt = null; } }
  const mmes = n(mt?.[dia.slice(0, 7)]?.prog), dmes = new Date(Date.UTC(+dia.slice(0, 4), +dia.slice(5, 7), 0)).getUTCDate();
  const meta = mmes > 0 ? Math.ceil(mmes / dmes) : Math.max(GOAL.base, Math.ceil(progA * (1 + GOAL.crec)));
  if (hora >= 8 && hora < 10) A.push({ k: "buenos-dias", t: `Buenos días. Ayer: ${progA} programados. Meta de hoy: ${meta}. Abre la oficina para ver el plan de Martín.` });
  if (hora >= 13 && hora < 15 && prog < meta / 2) A.push({ k: "meta-13", t: `Mediodía: van ${prog} de ${meta} programados.` });
  if (hora >= 18 && prog < meta) A.push({ k: "meta-18", t: `Van ${prog} de ${meta} programados del día; faltan ${meta - prog}.` });
  const gasto = (GA as any[]).reduce((t, g) => t + n(g.monto), 0);
  const valor = P.filter(p => dayOf(p.fecha_creacion) === dia && !["cancelado", "duplicado"].includes(p.gestion)).reduce((t, p) => t + n(p.monto_cobrar) + n(p.adelanto), 0);
  const roasE = gasto ? valor * 0.8 / gasto : null;
  if (hora >= 21) A.push({ k: "cierre", t: `Cierre del día: ${prog} de ${meta} programados${prog >= meta ? ". ¡Meta cumplida!" : `; faltaron ${meta - prog}.`}${roasE != null ? ` ROAS estimado ${roasE.toFixed(1)}.` : ""}` });
  if (hora >= 15 && roasE != null && gasto >= 30 && roasE < GOAL.roas) A.push({ k: "roas", t: `ROAS estimado de hoy en ${roasE.toFixed(1)}: debajo de ${GOAL.roas}. Gasto S/ ${Math.round(gasto)}.` });
  for (const x of INV as any[]) { const r = n(x.salidas_14d) / 14; if (r > 0) { const d = n(x.disponible) / r; if (d < 3) A.push({ k: "inv-" + (x.producto_id || x.nombre), t: d <= 0 ? `${x.nombre}: sin stock disponible. Revisa Reposición.` : `${x.nombre}: queda stock para ${Math.floor(d)} día(s). Revisa Reposición.` }); } }
  const nom = new Map((CAMP as any[]).map(c => [c.id, c.nombre]));
  for (const c of MK as any[]) if (n(c.gasto) >= 40 && !n(c.pedidos)) A.push({ k: "camp-" + c.campana_id, t: `«${nom.get(c.campana_id) || "Una campaña"}» gastó S/ ${Math.round(n(c.gasto))} en 14 días sin pedidos.` });
  const ords = (EST[0]?.valor?.v || []) as any[];
  for (const o of ords) if (o.estado === "esperando" && n(o.due) && n(o.due) < Date.now()) A.push({ k: "ord-" + o.id, t: `Rosa: no se registró la llegada de ${o.qty || ""} u de ${o.pname || o.prodT || "producto"} (${o.cuando || "hoy"}).` });

  const PEND = await sql`select valor from oficina_estado where mia_user = ${user} and tienda = ${tienda} and clave = 'unclick-pend'`;
  let pend: any = PEND[0]?.valor?.v; if (typeof pend === "string") { try { pend = JSON.parse(pend); } catch { pend = null; } }
  if (hora >= 9 && pend && pend.day === dia && n(pend.n) > 0) A.push({ k: "pend", t: `Tienes ${n(pend.n)} propuesta${n(pend.n) > 1 ? "s" : ""} por aprobar.${pend.top ? " La más urgente: " + String(pend.top).slice(0, 120) : ""}` });

  let enviados = 0;
  for (const a of A) {
    const r = await sql`insert into oficina_avisos (mia_user, tienda, clave, dia) values (${user}, ${tienda}, ${a.k}, ${dia}) on conflict do nothing returning clave`;
    if (!r.length) continue;
    const k = await pushTo(user, tienda, a.k === "buenos-dias" ? "Martín · resumen" : a.k === "cierre" ? "Martín · cierre del día" : a.k === "pend" ? "Por aprobar" : "Oficina Unclick", a.t, a.k === "pend" || a.k === "buenos-dias" ? "aprobar" : "");
    if (k) enviados += k; else await sql`delete from oficina_avisos where mia_user = ${user} and tienda = ${tienda} and clave = ${a.k} and dia = ${dia}`; // se reintenta en la próxima revisión
  }
  return { tienda, alertas: A.length, enviados, prog, meta };
}

// Chats que el bot pasó a una asesora: avisa una vez por chat y abre ese chat en MIA al tocar el aviso.
async function asesora(row: any) {
  const { mia_user: user, tienda } = row;
  let s;
  try { s = await refresh(row.refresh); await sql`update oficina_sesiones set refresh = ${s.refresh}, ok = true, error = null, actualizado = now() where mia_user = ${user} and tienda = ${tienda}`; }
  catch (e: any) { return { tienda, error: String(e.message || e) }; } // la revisión de cada hora se encarga de avisar si la sesión se cerró
  const L = ((await rpc(s.access, "wa_para_asesora", { _tienda: tienda })) || []) as any[];
  const dia = new Date(Date.now() + OFF * 36e5).toISOString().slice(0, 10);
  const nuevos = L.filter(c => c.espera_desde && Date.now() - new Date(c.espera_desde).getTime() < 45 * 60e3);
  let enviados = 0;
  for (const c of nuevos.slice(0, 4)) {
    const k = "ase-" + c.id + "-" + String(c.espera_desde).slice(0, 16);
    const r = await sql`insert into oficina_avisos (mia_user, tienda, clave, dia) values (${user}, ${tienda}, ${k}, ${dia}) on conflict do nothing returning clave`;
    if (!r.length) continue;
    const quien = c.nombre || c.telefono || "Un cliente", cod = c.pedido_codigo ? ` · Pedido #${String(c.pedido_codigo).replace(/^#/, "")}` : "";
    const n2 = await pushTo(user, tienda, (c.urgente ? "🔴 Urgente: " : "🙋 ") + quien + " necesita asesora", (String(c.derivada_motivo || "El bot pasó este chat a una asesora.") + cod).slice(0, 180), "", "https://mia-erp.pages.dev/whatsapp?chat=" + encodeURIComponent(c.id));
    if (n2) enviados += n2; else await sql`delete from oficina_avisos where mia_user = ${user} and tienda = ${tienda} and clave = ${k} and dia = ${dia}`;
  }
  return { tienda, esperando: L.length, nuevos: nuevos.length, enviados };
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  try {
    await instalar();
    const b = await req.json().catch(() => ({}));
    // Revisión programada (la llama pg_cron con el código guardado en oficina_config)
    if (b.accion === "asesora") {
      const cron = await cfg("cron");
      if (!cron || req.headers.get("x-cron") !== cron) return json({ ok: false, error: "no autorizado" }, 401);
      const hora = new Date(Date.now() + OFF * 36e5).getUTCHours();
      if (hora < 7 || hora >= 23) return json({ ok: true, dormido: true });
      const S = await sql`select * from oficina_sesiones where ok = true`;
      const out = []; for (const s of S) out.push(await asesora(s).catch(e => ({ tienda: s.tienda, error: String(e) })));
      return json({ ok: true, out });
    }
    if (b.accion === "revisar") {
      const cron = await cfg("cron");
      if (!cron || req.headers.get("x-cron") !== cron) return json({ ok: false, error: "no autorizado" }, 401);
      const hora = new Date(Date.now() + OFF * 36e5).getUTCHours();
      if (hora < 7 || hora >= 23) return json({ ok: true, dormido: true });
      const S = await sql`select * from oficina_sesiones where ok = true`;
      const out = []; for (const s of S) out.push(await revisar(s).catch(e => ({ tienda: s.tienda, error: String(e) })));
      return json({ ok: true, out });
    }
    // Todo lo demás exige tu sesión de MIA
    const token = String(b.token || ""), tienda = String(b.tienda || "");
    if (!token || !/^[0-9a-f-]{36}$/i.test(tienda)) return json({ ok: false, error: "falta sesión o tienda" }, 400);
    const user = await miaUser(token).catch(() => null);
    if (!user) return json({ ok: false, error: "sesión de MIA no válida" }, 401);
    const owner = await cfg("owner");
    if (!owner) await setCfg("owner", user); else if (owner !== user) return json({ ok: false, error: "Esta central pertenece a otra cuenta de MIA." }, 403);
    const ts = await rpc(token, "mis_tiendas", {}).catch(() => []);
    if (!(ts || []).some((t: any) => t.id === tienda)) return json({ ok: false, error: "No tienes acceso a esa tienda en MIA." }, 403);

    switch (b.accion) {
      case "hola": {
        const pub = await vapid();
        const ses = await sql`select ok, error from oficina_sesiones where mia_user = ${user} and tienda = ${tienda}`;
        const subs = await sql`select count(*)::int as c from oficina_suscripciones where mia_user = ${user} and tienda = ${tienda}`;
        return json({ ok: true, vapid: pub, sesion: ses[0]?.ok ?? null, sesion_error: ses[0]?.error ?? null, aparatos: subs[0].c });
      }
      case "estado_get": {
        const r = await sql`select clave, valor from oficina_estado where mia_user = ${user} and tienda = ${tienda}`;
        return json({ ok: true, items: Object.fromEntries(r.map(x => [x.clave, x.valor])) });
      }
      case "estado_set": {
        const items = b.items || {};
        for (const [k, v] of Object.entries(items) as [string, any][]) {
          if (!/^unclick-[a-z-]{2,40}$/.test(k) || typeof v?.t !== "number") continue;
          if (JSON.stringify(v).length > 200000) continue;
          await sql`insert into oficina_estado (mia_user, tienda, clave, valor) values (${user}, ${tienda}, ${k}, ${sql.json(v)})
                    on conflict (mia_user, tienda, clave) do update set valor = excluded.valor where (oficina_estado.valor->>'t')::bigint < ${v.t}`;
        }
        return json({ ok: true });
      }
      case "suscribir": {
        const sub = b.sub; if (!sub?.endpoint || !sub?.keys?.p256dh) return json({ ok: false, error: "suscripción incompleta" }, 400);
        await sql`insert into oficina_suscripciones (endpoint, mia_user, tienda, sub, dispositivo) values (${sub.endpoint}, ${user}, ${tienda}, ${sql.json(sub)}, ${String(b.dispositivo || "").slice(0, 80)})
                  on conflict (endpoint) do update set mia_user = excluded.mia_user, tienda = excluded.tienda, sub = excluded.sub, dispositivo = excluded.dispositivo`;
        return json({ ok: true });
      }
      case "sesion": {
        // Una sesión de MIA aparte, solo para la central (así no se cierra la tuya).
        const s = await refresh(String(b.refresh || ""));
        if (s.user !== user) return json({ ok: false, error: "La sesión es de otra cuenta." }, 403);
        await sql`insert into oficina_sesiones (mia_user, tienda, refresh, ok, error, actualizado) values (${user}, ${tienda}, ${s.refresh}, true, null, now())
                  on conflict (mia_user, tienda) do update set refresh = excluded.refresh, ok = true, error = null, actualizado = now()`;
        return json({ ok: true });
      }
      case "probar": {
        const k = await pushTo(user, tienda, "Oficina Unclick", "¡Listo! Los avisos de tus agentes llegarán a este aparato aunque la app esté cerrada.");
        return json({ ok: true, enviados: k });
      }
      case "revisar_ahora": {
        const S = await sql`select * from oficina_sesiones where mia_user = ${user} and tienda = ${tienda}`;
        if (!S.length) return json({ ok: false, error: "Primero activa los avisos." }, 400);
        return json({ ok: true, out: await revisar(S[0]) });
      }
      case "apagar": {
        await sql`delete from oficina_suscripciones where mia_user = ${user} and tienda = ${tienda}`;
        await sql`delete from oficina_sesiones where mia_user = ${user} and tienda = ${tienda}`;
        return json({ ok: true });
      }
    }
    return json({ ok: false, error: "acción desconocida" }, 400);
  } catch (e: any) { console.error(e); return json({ ok: false, error: String(e?.message || e) }, 500); }
});
