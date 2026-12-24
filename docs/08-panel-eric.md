# 08 · Panel interno de Eric

> **08/12 (Brai):** Eric se suma más adelante; hasta entonces opera Brai y `operatorProfitSharePct` es 0 (la fila del operador no aparece en Ventas). Todo se vende por dropship: se sacaron "Para entregar en Mar del Plata", los encargos y las reservas de stock (PR de limpieza, 08/12). En **Stock** el dueño registra **ventas manuales** del stock propio; se ven aparte en **Ventas**, con "Anular".

Mobile first (390 px), ruta `/panel`, `noindex`. Referencia: `design/reference/Panel.dc.html`. Notificaciones v1 (decisión de Brai): **solo el panel**, sin avisos externos a Eric; el panel debe ser la bandeja de entrada (contadores y badges visibles).

## Acceso

- **Implementado en la Fase 5.5:** "Entrar con Google" (Auth.js v5, sesión JWT de 30 días) con allowlist en la tabla `User`; roles `OWNER` (Brai) y `OPERATOR` (Eric). Alta y baja: `pnpm panel:user add <email> --role OWNER|OPERATOR` / `remove <email>`.
- `src/proxy.ts` redirige `/panel/*` a `/panel/entrar` sin sesión; cada página y cada server action vuelve a verificar el rol contra la base (`requirePanelPage` / `requirePanelAction`). Sin permiso: 404 (el panel no se anuncia).
- `OPERATOR` no ve costos de proveedor ni ganancia total; ve lo necesario para operar. `OWNER` ve todo. (Confirmar con Brai qué ve Eric de la liquidación: su % sí.)

## Vistas

| Vista | Qué hace |
|---|---|
| **Hoy** ✅ | Transferencias a verificar y pedidos con `needsAttention`. |
| **Stock propio** ✅ | Tabla (22/12): en mano, costo de la última compra, costo de lista de SM y precio de venta (costos solo OWNER). Al tocar un producto: "Entrada", "Contar" y (solo OWNER) "Venta" manual. |
| **Costos** ✅ (solo OWNER, pestaña propia desde 22/12) | Cargar compra desde la Nota de Pedido de SM (PDF + envío de la compra, `12-carga-stock-desde-pdf.md`), compras cargadas con su detalle y su envío, gastos del mes. Ventas usa estos costos para la ganancia. |
| **Pedidos** ✅ | Filtros por estado, zona, medio de pago y código. Detalle con línea de tiempo y solo las acciones válidas para el estado (`orderActions`). OWNER ve además la ganancia estimada. |
| **Transferencias a verificar** ✅ (dentro de Hoy) | Comprobante por WhatsApp (los viejos, subidos a Blob privado, se ven en `/panel/pedidos/[code]/comprobante` con sesión), monto exacto, vencimiento; "Marcar pagado" (`markPaid`, guarda `verifiedBy`) o "Cancelar pedido" (`cancelOrder`). |
| **Catálogo** (solo `OWNER`, Fase 5.5) | Buscar todos los productos de SM; publicar, categoría, margen propio o precio fijo, con precio y ganancia en vivo; acciones en lote; aviso de costos nuevos de SM. **Destacar en la home** (Brai, 09/12): casilla en la ficha, acción en lote y filtro "Destacados en la home". La home muestra primero los destacados **con stock** y completa con los últimos publicados; en las categorías, los sin stock van al final. |
| **Ventas** (solo `OWNER`) | Facturación, ganancia y pedidos del mes. **Nueva venta** del stock propio (23/12): varios productos, cliente (consumidor final, de la lista o nuevo), envío cobrado y fecha; lista de clientes con compras, total y última compra. |
| **Liquidación** | Ganancia del mes y el % de Eric (configurable, hoy 40 %), el resto para Brai; detalle por venta (ver fórmulas en `03`). |

## Implementado (panel de pedidos, 02/12)

- Pestañas: **Hoy** y **Pedidos** para OWNER y OPERATOR; **Catálogo** solo OWNER. `/panel` → `/panel/hoy` (en `src/proxy.ts`).
- Entrega (`src/lib/orders/fulfill.ts`): todo lo manda SM; el poll lo pasa a SHIPPED y "Llegó lo de SM" lo pasa a DELIVERED. "Reintentar envío a SM" si quedó pagado sin despachar.
- Contacto: botón de WhatsApp al cliente con saludo neutro (sin nombres de productos) y "Llamar".
- Cada acción deja `AuditLog` (`order.paid`, `order.cancel`, `order.delivered`, `order.attention.resolved`).
- **Arrepentimiento** (13/12): cuando un cliente usa el botón de arrepentimiento, el pedido queda en "requiere atención" (Hoy) con la nota "Arrepentimiento ARR-…, pedido el dd/mm… Responder dentro de las 24 h." y `AuditLog` `order.revocation_requested`. Se coordina la devolución con el cliente y se resuelve a mano.
- **Stock** (`/panel/stock`, OWNER y OPERATOR): lista del stock propio (en mano) y "Sumar otro producto" para cargar algo que todavía no tenía stock.
  - "Entrada" (`IN`): unidades que llegaron. El costo por unidad solo lo carga y lo ve OWNER; a Eric se le ignora.
  - "Contar" (`ADJUST` por la diferencia, con motivo obligatorio).
  - `AuditLog` `stock.in` / `stock.adjust` e invalida el catálogo de la tienda.
- **Ventas** (`/panel/ventas`, solo OWNER): pedidos pagados del mes (por `paidAt`, sin los cancelados), facturación, ganancia (la misma del detalle) y la **liquidación**: ganancia − `config.fixedMonthlyCosts` = neta; Eric cobra `config.operatorProfitSharePct` de la neta si es positiva. Avisa los pedidos sin costo cargado. Es una vista calculada: todavía no se "cierra" el mes ni se guarda el % de cada mes.
- Pendiente: cierre mensual de la liquidación.

## Alertas visibles (sin salir del panel)

- Transferencia por vencer (< 3 h).
- Pedido a SM con warning (stock o recálculo de envío) → `needsAttention`.
- Saldo de cuenta corriente en SM: recordatorio manual semanal (la API no lo expone).
- Sync de SM fallando (último `syncedAt` viejo).

## Reglas

- Toda acción que cambia estado o stock pasa por funciones de dominio (`markPaid`, `recordStockMovement`, `transition`) y deja rastro (`AuditLog`: quién, qué, cuándo).
- Acciones destructivas piden confirmación.
- Sin datos personales innecesarios en listados; el detalle de dirección solo en el pedido a entregar.
