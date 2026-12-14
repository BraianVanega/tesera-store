"use client";

import Link from "next/link";
import { provinceFromCpa } from "@/lib/domain/postal";
import { useActionState, useEffect, useRef } from "react";
import {
  deleteAccountAction,
  forgotAction,
  type FormState,
  loginAction,
  registerAction,
  resetAction,
  saveProfileAction,
} from "@/app/(tienda)/cuenta/actions";

/**
 * Formularios del Club Tésera. Los `autocomplete` (email, current-password, new-password) hacen
 * que el navegador o el celular ofrezcan guardar la contraseña y completarla la próxima vez.
 */

function Field({
  name,
  label,
  state,
  hint,
  ...input
}: {
  name: string;
  label: string;
  state: FormState;
  hint?: string;
} & React.InputHTMLAttributes<HTMLInputElement>) {
  const err = state.errors?.[name];
  // Tras un envío, React vacía el formulario: se repone lo escrito (nunca la contraseña).
  const kept = input.type === "password" ? undefined : state.values?.[name];
  return (
    <label className="c-label">
      {label}
      <input
        name={name}
        className="t-input"
        aria-invalid={err ? true : undefined}
        aria-describedby={err ? `${name}-err` : hint ? `${name}-hint` : undefined}
        {...input}
        defaultValue={kept ?? input.defaultValue}
      />
      {err ? (
        <span id={`${name}-err`} role="alert" className="m-err">
          {err}
        </span>
      ) : hint ? (
        <span id={`${name}-hint`} className="text-xs font-normal text-text-2">
          {hint}
        </span>
      ) : null}
    </label>
  );
}

/** Después de un envío con errores, lleva el foco (y la vista) al primer campo marcado. */
function useFocusFirstInvalid(state: FormState) {
  const ref = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (state.errors) ref.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus();
  }, [state]);
  return ref;
}

function Notice({ state }: { state: FormState }) {
  if (state.errors && !state.error) {
    return (
      <p role="alert" className="m-box m-err-box m-0 !text-[15px] font-medium">
        Revisá los datos marcados.
      </p>
    );
  }
  if (state.error) {
    return (
      <p role="alert" className="m-box m-0 !text-[15px] font-medium">
        {state.error}
      </p>
    );
  }
  if (state.ok) {
    return (
      <p role="status" className="m-box m-0 !text-[15px]">
        {state.ok}
      </p>
    );
  }
  return null;
}

export function LoginForm({ next }: { next: string }) {
  const [state, action, pending] = useActionState(loginAction, {});
  return (
    <form action={action} className="flex flex-col gap-4" noValidate>
      <Notice state={state} />
      <input type="hidden" name="next" value={next} />
      <Field name="email" label="Email" type="email" autoComplete="email" state={state} />
      <Field
        name="password"
        label="Contraseña"
        type="password"
        autoComplete="current-password"
        state={state}
      />
      <button type="submit" className="m-pill min-h-12" disabled={pending}>
        {pending ? "Entrando…" : "Entrar"}
      </button>
      <Link
        href="/cuenta/olvide"
        className="t-link self-start text-[15px] underline underline-offset-[3px]"
      >
        Olvidé mi contraseña
      </Link>
    </form>
  );
}

export function RegisterForm({ next }: { next: string }) {
  const [state, action, pending] = useActionState(registerAction, {});
  return (
    <form action={action} className="flex flex-col gap-4" noValidate>
      <Notice state={state} />
      <input type="hidden" name="next" value={next} />
      <Field name="name" label="Nombre (opcional)" autoComplete="given-name" state={state} />
      <Field
        name="email"
        label="Email"
        type="email"
        autoComplete="email"
        hint="Te escribimos con asuntos neutros, sin nombres de producto."
        state={state}
      />
      <Field
        name="password"
        label="Contraseña"
        type="password"
        autoComplete="new-password"
        minLength={8}
        hint="Al menos 8 caracteres. Tu navegador te puede sugerir una y guardarla."
        state={state}
      />
      <button type="submit" className="m-pill min-h-12" disabled={pending}>
        {pending ? "Creando…" : "Crear mi cuenta"}
      </button>
    </form>
  );
}

export function ForgotForm() {
  const [state, action, pending] = useActionState(forgotAction, {});
  return (
    <form action={action} className="flex flex-col gap-4" noValidate>
      <Notice state={state} />
      <Field name="email" label="Email" type="email" autoComplete="email" state={state} />
      <button type="submit" className="m-pill min-h-12" disabled={pending}>
        {pending ? "Enviando…" : "Mandarme el link"}
      </button>
    </form>
  );
}

