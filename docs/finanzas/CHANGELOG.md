# Gestión financiera · Cambios

## 2026-12-04 · Cargos sin RUT: calce por el nombre del proveedor en la glosa

- **Nuevo calce «por nombre»** para los cargos del banco que no traen el RUT del proveedor (ni en el dato ni en la glosa): si el nombre del proveedor aparece en la glosa y las facturas que se le deben suman **exacto** el monto, se propone. Lo que ya calzaba por RUT no cambia.
- **Más exigente que el RUT**, porque la pista es más débil: monto idéntico (sin tolerancia), **un solo proveedor** y **una sola combinación** de facturas (si dos proveedores encajan por nombre, o hay dos facturas iguales, no se ofrece), la factura no puede reclamarla otro cargo, y se ignoran palabras genéricas («servicios», «chile», «asesorías»…) y las nóminas.
- **Aviso aparte, en amarillo**, en el Banco diario («N cargos podrían ser pagos de facturas por el nombre en la glosa»), y la fila marca «Posible: FAC …». En la ventana de revisión **las casillas vienen sin marcar** (con «Marcar todos» / «Quitar todos»), cada una con la palabra por la que se reconoció al proveedor. Desde un solo movimiento o desde la factura (Compras › Facturas recibidas) vienen marcadas, porque la persona abrió ese caso a propósito.
- **Se concilia por el mismo camino** que los cargos por RUT: el servidor vuelve a calzar con los datos de ese momento y solo aplica lo que el motor propone hoy; tanda con «Deshacer» de 7 días en «Conciliados». Sin migración.
- Interno: `lib/fin/calce-por-nombre.ts` (puro) con `npm run probar-calce-nombre` (17 pruebas, datos inventados); `calcesDelBanco` y `conciliarCargos` suman estos calces.

## 2026-12-04 · Recibidos: se quita el botón «Traer archivos»

- Facturación › Recibidos ya no tiene el botón **«Traer archivos (N sin archivo)»**. Lo que Odoo tenía ya está traído (Odoo recibe facturas de proveedor solo desde julio de 2026); los recibidos que siguen sin XML no están en Odoo, así que el botón no traía nada. El proceso diario que completa los recientes desde Odoo (cron de recibidos) sigue igual. Sin migración.

## 2026-12-04 · Facturas recibidas: columna «Pago» y conciliar desde la factura

- **Columna «Pago» en Compras › Facturas recibidas.** Dice cómo está cada factura: *Pagada* (con la fecha del cargo del banco al que quedó ligada), *Pago parcial* (con lo que falta), *Sin pagar* (con el pago programado si lo hay), *Pagada · sin ligar al banco* (el Core tiene su pago, pero no está ligado a un movimiento) y *Pagada antes del Core · por ligar* (las del historial anterior al 24-11-2026).
- **Lo que se sugiere desde la factura** es lo mismo que ya propone la bandeja del banco, mirado al revés: si un cargo del banco calza justo con la factura (mismo RUT y monto), aparece «Calza con el cargo del dd-mm» y **Revisar y conciliar** abre la ventana de siempre; si el proveedor figura en una nómina de pago masivo, «Está en la nómina del dd-mm» (calza exacto) o «Posible pago en la nómina…» con el porqué (otra factura igual, la mitad de la factura, monto parecido), y el botón abre **Revisar la nómina** para elegir.
- **Filtros** sobre la lista: Con sugerencia, Sin pagar, Por ligar al banco y Pagadas, cada uno con su contador.
- **Se concilia por los mismos caminos que en Tesorería** (revisar antes, el servidor vuelve a calzar con los datos de ese momento y solo aplica lo exacto, tanda con «Deshacer» de 7 días en «Conciliados»): no hay una segunda forma de escribir, así que no se duplican pagos.
- **Quién ve qué:** los cargos y las nóminas del banco solo se leen y se muestran a quien tiene el paso «Conciliar en Tesorería»; el resto ve el estado de pago que ya está registrado en el Core. Los pagos a personas (sueldos) nunca aparecen: solo proveedores.
- Interno: `calcesDelBanco` pasó a `lib/fin/calces-del-banco.ts` (lo usan Tesorería y Compras); la regla de qué mostrar vive en `lib/fin/pago-de-facturas.ts` con pruebas (`npm run probar-pago-facturas`). Sin migración.

