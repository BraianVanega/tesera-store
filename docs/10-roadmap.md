# 10 · Roadmap por fases

**Modo de trabajo acordado con Brai: una fase a la vez, con revisión.** Al terminar cada fase: correr `pnpm lint && pnpm typecheck && pnpm test`, tildar la fase acá, resumir qué quedó, y **parar a esperar el OK de Brai** antes de pasar a la siguiente (🛑).

Fuera de alcance de v1: facturación electrónica ARCA, verificación formal de edad, notificaciones externas (WhatsApp/push/email a Eric), redes sociales, canal Mercado Libre/Tiendanube, cripto (solo queda la interfaz).

**08/12 · Cambio antes del lanzamiento (Brai):** todo por dropship en todo el país (Mar del Plata = Interior), banner "Envíos en 24 h en CABA", ventas manuales del stock propio en el panel y operador fuera de la liquidación por ahora. Las notas de fases anteriores sobre MdP (cadete, tandas, retiro, encargos, `/amigos`) quedan como historia. El manejo de LOCAL/ENCARGO se sacó en el PR de limpieza (08/12).

---

## Fase 0 · Base del proyecto
- [x] `create-next-app` (App Router, TS estricto, Tailwind v4, pnpm), ESLint/Prettier, Vitest, Playwright.
- [x] Estructura de carpetas de `01-arquitectura.md`; `src/lib/config.ts`; `.env.example` → validación de env con Zod (`src/lib/env.ts`).
- [x] Copiar `prisma/schema.prisma` y `src/lib/domain/` del kit; CI (GitHub Actions: lint, typecheck, test, build).
- [ ] Deploy de preview en Vercel (región `gru1`) y base Postgres de desarrollo. ⏳ Falta que Brai cree/vincule el proyecto de Vercel y la base (`vercel.json` ya fija `gru1`).
- **Aceptación:** `pnpm dev` levanta; CI verde; los tests de dominio del kit pasan. 🛑
- _Notas 25/11:_ el schema del kit no validaba (enums en una línea; `url`/`directUrl` no van más en el schema con Prisma 7 → `prisma.config.ts`). Corregido sin cambiar modelos. CI escrito; falta verlo verde en GitHub (el repo todavía no tiene remoto).

## Fase 1 · Dominio puro
- [x] Revisar y completar `zone.ts`, `pricing.ts`, `availability.ts` (ya incluidos con tests).
- [x] `orders/transitions.ts` (máquina de estados) con tests.
- [x] `inventory`: recalcular stock desde movimientos, reserva y liberación.
- **Aceptación:** 100 % de cobertura en `domain/`; casos borde (consumibles, AMBA sin stock, carrito mixto) cubiertos. 🛑
- _Notas 25/11:_ 100 % de cobertura (CI lo exige). Nuevo `domain/cart.ts` (tandas Hoy / 5 a 10 días, "todo junto", líneas partidas) y `domain/inventory.ts`; prorrateo por valor en `pricing.ts`. AMBA pasa a "Llega en 48 h" (Brai).

## Fase 2 · Datos y catálogo
- [x] Migración Prisma + `db:seed` (≈ 12 productos de ejemplo con siluetas CSS).
- [x] `scripts/import-sm-catalog.ts` (usa Fase 3 cuando esté; antes, CSV de Buttman/SM que pasará Brai).
- [x] Subida de fotos a storage propio (una sola descarga por URL).
- **Aceptación:** catálogo navegable desde la base con ≥ 50 productos reales cargados. 🛑
- _Notas 25/11:_ migración inicial generada offline; migración, seed (2 veces) e importador (2 veces) probados contra un Postgres en memoria (PGlite): idempotentes. El importador lee el JSON de `/products` de SM (no hay CSV todavía) y crea **borradores** (sin publicar, sin categoría). Consultas de catálogo en `src/lib/catalog/queries.ts`; las pantallas son Fase 4. ⏳ **Faltan los ≥ 50 productos reales**: necesitan base, datos de SM (JSON o CSV) y la regla de precio de Brai.

