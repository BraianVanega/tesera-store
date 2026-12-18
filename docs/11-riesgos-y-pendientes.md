# 11 · Riesgos y pendientes

## Confirmado por SM (24/11/2026)

- **Cargo de acondicionamiento: $2.300 por pedido** de dropshipping (corregido por la vendedora el 25/11; antes se había entendido "por unidad"). El envío se cobra aparte.
- **Podemos usar las imágenes del proveedor que vienen por la API** (confirmado 25/11). Se descargan una vez y se sirven desde nuestro storage (ver `04`). Las descripciones/textos de SM: sin confirmar, escribir los propios.
- **Nuestra cuenta tiene habilitado el despacho sin etiqueta** (confirmado 25/11): la cotización por API funciona.
- **Todos los envíos son neutros** (paquete y remitente), incluidos los de Mercado Envíos (confirmado 25/11).
- **Abono mensual: $50.000 ARS** (costo fijo del negocio; entra en la liquidación, ver `03`).
- **La lista de precios para stock por mayor es la misma `costoCliente` de la API** (no hay otra lista).
- Envío al interior por **Mercado Envíos**.

## Preguntas abiertas para SM (ya no bloquean: se resuelven en producción)

- [ ] **Tope diario** de requests: SM tampoco lo sabe (25/11). Se asume conservador y el cliente lee los headers `X-RateLimit-Daily-*` para autorregularse (ver `04`). Reconfirmar cuando haya una key activa.
- [ ] Lista completa de valores de `fulfillmentStatus`: SM no la sabe. Se descubren en producción (el poll loguea cada valor nuevo) y mientras tanto `DELIVERED` lo marca Eric a mano.
- [ ] **Retención** y protección de los datos del comprador en SM (solo se confirmó que los envíos son neutros).
- [ ] Política de cambios y fallas; compra mínima para pedidos de stock; si dan remito/tarjeta con nuestra marca.
- [x] ~~Envío al interior~~: sale por **Mercado Envíos** (confirmado por la vendedora el 24/11). La API de cotización lista `CORREO` y `MOOVA`: al integrar, mostrar el `carrierNombre` y el plazo que devuelva la cotización y verificar con un pedido de prueba qué transportista aparece realmente.
- [ ] Mínimo de compra y condiciones para las **compras de stock propio** (modo `STOCK`).

## Pendientes de Brai

- [ ] Datos de la cuenta bancaria para transferencias (alias/CBU/titular) → env.
- [ ] Credenciales de producción de MP y API key de SM (solo en Vercel, nunca en el repo).
- [ ] Proyecto de Vercel (región `gru1`), base Postgres de desarrollo (Neon o Supabase) y remoto de GitHub: cierran la Fase 0.
- [x] **Login del panel con Google** (Fase 5.5, hecho el 02/12). En Google Cloud Console:
  1. Proyecto nuevo → "Pantalla de consentimiento de OAuth": tipo **Externo**, estado **Prueba**, con tu email y el de Eric como usuarios de prueba (gratis, sin verificación de Google).
  2. Credenciales → **ID de cliente de OAuth** → Aplicación web. URIs de redireccionamiento: `http://localhost:3000/api/auth/callback/google` y `https://tesera-store-git-feat-fase-5-5-ad-4ec47a-braianvanegas-projects.vercel.app/api/auth/callback/google` (y la de producción cuando exista).
  3. `AUTH_GOOGLE_ID`, `AUTH_GOOGLE_SECRET` y `AUTH_SECRET` (`openssl rand -base64 33`) en `.env.local` y en Vercel → Preview. Nunca en el chat.
  4. `pnpm panel:user add <tu email> --role OWNER`.
