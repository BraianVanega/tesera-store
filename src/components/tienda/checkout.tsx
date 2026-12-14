"use client";

import Link from "next/link";
import { useActionState, useRef, useState, useTransition } from "react";
import {
  type AgencyView,
  agenciesAction,
  type ChoiceView,
  type FieldErrors,
  placeOrderAction,
  type PlaceState,
  shippingOptionsAction,
} from "@/app/(tienda)/checkout/actions";
import { config } from "@/lib/config";
import { WELCOME_LABEL } from "@/lib/domain/club";

/**
 * Checkout en 3 pasos (design/reference/Tienda-Checkout): Datos → Envío → Pago.
 * Un único <form>: los pasos ocultos conservan sus campos y se mandan juntos al confirmar.
 * Los precios que se muestran los calcula el servidor; al confirmar se recalcula todo.
 */

export type CheckoutProps = {
  cp: string;
  zoneLabel: string;
  provinces: { id: number; name: string }[];
  subtotal: string;
  /** "Nombre × cantidad" de lo que entra en el envío. */
  lines: string[];
  leftOut: string[];
  /** Club Tésera: datos guardados de la cuenta con sesión (null: compra como invitado). */
  account: CheckoutAccount | null;
  /** Barra del antifaz (envío gratis), armada en el servidor. */
  freeShippingBar?: React.ReactNode;
};

export type CheckoutAccount = {
  defaults: Partial<
    Record<
      "name" | "email" | "phone" | "locality" | "street" | "number" | "floor" | "notes",
      string
    >
  > & {
    provinceId?: number;
  };
};

const STEPS = ["Datos", "Envío", "Pago"] as const;

