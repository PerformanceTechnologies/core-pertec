import "server-only";
import { actualizarTarea, crearTarea, listarResponsables, listarTareas, moverTarea, obtenerTarea, registrarEvento } from "@/lib/tareas";
import { describirCambios, esDeLaTarea, puedeVerTarea, revisarFechas, tituloDeColumna, type EstadoTarea, type Prioridad, type Tarea } from "@/lib/tareas-modelo";
import { avisarAsignacion, avisarCambioDeEstado } from "@/lib/tareas-avisos";
import type { UsuarioConAcceso } from "@/lib/tipos";

// Tareas desde Claude: las mismas reglas que las acciones de la pantalla (app/(protegido)/tareas/acciones.ts):
// solo se ven y tocan las visibles, los responsables tienen que ser usuarios activos, queda historial y se avisa.

export interface CambiosDeTarea {
  titulo?: string;
  descripcion?: string;
  prioridad?: Prioridad;
  responsables?: string[];
  fecha_inicio?: string;
  fecha_limite?: string;
  estado?: EstadoTarea;
  solo_responsables?: boolean;
}

const esFecha = (f: string) => /^\d{4}-\d{2}-\d{2}$/.test(f) && !Number.isNaN(Date.parse(f));

function fechaDe(valor: string | undefined, actual: string | null): string | null {
  if (valor === undefined) return actual;
  if (valor === "") return null;
  if (!esFecha(valor)) throw new Error("Las fechas van como AAAA-MM-DD.");
  return valor;
}

/** Los correos pedidos, comprobados contra los usuarios activos. Acepta también el nombre. */
async function responsablesValidos(pedidos: string[], yaEstaban: string[]): Promise<string[]> {
  const personas = await listarResponsables();
  const salida = pedidos.slice(0, 20).map((p) => {
    const t = p.trim().toLowerCase();
    const hallados = personas.filter((x) => x.correo.toLowerCase() === t || x.nombre.toLowerCase().includes(t));
    if (yaEstaban.some((c) => c.toLowerCase() === t)) return t;
    if (hallados.length === 1) return hallados[0].correo.toLowerCase();
    throw new Error(hallados.length ? `«${p}» calza con varias personas: usa el correo.` : `«${p}» no es un usuario activo del Core.`);
  });
  return [...new Set(salida)];
}

export async function verTareas(usuario: UsuarioConAcceso, filtro: { texto?: string; estado?: string; solo_mias?: boolean }): Promise<string> {
  const t = (filtro.texto ?? "").trim().toLowerCase();
  const tareas = (await listarTareas(usuario.correo)).filter(
    (x) =>
      (!t || `${x.titulo} ${x.descripcion ?? ""} ${x.responsables.join(" ")}`.toLowerCase().includes(t)) &&
      (filtro.estado && filtro.estado !== "todas" ? x.estado === filtro.estado : x.estado !== "hecho") &&
      (!filtro.solo_mias || esDeLaTarea(x, usuario.correo)),
  );
  if (!tareas.length) return "No hay tareas que cumplan eso.";
  const filas = tareas.slice(0, 60).map((x) =>
    [`id ${x.id}`, x.titulo, tituloDeColumna(x.estado), `prioridad ${x.prioridad}`, x.responsables.join(", ") || "sin responsable", x.fechaLimite ? `vence ${x.fechaLimite}` : null]
      .filter(Boolean)
      .join(" · "),
  );
  return `${tareas.length} tarea(s)${tareas.length > 60 ? " (primeras 60)" : ""}:\n${filas.join("\n")}`;
}

