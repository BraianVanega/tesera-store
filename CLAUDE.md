# Tésera — guía para Claude Code

Tienda online de "bienestar íntimo" (sex shop) para Argentina, con **envío discreto** como diferencial. Front propio en Next.js (no Tiendanube ni Shopify: el "modo discreto" y el checkout a medida no entran en una plataforma cerrada).

Dueño técnico: Brai (nk.studio, Mar del Plata). Operador del día a día: Eric, que **se suma más adelante** (Brai, 08/12): hasta entonces opera Brai y `config.operatorProfitSharePct` es 0. **No es socio**: cobrará un % de las ganancias solo al comienzo, hasta que el negocio se estabilice; el esquema puede cambiar, por eso el % es configuración (`config.operatorProfitSharePct`), nunca un número fijo en el código ni en la UI. Idioma de trabajo: **español** (código y commits en inglés, textos de UI y docs en español rioplatense).

> Leé este archivo entero antes de tocar nada. El detalle vive en `docs/`. Si algo de acá contradice un doc, gana este archivo y avisá.

## Qué hay en este repo

| Ruta | Contenido |
|---|---|
| `docs/01-arquitectura.md` | Stack, estructura de carpetas, decisiones y por qué |
| `docs/02-frontend.md` | Sistema de diseño, pantallas, zonas, modo discreto, hero 3D |
| `docs/03-modelo-datos.md` | Modelo, disponibilidad, flujo de venta, ganancia |
| `docs/04-integracion-sm.md` | API de SexShopMayorista (dropshipping + sync de stock) |
| `docs/05-mercadopago.md` | Checkout Pro / webhooks / transferencia / riesgos de rubro |
| `docs/06-shopify-viabilidad.md` | Decisión: por qué NO usar el carrito de Shopify |
| `docs/07-discrecion-y-privacidad.md` | Reglas de discreción, datos, legales |
| `docs/08-panel-eric.md` | Panel interno mobile |
| `docs/09-seo-geo-blog.md` | SEO, GEO, blog, schema, llms.txt |
| `docs/10-roadmap.md` | Fases con criterios de aceptación (**empezá por acá**) |
| `docs/11-riesgos-y-pendientes.md` | Lo que falta confirmar y riesgos |
| `docs/12-carga-stock-desde-pdf.md` | Cargar stock desde la Nota de Pedido (PDF) de SM |
| `docs/sm-api/` | Documentación oficial de la API de SM (PDF v1 del 19/11/2026 + texto). **Gana sobre cualquier resumen** |
| `design/reference/` | Pantallas del diseño aprobado (`.dc.html`) + `tienda.css`. Referencia visual, NO se copian tal cual |
| `prisma/schema.prisma` | Esquema completo |
| `src/lib/domain/` | Lógica pura (precios, zonas, disponibilidad) con tests |
| `.claude/commands/` | Slash commands del proyecto |

## Stack (fijo salvo que Brai diga otra cosa)

- Next.js (App Router) + TypeScript estricto, pnpm
- Tailwind CSS v4 con tokens como CSS variables (ver `docs/02-frontend.md`)
- Postgres + Prisma (Neon o Supabase) · Vercel (funciones en `gru1`)
- Mercado Pago: **Checkout Pro** (redirect) primero; Bricks después si hace falta
- Resend (emails), Vercel Blob (comprobantes), Vercel Cron (jobs)
- Zod para validar todo input externo (formularios, webhooks, respuestas de SM)
- Vitest (unit) + Playwright (e2e) · ESLint + Prettier
- Three.js solo en el hero desktop, import dinámico (`next/dynamic`, `ssr: false`)

## Comandos

```bash
pnpm install
pnpm dev                 # http://localhost:3000
pnpm test                # vitest
pnpm test:e2e            # playwright
pnpm lint && pnpm typecheck
pnpm prisma migrate dev
pnpm db:seed             # catálogo de ejemplo
pnpm catalog:import --file products.json [--images] [--dry-run]  # borradores desde /products de SM
pnpm sm:sync [stock|products [--full] [--images]|quote --cp 1824|provinces]  # SM (necesita SM_API_KEY)
```

## Reglas de negocio que NO se negocian

