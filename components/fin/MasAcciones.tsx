import { IconDots } from "@tabler/icons-react";

/**
 * «⋯»: las acciones secundarias de una tarjeta (anular, nota de crédito, adjuntos…), para que a la vista quede una
 * sola, la principal. Es un <details> nativo: sin JavaScript, funciona en componentes de servidor, y se abre y
 * cierra con el mismo toque. Se despliega hacia abajo a la derecha, sobre la tarjeta siguiente.
 */
export default function MasAcciones({ children, etiqueta = "Más acciones" }: { children: React.ReactNode; etiqueta?: string }) {
  return (
    <details className="group relative">
      <summary
        aria-label={etiqueta}
        title={etiqueta}
        className="grid size-9 max-lg:size-11 cursor-pointer list-none place-items-center rounded-lg border border-borde bg-superficie text-gris transition group-open:border-tinta group-open:text-tinta [&::-webkit-details-marker]:hidden"
      >
        <IconDots size={18} />
      </summary>
      <div className="absolute right-0 top-full z-20 mt-1.5 flex min-w-48 flex-col items-stretch gap-1.5 rounded-xl border border-borde bg-superficie p-2 shadow-lg [&>*]:justify-center">
        {children}
      </div>
    </details>
  );
}