export function CheckoutFlow(p: CheckoutProps) {
  const formRef = useRef<HTMLFormElement>(null);
  const [step, setStep] = useState(1);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [notice, setNotice] = useState<string | null>(null);
  const [choices, setChoices] = useState<ChoiceView[]>([]);
  const [ship, setShip] = useState<string | null>(null);
  const [agencies, setAgencies] = useState<AgencyView[] | null>(null);
  const [agency, setAgency] = useState("");
  const [method, setMethod] = useState<"MP" | "TRANSFER">("TRANSFER");
  const [loading, startLoading] = useTransition();
  const [placed, place, placing] = useActionState<PlaceState, FormData>(placeOrderAction, {});

  const selected = choices.find((c) => c.code === ship) ?? null;
  const allErrors = { ...errors, ...placed.errors };
  const d = p.account?.defaults ?? {};

  function fetchOptions(agencyId?: string) {
    const fd = new FormData(formRef.current!);
    if (agencyId !== undefined) fd.set("agencyId", agencyId);
    startLoading(async () => {
      const r = await shippingOptionsAction(fd);
      if (!r.ok) {
        setErrors(r.errors ?? {});
        setNotice(r.error ?? "Revisá los datos marcados.");
        if (r.errors) {
          setStep(1);
          // Foco (y vista) en el primer campo marcado, para que se note qué falta.
          requestAnimationFrame(() =>
            formRef.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus(),
          );
        }
        return;
      }
      setErrors({});
      setNotice(null);
      setChoices(r.choices);
      // Arranca en la opción gratis a domicilio (si hay), si no en la gratis, si no en la primera.
      setShip((cur) =>
        r.choices.some((c) => c.code === cur)
          ? cur
          : ((
              r.choices.find((c) => c.free && !c.toAgency) ??
              r.choices.find((c) => c.free) ??
              r.choices[0]
            )?.code ?? null),
      );
      setStep((s) => Math.max(s, 2));
    });
  }

  function pickShipping(c: ChoiceView) {
    setShip(c.code);
    if (c.toAgency && agencies === null) {
      const provinceId = Number(new FormData(formRef.current!).get("provinceId"));
      startLoading(async () => setAgencies(await agenciesAction(provinceId)));
    }
  }

  function pickAgency(code: string) {
    setAgency(code);
    if (code) fetchOptions(code); // recotiza contra la sucursal elegida (docs/04)
  }

  const canPay = selected !== null && (!selected.toAgency || agency !== "");
  const busy = loading || placing;

  return (
    <form ref={formRef} action={place} className="flex flex-col gap-6" noValidate>
      <ol className="m-steps" aria-label="Pasos">
        {STEPS.map((label, i) => (
          <li
            key={label}
            className={i + 1 <= step ? "m-step on" : "m-step"}
            aria-current={i + 1 === step ? "step" : undefined}
          >
            <span>
              {i + 1}. {label}
            </span>
            <span>{i + 1 < step ? "Listo" : i + 1 === step ? "Ahora" : "Falta"}</span>
          </li>
        ))}
      </ol>

      {(notice || placed.error) && (
        <p role="alert" className="m-box m-err-box m-0 !text-[15px] font-medium">
          {placed.error ?? notice}
        </p>
      )}

      {/* ── 1. Datos ───────────────────────────────── */}
      <section hidden={step !== 1} aria-labelledby="h-datos" className="flex flex-col gap-4">
        <h2 id="h-datos" className="m-h2">
          tus datos
        </h2>
        <p className="m-p">Los usamos solo para entregarte el pedido.</p>
        {!p.account ? (
          <p className="m-box m-0 text-[15px]">
            ¿Sos del Club Tésera?{" "}
            <a
              href="/cuenta/entrar?next=/checkout"
              className="t-link underline underline-offset-[3px]"
            >
              Entrá
            </a>{" "}
            y completamos tus datos por vos.
          </p>
        ) : null}
        <Field
          name="name"
          label="Nombre y apellido"
          autoComplete="name"
          defaultValue={d.name}
          errors={allErrors}
        />
        <Field
          name="email"
          label="Email"
          type="email"
          autoComplete="email"
          defaultValue={d.email}
          hint="Te escribimos con asuntos neutros, sin nombres de producto."
          errors={allErrors}
        />
        <Field
          name="phone"
          label="Teléfono"
          type="tel"
          autoComplete="tel"
          defaultValue={d.phone}
          hint="Para coordinar la entrega."
          errors={allErrors}
        />
        <div className="grid grid-cols-2 gap-3">
          <label className="c-label">
            Código postal
            <input className="t-input" value={p.cp} readOnly aria-describedby="cp-hint" />
            <span id="cp-hint" className="text-xs font-normal text-text-2">
              {p.zoneLabel}. Lo cambiás desde el carrito.
            </span>
          </label>
          <Field
            name="locality"
            label="Localidad"
            autoComplete="address-level2"
            defaultValue={d.locality}
            errors={allErrors}
          />
        </div>
        <ProvinceSelect provinces={p.provinces} errors={allErrors} initial={d.provinceId} />
        <div className="grid grid-cols-[minmax(0,2fr)_minmax(0,1fr)] gap-3">
          <Field
            name="street"
            label="Calle"
            autoComplete="address-line1"
            defaultValue={d.street}
            errors={allErrors}
          />
          <Field
            name="number"
            label="Número"
            inputMode="numeric"
            defaultValue={d.number}
            errors={allErrors}
          />
        </div>
        <Field
          name="floor"
          label="Piso o depto (opcional)"
          defaultValue={d.floor}
          errors={allErrors}
        />
        <Field
          name="notes"
          label="Indicaciones (opcional)"
          placeholder="Timbre, horario, quién recibe"
          defaultValue={d.notes}
          errors={allErrors}
        />
        {p.account ? (
          <label className="flex items-center gap-3 text-[15px]">
            <input type="checkbox" name="saveToAccount" defaultChecked className="size-5" />
            Guardar estos datos en mi cuenta
          </label>
        ) : null}
      </section>

      {/* ── 2. Envío ───────────────────────────────── */}
      <section hidden={step !== 2} aria-labelledby="h-envio" className="flex flex-col gap-3.5">
        <h2 id="h-envio" className="m-h2">
          envío
        </h2>
        <p className="m-p">Opciones reales para el CP {p.cp}, con precio y plazo.</p>
        <div role="radiogroup" aria-label="Opciones de envío" className="flex flex-col gap-2.5">
          {choices.map((c) => (
            <button
              key={c.code}
              type="button"
              role="radio"
              aria-checked={ship === c.code}
              className={ship === c.code ? "m-opt on" : "m-opt"}
              onClick={() => pickShipping(c)}
            >
              <span className="m-radio" />
              <span className="flex flex-1 flex-col gap-1">
                <span className="flex justify-between gap-3 font-semibold">
                  <span>{c.label}</span>
                  <span className="whitespace-nowrap">{c.charged}</span>
                </span>
                <span className="text-sm text-text-2">{c.detail}</span>
              </span>
            </button>
          ))}
        </div>
        {selected?.toAgency && (
          <label className="c-label">
            Sucursal donde retirás
            <select
              className="t-input"
              value={agency}
              onChange={(e) => pickAgency(e.target.value)}
              disabled={agencies === null}
            >
              <option value="">
                {agencies === null
                  ? "Buscando sucursales…"
                  : agencies.length
                    ? "Elegí una sucursal"
                    : "No encontramos sucursales cerca de tu CP"}
              </option>
              {agencies?.map((a) => (
                <option key={a.code} value={a.code}>
                  {a.name} · {a.address}
                </option>
              ))}
            </select>
          </label>
        )}
        <div className="m-box flex items-start gap-3 text-sm">
          <span aria-hidden="true">✓</span>
          Caja 100% neutra, sin logos ni descripción del contenido.
        </div>
      </section>

      {/* ── 3. Pago ────────────────────────────────── */}
      <section hidden={step !== 3} aria-labelledby="h-pago" className="flex flex-col gap-3.5">
        <h2 id="h-pago" className="m-h2">
          pago
        </h2>
        <div role="radiogroup" aria-label="Medio de pago" className="flex flex-col gap-2.5">
          {(
            [
              {
                id: "TRANSFER",
                name: "Transferencia",
                price: selected?.totalTransfer,
                note: "Tenés 24 h para pagar. Te mostramos los datos al confirmar.",
                off: selected?.welcome === "applied",
              },
              {
                id: "MP",
                name: "Mercado Pago",
                price: selected?.totalMp,
                note: "Tarjeta de crédito o débito, dinero en cuenta o efectivo (Rapipago / Pago Fácil).",
                off: false,
              },
            ] as const
          ).map((o) => (
            <button
              key={o.id}
              type="button"
              role="radio"
              aria-checked={method === o.id}
              className={method === o.id ? "m-opt on" : "m-opt"}
              onClick={() => setMethod(o.id)}
            >
              <span className="m-radio" />
              <span className="flex flex-1 flex-col gap-1.5">
                <span className="flex items-center justify-between gap-3 font-semibold">
                  <span>{o.name}</span>
                  <span className="whitespace-nowrap">{o.price}</span>
                </span>
                <span className="text-sm text-text-2">{o.note}</span>
                {o.off && <span className="pr-off self-start">{WELCOME_LABEL}</span>}
              </span>
            </button>
          ))}
        </div>
        {selected?.welcome === "blocked" && (
          <p className="m-0 text-sm text-text-2">
            La bienvenida del Club Tésera no aplica a este pedido.
          </p>
        )}
        {!p.account && (
          <p className="m-box m-0 text-sm leading-relaxed">
            <Link href="/cuenta/crear?next=/checkout" className="t-link font-semibold">
              Unite al Club Tésera
            </Link>{" "}
            y tu primera compra pagando por transferencia tiene {config.club.welcomeDiscountPct}%
            OFF.
          </p>
        )}
        <div className="m-box flex flex-col gap-2.5">
          <span className="text-[15px] font-semibold">Tu privacidad en el pago</span>
          <span className="text-sm leading-relaxed text-text-2">
            En tu resumen de tarjeta figura TESERA. Si pagás por transferencia, en el banco figura
            el titular de la cuenta, no el nombre de la tienda.
          </span>
          <span className="text-sm text-text-2">Nadie sabe qué compraste.</span>
        </div>
      </section>

      {/* ── Resumen ────────────────────────────────── */}
      <section aria-labelledby="h-res" className="m-box flex flex-col gap-2.5">
        <h2 id="h-res" className="m-h3">
          Resumen
        </h2>
        <div className="flex flex-col gap-0.5 text-sm">
          <span className="font-semibold">Tu envío</span>
          {p.lines.map((l) => (
            <span key={l} className="text-text-2">
              {l}
            </span>
          ))}
        </div>
        {p.freeShippingBar}
        {p.leftOut.length > 0 && (
          <p className="m-0 text-xs text-text-2">
            No entran en este pedido (sin stock en este momento): {p.leftOut.join(", ")}.
          </p>
        )}
        <hr className="m-div" />
        <div className="m-row">
          <span className="m-row-k">Subtotal</span>
          <span>{p.subtotal}</span>
        </div>
        <div className="m-row">
          <span className="m-row-k">{selected?.difference ? "Diferencia de envío" : "Envío"}</span>
          <span>{selected ? selected.charged : "En el paso de envío"}</span>
        </div>
        {step === 3 && method === "TRANSFER" && selected?.discount ? (
          <div className="m-row">
            <span className="m-row-k">{WELCOME_LABEL}</span>
            <span>− {selected.discount}</span>
          </div>
        ) : null}
        <hr className="m-div" />
        <div className="m-row items-center">
          <span className="font-semibold">Total</span>
          <span className="text-[22px] font-semibold" aria-live="polite">
            {selected ? (method === "TRANSFER" ? selected.totalTransfer : selected.totalMp) : "—"}
          </span>
        </div>
      </section>

      <input type="hidden" name="shippingCode" value={ship ?? ""} />
      <input type="hidden" name="agencyId" value={selected?.toAgency ? agency : ""} />
      <input type="hidden" name="method" value={method} />

      <div className="sticky bottom-0 z-10 -mx-5 flex gap-2.5 border-t border-border bg-bg px-5 py-3">
        {step > 1 && (
          <button
            type="button"
            className="m-pill m-pill-ghost min-h-12"
            onClick={() => setStep(step - 1)}
            disabled={busy}
          >
            Volver
          </button>
        )}
        {step === 1 && (
          <button
            type="button"
            className="m-pill min-h-12 flex-1"
            onClick={() => fetchOptions()}
            disabled={busy}
          >
            {loading ? "Buscando envíos…" : "Continuar al envío"}
          </button>
        )}
        {step === 2 && (
          <button
            type="button"
            className="m-pill min-h-12 flex-1"
            onClick={() => setStep(3)}
            disabled={busy || !canPay}
          >
            Continuar al pago
          </button>
        )}
        {step === 3 && (
          <button type="submit" className="m-pill min-h-12 flex-1" disabled={busy || !canPay}>
            {placing
              ? "Confirmando…"
              : method === "TRANSFER"
                ? "Confirmar y ver datos de transferencia"
                : "Confirmar y pagar con Mercado Pago"}
          </button>
        )}
      </div>
    </form>
  );
}

