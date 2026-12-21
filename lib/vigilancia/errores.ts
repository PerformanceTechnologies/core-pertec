import "server-only";
import { supabaseAdmin } from "@/lib/supabase-admin";

/**
 * Anota un error en public.core_errores (supabase/vigilancia/0001_errores.sql) para que la revisión de
 * GitHub (.github/workflows/vigilancia-core.yml) avise si se juntan muchos. Nunca lanza: anotar un error no
 * puede provocar otro. Sin la tabla (migración aún no corrida) simplemente no anota.
 *
 * La ruta va SIN parámetros (?rut=…, ?correo=…): pueden traer datos personales.
 */
export async function registrarError(e: { tipo: string; mensaje: string; ruta?: string | null; metodo?: string | null; digest?: string | null }): Promise<void> {
  try {
    await supabaseAdmin.from("core_errores").insert({
      tipo: e.tipo.slice(0, 40),
      mensaje: e.mensaje.slice(0, 500),
      ruta: e.ruta ? e.ruta.split("?")[0].slice(0, 300) : null,
      metodo: e.metodo?.slice(0, 10) ?? null,
      digest: e.digest?.slice(0, 100) ?? null,
    });
  } catch {
    // Sin registro: el error ya quedó en el log de Vercel.
  }
}