## 2026-12-04 · Tesorería más compacta, y los avisos de «Deshacer» solo en «Conciliados»

- **Los avisos de «Deshacer»** (sugerencias aceptadas en bloque, abonos y cargos conciliados) ya no ocupan la parte de arriba de la bandeja: aparecen solo al entrar a **Conciliados**, juntos en una sola tarjeta («Hecho en bloque · se puede deshacer durante 7 días»), con su texto, el enlace «Ver todas las conciliaciones» y su botón **Deshacer** (los mismos 7 días). En el resto de las vistas ni siquiera se consultan. Los mensajes al conciliar o aceptar dicen dónde está el botón.
- **Cabecera en una línea:** la banda de Tesorería usa el formato denso (la caja y las cuatro cifras en una fila, la explicación en el ícono ⓘ y los cuatro pasos como celdas con su contador).
- **Saldos de las cuentas dentro de la banda de la cabecera**, bajo el total de Tesorería: una línea chica por cuenta con su nombre, «según banco al…», «calculado…» y «Actualizar saldo» (con varias cuentas, o una tarjeta, también el saldo de cada una; con una sola cuenta de banco no se repite, es el mismo total). Ya no hay una tarjeta ni una franja aparte.
- **Una sola barra de herramientas:** los filtros (Por aclarar, Sugeridos, Escalar, Conciliados) a la izquierda y, a la derecha, la cuenta, «Importar cartola» y «Movimiento a mano».
- **«Mostrando 1–300 de N» dentro de esa misma barra**, junto a «Más antiguos →» / «← Más recientes» (el rango de fechas aparece al pasar el mouse); ya no es una línea aparte sobre la bandeja. Al final de la bandeja se mantiene la versión completa, para seguir de página sin volver arriba.
- **Avisos de acciones en bloque** (abonos y cargos que calzan, sugerencias, IA) en dos columnas y con textos más cortos; la explicación completa queda en el cursor y en la ventana de revisión.
- **Filas de la bandeja más bajas** (menos relleno y letra apenas menor) con los mismos datos: fecha, glosa, cuenta, clasificación, proyecto, a quién preguntar, chips de sugerencia, calce y nómina, estado y monto.
- En **Conciliados** tampoco se muestran los avisos de trabajo pendiente (abonos y cargos que calzan, sugerencias, IA), que no tienen que ver con lo ya conciliado; y cuando queda un solo aviso ocupa todo el ancho.
- Sin migración.

## 2026-12-04 · Nóminas: elegir la factura de los pagos que no calzan exacto

- **Lo que se vio con datos reales.** Los pagos de una nómina que quedaban «sin calzar» no eran siempre diferencias de monto: uno pagaba **justo la mitad** de una factura (un pago parcial) y otro tenía **dos facturas iguales** del mismo proveedor y monto (ambiguo). El motor no podía elegir solo, y el mensaje decía «ninguna factura suma justo este monto», que no era cierto en el segundo caso.
- **Ahora, en «Revisar la nómina», una sección «No calzan exacto: elige la factura».** Cada pago de proveedor que no calza trae su motivo («hay varias facturas que suman justo este monto: elige cuál», «otro pago de esta nómina reclama la misma factura», «el monto no calza con ninguna factura abierta») y el botón **Elegir factura…**, que abre las facturas abiertas de ese RUT, las más probables primero, con la razón de cada una: «Mismo monto del pago», «El pago es la mitad / un tercio… de la factura» y «Monto parecido». Una factura posterior al cargo no se ofrece.
- **Vista previa antes de confirmar.** El pago se reparte entre las facturas elegidas de la más antigua a la más nueva, y la ventana dice cuánto se aplica a cada una y cuánto **saldo queda por pagar** («queda pagada» si la cubre completa). No se puede confirmar si las elegidas no alcanzan a cubrir el pago ni si se elige una factura de más; esos pagos quedan fuera con un aviso.
- **Si la factura estaba «por conciliar»** (se daba por pagada) y el pago la cubre solo en parte, deja de estarlo y queda con su saldo por pagar: el banco muestra que no se pagó completa. Al deshacer vuelve a «por conciliar».
- **El servidor vuelve a comprobar todo:** que el pago siga sin calzar exacto, que las facturas sean abiertas y del mismo RUT del pago, que alcancen a cubrirlo, que ninguna se use dos veces en la misma nómina y que no choquen con un pago programado. Misma tanda y mismo **Deshacer de 7 días**.
- La bandeja avisa también «N por elegir» en el chip de la nómina. Sin migración. La lógica vive en `lib/fin/nomina-calce.ts` (`npm run probar-nomina-calce`).