1. **Todo se vende por dropship de SM** (Brai, 08/12), en todo el país, Mar del Plata incluido. **Zonas por código postal:** CABA/GBA = AMBA (se confirma con la cotización de SM: trae `moova-flex`); el resto, MdP incluido, = Interior. Ver `src/lib/domain/zone.ts`. El **stock propio** de Brai no se vende en la tienda: se controla en el panel (Stock) y sus ventas se cargan a mano (**venta manual**, `ManualSale`), aparte de la liquidación del operador. **Combos** (Brai, 09/12): un producto con `ComboItem`; a SM se piden sus partes (docs/03 "Combos").
2. **Disponibilidad** la decide `availability()` (`src/lib/domain/availability.ts`). Nunca la UI. Disponible = oferta DROPSHIP de SM con stock. Consumibles (geles, aceites, preservativos) incluidos (Brai, 04/12).
3. **Un solo precio** (Brai, 11/12). `Product.price` es precio de lista (incluye +5 % por comisión de MP) y **nunca queda debajo del precio público sugerido de SM** (Brai, 18/12): el mayor entre el sugerido y `costo × (1 + margen) × 1,05`, redondeado al …90 más cercano (`smListPrice` en `pricing.ts`; el precio fijo gana sobre todo). Es el mismo precio con transferencia o MP: no hay descuento general por transferencia. Único descuento: **bienvenida del Club Tésera**, `config.club.welcomeDiscountPct` (10 %) en la primera compra de una cuenta con email verificado, **solo pagando por transferencia** y solo si el pedido deja al menos `config.minDropshipMarginPct` (15 %) de ganancia (`src/lib/domain/club.ts`). Nunca se comunica como recargo por tarjeta (Ley de tarjetas). Escala de fidelización: más adelante.
4. **Envío gratis** desde **$ 40.000 en todo el país** (Brai, 16/12; `config.freeShippingRule.fixedAmount`), sobre el subtotal **a precio de lista**. Con `fixedAmount: null` vuelve el monto **por zona** (CABA, GBA, Interior con MdP incluido; Brai, 11/12): los montos se **calculan solos** para que el pedido deje al menos `config.freeShippingRule.floorPct` (10 %) de ganancia después del envío y el cargo de SM, con el margen típico del catálogo (`src/lib/domain/free-shipping.ts`). **Gratis también a domicilio** (Brai, 13/12): se regala hasta el domicilio más barato (`freeShippingCap` en `src/lib/domain/shipping.ts`): sucursal y domicilio estándar en $ 0, lo más caro (expreso) paga solo la diferencia; por eso los montos se calculan con el domicilio más barato. Se recalculan en el sync diario completo, al aplicar márgenes y con "Recalcular ahora" (panel → Márgenes), y se guardan en `SyncState`. La tienda los lee con `getFreeShipping()`; el pedido, con `loadFreeThresholds()`. `config.freeShipping` es solo el respaldo. Nunca escribir montos a mano en componentes ni textos. Barra con el antifaz: `FreeShippingBar`. **Dónde se muestra** (Brai, 13/12): solo en el **carrito** y el resumen del checkout, cuando el cliente ya armó su pedido; la home dice solo "entregamos a todo el país" y la ficha no habla de envío gratis.
   **Compra mínima** (Brai, 16/12): `config.minOrderSubtotal` ($ 20.000) sobre el subtotal a precio de lista, sin envío, en todas las zonas. La exige el servidor (`minOrderError` en `src/lib/shop/checkout.ts`); el carrito dice cuánto falta.
5. **Transferencia:** pedido `PENDING_PAYMENT`, vence en 24 h. El despacho a SM se dispara recién en `PAID`. Vencido → `CANCELLED`. Se verifica desde el panel.
6. **Plazos:** CABA/GBA → **"Llega en 24 h"** (Brai, 02/12), y el banner de la cabecera dice "Envíos discretos a toda Argentina · Nacidos en Mar del Plata · Club Tésera: 10% OFF en tu primera compra" (`config.announcement`, Brai 11/12; "Nacidos" y el 10 % desde el 13/12); Interior → el plazo del transporte, tomado de la cotización. Una sola entrega por pedido. **"Encargo" es término interno**: nunca aparece en textos al cliente. Los textos viven en `config.delivery`.
7. **Pedido a SM:** `externalOrderId = order.code`. SM es idempotente por ese campo (reenviar devuelve `yaExistia:true`), así que se puede reintentar ante timeout. SM acepta pedidos aun sin stock (solo avisa con `warning`): la prevención de sobreventa es nuestra. Usar el `quoteId` cotizado en el **checkout** (con calle y número), no el del carrito. No enviar el email del comprador a SM.
8. **Los webhooks de MP se verifican** (firma + consulta del pago a la API) y son idempotentes por `payment.id`.

