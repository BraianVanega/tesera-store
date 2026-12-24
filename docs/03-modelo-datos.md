# 03 · Modelo de datos y flujos

El esquema ejecutable está en `prisma/schema.prisma`. Este doc explica las reglas. Estado: borrador 24/11/2026; pendiente confirmar con SM el cargo de dropship y el mínimo de compra (ver `11`).

> **Cambio del 08/12 (Brai):** todo se vende por dropship de SM en todo el país; Mar del Plata pasa a ser Interior (envío cotizado, sin envío gratis). Se sacaron el cadete, el retiro, el envío en el día, las tandas, el encargo y `/amigos`. El stock propio se controla en el panel y sus ventas se cargan a mano (venta manual). El código de LOCAL/ENCARGO (reservas, entrega local, `Encargo`, `MDP`) se sacó en el PR de limpieza del 08/12.

## Zonas

| Zona | Detección | Fuentes |
|---|---|---|
| AMBA | la cotización de SM trae `moova-flex` | DROPSHIP |
| INTERIOR | resto, Mar del Plata incluido (08/12) | DROPSHIP |

El enum `Zone` de la base conserva `MDP` para pedidos viejos; la tienda ya no lo usa.

CABA vs GBA (para el umbral de envío gratis): CABA = CP numérico 1000–1499; el resto de AMBA = GBA. Implementado en `src/lib/domain/zone.ts`.

## Disponibilidad

`availability(producto, zona)` → `{ available:false } | { available:true, source, delivery }`. Regla completa en `src/lib/domain/availability.ts`:

- Todas las zonas: DROPSHIP si hay oferta DROPSHIP de SM con stock (consumibles incluidos, Brai 04/12); si no, no disponible. El stock propio no cuenta (08/12).

## Precios

- `Product.price`: lista en pesos enteros, ya incluye +5 % para cubrir la comisión de MP.
- **Mismo precio con transferencia o MP** (Brai, 11/12): se sacó el 10 % OFF general por transferencia. El único descuento es la bienvenida del Club Tésera (abajo).
- Mercado Libre (canal ML, futuro): siempre MP, precio calculado aparte con su comisión.
- **Envío gratis: monto fijo de $ 40.000 en todo el país** (Brai, 16/12), `config.freeShippingRule.fixedAmount`. Con `null` vuelve el cálculo por zona que sigue.
- Umbral de envío gratis sobre subtotal **a lista**, por zona (CABA, GBA, Interior). **Calculado** (Brai, 11/12): `monto = (cargo SM + domicilio más barato) / (margen típico − 10 %)`, redondeado hacia arriba a $ 5.000. Margen típico = mediana de `(precio / 1,05 − costo) / precio` de los productos publicados con stock (sin combos). Envío = el **domicilio** más barato cotizado a SM (Brai, 13/12: el envío gratis es también a domicilio; sin domicilio, la opción más barata) para CP de referencia (CABA 1425, GBA 1704; Interior 7600, 5000 y 2000, el más caro). Si una cotización falla, la zona conserva su monto. Se guarda en `SyncState` (`shipping.freeThresholds`); lo recalculan el cron `sm-sync-full`, "aplicar márgenes" y el botón del panel (`src/lib/shop/free-shipping-store.ts`, `pnpm sm:sync free-shipping [--dry-run]`). 11/12, con la sucursal: CABA 50.000 · GBA 50.000 · Interior 60.000. 13/12, con el domicilio: CABA 50.000 · GBA 65.000 · Interior 80.000 (margen 27,5 %). En el checkout, con envío gratis, la sucursal y el domicilio estándar van en $ 0 y lo más caro paga solo la diferencia ("Diferencia de envío" en el resumen).
- Comunicación: nunca recargo por tarjeta.

## Club Tésera (cuentas de clientes, Brai 09/12)