## 2026-12-03 · Conciliar una nómina de pagos a proveedores con sus facturas

- **El problema:** una nómina de pago masivo aparece en la cartola como UN solo cargo («NOMINA30.11.2026»), aunque pague a muchos proveedores, y quedaba «Por aclarar». Emisso entrega cada pago de la nómina con el RUT y el monto del beneficiario, y el Core ya liga cada nómina con su cargo de Tesorería: ahora se cruzan.
- **Tesorería › Banco diario:** los cargos que son una nómina muestran «Nómina · N pagos calzan con facturas» y, al abrirlos, un cuadro «Este cargo es una nómina de pagos» con **Revisar la nómina**.
- **La ventana** lista los pagos a **proveedores** que calzan con una factura recibida abierta (mismo RUT y monto exacto, igual que los cargos), con proveedor, factura y monto, y una casilla por pago. Aparte, plegado, lo que no se concilia de un clic: proveedores cuyo pago no calza (se concilian a mano) y pagos que el banco no ejecutó. Los pagos a personas (sueldos) **no se muestran**: solo se dice cuántos son y cuánto suman; no se exponen nombres ni RUT de personas.
- **Al confirmar**, a cada proveedor marcado le nace su pago (ya pagado) con sus facturas y todos quedan ligados al mismo cargo; si la factura ya tenía ese pago programado, se marca pagado ese en vez de crear otro. El cargo queda conciliado por lo que tiene factura; el resto de la nómina sigue sin factura (la ventana dice cuánto). El servidor vuelve a comprobar todo, y queda una tanda con **Deshacer durante 7 días** (el aviso dice «N cargos con M pagos a proveedores»).
- **Tesorería › Conciliaciones:** cuando un cargo tiene varios pagos, cada fila muestra solo lo que pagó ese pago (y dice «parte de un movimiento con varios pagos»); los movimientos se cuentan sin repetir.
- Sin migración (usa `fin_banco_nominas` y `fin_banco_nomina_lineas` de la 0013). La regla vive en `lib/fin/nomina-calce.ts` (`npm run probar-nomina-calce`) y lo que escribe, en `lib/fin/conciliar-nomina.ts`.

## 2026-12-03 · Tesorería: el panel de cada movimiento, compacto y con un buscador de documentos

