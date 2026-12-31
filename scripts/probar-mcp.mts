// Las reglas del conector de Claude (lib/mcp/modelo.ts): permisos, retornos de OAuth, tablas y
// columnas protegidas. `npm run probar-mcp`. Datos inventados.

import assert from "node:assert/strict";
import { createMcpHandler, fromJsonSchema, McpServer } from "@modelcontextprotocol/server";
import {
  armarClientId,
  CAPACIDADES,
  columnaSecreta,
  huella,
  leerClientId,
  mismoRetorno,
  nivelDePersona,
  nombreValido,
  OCULTO,
  permisosDe,
  pkceCorrecto,
  redactar,
  retornoValido,
  revisarFiltros,
  revisarValores,
  tablaOculta,
  tablaSoloLectura,
} from "../lib/mcp/modelo";

let pasadas = 0;
function prueba(nombre: string, f: () => void) {
  f();
  pasadas += 1;
  console.log(`  ✓ ${nombre}`);
}

const APP = "app-claude";
const persona = (extra: Partial<Parameters<typeof nivelDePersona>[0]> = {}) => ({ rol: "usuario", activo: true, aplicacionIds: [] as string[], rolesExtra: {} as Record<string, string>, ...extra });

prueba("sin la app asignada no entra; el admin del Core sí, pero solo a leer", () => {
  assert.equal(nivelDePersona(persona(), APP), null);
  assert.equal(nivelDePersona(persona({ rol: "admin" }), null), "directo_lectura");
  assert.equal(nivelDePersona(persona({ rol: "admin" }), APP), "directo_lectura");
  assert.equal(nivelDePersona(persona({ aplicacionIds: [APP] }), null), null);
});

prueba("con la app: solo lectura salvo que se entregue escribir", () => {
  assert.equal(nivelDePersona(persona({ aplicacionIds: [APP] }), APP), "lectura");
  assert.equal(nivelDePersona(persona({ aplicacionIds: [APP], rolesExtra: { [APP]: "visualizador" } }), APP), "lectura");
  assert.equal(nivelDePersona(persona({ aplicacionIds: [APP], rolesExtra: { [APP]: "usuario" } }), APP), "escritura");
  // Ni siquiera el rol «admin» de la app da acceso directo a la base: eso es solo del admin del Core.
  assert.equal(nivelDePersona(persona({ aplicacionIds: [APP], rolesExtra: { [APP]: "admin" } }), APP), "escritura");
});

prueba("el admin del Core escribe solo si se le entregó «Leer y escribir»", () => {
  const admin = (rol: string) => persona({ rol: "admin", aplicacionIds: [APP], rolesExtra: { [APP]: rol } });
  assert.equal(nivelDePersona(admin("visualizador"), APP), "directo_lectura");
  assert.equal(nivelDePersona(admin("usuario"), APP), "directo");
  // Un rol guardado sin la app marcada no cuenta.
  assert.equal(nivelDePersona(persona({ rol: "admin", rolesExtra: { [APP]: "usuario" } }), APP), "directo_lectura");
  assert.deepEqual(permisosDe("directo_lectura", true), { escribir: false, directo: true });
});

prueba("invitados e inactivos quedan fuera aunque sean admin", () => {
  assert.equal(nivelDePersona(persona({ rol: "admin", activo: false }), APP), null);
  assert.equal(nivelDePersona(persona({ tipo: "invitado", aplicacionIds: [APP] }), APP), null);
});

prueba("una conexión de solo lectura no escribe, ni siquiera la del admin", () => {
  assert.deepEqual(permisosDe("directo", false), { escribir: false, directo: true });
  assert.deepEqual(permisosDe("directo", true), { escribir: true, directo: true });
  assert.deepEqual(permisosDe("lectura", true), { escribir: false, directo: false });
  assert.deepEqual(permisosDe("escritura", true), { escribir: true, directo: false });
  assert.equal(permisosDe(null, true), null);
});