- [x] ~~**Regla de precio de lista**~~ (29/11): `costo × (1 + margen) × 1,05`. Margen por categoría en `config.listPrice` (25 % general, 50 % lubricantes) y propio por producto (`Product.marginPct`). Se cambia con `pnpm catalog:curate set|reprice`. Con transferencia, al 25 % el margen queda en ~18 % sobre el costo, antes del cargo de $2.300 de SM en dropship. **18/12:** el precio nunca queda debajo del sugerido de SM y se redondea a …90 (había 99 de 103 productos debajo, al 63–79 % del sugerido).
- [ ] **Combos y precios fijos debajo del sugerido** (18/12): los combos tienen precio fijo al 55–68 % de la suma de sugeridos y, con la regla nueva, algunos quedan más baratos que su producto principal solo. Definir con Brai.
- [ ] **Datos para los ≥ 50 productos reales** (Fase 2): un JSON de `/products` de SM (o la API key) o el CSV de Buttman/SM con su formato. Al curar: categoría, precio, si es consumible y publicar.
- [x] Plazo de **Interior**: el badge dice "Envío a todo el país" y el plazo del transporte sale de la cotización en el checkout (02/12).
- [x] Stock una vez por día (Brai, 08/12): se trae de SM a las 6 h (hora argentina) y queda fijo todo el día; `config.sm.staleHours` = 30. Riesgo: si SM se queda sin un producto durante el día, se puede vender igual; SM acepta el pedido con aviso y el panel lo marca para revisar.
- [x] ~~**`SM_API_KEY` en `.env.local`**~~ (29/11). La API real manda `dimensionesCm` con valores `null`: el schema ya lo acepta.
- [ ] Forma real de `GET /stock`: la doc no la muestra; se asumió `sku`/`stock`/`estado`.
- [ ] Secrets del repo de GitHub `CRON_BASE_URL` y `CRON_SECRET` (el mismo de Vercel) para los crons frecuentes de SM. Alternativa: Vercel Pro y todo en `vercel.json`.
- [x] ~~**Precio del cadete en MdP**~~: $ 2.500 por tanda (26/11), `config.mdpCourierFee`.
- [x] **Número de WhatsApp** para el comprobante de transferencia (`WHATSAPP_NUMBER`, cargado en Vercel). Es el único canal del comprobante: sin él no se muestra el botón.
- [ ] **Datos de la cuenta para transferir** (`TRANSFER_CBU`, `TRANSFER_ALIAS`, solo en Vercel). Sin ellos la página del pedido dice "te pasamos los datos por WhatsApp".
- [x] ~~**Credenciales de prueba de MP** y **`MP_WEBHOOK_SECRET`**~~ (Fase 5, cargadas en Preview). El MCP ayuda a integrar, pero la tienda llama a la API de MP con `MP_ACCESS_TOKEN`. Configurar la URL del webhook (`/api/webhooks/mercadopago`, evento **"Order (Mercado Pago)"**) en "Configuración de Webhooks" de la app.
- [x] ~~**Probar la firma del webhook con el simulador de MP**~~ (30/11: valida; compra de prueba pagada de punta a punta). La plantilla ya está confirmada con la doc oficial de Checkout Pro (Orders).
- [ ] **Pago con tarjeta después de vencida la reserva de MP**: con la API de Orders, MP no corta el link a las 2 h (la order dura `P4D` para cubrir el ticket de efectivo). Hoy ese pago cae en `late` y Eric lo resuelve. Si pasa seguido: cancelar la order de MP al vencer la reserva (guardar el id de la order).
- [ ] **`config.mpHoldHours`** (cuánto se reserva el stock mientras el cliente paga con MP): hoy **2 h**. ¿Va?
- [ ] Nombre de fantasía definitivo para `statement_descriptor` (hoy `"TESERA"`; MP acepta hasta 13 caracteres).
- [ ] Página del pedido sin token: con PPR el 404 es "blando" (HTTP 200 + noindex + "no encontramos ese pedido"). No expone datos; si se quiere un 404 real, hay que sacar la página del prerender parcial.
- [ ] Textos legales con un profesional (términos, privacidad, cambios, arrepentimiento). **Borradores publicados el 13/12** (`/terminos`, `/privacidad`, `/cambios-y-devoluciones`, `/arrepentimiento`) con los datos de Brai en `config.legal`; revisar sobre todo la regla de higiene (producto sin uso y cerrado) y el plazo de garantía.
- [ ] Email de contacto propio (Workspace con el dominio, Brai 13/12): sumarlo a `config.legal` y a las páginas legales; hoy el contacto es WhatsApp.
- [ ] Consultar con el contador si hace falta mostrar el "Data Fiscal" de ARCA en el sitio.
- [x] **`NOTIFY_EMAIL` en Vercel** (13/12): el email donde llegan los avisos de cuentas nuevas del club. Cargada en Production.
- [ ] Retención de datos (`PII_RETENTION_MONTHS`).
- [ ] Confirmar: ¿email transaccional al cliente? (el panel de Eric es el único aviso interno; el cliente necesita al menos la confirmación y el link de seguimiento).
- [ ] Qué ve Eric de costos y de la liquidación.
- [ ] Proveedor del plan B de pagos (cripto u otro) cuando se decida.
- [x] ~~**GBA sin cotización**~~: resuelto en la Fase 3; la zona sale de la cotización (`moova-flex`). Solo sin SM se vuelve a la detección por CP.
- [x] ~~**Envío gratis por tanda en MdP**~~: cada tanda paga su cadete salvo que llegue a $ 15.000 (26/11).
- [x] ~~**"Salir ya"**~~: se sacó (Brai, 13/12); el modo discreto se maneja con el antifaz flotante.
- [ ] **Lighthouse mobile ≥ 90** en home y ficha (aceptación de la Fase 4): no se pudo correr en esta sesión.
- [ ] Márgenes del resto de las categorías (hoy 25 %, salvo lubricantes 50 %).
- [ ] Al publicar los productos reales, despublicar los 12 de ejemplo del seed (`catalog:curate set --sku DEMO-… --unpublish`).
- [ ] **El e2e no tiene que correr contra Supabase**: `.env.local` apunta a la base del preview y el e2e crea pedidos y espera los productos de ejemplo. Correrlo con una base local: `DATABASE_URL=postgresql://tesera@127.0.0.1:54329/tesera DIRECT_URL=<igual> pnpm test:e2e`.
- [ ] e2e intermitente (ya existía): "GBA: opciones reales de SM…" a veces falla en móvil porque Next 16 deja la página anterior montada y oculta (dos textos iguales). Pasa al reintentar.
- [x] ~~Retiro, envío en el día y cadete en MdP~~: eliminados el 08/12 (todo por dropship). Borrar `PICKUP_*` de Vercel si estaban cargadas.
- [x] ~~PR de limpieza (dropship en todo el país)~~ (08/12): sin LOCAL/ENCARGO, encargos, reservas ni `MDP`. Migración `20261208150000_dropship_only`: los pedidos viejos con `MDP` pasan a `INTERIOR` y sus ítems a `DROPSHIP`.
- [ ] **Forma de cobro de las ventas manuales** (Brai, 08/12: "después vemos el método"). Hoy se carga precio y nota.
- [ ] **Emails:** crear la cuenta de Resend, verificar el dominio y cargar `RESEND_API_KEY` y `EMAIL_FROM` (ej. `Tésera <pedidos@tudominio.com.ar>`). Sin eso, no sale ningún email (el resto funciona igual).
- [ ] **Liquidación:** confirmar si el abono de SM ($ 50.000) se descuenta antes del % de Eric (hoy sí, supuesto del kit) y si hay otros costos fijos (`config.fixedMonthlyCosts`).
- [x] ~~Catálogo para amigos `/amigos`~~: eliminado el 08/12; queda el catálogo aparte en tesera-catalogo.vercel.app.
- [ ] **Cuando Eric se sume** (Brai, 08/12: más adelante): fijar su % en `config.operatorProfitSharePct` (hoy 0) y darlo de alta en el panel: `pnpm panel:user add <email> --role OPERATOR` (ya es usuario de prueba en Google). Ve Hoy y Pedidos, no costos ni catálogo.
- [ ] Diseño del blog (próximo paso de diseño). Bots de IA: se bloquean solo los de entrenamiento (GPTBot, ClaudeBot, CCBot, Bytespider, meta-externalagent, Applebot-Extended); los que buscan y citan quedan permitidos (`src/lib/seo/robots.ts`, 08/12).
- [ ] Quién firma las guías (hoy "Equipo Tésera") y si un/a profesional revisa los artículos de salud (`AUTHORS` en `src/lib/blog/schema.ts`).
- [ ] Activar **Web Analytics** y **Speed Insights** en el dashboard de Vercel (el código ya los carga).
- [ ] **Club Tésera, emails:** la verificación, el restablecer y los avisos de stock necesitan `RESEND_API_KEY` y `EMAIL_FROM`.
- [ ] Migración `20261210150000_club_no_discounts` (saca `Order.benefit` y agrega `Customer.discreet`; 0 pedidos con beneficio al 10/12): aplicarla en Supabase antes de desplegar.

