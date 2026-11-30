import { connection } from "next/server";
import { Suspense } from "react";
import { authConfigured } from "@/lib/auth";
import { signInAction } from "../actions";

/** Login del panel. Los errores de Auth.js llegan como `?error=` (AccessDenied = email sin acceso). */
export default function SignInPage(props: PageProps<"/panel/entrar">) {
  return (
    <main className="p-main justify-center" style={{ minHeight: "100dvh" }}>
      <div className="p-card" style={{ gap: 16, padding: 24 }}>
        <span className="p-eyebrow">Tésera</span>
        <h1 className="p-h1">panel</h1>
        <Suspense fallback={null}>
          <SignInBody {...props} />
        </Suspense>
      </div>
    </main>
  );
}

async function SignInBody({ searchParams }: PageProps<"/panel/entrar">) {
  await connection(); // el entorno se lee en cada request, no en el build
  if (!authConfigured()) {
    return (
      <p className="p-hint">
        Falta configurar el acceso: AUTH_SECRET, AUTH_GOOGLE_ID y AUTH_GOOGLE_SECRET (ver
        .env.example).
      </p>
    );
  }
  const { error } = await searchParams;
  return (
    <>
      {error ? (
        <p className="p-error" role="alert">
          {error === "AccessDenied"
            ? "Ese email no tiene acceso al panel."
            : "No pudimos iniciar sesión. Probá de nuevo."}
        </p>
      ) : null}
      <form action={signInAction}>
        <button className="p-btn" type="submit" style={{ width: "100%" }}>
          Entrar con Google
        </button>
      </form>
    </>
  );
}