## Fase 3 · Integración SM
- [x] ~~Confirmar con SM los ⏳ de `04`~~: "despacho sin etiqueta" confirmado el 25/11; el tope diario nadie lo sabe y se resuelve autorregulándose con los headers (ver `04`). Ya no bloquea.
- [x] `lib/sm/*`: client con rate limit, schemas Zod, sync (full diario / incremental / stock), quote (con cache), dispatch, poll de estado.
- [x] Crons (`/api/cron/sm-*`) y `pnpm sm:sync`. `IntegrationLog`.
- [x] Tests con fixtures de `tests/fixtures/sm/`.
- **Aceptación:** sync llena `SupplierOffer`; cotización por CP devuelve opciones y detecta AMBA; pedido de prueba creado en SM dos veces → una sola orden. 🛑
- _Notas 26/11:_
  - Módulos en `src/lib/sm/`:
    - `client.ts`: Bearer, timeout de 10 s, Zod en todo. Lee `X-RateLimit-*`, respeta `Retry-After` (si pide esperar más de 60 s, corta y sigue el próximo cron) y reintenta con backoff, incluido `POST /orders`, que es idempotente. Con menos del 20 % del cupo diario frena el sync; cotizar y crear pedidos siguen. Logs sin PII.
    - `sync.ts`: completo, incremental y stock. Nunca borra. El incremental guarda su cursor en la tabla nueva `SyncState` (migración `sync_state`) y solo lo avanza si la corrida terminó entera. El upsert por producto se movió a `catalog/upsert.ts` y lo comparte con `pnpm catalog:import`.
    - `quote.ts`: diferencia la cotización de carrito (solo CP: su `quoteId` se descarta) de la de checkout (la que se guarda). Precio en pesos enteros, plazo + 1 día de preparación, cache de 10 min.
    - `dispatch.ts`: `externalOrderId = order.code`, sin email ni bloque `comprador`. Los warnings de SM → `needsAttention`. Si faltan datos, no inventa nada: marca el pedido para Eric. Si SM falla, el pedido sigue `PAID` para reintentar.
    - `status.ts`: guarda `fulfillmentStatus` crudo y loguea cada valor nuevo. Pasa a `SHIPPED` con tracking o con "despachado".
  - **Oferta vieja = sin stock**: si una oferta no se sincronizó en `config.sm.staleHours` (30 h: stock diario, Brai 08/12), la tienda la muestra sin stock (`domain/supplier.ts`).
  - **La zona ahora sale de la cotización**: el chip de CP cotiza con SM y `moova-flex` = AMBA. Cierra "GBA cae en Interior" de la Fase 4. Sin key o con SM caído, vuelve a la detección por CP.
  - **Crons**: Vercel Hobby solo permite crons diarios. `vercel.json` corre el sync completo a las 03:00 (hora de Argentina); `.github/workflows/sm-cron.yml` dispara stock cada hora e incremental + seguimiento cada 2 h. Necesita los secrets `CRON_BASE_URL` y `CRON_SECRET`; sin ellos no hace nada. En Vercel Pro se puede pasar todo a `vercel.json`.
  - Tests:
    - 50 unitarios de SM.
    - 12 de integración contra Postgres real (`tests/integration/sm.test.ts`, con `TEST_DATABASE_URL`; CI levanta un Postgres). Cubren sync idempotente que no pisa lo curado, fallo a mitad sin borrar, oferta vieja, despacho doble con una sola orden, falta de datos y seguimiento.
    - Prueba manual con un SM falso local: crons por HTTP (401 sin secreto) y zona por cotización (1824 → AMBA).
  - El e2e refresca `syncedAt` antes de correr (`tests/e2e/global-setup.ts`). Si no, el catálogo del seed "se vence" a las 6 h.
  - ⏳ **Falta la prueba contra la API real** (necesita `SM_API_KEY`): `pnpm sm:sync products --full`, `pnpm sm:sync`, `pnpm sm:sync quote --cp 1824` / `1425` / `5000`. **No se crean pedidos reales**: el criterio "pedido de prueba dos veces → una orden" está probado con la respuesta documentada (`yaExistia`), no contra SM.
  - ⏳ La forma de `/stock` no figura en la doc: se asume `sku`/`stock`/`estado`. Confirmar con la primera respuesta real.