- Cuenta **opcional** (nunca obligatoria para comprar): email + contraseña (scrypt), sesión propia en la cookie httpOnly `tsr_cuenta` (tabla `CustomerSession`, se guarda el hash del token), separada del login del panel.
- **Bienvenida** (Brai, 11/12): `config.club.welcomeDiscountPct` (10 %) OFF en la primera compra, **solo pagando por transferencia** y con el email verificado. "Primera" = sin pedidos pagados (por cuenta, email o teléfono) ni otro pendiente con descuento (`Order.discount > 0`: es el único descuento que existe). Piso: solo si el pedido deja al menos `config.minDropshipMarginPct` (15 %) de ganancia sobre lo cobrado por productos; si no, el checkout avisa que no aplica. Lógica pura en `src/lib/domain/club.ts`, recalculada en `createOrder`. La escala de fidelización viene después. (Historia: 09/12 hubo otra bienvenida, 10/12 se sacó.)
- **Modo discreto guardado en la cuenta** (`Customer.discreet`): al prenderlo o apagarlo con sesión (ojo del header, banner o `/cuenta`) se guarda; al entrar, si la cuenta lo tiene, se prende en ese dispositivo (y si estaba prendido en el dispositivo, se guarda en la cuenta: gana "prendido").
- Datos de entrega guardados (opcional, "Guardar estos datos en mi cuenta") para completar el checkout.
- Historial de pedidos con "volver a pedir" (suma al carrito lo que sigue publicado).
- **Avisos de stock** (`StockAlert`): "Avisame cuando vuelva" en la ficha; el cron horario `orders-maintenance` manda un email neutro por persona cuando vuelve y marca `notifiedAt`.
- Borrar la cuenta borra datos, sesiones y avisos; los pedidos quedan como registro de venta, sin vínculo (`customerId` → null).
- Fuera de esta fase: recordatorio de reposición.

## Flujo al confirmar una venta (`PAID`)

Todo es DROPSHIP: `POST /api/v1/orders` a SM con `externalOrderId = order.code`, `shippingCode` + `quoteId` del checkout (idempotente por `externalOrderId`; ver `04`). Si SM falla, el pedido queda `PAID` y lo reintenta el cron.

## Transferencia

1. Cliente elige transferencia → `Order` en `PENDING_PAYMENT`, `paymentDueAt = now + 24 h`. No se reserva nada: la sobreventa se cuida con el stock de SM al armar el carrito y el checkout.
2. Ve monto exacto (con la bienvenida del club si aplica), datos de la cuenta, botón copiar, y manda el comprobante por WhatsApp (desde el 10/12 no se sube a la web).
3. Eric lo ve en "Transferencias a verificar" y marca pagado → `PAID` (`verifiedBy`, `paidAt`).
4. Cron `expire-transfers` (cada hora): vencidos → `CANCELLED`.

El titular de la cuenta que ve el cliente en su banco es el titular real, no el nombre de la tienda (limitación del banco; se avisa en la pantalla).

## Estados

`OrderStatus`: PENDING_PAYMENT → PAID → FULFILLING → SHIPPED → DELIVERED · CANCELLED.
`RestockStatus` (compras de stock propio): BORRADOR → ENVIADO → RECIBIDO.
Transiciones válidas centralizadas en `src/lib/orders/transitions.ts` (nadie escribe `status` directo).

## Combos

Un combo (Brai, 09/12) es un `Product` con filas en `ComboItem` (componente + cantidad) y **sin ofertas propias**. El cliente lo compra como un producto; a SM se le piden sus partes.

- **Stock**: combos completos que alcanzan con el stock DROPSHIP de cada componente (`comboOffer`, `src/lib/domain/combo.ts`). Un componente agotado o sin sincronizar agota el combo.
- **Costo**: suma de costos × cantidad. Es el `unitCost` del `OrderItem` y la base del precio (margen de la categoría o precio fijo, mismo `priceFor`).
- **SM**: la cotización del checkout, el costo del pedido y el despacho desarman el combo con `loadSmRecipes` (`src/lib/sm/recipes.ts`) y suman los SKUs repetidos en una sola línea.
- **Fotos** (Brai, 11/12): si el combo no tiene propias, la primera es una **imagen armada** (`/img/combo/[id]/[v]`): las fotos de sus partes (el juguete grande, los consumibles abajo) sobre un tono de la paleta, con íconos según el nombre (`src/lib/catalog/combo-art.ts`, compuesta con sharp, caché de un año; la versión de la URL cambia si cambian las fotos de las partes). Después, la foto de cada componente. Para un combo nuevo con otro nombre, sumar su ícono en `ICON_RULES`.
- **Panel**: Catálogo → "+ Nuevo combo" (SKU y cantidad por línea). Se crea sin publicar; se edita en su ficha como cualquier producto, más sus productos. Un combo no puede llevar otro combo.

