// Parámetros de negocio. Cambiar acá, nunca hardcodear en componentes.

/** Zonas de la tienda. Mar del Plata es Interior desde el 08/12 (todo por dropship). */
export type Zone = "AMBA" | "INTERIOR";

export const config = {
  /**
   * % de la ganancia neta que cobra el operador (Eric, no socio). Brai, 08/12: Eric se suma más
   * adelante; hasta entonces 0 y la liquidación no lo muestra. Acuerdo transitorio: puede cambiar.
   */
  operatorProfitSharePct: 0,

  /**
   * Envío gratis desde un monto por zona, sobre subtotal A PRECIO DE LISTA (pesos). Brai, 11/12:
   * los montos se calculan solos (`src/lib/domain/free-shipping.ts`, sync diario y panel) y se
   * guardan en la base; estos son solo el respaldo si todavía no hay cálculo guardado.
   */
  freeShipping: {
    CABA: 40_000,
    GBA: 40_000,
    INTERIOR: 40_000,
  } as Record<"CABA" | "GBA" | "INTERIOR", number | null>,

  /**
   * Cómo se calcula el envío gratis. Brai, 11/12: el pedido tiene que dejar al menos `floorPct` de
   * ganancia después de pagar el envío y el cargo de SM. Desde el 13/12 el envío gratis es también
   * a domicilio, así que se calcula con el domicilio más barato (`freeShippingCap`). CP de referencia para cotizar:
   * en el interior se toma el más caro de los tres.
   */
  freeShippingRule: {
    /** Monto fijo para todas las zonas (Brai, 16/12). `null` = calculado con `floorPct`. */
    fixedAmount: 40_000 as number | null,
    floorPct: 10,
    roundTo: 5_000,
    referenceCps: {
      CABA: ["1425"],
      GBA: ["1704"],
      INTERIOR: ["7600", "5000", "2000"],
    },
  },

  /**
   * Precalentado diario de fotos (cron warm-images, src/lib/images/warm.ts): la foto principal de
   * cada producto en los anchos de tarjeta. Tienen que estar en src/lib/images/sizes.ts.
   */
  imageWarm: { widths: [640, 828, 1200], concurrency: 6, timeoutMs: 20_000 },

  /** CABA por CP numérico (C1000–C1499). El resto de AMBA se considera GBA. */
  cabaPostalRange: { from: 1000, to: 1499 },

  /** Horas de reserva de una transferencia antes de cancelar el pedido. */
  transferHoldHours: 24,

  /**
   * Pedidos sin pagar por cliente (mismo email o teléfono) en las últimas 24 h. Evita pedidos
   * basura que no se piensan pagar.
   */
  maxPendingOrdersPerContact: 3,

  /**
   * Horas de reserva de un pedido con Mercado Pago mientras el cliente paga (si abandona, se libera).
   * TODO(brai): confirmar (propuesta 2 h).
   */
  mpHoldHours: 2,

  /**
   * Efectivo vía MP (Rapipago / Pago Fácil): vencimiento del ticket (`default_payment_due_date` de
   * la order; MP recomienda al menos 3 días) + 2 h hábiles de acreditación. Reserva = ticket + margen.
   */
  cashTicketDays: 3,
  cashHoldExtraHours: 6,

  /** Mercado Pago Checkout Pro (docs/05). */
  mp: {
    apiBaseUrl: "https://api.mercadopago.com",
    /** Ítem neutro de la order: nunca nombres de producto. */
    itemTitle: "Pedido Tésera",
    /** Resumen de tarjeta (MP acepta hasta 13 caracteres). TODO(brai): nombre de fantasía definitivo. */
    statementDescriptor: "TESERA",
  },

  /**
   * Precio de lista = costo × (1 + margen) × (1 + mpFeePct). El 5 % cubre la comisión de MP sobre
   * el precio con margen. Margen: el propio del producto (`Product.marginPct`), si no el de su
   * categoría, si no `defaultMarginPct`. Brai, 29/11: 25 % general y 50 % en lubricantes.
   * Los márgenes vigentes viven en la tabla `PricingRule` (panel → Catálogo → Márgenes); estos
   * valores son solo el respaldo si falta una fila. `mpFeePct` sí se usa siempre de acá.
   */
  listPrice: {
    defaultMarginPct: 25,
    mpFeePct: 5,
    marginPctByCategory: { lubricantes: 50 } as Record<string, number>,
  },

  /**
   * Compra mínima (pesos), sobre el subtotal a precio de lista, sin envío. Brai, 16/12. Cubre el
   * cargo fijo de SM por pedido, que en compras chicas se come la ganancia. 0 = sin mínimo.
   */
  minOrderSubtotal: 20_000,

  /** Cargo de acondicionamiento de SM en dropshipping, POR PEDIDO (pesos). Confirmado 25/11/2026. */
  smDropshipFeePerOrder: 2_300,

  /**
   * Piso de ganancia (% sobre lo cobrado por productos) para aplicar un beneficio del club.
   * Brai, 09/12 y 11/12: 15 %. Si el pedido quedaría por debajo, no se aplica.
   */
  minDropshipMarginPct: 15,

  /**
   * Club Tésera: cuentas opcionales. Guardan datos de entrega y modo discreto, historial y avisos
   * de stock. Brai, 11/12: sin descuento general por transferencia; solo bienvenida en la primera
   * compra pagando por transferencia. Escala de fidelización: más adelante.
   */
  club: {
    /** Bienvenida: % OFF en la primera compra pagando por transferencia (email verificado). */
    welcomeDiscountPct: 10,
    /** Duración de la sesión de cliente (días). */
    sessionDays: 30,
    /** Vencimiento de los links por email (horas). */
    verifyEmailHours: 48,
    resetPasswordHours: 1,
    /** Intentos fallidos permitidos por ventana (por email y por IP). */
    loginWindowMinutes: 15,
    maxFailuresPerEmail: 5,
    maxFailuresPerIp: 20,
  },

  /** Integración con SexShopMayorista (docs/04). */
  sm: {
    baseUrl: "https://www.sexshopmayorista.com",
    /**
     * Oferta sin sincronizar hace más de esto = sin stock. El stock se trae una vez por día de
     * madrugada y queda fijo todo el día (Brai, 08/12; vercel.json). 30 h: si un día falla el
     * sync de stock, el catálogo completo de la madrugada siguiente lo cubre.
     */
    staleHours: 30,
    /** Por debajo de este % del tope diario se frena el sync; cotizaciones y pedidos siguen. */
    syncBudgetFloorPct: 20,
    pageSize: 200, // máximo que acepta SM
    timeoutMs: 10_000,
    maxRetries: 3,
    /** Si SM pide esperar más que esto (429 diario), no se espera: se corta y se reintenta en el próximo cron. */
    maxRetryAfterMs: 60_000,
    /** Cache de cotizaciones por (destino, ítems). La cotización vale 24 h; la cacheamos menos. */
    quoteCacheMinutes: 10,
    /** Días hábiles de preparación que se suman al plazo del transportista (docs/04). */
    prepDays: 1,
    /** Bulto de referencia para detectar la zona con solo el CP (sin ítems: no da quoteId). */
    probePackage: { pesoGr: 500, altoCm: 10, anchoCm: 15, largoCm: 20 },
  },

  /** Texto de plazos por zona (los usa availability()). */
  delivery: {
    AMBA: "Llega en 24 h", // envío dropship de SM (Moova Flex). Brai 02/12: ~24 h
    INTERIOR: "Envío a todo el país", // el plazo es el del transporte: se muestra al cotizar
  },

  /**
   * Datos del vendedor que la ley pide mostrar (Ley 24.240 y Res. 424/2020; Brai, 13/12). Van en las
   * páginas legales, no en el pie (Brai, 14/12). Sin email de contacto por ahora: el canal es WhatsApp.
   */
  legal: {
    sellerName: "Braian Vanega",
    cuit: "20-39600004-1",
    address: "Invado 1535, Mar del Plata, Buenos Aires",
    updated: "2026-12-16",
    /** Días corridos para arrepentirse, desde que se recibe el pedido (art. 34, Ley 24.240). */
    revocationDays: 10,
    consumerComplaintsUrl:
      "https://www.argentina.gob.ar/produccion/defensadelconsumidor/formulario",
    dataProtectionUrl: "https://www.argentina.gob.ar/aaip/datospersonales",
  },
  /** Banner de la cabecera (Brai, 08/12): el plazo de CABA es el diferencial. */
  /** Banner de la cabecera (Brai, 11/12). El último tramo es un link a crear la cuenta. */
  announcement: {
    short: "Envíos discretos a toda Argentina",
    long: "Envíos discretos a toda Argentina · Nacidos en Mar del Plata",
    /** El link suma el descuento de bienvenida: "Club Tésera: 10% OFF en tu primera compra". */
    club: "Club Tésera",
  },
} as const;
