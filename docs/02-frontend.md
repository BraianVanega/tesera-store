# 02 · Frontend

Referencia visual aprobada: `design/reference/*.dc.html` + `design/reference/tienda.css`. Son HTML de canvas (Claude Design); sirven para ver estructura, copy y estilos. **Reimplementar en React/Tailwind**, no copiar markup tal cual.

## Dirección de diseño: "vivo"

- Tarjetas a sangre, radio 20–22 px; botones **píldora**; sin cajas con borde.
- Titulares grandes en minúscula, grotesk, `letter-spacing: -0.035em`.
- Fondos de producto en gris cálido; siluetas CSS mientras no hay fotos reales (`sh-bottle`, `sh-jar`, `sh-kit`, `sh-lace`, `sh-vibe`).
- Cinta animada (ticker), secciones oscuras `#1D1311`, badges chicos redondeados.
- Hero con antifaz (isotipo) — 3D en desktop, SVG estático en mobile.
- Marca "Tésera": wordmark en Marcellus; todo el resto Hanken Grotesk.

## Tokens (`src/styles/tokens.css`)

| Token | Claro (default) | Oscuro / zonas `.t-dark` |
|---|---|---|
| bg | `#F3F0EB` | `#1D1311` |
| surface | `#E6E2DB` | `#251917` |
| text | `#1B1512` | `#EFE6DA` |
| accent | `#5C1A2C` (vino) | `#D9A27E` (oro rosa) |

Paleta de marca: nocturno `#14100E`, borra `#251917`, vino `#5C1A2C`, oro rosa `#D9A27E`, cobre `#8A4B2A`, piedra `#A8998C`, travertino `#EFE6DA`.

**Modo discreto** = tema aparte (no es el `.t-dark` de marca): fondo `#121212` neutro, **fuente de sistema**, fotos desenfocadas, wordmark reemplazado por un título neutro, `document.title = "Mi pedido"`. Se prende y apaga con el **antifaz flotante** (`DiscreteFab`, Brai 13/12): círculo con el antifaz abajo a la izquierda en el celular (a la derecha están los + de las tarjetas), píldora con el antifaz y "modo discreto" en la compu; en el carrito y el checkout sube para no tapar la barra fija. Con el modo prendido, el antifaz pasa a tonos neutros. Se sacaron el ojo del header y el botón "Salir ya". Persiste en cookie propia `tsr_discreto=1`. Ver `07-discrecion-y-privacidad.md`.

## Pantallas (mobile first 390 px, desktop 1280 px)

| Pantalla | Ref | Notas |
|---|---|---|
| Home | `Tienda-Home`, `Desktop` | Hero, ticker, carrusel "lo más elegido" (destacados con stock, hasta 8; flechas en desktop, Brai 09/12), banda oscura "modo discreto" con botón para probarlo (Brai 09/12), categorías, banda de envíos, bloque de privacidad, footer. Variantes: sin CP, MdP, AMBA, Interior, Discreto |
| Catálogo | `Tienda-Catalogo` | Filtros: "Hoy en MdP", categoría, precio |
| Ficha | `Tienda-Ficha` | Badge de disponibilidad por zona, un solo precio + invitación al club |
| Carrito | `Tienda-Carrito` | Barra de envío gratis, tandas "Llega mañana" / "Llega en 5 a 10 días" (nunca "encargo" de cara al cliente), "Prefiero recibir todo junto" |
| Checkout (3 pasos) | `Tienda-Checkout` | Datos → Envío → Pago (MP / Transferencia) |
| Confirmación | `Tienda-Confirmacion` | MP o Transferencia (monto exacto, timer 24 h, copiar alias/CBU, comprobante por WhatsApp) |
| Seguimiento | `Tienda-Seguimiento` | Estados abajo |
| Panel Eric | `Panel` | Ver `08-panel-eric.md` |

Pantallas aún sin rediseño "vivo" (heredaron estilos nuevos pero conservan el layout anterior): Catálogo, Ficha, Carrito, Checkout, Confirmación, Seguimiento y Panel. Cuando las implementes, aplicá la dirección "vivo" de la Home.

## Zona y disponibilidad en la UI

> **Cambio del 08/12 (Brai):** todo se vende por dropship de SM en todo el país; Mar del Plata pasa a ser Interior (envío cotizado, sin envío gratis). Se sacaron el cadete, el retiro, el envío en el día, las tandas, el encargo y `/amigos`. El stock propio se controla en el panel y sus ventas se cargan a mano (venta manual). Lo que sigue en este doc sobre LOCAL/ENCARGO queda como historia hasta el PR de limpieza.

- Chip de zona en el header: pide CP; guarda la zona en cookie `tsr_zona` (no es PII fuerte: solo CP y zona).
- Badges (texto exacto):
  - `Llega en 24 h` (AMBA: CABA y GBA, DROPSHIP con el envío de SM; Brai 02/12). Banner de la cabecera: "Envíos en 24 h en CABA" (`config.announcement`, Brai 08/12)
  - `Envío a todo el país` (Interior, Mar del Plata incluido): el plazo es el del transporte y se muestra en el checkout con la cotización
  - `Sin stock por ahora`
- Sin CP cargado: mostrar precio y badge genérico "Elegí tu zona para ver el envío".
- Sin oferta de dropship con stock → "Sin stock por ahora" (consumibles incluidos: se venden en todas las zonas).
- Todo se calcula con `availability()`; la UI solo renderiza.

## Precio