## Fase 4 · Tienda (frontend)
- [x] Tokens, layout, header con chip de zona, modo discreto (cookie), footer.
- [x] Home (mobile + desktop con hero), Catálogo, Ficha, Carrito (barra de envío, tandas Hoy/Encargo).
- [x] Hero 3D desktop con guardas de capacidad.
- [x] SEO on-page básico y `noindex` en rutas sensibles.
- **Aceptación:** pantallas fieles a `design/reference/`; Lighthouse mobile ≥ 90 en Performance/Accesibilidad en home y ficha; modo discreto completo; sin 3D en mobile ni en equipos débiles. 🛑
- _Notas 26/11:_
  - Rutas: `/`, `/sex-shop`, `/sex-shop/[categoria]`, `/producto/[slug]`, `/carrito` (noindex, título "Mi pedido"), `robots.txt`. Una sola forma para la ficha: `/producto/[slug]` (docs/09 pedía elegir una).
  - Estado en cookies propias, no httpOnly (para que "Salir ya" las borre al instante): `tsr_zona` (`ZONA:CP`), `tsr_carrito` (ids y cantidades), `tsr_discreto`. Todo pasa por Zod (`src/lib/shop/session.ts`).
  - Modo discreto sin parpadeo: script inline en `<head>` (`src/lib/discrete/guard.ts`) que aplica el tema, el título "Mi pedido" y el alt neutro de las fotos antes de pintar, y los mantiene en cada navegación. El layout no lee cookies, así que las páginas siguen prerenderizadas (PPR).
  - Lógica de vista pura y testeada al 100 %: `shop/view.ts` (badges, filtros, textos de envío) y `shop/cart-view.ts` (tandas, no disponibles, barra, totales). La cobertura exige 100 % también en `src/lib/shop/`.
  - Barra de envío gratis: en MdP con dos tandas mide **solo la tanda de hoy** (como en el diseño); con una tanda o "todo junto", todo el carrito. Regla en `freeShippingBase()` (dominio). ⏳ Brai confirma.
  - El catálogo se cachea 1 min (`use cache`, tag `catalog`); el carrito lee stock fresco. Ninguna página consulta la base durante el build (el build de CI pasa sin base).
  - Hero 3D: `three` por npm, cargado con `next/dynamic` solo en ≥ 1024 px con ≥ 4 núcleos y ≥ 4 GB; se quita sin WebGL, con renderer por software o con ≥ 20 frames lentos. Verificado con GPU real (Metal) y que no aparece en headless/software ni en modo discreto.
  - e2e (`tests/e2e/tienda.spec.ts`, 16 casos mobile + desktop) contra dev y contra `next start`: CP, consumibles fuera de MdP, carrito, tandas y "todo junto", modo discreto (persistencia, título, "Salir ya"). Necesitan `pnpm db:seed`. Otro puerto: `E2E_PORT=3100 pnpm test:e2e`.
  - ⏳ **Lighthouse no se midió** (falta correrlo; ver docs/11).
  - Fuera de esta fase: el botón "Continuar con tus datos" queda deshabilitado hasta la Fase 5; los links de ayuda/legales del footer y el newsletter del diseño, Fase 8; "más elegidos" por ventas reales, Fase 6 (hoy: los destacados del panel y, si no alcanzan, los últimos publicados; siempre solo con stock — Brai, 09/12).

## Fase 5 · Checkout y pagos
- _Definido por Brai (26/11):_
  - Cadete en MdP: **$ 2.500 por tanda**, gratis cada tanda desde $ 15.000.
  - Envío gratis: ~~solo la opción más barata en $ 0~~ → desde el 13/12, gratis hasta el domicilio más barato (sucursal y domicilio estándar en $ 0); lo más caro paga la diferencia.
  - Comprobante de transferencia: **por WhatsApp** (la subida a Blob se sacó el 10/12).
  - MP se integra con ayuda del MCP oficial (`.mcp.json`).