- **Panel compacto en tres pasos.** Al tocar un movimiento del banco ya no se abre el formulario largo de dos columnas: ahora son (1) **¿Es el pago o cobro de una factura?** con el botón «Buscar documento…», (2) **¿O solo clasificarlo?** con categoría, subcategoría y proyecto en una sola fila, y (3) **Otras acciones** (adjuntar respaldo, reglas, conciliar sin documento). «Tiene respaldo» queda a la vista junto al botón Guardar (sin respaldo el movimiento sigue «Por aclarar») y lo demás (a quién preguntar, documento relacionado, rendición, comentario) va plegado en «Más datos»; guardar no borra lo que ya tenían.
- **Guardar y siguiente →** guarda y abre el movimiento que sigue en la lista, para repasar la bandeja sin volver a buscar cada fila.
- **Ventana «Conciliar con documentos».** Muestra los documentos abiertos que podrían ser, del más probable al menos, con la razón de cada uno: «Calza justo», «Mismo RUT», «Mismo monto», «Nombre en la glosa», «Monto parecido», «Por conciliar», «Vencida». Un abono ofrece facturas emitidas; un cargo, recibidas. Si una sola combinación de facturas del mismo RUT suma justo, viene marcada. Se busca por folio, nombre, RUT o monto, se eligen una o varias y se escribe cuánto se aplica a cada una (pago parcial); abajo se ve el cuadre contra el banco («✓ calza justo», «faltan $X por explicar» o «te pasas»). Los cobros o pagos ya registrados sin ligar están en «O es un cobro / pago que ya registraste».
- **Qué hace al conciliar:** un abono registra el cobro y un cargo el pago (ya pagado), ligados al movimiento, y el movimiento hereda la clasificación del documento. Si el cargo es de una factura con un pago programado que cubre justo ese monto, se marca pagado ese pago en vez de crear otro. El servidor vuelve a comprobar todo (movimiento libre, período abierto, lo que le queda a cada factura, un solo RUT, que no se pase del banco). Queda como una tanda con **Deshacer durante 7 días**, igual que las demás.
- Reemplaza a «Es un cobro de…», «Es un cobro ya registrado…», «Es un pago programado o ya hecho…» y «Paga facturas por conciliar…», que eran cuatro botones distintos. Lo que la bandeja ya hacía solo («Calza justo» con un clic) sigue igual.
- **La ventana dice qué RUT detectó y cuántas facturas abiertas tiene** («no tiene facturas recibidas abiertas: puede ser un pago sin factura…»). Si el movimiento trae RUT, el nombre en la glosa ya no sugiere facturas de otro RUT (compartir un nombre de pila no es una coincidencia).
- **El movimiento abierto se distingue del resto:** barra naranja a la izquierda, borde y fondo teñidos, tanto en su fila como en su panel.
- Sin migración. La lógica del ranking vive en `lib/fin/candidatos-conciliacion.ts` (`npm run probar-candidatos-conciliacion`) y lo que escribe, en `lib/fin/conciliar-manual.ts`.

## 2026-12-03 · Revisar las clasificaciones sugeridas antes de aceptarlas

- **Tesorería › Banco diario:** el aviso de las clasificaciones sugeridas ya no acepta de una con «Aceptar las seguras / Aceptar todas». Ahora trae **Revisar y aceptar (N)**, que abre una ventana: los movimientos agrupados por la categoría › subcategoría que se les pondría (con cuántos son y cuánto suman en cargos y abonos), y por cada uno de dónde sale la sugerencia («Regla por texto», «Como un movimiento anterior» con el movimiento de referencia, o «IA · 92 %») y el proyecto, si lo trae.
- **Qué viene marcado:** las seguras (reglas, movimientos anteriores iguales o IA con 90 % o más). Las de la IA con menos seguridad quedan sin marcar. Hay una casilla por movimiento y por grupo, filtros (Todas / Seguras / Para mirar con cuidado) y «Marcar / Quitar las que se ven».
- **Al confirmar** se clasifican solo los marcados (el servidor vuelve a comprobar que sigan sin clasificar) y queda el **Deshacer** de 7 días de siempre. Lo que se desmarca sigue en «Por aclarar».
- La lista es de todo el banco, no solo de la página de 300 que se ve. Solo entran las sugerencias completas (con subcategoría si la categoría las tiene); las demás se siguen completando una por una.
- Sin migración. La lógica vive en `lib/fin/sugeridos-revision.ts` (`npm run probar-sugeridos-revision`).

## 2026-12-03 · Conciliar cargos con facturas recibidas, de un clic

- **Tesorería › Banco diario:** igual que con los abonos, cada cargo que calza justo con facturas recibidas (mismo RUT del proveedor y monto exacto) muestra «Calza con FAC 9 · Proveedor» y, arriba, un aviso «N cargos calzan justo…» con **Revisar y conciliar cargos**. Se abre una ventana con cada cargo del banco y las facturas que paga; no se concilia nada hasta «Confirmar y conciliar».
- **Qué hace al conciliar:** lo mismo que «Paga facturas por conciliar…» a mano: registra el pago (ya pagado) de cada factura, lo liga al cargo del banco y quita la marca «por conciliar». Las facturas quedan en «Pagado · conciliado». Queda en una tanda que se puede **deshacer durante 7 días** (el pago se anula, el cargo vuelve a quedar sin ligar y las facturas «por conciliar» vuelven a estarlo).
- **Pagos programados:** si la factura ya tenía un pago programado que cubre justo esas facturas y ese monto, no se crea otro: ese pago se marca pagado con la fecha del banco y se liga al cargo (la ventana lo avisa: «Ya tiene el pago programado PAG-…»). Al deshacer, vuelve a quedar programado. Si el pago programado no calza igual (cubre otras facturas u otro monto), el cargo no se ofrece y se concilia a mano.
- **Solo se ofrece lo exacto**, como en los abonos: una sola combinación de facturas de ese RUT suma justo y ningún otro cargo la reclama. Lo ambiguo, con diferencia, sin RUT, los traspasos y los anticipos de factoring siguen a mano.
- Sin migración. La regla vive en `lib/fin/conciliacion-auto.ts` (`npm run probar-calce-auto`) y lo que escribe, en `lib/fin/conciliar-cargos.ts`.