- Un solo precio (Brai, 11/12): grande en la ficha, "Con transferencia o Mercado Pago", y la invitación al Club Tésera (10 % OFF en la primera compra por transferencia).
- Formularios (13/12): el CP acepta el formato completo que autocompleta el navegador ("B7602XAB" → 7602) y, si no hay provincia elegida, la deduce por la letra (`provinceFromCpa`). El nombre de la provincia lo pone el servidor desde la lista de SM por id. Errores visibles: campo con borde de acento, texto con "!" (`m-err`), aviso arriba "Revisá los datos marcados." y foco en el primer campo marcado.
- Lencería: "Talle: …" sacado del nombre de SM (`sizeFromName`, la API no trae el talle como dato); si el nombre no lo dice, "consultanos por WhatsApp" con el link de la ficha. Nunca se inventa un talle.
- Tarjetas de producto: recuadro gris cálido por tarjeta, foto, nombre (máx. 2 líneas, en minúscula con mayúscula inicial) y precio; sin descripción ni "ver producto" en el celular. Con stock, botón redondo **+** abajo a la derecha de la foto (Brai, 13/12, `QuickAdd`): agrega 1 unidad sin salir de la página y pasa a **− n +** para sumar o quitar (con 0 vuelve al +). El + se apaga al llegar al stock de SM o al tope por línea (`maxSellable`). La cantidad se lee de la cookie del carrito, así que la tarjeta recuerda lo que ya hay en el pedido; el contador de la cabecera se actualiza solo. Va al lado del link de la tarjeta, no adentro.
- Nunca "recargo", "interés" ni "+5 % tarjeta".
- Barra de envío gratis calculada sobre lista con los montos vigentes (`getFreeShipping()`): `FreeShippingBar` se llena hacia el antifaz, que se va coloreando de izquierda a derecha; al llegar queda completo ("¡Listo!"). Solo en el carrito y en el resumen del checkout (Brai, 13/12): la home dice "entregamos a todo el país" (`SHIPPING_BAND`) y la ficha solo el plazo y "El costo del envío lo ves en el carrito, antes de pagar.". En modo discreto, tonos neutros.

## Estados de pedido (Seguimiento)

`Pendiente de pago → Pagado → En preparación → Enviado → Entregado` · `Cancelado`.
Una sola entrega por pedido (todo sale de SM).Mapeo a `OrderStatus` / `EncargoStatus` en `03-modelo-datos.md`.

## Hero 3D (solo desktop)

- Antifaz = isotipo de dos mitades: `ExtrudeGeometry` (depth ≈ 9, bisel), `MeshPhysicalMaterial` (izquierda oro rosa metálico, derecha vino con clearcoat), entorno PMREM de estudio, luz key + rim.
- Animación: intro 2,6 s (llegan separadas y se juntan) y ciclo de 10 s (separadas 0–35 %, se juntan 35–50 %, juntas 50–72 %, se separan 72–87 %), inclinación con el mouse, flotación suave. `prefers-reduced-motion` → pose estática unida.
- Implementación sugerida: `three` por npm (la referencia usa 0.149 UMD; podés usar la versión actual con módulos), componente `HeroMask3D` cargado con `next/dynamic({ ssr:false })`.
- **Se quita (queda solo título + cintas) si:** no hay WebGL; `navigator.hardwareConcurrency < 4` o `deviceMemory < 4`; renderer por software (`/swiftshader|llvmpipe|software|basic render/i`); o ≥ 20 frames > 50 ms en los primeros 6 s. **Nunca en mobile** (< 1024 px).
- El código de referencia está en `design/reference/Desktop.dc.html` (función `start(el)`).

## Rendimiento y accesibilidad

- LCP < 2,5 s en mobile 4G; imágenes con `next/image`; Three.js fuera del bundle inicial.
- **Primera visita** (Brai, 11/12): las funciones corren en `iad1`, al lado de la base (Supabase `us-east-1`), y el catálogo se trae en una sola consulta (`relationLoadStrategy: "join"`).
- **Fotos:** pocos anchos en el optimizador (`src/lib/images/sizes.ts`: 640/828/1200/1920 y 128/256/384 para miniaturas), así cada versión guardada sirve a más clientes y se gastan menos transformaciones del cupo de Vercel. El cron diario `warm-images` (08 UTC) pide la **foto principal** de cada producto en 640/828/1200 (`config.imageWarm`): el primer cliente no espera a que se baje de SM. Solo la principal, para no gastar el cupo. A mano: `pnpm sm:sync warm-images`.
- Contraste AA en ambos temas; foco visible; todo clickeable ≥ 44 px; textos alternativos neutros en modo discreto.
- Animaciones respetan `prefers-reduced-motion`.

## SEO on-page (resumen; detalle en `09-seo-geo-blog.md`)

URLs literales: `/sex-shop`, `/sex-shop/succionadores`, `/sex-shop/lubricantes`, etc. `<title>` y H1 con el término literal; la voz cálida va en los textos. Páginas de checkout, pedido y panel: `noindex`.

## Home (Brai, 11/12)

- "Lo más elegido": la pestaña principal muestra **solo** los destacados del panel con stock; las pestañas de categoría completan con los últimos publicados.
- Debajo, **combos** con stock (carrusel), en el orden de `HOME_COMBOS_ORDER` (`src/lib/catalog/categories.ts`): "para él" al final por ser el más explícito.
- "Elegí por categoría": cada portada usa la foto de un producto fundida (multiply) sobre un tono de la paleta. Se elige en `CATEGORY_COVERS` (`src/lib/catalog/categories.ts`); si falta, el primer destacado con stock de la categoría.
- Zona en una sola línea: "CP 7600".