- [x] Checkout 3 pasos (`/checkout`); cotización de checkout con calle, número y sucursal; se guarda `quoteId`/`agencyId`. Todo se recalcula en el servidor (`createOrder`); la reserva de stock local es atómica (no sobrevende con dos compras simultáneas).
- [x] `PaymentProvider` + Mercado Pago Checkout Pro (REST), preferencia neutra, webhook firmado, consulta del pago e idempotente, efectivo vía MP con reserva extendida, reembolso → cancelación.
- [x] Transferencia: reserva 24 h, cuenta regresiva, datos copiables, comprobante por WhatsApp, vencimiento automático (cron `orders-maintenance`, cada hora desde GitHub Actions `cron.yml`) y `pnpm order:mark-paid`.
- [x] Confirmación y seguimiento en `/pedido/[code]?t=token` (sin token, "no encontramos ese pedido"; noindex, título "Mi pedido").
- [x] `markPaid` único: venta local + `StockMovement SALE`, encargos `PENDIENTE` y despacho a SM (si SM falla queda `PAID` y el cron reintenta). Adelanta parte de la Fase 6.
- Verificado con unit (232 tests, 100 % de cobertura en dominio, tienda y estados de pago), integración contra Postgres y e2e con SM y MP **falsos** (transferencia en MdP, MP con webhook firmado, GBA con sucursal).
- [x] **Pago en el sandbox de MP** (30/11, preview de Vercel + Supabase): pedido `TS-JM4A9X` → order de MP `processed/accredited` → webhook con firma válida → `PAID`, un solo `PaymentEvent`. El simulador de webhooks valida la firma (con su id inventado MP responde 404 y la tienda contesta 500 para que reintente: es lo esperado).
- Notas del sandbox: el comprador tiene que ser una cuenta de prueba **Comprador** creada en la app, distinta de la cuenta de prueba de "Credenciales" (esa es la vendedora: con ella el botón Pagar queda deshabilitado).
- ⏳ Falta: **despacho a SM**. SM no tiene sandbox: se propone probarlo con la primera compra real de Brai en producción (checklist de lanzamiento).
- **Aceptación:** pago de prueba en sandbox → `PAID`; webhook duplicado no duplica; transferencia vence y libera stock; pedido dropship de prueba despachado a SM. 🛑

## Fase 5.5 · Admin: catálogo (adelantado de la Fase 7, pedido por Brai el 30/11)
- [x] Auth del panel: "Entrar con Google" (Auth.js v5, sesión JWT) con allowlist en `User` y roles `OWNER`/`OPERATOR` (`src/lib/auth.ts`, `src/lib/panel/`). El rol se relee de la base en cada página y acción; `src/proxy.ts` solo redirige sin sesión. Allowlist: `pnpm panel:user add <email> --role OWNER`.
- [x] `/panel/catalogo` (solo `OWNER`), mobile first:
  - búsqueda por nombre o SKU; filtros publicado/borrador, categoría, con stock y **costo nuevo de SM** (`Product.pricedCost` ≠ costo actual);
  - ficha: nombre, descripción, categoría (con sugerida), margen propio **o** precio fijo, consumible y publicado; precio, transferencia y ganancia (tarjeta, transferencia y dropship) en vivo; nunca por debajo de costo + comisión de MP;
  - acciones en lote: publicar, despublicar, cambiar categoría o usar la sugerida;
  - `/panel/catalogo/margenes`: márgenes por categoría en la tabla `PricingRule`, con vista previa y "Aplicar" (no toca precios fijos).
- [x] `AuditLog` de cada cambio (antes/después, sin PII). `updateTag("catalog")`: la tienda lo muestra en el próximo request.
- [x] Tests: unit (acceso, formularios, reglas), integración (`tests/integration/panel.test.ts`) y e2e (`tests/e2e/panel.spec.ts`, cookie de sesión firmada sin Google).
- [x] Login con Google configurado (app en modo Prueba) y `AUTH_*` en Vercel Preview.
- **Aceptación:** ✅ (02/12) Brai entró con Google desde el celular, cambió precios y la tienda los muestra. Se encontró y corrigió que un segundo "Guardar" volvía al precio anterior.

## Fase 6 · Fulfillment y stock
- [x] `markPaid` → LOCAL/ENCARGO/DROPSHIP según `availability` (hecho en la Fase 5).
- [x] Entregas desde el panel (02/12): stock propio, encargos y lo de SM por separado (`src/lib/orders/fulfill.ts`, `Order.localDeliveredAt`).
- [ ] Movimientos de stock, encargos, restock semanal (borrador automático).
- [ ] Poll de estado de SM → `SHIPPED` con `trackingCode` (`DELIVERED` lo marca Eric hasta conocer los valores de `fulfillmentStatus`).
- [x] Carga de stock manual simple (02/12): "Entrada" con costo y "Contar" por producto en `/panel/stock`.
- [ ] Carga de una compra entera con vista previa editable (producto, cantidad, costo neto unitario, costo de envío a prorratear) y recepción en dos pasos (ENVIADO → RECIBIDO). Sin PDF en v1.
- **Aceptación:** los tres caminos de venta funcionan de punta a punta con datos de prueba. 🛑