export async function nuevaTarea(usuario: UsuarioConAcceso, d: CambiosDeTarea): Promise<{ id: string }> {
  const titulo = (d.titulo ?? "").trim().slice(0, 200);
  if (!titulo) throw new Error("El título es obligatorio.");
  const estado = d.estado ?? "por_hacer";
  const fechaInicio = fechaDe(d.fecha_inicio, null);
  const fechaLimite = fechaDe(d.fecha_limite, null);
  const mal = revisarFechas(fechaInicio, fechaLimite);
  if (mal) throw new Error(mal);
  const responsables = d.responsables?.length ? await responsablesValidos(d.responsables, []) : [usuario.correo.toLowerCase()];
  const datos = {
    titulo,
    descripcion: d.descripcion?.trim().slice(0, 4000) || null,
    prioridad: d.prioridad ?? ("media" as Prioridad),
    responsables,
    asignadoPor: usuario.correo.toLowerCase(),
    visibleGeneral: !d.solo_responsables,
    fechaInicio,
    fechaLimite,
  };
  const id = await crearTarea(estado, datos, usuario.correo);
  await registrarEvento(id, "creada", `en «${tituloDeColumna(estado)}» (desde Claude)`, usuario);
  await avisarAsignacion({ id, ...datos, estado }, responsables, usuario);
  return { id };
}

export async function cambiarTarea(usuario: UsuarioConAcceso, id: string, d: CambiosDeTarea): Promise<{ antes: Tarea; despues: Tarea }> {
  const actual = await obtenerTarea(id);
  if (!actual || !puedeVerTarea(actual, usuario.correo)) throw new Error("Esa tarea no existe o no tienes acceso a ella.");

  const fechaInicio = fechaDe(d.fecha_inicio, actual.fechaInicio);
  const fechaLimite = fechaDe(d.fecha_limite, actual.fechaLimite);
  const mal = revisarFechas(fechaInicio, fechaLimite);
  if (mal) throw new Error(mal);
  const datos = {
    titulo: d.titulo?.trim().slice(0, 200) || actual.titulo,
    descripcion: d.descripcion === undefined ? actual.descripcion : d.descripcion.trim().slice(0, 4000) || null,
    prioridad: d.prioridad ?? actual.prioridad,
    responsables: d.responsables ? await responsablesValidos(d.responsables, actual.responsables) : actual.responsables,
    asignadoPor: actual.asignadoPor,
    visibleGeneral: d.solo_responsables === undefined ? actual.visibleGeneral : !d.solo_responsables,
    fechaInicio,
    fechaLimite,
  };
  if (datos.visibleGeneral !== actual.visibleGeneral && !esDeLaTarea(actual, usuario.correo)) {
    throw new Error("Solo los responsables o quien asignó la tarea pueden cambiar su visibilidad.");
  }
  if (!datos.visibleGeneral && !esDeLaTarea(datos, usuario.correo)) {
    throw new Error("Una tarea privada tiene que dejarte como responsable o como quien la asignó.");
  }

  const nombres = new Map((await listarResponsables()).map((r) => [r.correo.toLowerCase(), r.nombre]));
  const cambios = describirCambios(actual, datos, (c) => nombres.get(c.toLowerCase()) ?? c);
  if (cambios.length) {
    await actualizarTarea(id, datos);
    await registrarEvento(id, "editada", `${cambios.join(" · ")} (desde Claude)`, usuario);
    const antes = new Set(actual.responsables.map((c) => c.toLowerCase()));
    await avisarAsignacion({ id, ...datos, estado: actual.estado }, datos.responsables.filter((c) => !antes.has(c)), usuario);
  }
  if (d.estado && d.estado !== actual.estado) {
    // Al final de la columna de destino (orden alto y creciente).
    await moverTarea(id, d.estado, Date.now());
    // El mismo texto que la pantalla: de ahí se saca cuándo se terminó.
    await registrarEvento(id, "estado", `de «${tituloDeColumna(actual.estado)}» a «${tituloDeColumna(d.estado)}»`, usuario);
    await avisarCambioDeEstado(actual, actual.estado, d.estado, usuario);
  }
  return { antes: actual, despues: (await obtenerTarea(id))! };
}