## Riesgos

| Riesgo | Prob. | Impacto | Mitigación |
|---|---|---|---|
| Mercado Pago revisa/limita la cuenta por rubro. La cuenta está aprobada, pero sus políticas hablan de contenido erótico o para adultos | Media | Alto | Mantener lenguaje e imágenes no explícitos; tener la transferencia siempre disponible; plan B de procesador (interfaz `PaymentProvider`); guardar evidencia de la aprobación |
| Sobreventa: SM acepta pedidos sin stock (solo avisa) | Media | Medio | Sync frecuente, revalidar al despachar, `needsAttention` en el panel, mensaje al cliente si hay demora |
| Tope diario de requests de SM agotado por el sync | Media | Medio | Frecuencias conservadoras, leer headers, prioridad a cotización y pedidos |
| `quoteId` vencido (24 h) al despachar una transferencia lenta | Media | Bajo | SM recalcula y avisa; guardar warning; si el costo sube, lo absorbe la tienda (se registra) |
| Cotización con solo CP más cara que la real | Alta | Bajo | Segunda cotización en checkout con calle y número y usar ese `quoteId` |
| Fuga de información sensible (logs, analytics, emails) | Baja | Alto | Checklist de `07`, tests de ausencia de pixels, logs sin PII |
| Meta/Google restringen publicidad y contenido | Alta | Medio | SEO/GEO como canal principal; voz de bienestar; no depender de ads |
| Comprobantes o datos personales expuestos | Baja | Alto | Blob privado + URLs firmadas, retención, supresión |
| Dependencia de un único mayorista | Media | Medio | `Supplier` ya contempla Buttman; estructura de ofertas múltiples |
| Hero 3D baja performance en equipos medios | Media | Bajo | Guardas de capacidad; nunca en mobile |

