"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { IconLoader2, IconTrash } from "@tabler/icons-react";
import { avisar, confirmar } from "@/components/fin/dialogos";

/** Botón de la papelera en la fila de un documento: lo elimina sin tener que abrirlo. */
export default function QuitarDocumento({ id, nombre }: { id: string; nombre: string }) {
  const router = useRouter();
  const [quitando, setQuitando] = useState(false);
  const quitar = async () => {
    if (!(await confirmar({ titulo: `¿Eliminar «${nombre}»?`, ayuda: "Se borra también de SharePoint. No se puede deshacer.", boton: "Eliminar", peligro: true }))) return;
    setQuitando(true);
    const r = await fetch(`/api/gestion-financiera/adjunto/${id}`, { method: "DELETE" }).then((x) => x.json()).catch(() => ({ error: "No se pudo eliminar." }));
    setQuitando(false);
    if (r.error) return avisar(r.error);
    avisar("Documento eliminado.", "ok");
    router.refresh();
  };
  return (
    <button type="button" onClick={quitar} disabled={quitando} title={`Eliminar ${nombre}`} aria-label={`Eliminar ${nombre}`} className="ml-auto grid h-7 w-7 shrink-0 place-items-center rounded-md text-gris transition hover:bg-rose-500/10 hover:text-alerta disabled:opacity-50">
      {quitando ? <IconLoader2 size={15} className="animate-spin" /> : <IconTrash size={15} />}
    </button>
  );
}