prueba("solo se vuelve a Claude: web, o el propio equipo", () => {
  for (const u of ["https://claude.ai/api/mcp/auth_callback", "https://claude.com/api/mcp/auth_callback", "http://localhost:51234/callback", "http://127.0.0.1:8080/callback"]) assert.ok(retornoValido(u), u);
  for (const u of [
    "https://claude.ai.malo.example/api/mcp/auth_callback",
    "https://claude.ai/api/mcp/auth_callback?x=1",
    "https://malo.example/callback",
    "http://localhost.malo.example/callback",
    "http://localhost@malo.example/callback",
    "http://usuario:clave@localhost/callback",
    "https://localhost/callback",
    "http://localhost:3000/otra",
    "javascript:alert(1)",
    "",
  ]) assert.ok(!retornoValido(u), u);
});

prueba("en localhost el puerto puede cambiar; lo demás no", () => {
  assert.ok(mismoRetorno("http://localhost/callback", "http://localhost:4321/callback"));
  assert.ok(!mismoRetorno("http://localhost/callback", "http://127.0.0.1/callback"));
  assert.ok(!mismoRetorno("https://claude.ai/api/mcp/auth_callback", "https://claude.com/api/mcp/auth_callback"));
});

prueba("el client_id lleva los retornos y no acepta otros", () => {
  const id = armarClientId({ nombre: "Claude", retornos: ["https://claude.ai/api/mcp/auth_callback"] });
  assert.deepEqual(leerClientId(id), { nombre: "Claude", retornos: ["https://claude.ai/api/mcp/auth_callback"] });
  assert.equal(leerClientId(armarClientId({ nombre: "x", retornos: ["https://malo.example/cb"] })), null);
  assert.equal(leerClientId("mcp_no-es-json"), null);
  assert.equal(leerClientId(undefined), null);
});

prueba("PKCE: solo el que empezó el flujo canjea el código", () => {
  const verificador = "a".repeat(50);
  assert.ok(pkceCorrecto(verificador, huella(verificador)));
  assert.ok(!pkceCorrecto("b".repeat(50), huella(verificador)));
  assert.ok(!pkceCorrecto("corto", huella("corto")));
});

prueba("las tablas con credenciales no existen para el conector", () => {
  for (const t of ["graph_credenciales", "correo_empresa_conexiones", "codigos_acceso", "fin_dte_cuentas", "fin_dte_sesion", "mcp_conexiones", "resumen_diario", "crm_tareas", "crm_tareas_notas", "portal_claves"]) assert.ok(tablaOculta(t), t);
  for (const t of ["fin_compras", "usuarios", "inv_productos"]) assert.ok(!tablaOculta(t), t);
});

prueba("permisos, auditoría y stock se leen pero no se escriben", () => {
  for (const t of ["usuarios", "usuario_aplicaciones", "usuario_empresas", "usuario_finanzas_subpanel_acceso", "aplicaciones", "rg_roles", "muro_roles", "fin_auditoria", "rg_auditoria", "mcp_auditoria", "rg_aprobaciones", "ct_acreditacion_historial", "inv_quants", "inv_movimientos", "fin_secuencias", "ct_vehiculos_alertas_v", "admins", "app_roles", "portal_usuarios", "portal_empresas", "portal_ingresos", "portal_historial", "rate_limit"]) {
    assert.ok(tablaSoloLectura(t), t);
  }
  for (const t of ["fin_compras", "finanzas_contactos", "inv_productos", "flo_vehiculos"]) assert.ok(!tablaSoloLectura(t), t);
});

prueba("los secretos salen tapados, también dentro de JSON", () => {
  for (const c of ["refresh_token_cifrado", "token_hash", "clave_cifrada", "password", "api_key", "hash", "client_secret", "access_hash"]) assert.ok(columnaSecreta(c), c);
  for (const c of ["clave", "clave_idempotencia", "nombre", "monto", "hashtag"]) assert.ok(!columnaSecreta(c), c);
  assert.deepEqual(redactar([{ nombre: "uno", token: "abc", datos: { api_key: "x", n: 1 }, password: null }]), [{ nombre: "uno", token: OCULTO, datos: { api_key: OCULTO, n: 1 }, password: null }]);
});