## 2026-12-03 · Conciliar abonos con sus facturas, de un clic

- **Tesorería › Banco diario:** cada abono que calza justo con facturas emitidas (mismo cliente y monto exacto) muestra «Calza con FAC 224 · Cliente» y, al abrirlo, un cuadro verde con un botón **Conciliar**. Arriba aparece «Conciliar los N abonos» para hacerlo en bloque. Incluye las facturas «por conciliar».
- **Qué hace al conciliar:** lo mismo que «Es un cobro de…» y «Cobra facturas por conciliar…» a mano: registra el cobro de cada factura, lo liga al movimiento del banco y quita la marca «por conciliar». Queda en una tanda que se puede **deshacer durante 7 días** (el cobro se anula, el abono vuelve a quedar sin ligar y las facturas «por conciliar» vuelven a estarlo).
- **Solo se ofrece lo exacto:** una sola combinación de facturas de ese RUT suma justo el monto, y ningún otro abono la reclama. Lo ambiguo, con diferencia o sin RUT se sigue conciliando a mano. El servidor vuelve a calzar con los datos de ese momento y solo aplica lo que coincide.
- **El RUT** sale del movimiento o, si el banco no lo informó, de la glosa: «TRANSF. DE 12345678-5» y también «Pago Proveedores 123456785» (cuerpo y dígito pegados, sin guion), siempre validado con su dígito verificador.
- **Revisar antes de confirmar:** los botones «Revisar y conciliar» abren una ventana con cada abono del banco y las facturas que paga (cliente, RUT, fecha, monto), con una casilla por abono; no se concilia nada hasta «Confirmar y conciliar».
- **Tesorería › Conciliaciones:** la lista de todo lo ya conciliado, sin el límite de la bandeja: cada abono ligado a sus facturas emitidas (cobros) y cada cargo ligado a sus facturas recibidas (pagos), con el N° de cobro o pago. Del más reciente al más antiguo (`lib/fin/conciliaciones-lista.ts`).
- **La bandeja del Banco diario se pagina:** antes cortaba en los 300 movimientos más recientes y no había forma de ver los anteriores; ahora dice «Mostrando 1–300 de N (del … al …)» y trae «Más antiguos →» / «← Más recientes».
- La regla vive en `lib/fin/conciliacion-auto.ts` (`npm run probar-calce-auto`) y lo que escribe, en `lib/fin/conciliar-abonos.ts`. Sin migración. Los cargos con facturas recibidas siguen a mano.

## 2026-11-24 · Rendir gastos con la lista de Finanzas

- Cada boleta tiene **«Tipo de gasto (Finanzas)»** (subcategoría de la lista maestra). La IA que lee la boleta lo propone; si no, se toma de la categoría rápida (Combustible y Peajes → Vehículos (Autorenta/Combustible); Alimentación, Alojamiento y Transporte → Personal y Dotación; «Insumos / Otros» se elige a mano). También en «Mis gastos».
- **Tesorería › Por categoría** suma las boletas de los informes aprobados como gasto en su subcategoría, y la transferencia del fondo por rendir (subcategoría «Fondo por Rendir») queda aparte, para no contar dos veces. Las boletas sin tipo de gasto se avisan.
- Sin migración: el tipo de gasto viaja en el JSON de cada gasto de la rendición.

## 2026-11-24 · Clasificación con IA

