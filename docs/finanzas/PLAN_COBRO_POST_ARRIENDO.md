# Plan: cobro post-arriendo

Estado: **en pausa**, solo plan. Nada desarrollado ni subido. Maqueta de referencia: `docs/finanzas/maqueta-post-arriendo.tsx.txt` (para verla, copiarla a `app/vista-previa-local/page.tsx` y no subirla).

## Problema (cómo funciona hoy)

1. Al aceptar la cotización se crean los hitos con el monto cotizado (`lib/fin/cotizacion-aceptar.ts`). Después no se pueden agregar hitos.
2. La devolución que deja todo resuelto pasa el hito a «terminado» y luego a «Lista para facturar» (`validarRegistro` en `lib/fin/arriendo-registros.ts`). Se factura el monto original.
3. Huecos:
   - **Días o meses sobre el plazo mínimo:** el arriendo «se renueva hasta que se devuelve» (`lib/fin/arriendos-modelo.ts`), pero ese tiempo extra no se cobra en ninguna parte.
   - **No devuelto:** solo existe la casilla «Marcar como cobrado» (`marcarCobrado`). No hay monto, hito ni factura, y no aparece en Ventas y cobranza.
   - **Dañado:** pasa a la ubicación «No operativo» de la bodega, pero no se cobra.
   - **Arriendo mensual:** la entrega y la devolución viven en un solo hito, así que los otros meses no se cierran solos. Hay que confirmarlo con un caso real.

## Propuesta

### 1. Resumen «Cierre del arriendo» en el hito
Aparece al validar la devolución que cierra el arriendo (componente `EntregaDevolucion`). Muestra:
- **Período real:** de la fecha de entrega a la de devolución, contra el plazo cotizado.
- **Cargos sugeridos, cada uno con casilla:**
  - Días sobre el plazo × tarifa.
  - No devueltos × valor.
  - Dañados × monto de reparación, ingresado a mano.
- **Botones:** «Crear cargo post-arriendo» y «No cobrar nada». La decisión queda auditada.

### 2. Hito nuevo «Cargo post-arriendo»
- Se crea en la misma cotización y el mismo proyecto. Sigue el camino normal: OC, factura, cobro.
- Su ID va en la línea «no devuelto», y eso reemplaza la casilla «Marcar como cobrado».
- Requiere una función para agregar un hito a una cotización ya aceptada; hoy no existe.

### 3. Avisos en Mi Día (y campana)
- «V-XXXX lleva N días sobre el plazo, el extra va en $X».
- «V-XXXX cerró con equipos no devueltos sin cobrar».

### 4. Arriendo mensual
Revisar cómo se reparten la entrega y la devolución entre los hitos mensuales. Decidir si:
- se generan meses nuevos mientras el equipo sigue afuera, o
- se cobra el extra solo al cerrar.

## Decisiones pendientes (supuestos de la maqueta entre paréntesis)

1. ¿El tiempo extra se cobra por día proporcional o por mes completo? (supuesto: día proporcional con la tarifa de la cotización)
2. ¿El no devuelto se cobra al costo del producto o a valor de reposición? (supuesto: costo del producto en inventario)
3. ¿Quién fija el cobro por daño, bodega o Finanzas, y se cobra siempre? (supuesto: monto a mano, opcional)
4. ¿El hito nuevo pide una OC nueva o usa la del arriendo? (supuesto: la misma OC)

## Cambios en la base (cuando se desarrolle)

Solo aditivos, con su rollback:
- `fin_arriendo_registro_lineas.hito_cargo_id`: enlace al hito de cargo.
- `fin_hitos.origen`: para distinguir «cotizacion» de «post_arriendo».

La columna `cobrado` se mantiene por compatibilidad.

## Quién se ve afectado
Ventas, Finanzas e Inventario (quienes registran devoluciones). Las facturas ya emitidas no se tocan.

## Orden sugerido
1. Responder las decisiones pendientes.
2. Hacer los puntos 1 y 2: resumen y hito nuevo. Es lo que recupera la plata.
3. Hacer el punto 3: avisos.
4. Hacer el punto 4: arriendo mensual, después de revisarlo con un caso real.

---

# Plan: abonos por porcentaje

Estado: **en pausa**, solo plan. Maqueta de referencia: `docs/finanzas/maqueta-abonos.tsx.txt` (para verla, copiarla a `app/vista-previa-local/page.tsx` y no subirla).

## Cómo funciona hoy

- **En la cotización**, «Forma de pago» es texto libre (por ejemplo «50% al aceptar, 50% contra entrega»). Sale en el PDF, pero el Core no la usa para nada (`EditorCotizacion.tsx`, `cotizacion-documento.ts`).
- **Al aceptar**, la cotización se divide de tres formas: «Única», «N hitos iguales» o «Mensual» (`generarHitos` en `lib/fin/reglas.ts`). No hay manera de hacer 30/70 ni 50/50 con nombre («Anticipo», «Contra entrega»).
- **Al registrar un cobro**, se pueden aplicar abonos parciales, pero a mano y en pesos (`components/fin/FormCobro.tsx`). No hay atajos de porcentaje.

## Propuesta

### 1. Forma de pago estructurada en la cotización
En el editor de la cotización, además del texto, se elige un esquema de porcentajes:
- **Plantillas:** 100% contra entrega · 50% al aceptar / 50% contra entrega · 30% / 70% · personalizado.
- **Cada tramo lleva:** nombre, porcentaje y momento (al aceptar, contra entrega, al terminar, a N días).
- **Validación:** los porcentajes tienen que sumar 100%.
- **Texto automático:** el texto de «Forma de pago» se arma solo desde el esquema, aunque se puede editar.

### 2. Al aceptar: nuevo modo «Según forma de pago»
- Genera un hito por tramo, con su porcentaje del neto y del exento. El último tramo absorbe el redondeo, igual que hoy.
- **Período del hito:** «Anticipo 50%», «Contra entrega 50%» en vez de «Única».
- **Anticipo:** el tramo «al aceptar» queda directo en «Lista para facturar» si ya está la OC.

### 3. En el registro de cobro (FormCobro)
Atajos 30% · 50% · 100% del saldo de la factura, que llenan el monto. Se puede editar.

## Decisiones pendientes

1. Cuando dices «pagos», ¿te refieres al cobro a clientes (Ventas y cobranza) o también a los pagos a proveedores (Compras)?
2. ¿El anticipo se factura aparte (una factura por tramo) o es una sola factura con abonos parciales? Esto define si se usan hitos separados (puntos 1 y 2) o solo el atajo del punto 3.
3. ¿Qué plantillas usan más seguido?

## Cambios en la base

Solo aditivos, con su rollback:
- `fin_cotizaciones.tramos_pago` (jsonb): `[{ nombre, porcentaje, momento }]`.

Los hitos ya existentes no cambian.

## Quién se ve afectado

Ventas (cotizaciones y aceptación) y Finanzas (cobros). Las cotizaciones ya aceptadas no se tocan.

## Relación con el cobro post-arriendo

Son independientes. El «Cargo post-arriendo» es un hito más y puede cobrarse con abonos igual que cualquier otro.