function Field({
  name,
  label,
  errors,
  hint,
  ...input
}: {
  name: keyof FieldErrors;
  label: string;
  errors: FieldErrors;
  hint?: string;
} & React.InputHTMLAttributes<HTMLInputElement>) {
  const err = errors[name];
  return (
    <label className="c-label">
      {label}
      <input
        name={name}
        className="t-input"
        aria-invalid={err ? true : undefined}
        aria-describedby={err ? `${name}-err` : hint ? `${name}-hint` : undefined}
        {...input}
      />
      {err ? (
        <span id={`${name}-err`} role="alert" className="m-err">
          {err}
        </span>
      ) : (
        hint && (
          <span id={`${name}-hint`} className="text-xs font-normal text-text-2">
            {hint}
          </span>
        )
      )}
    </label>
  );
}

function ProvinceSelect({
  provinces,
  errors,
  initial,
}: {
  provinces: { id: number; name: string }[];
  errors: FieldErrors;
  initial?: number;
}) {
  const [id, setId] = useState(
    initial && provinces.some((p) => p.id === initial) ? String(initial) : "",
  );
  const name = provinces.find((p) => String(p.id) === id)?.name ?? "";
  const err = errors.province;
  return (
    <label className="c-label">
      Provincia
      <select
        name="provinceId"
        className="t-input"
        value={id}
        onChange={(e) => setId(e.target.value)}
        autoComplete="address-level1"
        aria-invalid={err ? true : undefined}
      >
        <option value="">Elegí tu provincia</option>
        {provinces.map((p) => (
          <option key={p.id} value={p.id}>
            {p.name}
          </option>
        ))}
      </select>
      <input type="hidden" name="province" value={name} />
      {err && (
        <span role="alert" className="m-err">
          {err}
        </span>
      )}
    </label>
  );
}