- **La IA sugiere** categoría y subcategoría (Claude) para los movimientos que ni las reglas ni los movimientos anteriores reconocen, con su seguridad y el porqué. Corre cada mañana después de traer el banco y a pedido con «Sugerir con IA». Aprende de lo ya clasificado (se le pasan como ejemplos). Cada movimiento se revisa una sola vez; las nóminas no se envían.
- **Acierto medido:** al clasificar un movimiento que tenía sugerencia, queda si se aceptó o se corrigió. Configuración → Categorías y reglas muestra el % de acierto de los últimos 30 días.
- **Reglas propuestas:** lo clasificado igual 3 o más veces sin regla se ofrece como regla de un clic.
- **Aplicar sola (apagado por omisión):** se activa en Configuración con un umbral de seguridad (mínimo 80 %, por omisión 95 %); nunca para categorías que piden proyecto.
- Arreglo: guardar los Parámetros ya no borra los demás ajustes de la empresa.
- Migración `supabase/fin/0015_clasificacion_ia.sql` (columnas `sugerencia_ia`, `ia_revisado_en`, `ia_resultado` en `fin_movimientos`; `clasificado_por` admite «ia»).

## 2026-11-24 · Clasificación con la lista maestra de Finanzas (Categoría → Subcategoría)

- Las 10 categorías genéricas se reemplazan por las **15 categorías y 75 subcategorías** de Finanzas (hoja «Lista» del Excel de cartolas Itaú), con los textos exactos. Financiamiento y Traspasos Internos quedan marcados como «no es ingreso ni gasto» y no suman en los totales.
- **Tesorería → Banco diario:** se elige categoría y luego subcategoría (solo las de esa categoría, con buscador). Un cargo solo ofrece gastos y un abono solo ingresos. Una categoría con subcategorías no queda conciliada sin elegir una.
- **Clasificación automática**: reglas por texto o por **RUT** de la contraparte (se aplican solas al importar), y sugerencias aprendidas de movimientos anteriores con la misma glosa o el mismo RUT (se aceptan con un clic). Cada movimiento guarda cómo se clasificó (a mano, regla, RUT, como un anterior, heredado, desde la lista anterior).
- **Herencia**: el cargo ligado a un pago toma la subcategoría y el proyecto de la compra; el abono ligado a un cobro, el ingreso del hito (Servicios, Arriendos, Ventas o Proyecto Spot); un traspaso, Traspasos Internos › Traspaso entre Cuentas. Lo clasificado a mano no se pisa.
- **Compras:** la solicitud tiene «Tipo de gasto» (la lista maestra), que hereda el pago.
- **Tesorería → Por categoría:** el mes por categoría y subcategoría, con Financiamiento y Traspasos aparte y lo que falta clasificar.
- **Configuración → Categorías y reglas:** la lista agrupada (gastos, ingresos, ni ingreso ni gasto), agregar o desactivar subcategorías, y reglas por texto o RUT. Nuevo permiso «Mantiene las categorías».
- Migración `supabase/fin/0014_clasificacion_categorias.sql`: tabla `fin_subcategorias`, columnas nuevas en movimientos, reglas y compras, y paso de lo ya clasificado (las equivalencias claras se trasladan; Impuestos, Gasto tarjeta, Crédito o leasing, Otro y cargos de Factoring vuelven a «Por aclarar»). Las cuentas contables por subcategoría son provisorias hasta que las valide el contador.

## 2026-11-17 · Remuneraciones: desglose por persona y libro en Excel

- **Ver desglose por persona** (`/gestion-financiera/remuneraciones/desglose`): nombre, RUT, cargo y centro de costo de cada persona, y cómo se llega de su sueldo a su líquido (haberes, descuentos, aportes del empleador y costo empresa). Avisa si el libro sigue abierto, si no se pudo leer el nombre de alguien o si los haberes de alguien no cuadran con descuentos + líquido.
- **Libro en Excel** para Contabilidad, con tres hojas: *Libro* (una fila por persona, con totales), *Resumen* (del sueldo al líquido, costo empresa, Previred por institución y control) y *Centralización* (cuenta, glosa, centro de costo, debe y haber). Los montos son números, no texto. Un mes abierto en BUK sale marcado como PROVISORIO.
- Mismo permiso que la pestaña, verificado en la página y en la ruta de descarga; cada vez que se abre el desglose o se baja el Excel queda en la auditoría con quién y cuándo. Los botones no precargan nada: los datos por persona solo se piden al abrirlos.

## 2026-11-17 · Remuneraciones (solo Performance Technologies)

