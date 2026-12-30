"use server";

import { revalidatePath } from "next/cache";
import { exigirAccesoApp } from "@/lib/autorizacion";
import { SLUG_APP_MCP } from "@/lib/mcp/modelo";
import { revocarConexion } from "@/lib/mcp/oauth";

export async function desconectarAction(form: FormData) {
  const usuario = await exigirAccesoApp(SLUG_APP_MCP);
  await revocarConexion(String(form.get("id")), usuario);
  revalidatePath("/conectar-claude");
}