prueba("los enlaces públicos no salen con su llave", () => {
  assert.equal(redactar({ ruta: "/cotizacion/abcdefghij0123456789_-XY/pdf" }).ruta, `/cotizacion/${OCULTO}/pdf`);
  assert.equal(redactar(["ver https://ejemplo.test/oc/abcdefghij0123456789 hoy"])[0], `ver https://ejemplo.test/oc/${OCULTO} hoy`);
  assert.equal(redactar("/finanzas/ventas"), "/finanzas/ventas");
});

prueba("los filtros no dejan colar nada en la consulta", () => {
  const columnas = new Set(["id", "nombre", "monto", "token_hash"]);
  assert.equal(revisarFiltros([{ columna: "nombre", operador: "ilike", valor: "%a%" }], columnas), null);
  assert.equal(revisarFiltros([{ columna: "id", operador: "in", valor: [1, 2] }], columnas), null);
  assert.ok(revisarFiltros([{ columna: "otra", operador: "eq", valor: 1 }], columnas));
  assert.ok(revisarFiltros([{ columna: "token_hash", operador: "eq", valor: "x" }], columnas), "filtrar por un secreto dejaría adivinarlo");
  assert.ok(revisarFiltros([{ columna: "nombre", operador: "or", valor: "x" }], columnas));
  assert.ok(revisarFiltros([{ columna: "nombre", operador: "eq", valor: { a: 1 } }], columnas));
  assert.ok(revisarFiltros("nombre=1", columnas));
  for (const n of ["fin_compras(*)", "a,b", "usuarios!inner", "A", "1a", ""]) assert.ok(!nombreValido(n), n);
});

prueba("no se escriben columnas inventadas, secretas ni valores tapados", () => {
  const columnas = new Set(["nombre", "token_hash"]);
  assert.equal(revisarValores({ nombre: "uno" }, columnas), null);
  assert.ok(revisarValores({}, columnas));
  assert.ok(revisarValores({ otra: 1 }, columnas));
  assert.ok(revisarValores({ token_hash: "x" }, columnas));
  assert.ok(revisarValores({ nombre: OCULTO }, columnas));
  assert.ok(revisarValores([{ nombre: "uno" }], columnas));
});

// El cliente puede pedir quedarse escuchando cambios; la respuesta tiene que terminar sola.
{
  const conector = createMcpHandler(
    () => {
      const s = new McpServer({ name: "prueba", version: "1.0.0" }, { capabilities: CAPACIDADES });
      s.registerTool("saludar", { description: "Saluda.", inputSchema: fromJsonSchema({ type: "object", properties: {} }) }, async () => ({ content: [{ type: "text" as const, text: "hola" }] }));
      return s;
    },
    { responseMode: "json" },
  );
  const version = "2026-07-28";
  const respuesta = await conector.fetch(
    new Request("https://ejemplo.test/api/mcp", {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json, text/event-stream", "MCP-Protocol-Version": version, "Mcp-Method": "subscriptions/listen" },
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: 1,
        method: "subscriptions/listen",
        params: {
          notifications: { toolsListChanged: true },
          _meta: { "io.modelcontextprotocol/protocolVersion": version, "io.modelcontextprotocol/clientInfo": { name: "prueba", version: "1" }, "io.modelcontextprotocol/clientCapabilities": {} },
        },
      }),
    }),
  );
  let plazo: NodeJS.Timeout | undefined;
  const texto = await Promise.race([
    respuesta.text(),
    new Promise<never>((_, rechazar) => (plazo = setTimeout(() => rechazar(new Error("la conexión quedó abierta esperando avisos")), 2000))),
  ]);
  clearTimeout(plazo);
  assert.equal(respuesta.status, 200);
  assert.match(texto, /"resultType":"complete"/);
  pasadas += 1;
  console.log("  ✓ el conector no deja conexiones abiertas esperando avisos");
}

console.log(`\n${pasadas} pruebas pasaron.`);
