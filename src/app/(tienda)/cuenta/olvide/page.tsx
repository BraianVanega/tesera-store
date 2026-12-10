import { ForgotForm } from "@/components/cuenta/forms";

export default function Olvide() {
  return (
    <>
      <h1 className="m-h2 lg:!text-[52px]">elegí una contraseña nueva</h1>
      <p className="m-p">
        Escribí el email de tu cuenta y te mandamos un link para elegir una contraseña nueva. El
        asunto del email es «Tu acceso».
      </p>
      <ForgotForm />
    </>
  );
}