- Pestaña **Remuneraciones** con el libro de BUK por mes: líquido a pagar, Previred (por AFP, salud, cesantía, mutual y caja), impuesto único, costo empresa y detalle por centro de costo. Solo totales por concepto: no se muestran nombres ni RUT de las personas.
- **Estado de pago** de sueldos y de Previred, cruzando BUK con los movimientos del banco de Tesorería: Pagado, Parcial, Por pagar, Pendiente o Sin cartola (cuando el banco cargado no cubre la fecha, no se afirma que falte).
- **Para el flujo de caja**: sugiere lo que sale por remuneraciones en cada mes del flujo (sueldos al pagarse, Previred al vencer; lo ya pagado no se suma) y lo carga en la fila «Remuneraciones» con confirmación y auditoría.
- **Acceso cerrado por defecto**: admin del Core o personas con el nuevo permiso «Ver remuneraciones» (en Permisos de flujos). Se exige en la pestaña, la página y cada acción.
- Requiere la migración `supabase/fin/0011_remuneraciones_permiso.sql` y las variables `BUK_URL` y `BUK_API_TOKEN`.

## 2026-11-04 · Primera entrega

**Base**
- Migración aditiva `supabase/fin/0001_gestion_financiera.sql`:
  - 36 tablas `fin_*` con RLS y la función de correlativos.
  - Bucket privado `finanzas`.
  - Catálogos para PERTEC, Zeus Mining y Performance Service: parámetros, 10 categorías de movimiento, proyecto General y plan de cuentas PyME.
  - La aplicación «Gestión financiera» en el menú de Finanzas.
- Reglas del Excel en `lib/fin/reglas.ts`, probadas contra el Excel con `npm run probar-fin`:
  - Etapas V-001…V-011 y pasos C-001…C-008.
  - Factoring op. 7, banco y flujo de 3 meses (FALTA CAJA en el mes 3).
  - Dashboard y proyectos, más pruebas por rama.
- Motor de asientos y lector de cartolas, con sus pruebas (`probar-fin-contable`).

**Pantallas**
- **Resumen:**
  - KPIs.
  - «Atención hoy».
  - Proyección de caja.
  - Embudo por etapa.
  - Antigüedad de cuentas por cobrar.
  - Mandantes.
  - Rentabilidad por proyecto.
  - Pipeline comercial.
- **Comercial:**
  - Pipeline Kanban de oportunidades: se arrastra entre etapas y marca las que llevan 7 días sin actividad.
  - Cotizador nuevo con líneas de producto de Inventario o texto libre, arriendo por meses y versiones.
  - Al aceptar una cotización se crea el proyecto y los hitos: única, en partes o mensual.
- **Ventas y cobranza:**
  - Hitos con su etapa y edición en línea.
  - Factura desde uno o varios hitos.
  - NC, ND y guías.
  - Cobros parciales aplicados a varias facturas, que pueden venir desde el banco.
  - Ficha del hito con su historial.
- **Compras y pagos:**
  - Solicitud → aprobación → visado (emite la OC) → recepción → factura con cuadre contra la OC y tolerancia → programación → pago.
  - Facturas sin OC.
- **Tesorería:**
  - Banco diario con importación de cartolas, reglas, sugerencias en lote y conciliación con cobros, pagos y traspasos.
  - Factoring.
  - Flujo de caja con detalle por celda y montos manuales en línea.
- **Proyectos:** cifras de vendido, facturado, comprometido, disponible y margen.
- **Contabilidad:**
  - Modo contador externo: libros, IVA y asientos propuestos.
  - Modo integrado: contabilizar el mes.
  - Mayor, balance y estado de resultados.
  - Cierre y reapertura del período.
- **Rutinas** diarias, semanales y mensuales con contadores en vivo.
- **Configuración:** parámetros, cuentas, factores, categorías, reglas y perfil financiero de clientes y proveedores.
- Cartilla del módulo en la portada de Finanzas.

**Pendiente (ver PREGUNTAS_ABIERTAS.md)**
- Facturación electrónica: emitir y ceder.
- Formatos imprimibles.
- Importación del RCV y lector de XML.
- Notificaciones por correo.
- Integraciones con Contratos y Rendición de gastos.
- Roles.
