# trabajadores-agentes-de-unclick

**Oficina Unclick**: una oficina virtual animada con agentes de IA para un e-commerce contraentrega. Cada agente trabaja en su área y entrega su reporte del día.

## Qué hace

- Muestra un plano de la oficina con 12 agentes: Gerente general, Supervisora de ventas, Analista del bot, Confirmadora de pedidos, Analista de riesgo, Atención al cliente, Recompra/CRM, Trafficker analista, Creadora de contenido, Coordinador logístico, Jefa de inventario y Analista financiero.
- Al hacer clic en un agente se abre su **reporte del día** (resumen, cifras clave, alertas y recomendaciones) y sus **tareas** (asignar, aprobar, pedir cambios, mandar a descansar).
- Arriba, el **Plan del gerente** junta los reportes de todos y ordena las prioridades del día; cada una se puede asignar al agente con un clic.
- **Dashboard** con datos reales: pedidos del día frente a la meta, confirmados, venta confirmada, gasto en Meta, ROAS y cierre del bot, con gráficos de los últimos 11 días. Las pantallas de la pared de la oficina muestran esas mismas cifras.
- **Reporte diario del bot** con el mismo formato que la hoja de Google Sheets (leads, respuesta, interesados, pedidos, ventas, gasto CBOWSP, CPA, ROAS) y el análisis del gerente. Se puede copiar y pegar en Google Sheets.
- **Descargar Excel:** baja el dashboard, el reporte del bot, el análisis, los reportes de los agentes y los mensajes listos en un archivo .xlsx.
- **Mensajes listos:** Lucía prepara un mensaje para cada cliente reprogramado o que no contestó, y Renata uno para cada cliente caliente sin pedido. «Aprobar y enviar» muestra el mensaje para revisarlo y, al confirmar, lo envía por WhatsApp desde el número de la tienda en MIA (igual que el chat de MIA). «Descartar» lo quita de la lista y no se envía.
- **Dar una orden:** una caja para escribir órdenes a los agentes. Cada orden se convierte en una propuesta con «Aprobar» y «Descartar», y solo se ejecuta al aprobarla y confirmar:
  - «Rosa, hoy ingresan 50 unidades de faja en la tarde»: Rosa anota el ingreso esperado, avisa si a la hora no llegó y, cuando confirmas que llegó, lo registra como entrada en el inventario de MIA.
  - «Confirma el pedido #1043» / «Cancela el pedido #1043»: cambia la gestión del pedido en MIA.
  - «Pausa el bot del 987654321» / «Reactiva el bot del …»: en ese chat de WhatsApp.
  - «Escribe al 987654321: texto»: envía el WhatsApp desde MIA.
  - Cualquier otra orden queda como tarea del agente; no cambia nada en tus sistemas.
- **Análisis** (últimos 14 días), con pestañas:
  - **Campañas:** gasto, leads, pedidos, entregados, venta, CPA y ROAS de cada campaña, con la sugerencia de Diego (pausar, bajar o subir 20%).
  - **Productos:** ganancia y margen por producto, antes de anuncios.
  - **Asesoras:** ranking por pedidos asignados, % de confirmación, % de entrega y venta.
  - **Reposición:** cuánto pedir al proveedor y hasta qué fecha, según lo que vendes por día y lo que tarda el proveedor.
- **Conectar Meta:** con un token de un usuario del sistema de Meta (pegado solo en la página; queda guardado en ese navegador), Diego puede pausar campañas o cambiar su presupuesto diario, siempre mostrando antes el cambio exacto para que lo apruebes.
- **Plantillas de WhatsApp:** al enviar un mensaje puedes elegir una plantilla aprobada de MIA, para clientes que no escribieron en las últimas 24 horas.
- **Alertas** arriba del plan (ROAS bajo, stock para menos de 3 días, campañas que gastan sin pedidos, ingresos de stock que no llegaron) y **avisos en el celular** con «Activar avisos». Los avisos solo llegan mientras la app está abierta o en segundo plano reciente; no hay un servidor que los mande con la app cerrada.
- **Resumen del día:** Martín arma un resumen (ayer, hoy, plan y alertas) que se abre solo la primera vez del día después de las 8 a. m., con botones para copiarlo o enviártelo por WhatsApp.
- La página se actualiza sola cada 10 minutos sin perder lo que aprobaste o descartaste ese día.
- **Modo aprobación:** los agentes leen y proponen. Lo que apruebas se ejecuta y lo que no apruebas no. La oficina solo escribe en MIA para: enviar WhatsApp, confirmar o cancelar pedidos, pausar o reactivar el bot en un chat y registrar ingresos de stock; y en Meta, solo si lo conectas, para pausar campañas o cambiar su presupuesto.
- **Pregúntale a Martín:** botón en el plan del gerente. Martín lee los reportes, el análisis, las alertas y las órdenes del día y responde lo que le preguntes, usando Claude con tu propia clave de la API de Claude (se guarda solo en tu navegador; cada pregunta cuesta unos centavos de dólar). No se le envían nombres ni teléfonos de clientes. No ejecuta nada: te dice qué botón usar.
- **Central (opcional, en tu propio Supabase):** con «Conectar central» lo aprobado, descartado y las órdenes se ven igual en el celular y la laptop, y los avisos llegan aunque la oficina esté cerrada. Ver `central/README.md`. Sin central, todo se guarda en cada aparato por separado.
- Los botones de abajo filtran por área.

## Cómo abrirla

**En el celular:** abre https://xiomsmartinezgalindo-rgb.github.io/trabajadores-agentes-de-unclick/ y agrégala a la pantalla de inicio (iPhone: Safari → Compartir → Agregar a inicio. Android: Chrome → menú ⋮ → Instalar app). Se abre como una app con su ícono.


Es un solo archivo, `index.html`, sin dependencias ni compilación. Ábrelo en el navegador.

## Metas

Definidas en `GOAL` dentro de `index.html`:

- **Pedidos programados:** mínimo 20 al día, y cada día 10% más que los programados ayer. Se cuentan igual que en MIA: pedidos confirmados que pasaron a «Programado» o ya salieron a ruta (sin cancelados, rechazados, devueltos ni duplicados), en el día de su fecha de programación.
- **ROAS:** 3 o más. Se mide como ROAS estimado: valor de los pedidos creados hoy (sin cancelados ni duplicados) × tasa de entrega ÷ gasto en Meta de hoy.

La Supervisora de ventas y el Trafficker reportan el avance y recomiendan subir o bajar presupuesto según el ROAS.

## Conexión con MIA y Meta

Con el botón **Conectar con MIA** entras con tu correo y contraseña de MIA ERP. La página lee los datos de hoy de tu tienda y cada agente arma su reporte:

- **Pedidos**: creados, confirmados, entregados, rechazados, riesgo y duplicados.
- **Bot de WhatsApp**: conversaciones del día, cierre en pedido, clientes con intención alta sin pedido y chats pasados a asesora.
- **Meta Ads**: gasto por día y por campaña, que MIA sincroniza desde tu cuenta de Meta.
- **Inventario**, **cobranza a couriers** y **ganancia del día**.

Solo lee: no cambia nada en MIA. Usa la clave pública (publishable) de Supabase que ya usa MIA; tus datos los protege tu inicio de sesión.

La conexión no funciona dentro de Claude (ahí la página no puede salir a internet). Úsala desde GitHub Pages.

Sin iniciar sesión, la oficina muestra datos de ejemplo. Las tareas de los agentes son una simulación y se pierden al recargar.
