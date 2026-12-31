# Core en Claude (conector MCP)

Usar el Core conversando con Claude, desde el celular o el computador: consultar, crear tareas y, el
administrador, leer y escribir directo en la base.

## Activarlo (una sola vez, administrador)

1. Publicar el Core con este módulo (un push a `main` lo despliega en Vercel). No pide variables nuevas.
2. En Supabase (la base del Core) → SQL Editor, pegar y ejecutar `supabase/mcp/0001_mcp.sql`.
   Hasta entonces nadie puede conectarse.

## Instalarlo en una persona

1. En el Core → **Usuarios**: marcarle la aplicación **Claude en el celular** y elegir su rol
   (**Solo leer** o **Leer y escribir**). El administrador del Core entra sin nada, pero solo para leer:
   para escribir necesita el mismo rol **Leer y escribir**, como cualquiera.
2. La persona abre claude.ai → **Ajustes → Conectores → Agregar conector personalizado**, con:
   - Nombre: `Core PERTEC`
   - Dirección: `https://core.pertec.cl/api/mcp`
3. Aprieta **Conectar**, entra con su cuenta Microsoft y elige «Leer y escribir» o «Solo leer».
4. En la app de Claude del celular aparece solo, con la misma cuenta de Claude.

Con un plan Team o Enterprise, el dueño de la organización agrega el conector una vez
(Organization settings → Connectors) y cada persona solo aprieta **Conectar**.

En **Claude Code** (terminal):

```bash
claude mcp add --transport http core-pertec https://core.pertec.cl/api/mcp
```

y después `/mcp` → `core-pertec` → Authenticate.

## Qué puede hacer cada quien

| | Solo leer | Leer y escribir | Admin del Core | Admin del Core con «Leer y escribir» |
|---|---|---|---|---|
| Consultas de los módulos que ya ve (finanzas, inventario, flota, contactos) y sus tareas | sí | sí | sí | sí |
| Crear y cambiar tareas | no | sí | no | sí |
| Leer las tablas directo | no | no | sí | sí |
| Agregar, cambiar y borrar en las tablas | no | no | no | sí |

A un administrador las aplicaciones le quedan ocultas en su ficha: para darle el rol, se cambia a
**Usuario** en la pantalla (sin guardar), se marca la aplicación y el rol, se vuelve a
**Administrador** y recién ahí se guarda.

Si al conectar se elige «Solo leer», no se escribe nada, tenga el rol que tenga.

Ejemplos: «¿qué tenemos por cobrar vencido?», «crea una tarea para revisar la flota, vence el
viernes», «busca en la tabla de vehículos los que están en taller».

## Cortar el acceso

- En el Core → **Claude en el celular**: botón **Desconectar** (el administrador ve las de todos).
- Quitar la aplicación o desactivar a la persona en Usuarios corta al tiro.
- Quien pierde el acceso queda desconectado y tiene que autorizar de nuevo.
- Una conexión sin usar 60 días vence sola, y toda conexión vence a los 180 días.

## Cuidados

- Lo que se escribe **directo en las tablas no pasa por las reglas de cada módulo** (avisos,
  cálculos, correlativos, estados derivados). Úsalo para correcciones puntuales.
- Cambiar y borrar es en dos pasos: Claude muestra las filas y solo se ejecuta al confirmar
  (máximo 100 filas). Cada escritura queda en `mcp_auditoria` con cómo estaban las filas.
- No se borra una fila de la que dependan otras (se irían en cadena): primero las hijas, o desde el Core.
- No se puede leer ni escribir: credenciales, tokens, claves, el resumen de correo de cada persona ni
  las tablas de tareas (las tareas se ven con sus herramientas, que respetan las privadas). Las claves
  del portal de clientes tampoco. Solo se leen: usuarios y permisos (también los del sitio web y el
  portal), aprobaciones, auditorías, stock y correlativos.
- **En Claude, no marques «permitir siempre» en las herramientas que escriben.** El paso de confirmar
  lo hace el propio Claude: quien de verdad autoriza eres tú, cuando te pide permiso.
- Lo que Claude lee puede traer texto escrito por terceros (formularios del sitio, comentarios de
  clientes). No aceptes un cambio que no pediste.

## Para quien toca el código

- `app/api/mcp/route.ts` (conector), `app/api/mcp/oauth/*` y `app/.well-known/*` (OAuth),
  `app/mcp-autorizar` (pantalla de permiso), `lib/mcp/` (reglas y herramientas).
- Una herramienta nueva se agrega en `lib/mcp/herramientas.ts`; las consultas del buscador
  (`lib/consulta-ia/`) aparecen solas.
- Pruebas: `npm run probar-mcp`.
