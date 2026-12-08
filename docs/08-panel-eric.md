# 08 · Panel interno de Eric

> **08/12 (Brai):** Eric se suma más adelante; hasta entonces opera Brai y `operatorProfitSharePct` es 0 (la fila del operador no aparece en Ventas). Todo se vende por dropship: "Para entregar en Mar del Plata" y los encargos quedan sin uso. En **Stock** el dueño registra **ventas manuales** del stock propio; se ven aparte en **Ventas**, con "Anular".

Mobile first (390 px), ruta `/panel`, `noindex`. Referencia: `design/reference/Panel.dc.html`. Notificaciones v1 (decisión de Brai): **solo el panel**, sin avisos externos a Eric; el panel debe ser la bandeja de entrada (contadores y badges visibles).

## Acceso

- **Implementado en la Fase 5.5:** "Entrar con Google" (Auth.js v5, sesión JWT de 30 días) con allowlist en la tabla `User`; roles `OWNER` (Brai) y `OPERATOR` (Eric). Alta y baja: `pnpm panel:user add <email> --role OWNER|OPERATOR` / `remove <email>`.
- `src/proxy.ts` redirige `/panel/*` a `/panel/entrar` sin sesión; cada página y cada server action vuelve a verificar el rol contra la base (`requirePanelPage` / `requirePanelAction`). Sin permiso: 404 (el panel no se anuncia).
- `OPERATOR` no ve costos de proveedor ni ganancia total; ve lo necesario para operar. `OWNER` ve todo. (Confirmar con Brai qué ve Eric de la liquidación: su % sí.)

## Vistas

| Vista | Qué hace |
|---|---|
| **Hoy** ✅ | Pedidos LOCAL para entregar hoy en MdP (dirección, teléfono, ítems), botón "Entregado". Contadores: transferencias a verificar, pedidos con `needsAttention`, stock bajo. |
| **Stock local** | Lista con cantidad; botones +/−; **"Cargar compra" a mano** (en v1: productos, cantidades, costo neto unitario y envío a prorratear → confirmar → "Recibir" al llegar la mercadería). La carga desde factura/remito de SM es segunda parte (ver `12-carga-stock-desde-pdf.md`), y "Ajustar conteo" (ADJUST con nota). |
| **Pedido semanal** | Borrador del `RestockOrder`: encargos pendientes + productos con stock < 2; total estimado para el pedido a SM; Eric revisa, Brai lo realiza; al llegar, "Recibido" carga stock y marca encargos RECIBIDO. |
| **Pedidos** ✅ | Filtros por estado, zona, medio de pago y código. Detalle con línea de tiempo y solo las acciones válidas para el estado (`orderActions`). OWNER ve además la ganancia estimada. |
| **Transferencias a verificar** ✅ (dentro de Hoy) | Comprobante (Blob privado, servido por `/panel/pedidos/[code]/comprobante` con sesión), monto exacto, vencimiento; "Marcar pagado" (`markPaid`, guarda `verifiedBy`) o "Cancelar pedido" (`cancelOrder`). |
| **Catálogo** (solo `OWNER`, Fase 5.5) | Buscar todos los productos de SM; publicar, categoría, margen propio o precio fijo, con precio y ganancia en vivo; acciones en lote; aviso de costos nuevos de SM. |
| **Ventas** (solo `OWNER`) | Facturación, ganancia y pedidos del mes. |
| **Liquidación** | Ganancia del mes y el % de Eric (configurable, hoy 40 %), el resto para Brai; detalle por venta (ver fórmulas en `03`). |

## Implementado (panel de pedidos, 02/12)

- Pestañas: **Hoy** y **Pedidos** para OWNER y OPERATOR; **Catálogo** solo OWNER. `/panel` → `/panel/hoy` (en `src/proxy.ts`).
- Entregas por partes (`src/lib/orders/fulfill.ts`): lo de stock propio (`Order.localDeliveredAt`), lo encargado (encargos → ENTREGADO) y lo de SM ("Llegó lo de SM": SHIPPED → DELIVERED). El pedido pasa a DELIVERED cuando no queda nada por entregar, recorriendo las transiciones válidas.
- Contacto: botón de WhatsApp al cliente con saludo neutro (sin nombres de productos) y "Llamar".
- Cada acción deja `AuditLog` (`order.paid`, `order.cancel`, `order.delivered.local`, `order.delivered.encargos`, `order.delivered`, `order.attention.resolved`).
- **Stock** (`/panel/stock`, OWNER y OPERATOR): lista de lo que hay en Mar del Plata (en mano, reservado, disponible) y "Sumar otro producto" para cargar algo que todavía no tenía stock.
  - "Entrada" (`IN`): unidades que llegaron. El costo por unidad solo lo carga y lo ve OWNER; a Eric se le ignora.
  - "Contar" (`ADJUST` por la diferencia, con motivo obligatorio). No deja bajar de lo reservado por pedidos sin pagar.
  - `AuditLog` `stock.in` / `stock.adjust` e invalida el catálogo de la tienda.
- **Ventas** (`/panel/ventas`, solo OWNER): pedidos pagados del mes (por `paidAt`, sin los cancelados), facturación, ganancia (la misma del detalle) y la **liquidación**: ganancia − `config.fixedMonthlyCosts` = neta; Eric cobra `config.operatorProfitSharePct` de la neta si es positiva. Avisa los pedidos sin costo cargado. Es una vista calculada: todavía no se "cierra" el mes ni se guarda el % de cada mes.
- Pendiente: Pedido semanal (encargos agrupados), recepción en dos pasos y cierre mensual de la liquidación.

## Alertas visibles (sin salir del panel)

- Transferencia por vencer (< 3 h).
- Pedido a SM con warning (stock o recálculo de envío) → `needsAttention`.
- Saldo de cuenta corriente en SM: recordatorio manual semanal (la API no lo expone).
- Sync de SM fallando (último `syncedAt` viejo).

## Reglas

- Toda acción que cambia estado o stock pasa por funciones de dominio (`markPaid`, `recordStockMovement`, `transition`) y deja rastro (`AuditLog`: quién, qué, cuándo).
- Acciones destructivas piden confirmación.
- Sin datos personales innecesarios en listados; el detalle de dirección solo en el pedido a entregar.