## Stock propio y ventas manuales

Desde el 08/12 el stock propio no se vende en la tienda. Se controla en `/panel/stock` (entradas y conteos) y cada venta a conocidos se carga a mano (solo OWNER). Desde el 23/12 (Brai) una venta (`ManualSale`) tiene **uno o más productos** (`ManualSaleLine`: unidades, precio cobrado, último costo de entrada), un **cliente** opcional (`ManualClient`: nombre o apodo y teléfono opcional, solo del panel, nunca en logs ni auditoría; sin cliente = consumidor final), el **envío cobrado** (suma a lo cobrado, no a la ganancia) y una nota sin PII. Se carga desde `/panel/ventas` → Nueva venta (`recordManualSale`: una sola transacción; si un producto no alcanza no se registra nada) o desde Stock → Venta (un producto, consumidor final). Cada producto genera un `StockMovement` SALE. Se ve aparte en `/panel/ventas` y no entra en el % del operador. Anularla borra la venta entera y devuelve las unidades de cada producto (`RETURN`); el cliente queda.


`LocalStock.quantity` se recalcula desde `StockMovement` (IN, SALE, ADJUST, RETURN). `unitCost` en IN incluye el envío prorrateado de la compra.

## Compras de stock propio (RestockOrder)

Cada compra a SM (Nota de Pedido, ver `12`) es un `RestockOrder` con sus líneas; al cargarla entra el stock (IN) y su flete se prorratea desde Costos.

## Ganancia por venta

- Dropship: `precio − (Σ costoCliente×cant + 2.300 por pedido + envío cotizado absorbido) − comisión MP/ML` (0 en transferencia; se resta la bienvenida si se aplicó). **El cargo de acondicionamiento de SM es $2.300 por pedido** (corregido por SM el 25/11). Costo del pedido = `dropshipOrderCost(lines)` en `pricing.ts`.
- **Regla de publicación:** el cargo fijo por pedido pesa más en pedidos de un solo producto barato. Definir un **pedido mínimo** o un margen mínimo por pedido (`config.minDropshipMarginPct`, lo define Brai). Brai, 04/12: los consumibles van por dropship sin pedido mínimo (el cargo por pedido no le afecta el margen). Cuantos más productos por pedido, mejor se diluye el cargo: sugiere subir el carrito mínimo en AMBA/Interior.
- Venta manual de stock propio: `Σ (precio cobrado − último costo de entrada) × unidades` por producto; el envío cobrado no suma (fuera de la liquidación del operador).
- Costos fijos mensuales: **abono de SM $50.000** (`config.fixedMonthlyCosts`). ⏳ Brai define si se descuenta **antes** de calcular el % del operador (supuesto del kit) o lo absorbe él.
- Liquidación mensual: `ganancia de ventas − costos fijos` = ganancia neta; **% del operador (Eric) = `config.operatorProfitSharePct`, hoy 40 %**, y el resto es de Brai. Es un acuerdo transitorio (hasta que el negocio se estabilice): el % debe poder cambiar sin tocar código y la liquidación guarda el % vigente de cada mes. Los costos reales vienen de `unitCost` y `shippingCost`. El panel muestra también el **punto de equilibrio** del mes (cuánto margen falta para cubrir el abono).

## Convenciones

- Dinero en `Int` de pesos. Fechas en UTC, mostrar en America/Argentina/Buenos_Aires.
- Códigos de pedido legibles y no secuenciales (ej. `TS-7K3QX9`) para no exponer volumen.
- Datos del cliente (nombre, teléfono, dirección) en `Customer`/`Address`, con borrado/anonimización posible (ver `07`).
