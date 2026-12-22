# Central de la Oficina Unclick (Supabase)

Una función de Supabase (`oficina`) y unas tablas en el proyecto **propio** de la dueña (no en MIA):

- **Sincroniza** lo aprobado, lo descartado, las órdenes y los mensajes enviados entre celular y laptop.
- **Avisa** al celular aunque la oficina esté cerrada: cada 15 minutos (de 7 a. m. a 11 p. m., hora de Perú) revisa MIA y manda avisos de programados frente a la meta, ROAS bajo, stock para menos de 3 días, campañas que gastan sin pedidos e ingresos de stock que no llegaron. Cada aviso se manda una vez por día.

Seguridad:
- Cada llamada trae la sesión de MIA y la función la comprueba con MIA. La primera cuenta de MIA que la usa queda como dueña; otras cuentas no pueden entrar.
- Las tablas tienen RLS activado y sin políticas: la clave pública del proyecto no puede leerlas.
- Para revisar MIA sola, la central guarda una **sesión aparte** de MIA (no la contraseña). Se abre una vez, al activar los avisos. Si MIA la cierra, la central te avisa para activarla de nuevo.
- La revisión programada solo se acepta con un código aleatorio guardado en `oficina_config`.

Instalación (todo desde el navegador, sin tokens):
1. En supabase.com crear el proyecto `oficina-unclick` (región São Paulo).
2. Edge Functions → Deploy a new function → Via Editor → nombre `oficina` → pegar `functions/oficina/index.ts` → Deploy.
3. En la función, apagar «Enforce JWT verification» (las llamadas se comprueban con la sesión de MIA).
4. En la oficina tocar «Conectar central» y pegar la dirección `https://<proyecto>.supabase.co/functions/v1/oficina`.

La primera llamada crea sola las tablas, los permisos y la revisión cada 15 minutos (pg_cron + pg_net).