## Checklist de lanzamiento

- [ ] Compra real por MP, transferencia y efectivo, y en MdP, AMBA e Interior.
- [ ] Webhook de MP en producción con firma verificada; reembolso de prueba.
- [ ] Pedido real a SM con `quoteId` y seguimiento hasta `DELIVERED` (primera compra real de Brai: prueba también el despacho de la Fase 5).
- [ ] Regenerar el secret de Protection Bypass de Vercel (quedó en el chat) y actualizar la URL del webhook de prueba de MP.
- [ ] Emails neutros revisados en Gmail/Outlook (asunto, remitente, vista previa).
- [ ] Todas las páginas sensibles con `noindex` y sin trackers de terceros.
- [x] Textos legales publicados (borrador) y botón de arrepentimiento probado (e2e, 13/12).
- [ ] Search Console (propiedad de dominio, por DNS) y Bing Webmaster, con el sitemap enviado. Sitemap, robots y `llms.txt` ya están (08/12).
- [x] Redes oficiales en `sameAs` de `Organization`: Instagram `tesera.sexshop` (09/12). Sumar otras redes en `ORG.sameAs` (`src/lib/seo/jsonld.ts`) cuando existan.
- [ ] Páginas de E-E-A-T que faltan: quiénes somos y contacto (términos, privacidad y cambios y devoluciones ya están desde el 13/12).
- [ ] Backups de la base y plan de recuperación.
- [ ] Alertas activas (sync SM, webhook MP, transferencias por vencer).
- [ ] Eric capacitado en el panel con un día de simulación.
- [ ] **Vercel Blob pausado** (10/12, límite de 2.000 subidas del plan gratis): las fotos ya no dependen de Blob (`/img/<id>` desde SM). Los comprobantes ahora llegan solo por WhatsApp, así que la tienda ya no usa Blob.
- [x] **Sync de stock caído 09–10/12:** 200 updates por página en una transacción pasaban los 5 s desde Vercel; con 30 h sin sync, 76 de 103 productos quedaron sin stock en la tienda. Ahora es una sola consulta por página (`syncStock`).
- [ ] **Crons por hora sin configurar:** el workflow `cron.yml` sale con "Faltan CRON_BASE_URL / CRON_SECRET". Cargar esos dos secrets en GitHub para tener stock y vencimientos cada hora (hoy solo corre el cron diario de Vercel).
- [ ] **`RESEND_API_KEY` falta en Vercel (producción):** sin ella no sale ningún email (verificación de cuenta, olvidé mi contraseña, pedidos).
- [ ] **Volver a subir comprobantes en la web** cuando Blob se reactive (~09/01/2027, Brai 10/12). Es una subida por pedido con transferencia, muy lejos del límite. El código sacado está en el historial de git (`uploadProofAction`, `ProofForm`, `uploadPrivateProof`, rama `fix/fotos-sin-blob`); se restaura dejando WhatsApp como segunda opción.
- [ ] Fotos desde SM: si SM cambia o borra la URL de una foto, se ve rota hasta el próximo sync de catálogo (que guarda las URLs nuevas).