## Fase 7 · Panel de Eric
- [x] **Hoy** (transferencias a verificar, entregas en MdP, pedidos con atención) y **Pedidos** (lista con filtros y detalle con acciones), para OWNER y OPERATOR, con `AuditLog` (02/12).
- [x] Stock propio (02/12), con ventas manuales (08/12).
- [x] ~~Pedido semanal~~: ya no aplica (08/12, todo por dropship; sin encargos).
- [x] Vista **Ventas** (solo `OWNER`, 02/12): facturación, ganancia y pedidos del mes.
- [x] Liquidación del operador con % configurable (hoy 40 %; acuerdo transitorio), calculada en Ventas (02/12). Falta el cierre mensual que guarde el % vigente.
- **Aceptación:** Eric completa un día de operación de ejemplo solo con el panel en su teléfono. 🛑

## Segunda parte (después del lanzamiento v1)
- [ ] **Carga de stock desde documento de SM** (`docs/12-carga-stock-desde-pdf.md`). Decisión 25/11: la fuente de verdad es la **factura/remito de lo que llega**, no la Nota de Pedido (que es solo lo pedido y puede diferir). La NP queda opcional para detectar faltantes.
- [ ] Pendiente para arrancar: **una factura o remito real de SM** (no la tenemos todavía) para fijar el parser. La vista previa permite editar cantidades, borrar líneas y agregar productos que no estén en el documento.
- [ ] Alertas de pago de cuenta corriente a SM.

## Fase 8 · Legales, emails y discreción
- [ ] Términos, privacidad, cambios y devoluciones, envíos, botón de arrepentimiento (textos los valida Brai con un abogado).
- [x] (02/12, se activan con `RESEND_API_KEY` + `EMAIL_FROM`: transferencia pendiente, pago recibido, en camino) Emails transaccionales neutros al cliente (confirmación y seguimiento) con Resend — *supuesto: sí se envía email al cliente aunque no haya avisos a Eric; Brai confirma*.
- [ ] Anonimización/supresión de datos; revisión con el checklist de `07`.
- **Aceptación:** checklist de discreción en verde para todas las pantallas y mails. 🛑

## Fase 9 · Blog SEO/GEO
- [x] Estructura MDX, componentes, JSON-LD, sitemap, robots, `llms.txt` (08/12).
- [x] Esqueleto de clústeres y 1 artículo modelo (lubricantes); test de frontmatter (08/12).
- [x] Métricas: Vercel Web Analytics y Speed Insights, sin cookies, fuera de las páginas sensibles (08/12).
- [ ] Redactar el resto de la primera tanda de guías (revisión de Brai).
- [ ] Aplicar el diseño del blog cuando exista.
- **Aceptación:** validación de datos estructurados sin errores; sitemap correcto; artículo modelo con respuesta inicial + FAQ. 🛑

## Fase 11 · Club Tésera (cuentas de clientes, Brai 09/12)
- [x] Cuenta opcional con email + contraseña que el navegador puede guardar; sesión propia separada del panel; confirmar email; olvidé/restablecer; borrar cuenta (09/12, rama `users`).
- [x] ~~Bienvenida: 10 % OFF con MP o envío gratis con transferencia~~ (09/12): **sacada el 10/12** (Brai: el club no lleva descuentos).
- [x] Modo discreto guardado en la cuenta y aplicado al entrar desde otro dispositivo (10/12).
- [x] Datos de entrega guardados en el checkout, historial con "volver a pedir" y avisos de stock por email (09/12).
- [x] ~~Motor de descuentos y promociones del club~~: descartado (10/12, el club no lleva descuentos).
- [ ] Recordatorio de reposición de consumibles.
- **Aceptación:** e2e de cuenta → compra → historial → volver a pedir → datos guardados → modo discreto en otro dispositivo; integración del servicio y de `createOrder` con cuenta. 🛑

## Fase 10 · Endurecimiento y lanzamiento
- [x] Headers (CSP sin nonce, HSTS, `Referrer-Policy: same-origin`, `X-Frame-Options`) y tope de 3 pedidos sin pagar por email o teléfono en 24 h (02/12).
- [ ] Rate limit de Vercel Firewall en `/pedido/*` y `/api/webhooks/*` (regla en el dashboard), dependabot.
- [ ] E2E completos (Playwright) en CI; pruebas de carga ligeras en cotización/checkout.
- [ ] Monitoreo y alertas (sync SM, webhooks MP).
- [ ] Checklist de lanzamiento (`11`), dominio, credenciales de producción de MP y SM, compra de prueba real.
- **Aceptación:** una compra real de punta a punta por cada medio de pago (MP, transferencia, efectivo) y por cada zona (MdP, AMBA, Interior). 🛑