## Discreción (es el producto)

- Asuntos de email, títulos de pestaña y notificaciones **neutros** ("Mi pedido", "Novedades de tu compra"). Nada de "sex shop" en ningún texto que salga del sitio.
- Páginas de pedido/seguimiento/checkout: `noindex`, sin analytics de terceros, sin pixel de Meta/Google con nombres de producto.
- **Modo discreto** (modo noche neutro, fuentes de sistema, fotos desenfocadas): se prende y apaga con el **antifaz flotante** (`DiscreteFab`, abajo a la izquierda en todas las páginas de la tienda; Brai, 13/12, sin "Salir ya" ni ojo en el header). Persiste en cookie propia; no se manda a ningún tercero.
- **Mayores de 18** (Brai, 13/12): la primera vez, aviso de edad (`AgeGate`, `<dialog>` armado en el navegador, cookie propia `tsr_mayor`); "Solo mayores de 18 años" en el pie, también en el celular.
- **Legales** (Brai, 13/12): datos del vendedor en `config.legal`, solo en las páginas `/terminos`, `/privacidad`, `/cambios-y-devoluciones` (fuera del pie desde el 14/12); botón de arrepentimiento en `/arrepentimiento` (sin cuenta, marca el pedido para el panel). Textos en borrador hasta que los revise un profesional.
- Logs sin PII: nunca loguear dirección, teléfono, email completo ni contenido del carrito.
- Detalle y checklist: `docs/07-discrecion-y-privacidad.md`.

## Convenciones de código

- Dinero siempre en **enteros de pesos** (`Int`), nunca floats. Redondeo `Math.round` en un único lugar (`pricing.ts`).
- Lógica de negocio en `src/lib/domain/` (pura, sin I/O, 100 % testeada). Los route handlers y server actions solo orquestan.
- Server Components por defecto; `"use client"` solo donde hay estado/efectos.
- Todo lo que llega de afuera (SM, MP, formularios) pasa por un schema Zod antes de tocar el dominio.
- Errores de integraciones: registrar en `IntegrationLog` (sin PII) y reintentar con backoff; nunca tragarse el error.
- Commits chicos, en inglés, convencional (`feat:`, `fix:`, `chore:`). Una fase del roadmap = una o varias PRs, no un commit gigante.
- Textos de UI en español rioplatense, voz cálida y literal en títulos/SEO ("Sex Shop", "succionadores", "lubricantes").
- No inventes endpoints, campos ni tarifas de SM o MP: leé `docs/sm-api/` y la documentación oficial. Si falta un dato, dejá un `// TODO(brai):` y listalo en `docs/11-riesgos-y-pendientes.md`.

## Diseño

El diseño aprobado está en `design/reference/` (HTML de referencia + `tienda.css`). Dirección: **"vivo"** — tarjetas a sangre de 20–22 px, botones píldora, titulares grandes en minúscula (-0.035em), fondos grises cálidos para producto, cinta animada, secciones oscuras, sin cajas con borde. Paleta, tipografías y estados están en `docs/02-frontend.md`. No improvises una estética distinta; si algo no está cubierto, preguntá.

## Cómo trabajar

1. Abrí `docs/10-roadmap.md`, tomá la fase pendiente más baja.
2. Planificá antes de codear (modo plan) cuando la fase toca pagos, SM o discreción.
3. Escribí el test del dominio primero cuando haya reglas de negocio.
4. Al terminar una fase: `pnpm lint && pnpm typecheck && pnpm test`, marcá la fase en el roadmap y resumí qué quedó y qué falta.
5. Si te bloquea un dato que solo tiene Brai (credenciales, docs de SM, textos legales), parás y lo pedís; no lo inventes.

## Secretos

Nunca commitear `.env*`. Ver `.env.example`. Tokens de MP y SM solo en variables de entorno del servidor, jamás en código cliente (`NEXT_PUBLIC_*` solo para la public key de MP).


## Pendientes que bloquean fases (no inventar: preguntar a Brai)
- **Tope diario de pedidos de SM** y valores de `fulfillmentStatus`: bloquean el cierre de la Fase 3.
- **Carga de stock desde factura de SM**: hecha desde la Nota de Pedido (22/12, panel → Costos). Falta la factura propiamente dicha cuando haya un ejemplo.
