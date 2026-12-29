import { redirect } from "next/navigation";

// Las boletas de honorarios viven en Facturación electrónica; este enlace antiguo lleva allá.
export default function HonorariosPage() {
  redirect("/finanzas/facturacion?ver=honorarios");
}
