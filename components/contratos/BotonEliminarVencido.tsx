"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { IconLoader2, IconTrash } from "@tabler/icons-react";
import { avisar, confirmar } from "@/components/fin/dialogos";
import { eliminarFichaAction, eliminarPostulanteAction, eliminarSensiblesAction, limpiarAction } from "@/app/(protegido)/contratos/por-eliminar/acciones";

const ACCION = { sensibles: eliminarSensiblesAction, ficha: eliminarFichaAction, postulante: eliminarPostulanteAction, limpieza: limpiarAction };

/** Un borrado de la lista «Por eliminar», con confirmación. */
export default function BotonEliminarVencido({ tipo, id, titulo, ayuda, texto }: { tipo: keyof typeof ACCION; id: string; titulo: string; ayuda: string; texto: string }) {
  const router = useRouter();
  const [enCurso, setEnCurso] = useState(false);
  async function eliminar() {
    if (!(await confirmar({ titulo, ayuda, boton: "Eliminar", peligro: true }))) return;
    setEnCurso(true);
    const r = await ACCION[tipo](id);
    setEnCurso(false);
    if (!r.ok) return avisar(r.error);
    avisar(r.mensaje, "ok");
    router.refresh();
  }
  return (
    <button type="button" onClick={eliminar} disabled={enCurso} className="inline-flex min-h-10 shrink-0 items-center gap-1.5 rounded-lg border border-rose-500/30 px-3 py-2 text-xs font-bold text-rose-600 transition hover:bg-rose-500/[0.06] disabled:opacity-60">
      {enCurso ? <IconLoader2 size={15} className="animate-spin" /> : <IconTrash size={15} />} {texto}
    </button>
  );
}