export function ResetForm({ token }: { token: string }) {
  const [state, action, pending] = useActionState(resetAction, {});
  return (
    <form action={action} className="flex flex-col gap-4" noValidate>
      <Notice state={state} />
      <input type="hidden" name="token" value={token} />
      <Field
        name="password"
        label="Contraseña nueva"
        type="password"
        autoComplete="new-password"
        minLength={8}
        hint="Al menos 8 caracteres."
        state={state}
      />
      <button type="submit" className="m-pill min-h-12" disabled={pending}>
        {pending ? "Guardando…" : "Guardar y entrar"}
      </button>
    </form>
  );
}

export type ProfileDefaults = Partial<
  Record<
    | "name"
    | "phone"
    | "street"
    | "streetNumber"
    | "floor"
    | "locality"
    | "postalCode"
    | "deliveryNotes",
    string
  >
> & { provinceId?: number };

export function ProfileForm({
  d,
  provinces,
}: {
  d: ProfileDefaults;
  provinces: { id: number; name: string }[];
}) {
  const [state, action, pending] = useActionState(saveProfileAction, {});
  const formRef = useFocusFirstInvalid(state);
  const provinceRef = useRef<HTMLSelectElement>(null);
  const provinceId = state.values?.provinceId ?? (d.provinceId ? String(d.provinceId) : "");
  // CP completo autocompletado ("B7602"): si no hay provincia elegida, se elige por la letra.
  function inferProvince(cp: string) {
    const sel = provinceRef.current;
    const p = provinceFromCpa(cp, provinces);
    if (sel && !sel.value && p) sel.value = String(p.id);
  }
  return (
    <form ref={formRef} action={action} className="flex flex-col gap-4" noValidate>
      <Notice state={state} />
      <Field
        name="name"
        label="Nombre y apellido"
        autoComplete="name"
        defaultValue={d.name}
        state={state}
      />
      <Field
        name="phone"
        label="Teléfono"
        type="tel"
        autoComplete="tel"
        defaultValue={d.phone}
        state={state}
      />
      <div className="grid grid-cols-[minmax(0,2fr)_minmax(0,1fr)] gap-3">
        <Field
          name="street"
          label="Calle"
          autoComplete="address-line1"
          defaultValue={d.street}
          state={state}
        />
        <Field
          name="streetNumber"
          label="Número"
          inputMode="numeric"
          defaultValue={d.streetNumber}
          state={state}
        />
      </div>
      <Field name="floor" label="Piso o depto" defaultValue={d.floor} state={state} />
      <div className="grid grid-cols-2 gap-3">
        <Field
          name="locality"
          label="Localidad"
          autoComplete="address-level2"
          defaultValue={d.locality}
          state={state}
        />
        <Field
          name="postalCode"
          label="Código postal"
          inputMode="numeric"
          autoComplete="postal-code"
          defaultValue={d.postalCode}
          onBlur={(e) => inferProvince(e.currentTarget.value)}
          state={state}
        />
      </div>
      <label className="c-label">
        Provincia
        {/* Sin estado propio: lo que quede elegido (también por el autocompletado) es lo que se
            manda; el nombre lo pone el servidor desde la lista de SM. */}
        <select
          ref={provinceRef}
          key={provinceId}
          name="provinceId"
          className="t-input"
          defaultValue={provinceId}
          autoComplete="address-level1"
        >
          <option value="">Elegí tu provincia</option>
          {provinces.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </select>
      </label>
      <Field
        name="deliveryNotes"
        label="Indicaciones para la entrega"
        placeholder="Timbre, horario, quién recibe"
        defaultValue={d.deliveryNotes}
        state={state}
      />
      <button type="submit" className="m-pill m-pill-ghost min-h-12 self-start" disabled={pending}>
        {pending ? "Guardando…" : "Guardar datos"}
      </button>
    </form>
  );
}

export function DeleteAccountForm() {
  const [state, action, pending] = useActionState(deleteAccountAction, {});
  return (
    <form action={action} className="flex flex-col gap-3">
      <Notice state={state} />
      <label className="flex items-start gap-3 text-[15px]">
        <input type="checkbox" name="confirm" className="mt-0.5 size-5" />
        Entiendo que se borran mi cuenta, mis datos guardados y mis avisos. Mis pedidos ya hechos se
        conservan como registro de venta.
      </label>
      <button type="submit" className="m-pill m-pill-ghost min-h-12 self-start" disabled={pending}>
        Borrar mi cuenta
      </button>
    </form>
  );
}
