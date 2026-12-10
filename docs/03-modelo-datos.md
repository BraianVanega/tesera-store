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
- Transferencia: `round(lista × (1 − 0.10))`. Parámetro `TRANSFER_DISCOUNT_PCT = 10` en `config.ts`.
- Mercado Libre (canal ML, futuro): siempre MP, precio calculado aparte con su comisión.
- Umbral de envío gratis sobre subtotal **a lista**: CABA 30.000 · GBA 40.000. Interior (MdP incluido): sin envío gratis.
- Comunicación: "10 % OFF pagando por transferencia"; nunca recargo por tarjeta.

## Club Tésera (cuentas de clientes, Brai 09/12)

- Cuenta **opcional** (nunca obligatoria para comprar): email + contraseña (scrypt), sesión propia en la cookie httpOnly `tsr_cuenta` (tabla `CustomerSession`, se guarda el hash del token), separada del login del panel.
- **Bienvenida, una sola vez y nunca acumulable** (`src/lib/domain/club.ts`):
  - Con Mercado Pago: **10 % OFF** (`config.club.welcomeDiscountPct`) sobre el subtotal a lista → `Order.benefit = WELCOME_DISCOUNT`.
  - Con transferencia: el 10 % de siempre **más envío gratis** → `WELCOME_FREE_SHIPPING`. Si el envío ya era gratis, no hay nada extra.
  - Requisitos: email confirmado y ninguna compra previa (pagada, en curso o pendiente con beneficio) de la cuenta **ni de su email o teléfono** como invitado.
  - **Piso de margen:** el beneficio solo se aplica si el pedido deja ≥ `config.minDropshipMarginPct` (15 %) de ganancia sobre lo cobrado por productos (`meetsMarginFloor`, con `orderProfit`). Si no llega, el pedido sale sin beneficio. Para que la bienvenida entre, Brai **sube los márgenes desde el panel**; no se toca en código.
  - Se recalcula siempre en el servidor (`createOrder`); el checkout solo lo muestra.
- Datos de entrega guardados (opcional, "Guardar estos datos en mi cuenta") para completar el checkout.
- Historial de pedidos con "volver a pedir" (suma al carrito lo que sigue publicado).
- **Avisos de stock** (`StockAlert`): "Avisame cuando vuelva" en la ficha; el cron horario `orders-maintenance` manda un email neutro por persona cuando vuelve y marca `notifiedAt`.
- Borrar la cuenta borra datos, sesiones y avisos; los pedidos quedan como registro de venta, sin vínculo (`customerId` → null).
- Fuera de esta fase: motor de promos del club en el panel y recordatorio de reposición.

## Flujo al confirmar una venta (`PAID`)

Todo es DROPSHIP: `POST /api/v1/orders` a SM con `externalOrderId = order.code`, `shippingCode` + `quoteId` del checkout (idempotente por `externalOrderId`; ver `04`). Si SM falla, el pedido queda `PAID` y lo reintenta el cron.

## Transferencia

1. Cliente elige transferencia → `Order` en `PENDING_PAYMENT`, `paymentDueAt = now + 24 h`. No se reserva nada: la sobreventa se cuida con el stock de SM al armar el carrito y el checkout.
2. Ve monto exacto con descuento, datos de la cuenta, botón copiar, sube comprobante (Blob) o lo manda por WhatsApp.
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
- **Fotos**: si el combo no tiene propias, la tienda muestra la primera de cada componente.
- **Panel**: Catálogo → "+ Nuevo combo" (SKU y cantidad por línea). Se crea sin publicar; se edita en su ficha como cualquier producto, más sus productos. Un combo no puede llevar otro combo.

## Stock propio y ventas manuales

Desde el 08/12 el stock propio no se vende en la tienda. Se controla en `/panel/stock` (entradas y conteos) y cada venta a conocidos se carga a mano (**Venta**, solo OWNER): crea un `ManualSale` (unidades, precio cobrado, último costo de entrada, nota sin PII) y un `StockMovement` SALE. Se ve aparte en `/panel/ventas` y no entra en el % del operador. Anularla borra la venta y devuelve las unidades (`RETURN`).


`LocalStock.quantity` se recalcula desde `StockMovement` (IN, SALE, ADJUST, RETURN). `unitCost` en IN incluye el envío prorrateado de la compra.

## Compras de stock propio (RestockOrder)

Cada compra a SM (Nota de Pedido, ver `12`) es un `RestockOrder` con sus líneas; al cargarla entra el stock (IN) y su flete se prorratea desde Costos.

## Ganancia por venta

- Dropship: `precio − (Σ costoCliente×cant + 2.300 por pedido + envío cotizado absorbido) − comisión MP/ML` (0 en transferencia, pero se resta el descuento). **El cargo de acondicionamiento de SM es $2.300 por pedido** (corregido por SM el 25/11). Costo del pedido = `dropshipOrderCost(lines)` en `pricing.ts`.
- **Regla de publicación:** el cargo fijo por pedido pesa más en pedidos de un solo producto barato. Definir un **pedido mínimo** o un margen mínimo por pedido (`config.minDropshipMarginPct`, lo define Brai). Brai, 04/12: los consumibles van por dropship sin pedido mínimo (el cargo por pedido no le afecta el margen). Cuantos más productos por pedido, mejor se diluye el cargo: sugiere subir el carrito mínimo en AMBA/Interior.
- Venta manual de stock propio: `precio cobrado − último costo de entrada` (fuera de la liquidación del operador).
- Costos fijos mensuales: **abono de SM $50.000** (`config.fixedMonthlyCosts`). ⏳ Brai define si se descuenta **antes** de calcular el % del operador (supuesto del kit) o lo absorbe él.
- Liquidación mensual: `ganancia de ventas − costos fijos` = ganancia neta; **% del operador (Eric) = `config.operatorProfitSharePct`, hoy 40 %**, y el resto es de Brai. Es un acuerdo transitorio (hasta que el negocio se estabilice): el % debe poder cambiar sin tocar código y la liquidación guarda el % vigente de cada mes. Los costos reales vienen de `unitCost` y `shippingCost`. El panel muestra también el **punto de equilibrio** del mes (cuánto margen falta para cubrir el abono).

## Convenciones

- Dinero en `Int` de pesos. Fechas en UTC, mostrar en America/Argentina/Buenos_Aires.
- Códigos de pedido legibles y no secuenciales (ej. `TS-7K3QX9`) para no exponer volumen.
- Datos del cliente (nombre, teléfono, dirección) en `Customer`/`Address`, con borrado/anonimización posible (ver `07`).
