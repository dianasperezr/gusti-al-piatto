# Google Sheets: conexión y operación

La integración se administra en **Configuración → Google Sheets** (`/admin/google-sheets`), solo con rol Administrador. Sincroniza `Content` (platillos y categorías); no utiliza las tablas normalizadas históricas de platillos.

## Preparar el servidor

Aplica las migraciones con `pnpm db:deploy`, regenera Prisma con `pnpm db:generate` y reinicia el servidor. La migración agrega códigos a los platillos existentes, una tabla de reservas y la configuración de conexión; no elimina datos. Respalda la base antes de actualizar.

Genera una clave y guárdala como `SHEETS_ENCRYPTION_KEY` en `.env` local o en las variables de Coolify:

```bash
node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"
```

Son 64 caracteres hexadecimales. No la publiques ni la guardes en Git. Las claves de Google se almacenan cifradas con AES-256-GCM en PostgreSQL; esta variable nunca se envía al navegador. Conserva una copia privada de la clave junto con el procedimiento de restauración: sin ella no se pueden descifrar las credenciales. Para rotarla, desconecta, cambia la variable, reinicia y vuelve a cargar el JSON.

En el despliegue Node persistente de Docker/Coolify, un temporizador consulta cada 60 segundos únicamente la activación y la próxima fecha por clave primaria. Solo cuando vence llama al endpoint interno autenticado con un secreto aleatorio por proceso. Funciona con el navegador cerrado mientras el servidor esté encendido. PostgreSQL impide ejecuciones simultáneas. `SHEETS_WORKER_ENABLED=false` desactiva el temporizador. No está diseñado para funciones serverless que se suspenden entre solicitudes. El indicador de la pantalla se actualiza al recargar o ejecutar una acción.

En **Frecuencia de sincronización** elige **cada día, 12 horas, 6 horas, 1 hora, 30 minutos, 15 minutos o cada minuto** y pulsa **Guardar frecuencia**. Guardar no activa una conexión pausada. Al activarla, el primer ciclo comienza en el siguiente pulso del temporizador; luego se cuenta el intervalo desde la finalización. La fecha se conserva en PostgreSQL durante reinicios, con una precisión de hasta un minuto. Editar platillos o categorías respeta esa programación; **Sincronizar ahora** ejecuta inmediatamente, incluso con la automática pausada. Una ejecución manual también recalcula la próxima fecha si la automática está activa.

La migración `20261205010000_sheets_schedule` añade el intervalo (un minuto para conexiones anteriores), el último intento y la próxima fecha. Los errores también reservan el intervalo antes de consultar Google, evitando reintentos continuos. Puedes reintentar manualmente. Los ciclos normales leen solo Plantilla y pestañas vinculadas en lotes, reutilizan el token de Google mientras esté vigente y omiten escrituras remotas y la invalidación del menú cuando no hay cambios de catálogo. No hay consultas a Google entre vencimientos.

## Conectar Google

1. En Google Cloud Console, crea o selecciona un proyecto y habilita **Google Sheets API**.
2. Crea una cuenta de servicio en **IAM y administración → Cuentas de servicio**. No necesita roles de administrador del proyecto ni delegación de dominio.
3. En **Claves**, crea una clave JSON y conserva el archivo privado.
4. Comparte el archivo de Google Sheets como **Editor** con el `client_email` del JSON. Solo ese archivo necesita compartirse; no hace falta abrir todo Google Drive.
5. En el panel, pega el enlace o ID del archivo y carga el JSON. Se verifica la lectura y se deja la sincronización pausada. El permiso efectivo de escritura se comprueba al primer envío.
6. Crea una pestaña llamada **Plantilla** con sus encabezados. Las categorías nuevas copian esa pestaña y los platillos sin categoría se exportan a **Sin categoría**.
7. Para datos existentes, usa **Escanear estructura** y revisa las vinculaciones detectadas. Puedes elegir la categoría y las columnas manualmente. Usa el código de Gusti para enlazar registros existentes; sin código se admite una coincidencia por nombre único dentro de la categoría. Nombres ambiguos exigen el identificador.
8. Ejecuta una sincronización manual, revisa los resultados y activa la automática.

Un `.xlsx` guardado en Drive debe convertirse primero a formato nativo de Google Sheets. Se conecta por enlace/ID, sin solicitar acceso de exploración a todo Drive.

Referencias oficiales: [cuentas de servicio](https://developers.google.com/identity/protocols/oauth2/service-account), [actualizaciones por lotes](https://developers.google.com/workspace/sheets/api/guides/batch), [cuotas](https://developers.google.com/workspace/sheets/api/limits).

## Plantilla y filas de variantes

`Plantilla` es una pestaña reservada de referencia. No se vincula como categoría ni se importan sus filas de ejemplo, incluso al escanear vínculos antiguos. La primera sincronización reconoce sus encabezados y completa los que faltan. Las categorías nuevas se crean mediante `duplicateSheet`, conservando el formato de la plantilla, y se limpia únicamente el contenido de las filas de datos de la copia. Las pestañas vacías existentes reciben sus encabezados y formato. Si otra instalación conserva una categoría local Plantilla creada por una versión anterior, puede eliminarse desde Categorías cuando no tenga dependencias; si contiene platillos, muévelos a su categoría antes de eliminarla. La integración no la exporta a la hoja reservada.

El formato inicial es **A: Identificador, B: Tipo, C: Nombre, D: Descripción corta, E: Descripción completa, F: Ingredientes, G: Precio**. Después siguen Subcategoría, Estado, Disponible, Grupo de variante, Mínimo, Máximo y Clave de variante. Se reconocen encabezados equivalentes como ID o DESCRIPCIÓN LARGA. La primera vinculación reconoce las posiciones existentes y agrega campos faltantes al final. Después, reordenar las columnas de Plantilla propaga su nuevo orden a las categorías vinculadas.

Cada platillo tiene una fila `Principal` y cada opción una fila `Variante`. Las variantes repiten el código del principal; su precio es el adicional al precio base. Grupo, Mínimo y Máximo describen las reglas de selección. La clave de variante identifica la opción al renombrarla: no la edites. Gusti conserva su fotografía al reconocer esa clave. Las variantes no consumen códigos nuevos.

Los principales se vinculan primero por código. Sin código se busca el nombre normalizado dentro de la categoría; si es único se enlaza, si hay varios se solicita el código y, si no existe, se crea un platillo con identificador automático. En la primera vinculación, los campos vacíos se completan desde Gusti; dos valores no vacíos distintos se muestran como conflicto. Los registros faltantes se exportan directamente. Los platillos sin categoría se exportan a **Sin categoría**, sin cambiar su clasificación local ni bloquear otros platillos.

Nombre, descripciones, ingredientes, precio, estado, disponibilidad, subcategoría y variantes son bidireccionales. Precio usa MXN y punto decimal. Disponible admite Sí o No, sin distinguir mayúsculas ni exigir la tilde de Sí. Estado admite **activo/active, borrador/draft, inactivo/inactive, archivado/archived y eliminar/deleted**; también reconoce desactivado y eliminado. Se ignoran mayúsculas y espacios exteriores, y se exportan los estados en inglés. Las subcategorías nuevas se crean como borrador; actívalas desde Gusti. Fotos, horarios y campos no vinculados permanecen en Gusti. El nombre de la categoría se vincula al título de su pestaña; su descripción y demás configuración se administran en Gusti. Ya no se escriben metadatos de categoría en A1:C1.

**Inactivo/inactive obliga a Disponible: No**, tanto en Sheets como en la opción **Disponible para agregar al pedido** del panel. Guardar o desactivar un platillo desde Gusti, individualmente o en lote, aplica la misma regla sin esperar a sincronizar. Los inactivos antiguos con disponibilidad marcada se corrigen en el siguiente ciclo. Volver a Activo conserva No; marca Disponible para ofrecerlo de nuevo. El estado archivado también impide la disponibilidad. Edita Estado y Disponible en la fila **Principal**: las filas Variante reflejan los valores de su platillo. En una Variante, **eliminar** retira solo esa opción.

## Cambios de estructura y escaneo

Cada vínculo conserva su fila de encabezados y su firma. Mover columnas completas en **Plantilla** adapta automáticamente las categorías en la siguiente sincronización. Por ejemplo, mover Nombre de C a D desplaza también los nombres de platillos y variantes a D en las pestañas vinculadas. Se usa [moveDimension](https://developers.google.com/workspace/sheets/api/reference/rest/v4/spreadsheets/request#MoveDimensionRequest) para conservar valores, formato, notas y fórmulas de columnas ajenas. Cambiar el orden solo en una categoría actualiza su correspondencia sin imponer otro orden en las demás. Insertar columnas propias también se reconoce si permanecen los encabezados conocidos.

Conserva el encabezado junto con sus datos al mover una columna; cambiar únicamente el texto de un encabezado cambia el significado de esa columna. Renombrar campos con nombres desconocidos, eliminar campos necesarios, duplicar encabezados o eliminar una pestaña detiene el ciclo con una indicación de revisión. Los cambios normales de valores no requieren escaneo. Para revisar una estructura ambigua:

1. Pulsa **Escanear estructura**: reconoce los campos por sus nombres, sin modificar datos en Google.
2. Revisa el resumen. Encabezados duplicados o ambiguos se rechazan; pestañas no relacionadas se conservan sin modificar. Usa el vínculo manual para encabezados propios.
3. Pulsa **Aplicar vinculaciones detectadas**. Se verifica que la estructura no haya cambiado desde el escaneo, se guardan las columnas y se completan encabezados faltantes.
4. Pulsa **Sincronizar ahora**. Los cambios pendientes de Gusti se comparan con los remotos usando la última versión sincronizada; el escaneo no sustituye esa referencia.

Si desapareció una pestaña, el escaneo retira su vínculo y la siguiente sincronización puede recrearla desde Plantilla para la categoría local existente. Si una categoría ya no existe en Gusti, desvincula su pestaña para conservarla como archivo. Las pestañas existentes con nombre de categoría único pueden adoptarse mediante escaneo; no se sobrescriben hojas desconocidas.

## Conflictos y recuperación

Los cambios en campos distintos se fusionan; modificaciones diferentes del mismo campo detienen la importación completa. Conserva el valor elegido en ambos lados y reintenta. Las variantes se validan como un conjunto: cambios simultáneos incompatibles requieren revisión.

Borrar una fila principal o de variante no elimina datos de Gusti: se restaura. Escribe **eliminar** o **deleted** en Estado del principal para eliminar el registro de Gusti y **vaciar todo el contenido de su fila y las filas de sus variantes**, incluidas columnas propias. No hace falta completar descripciones o precios para solicitar el borrado de un registro identificado. Eliminar un platillo desde Gusti produce la misma limpieza en el siguiente ciclo. Se conservan los encabezados, el formato y las filas vecinas; no se desplazan las filas. Eliminar en una fila Variante retira solo esa opción y vacía su fila. La eliminación verifica dependencias de promociones y paquetes y registra una auditoría. Si hay cambios locales pendientes, se detiene para revisar las dos versiones antes de borrar.

Los cambios locales y una entrega pendiente se guardan antes de escribir en Google. La limpieza de filas completas forma parte de esa entrega: si falla Google después de borrar en Gusti, se completa al reintentar sin recrear el platillo. Los fallos se reintentan sin repetir altas y las respuestas perdidas se reconocen comparando el resultado. Si la hoja cambió durante el envío, escanea y aplica la revisión: se conserva una copia del envío en el registro de revisión, se recupera la referencia previa y se reconcilia de nuevo. Los valores divergentes requieren resolver el conflicto; los nombres ambiguos requieren un código.

No hay transacción distribuida con PostgreSQL ni bloqueo de edición humana en Google. La comparación inmediatamente anterior al envío reduce la ventana entre lectura y escritura, pero no la elimina. Evita editar el mismo campo durante un envío y utiliza el historial de Google si fuera necesario.

Límites: 100 pestañas, 1500 filas por pestaña contando variantes y encabezados, columnas A:AZ para vinculación y 999 códigos reservados de platillo. Los códigos retirados no se reciclan. Las columnas no vinculadas y sus fórmulas se conservan durante actualizaciones; **una eliminación explícita vacía la fila completa**, incluso columnas fuera de A:AZ. Las vinculadas exigen valores y se escriben como texto literal. Las copias usan la [operación oficial de duplicación de hojas](https://developers.google.com/workspace/sheets/api/reference/rest/v4/spreadsheets/request#DuplicateSheetRequest).

## Verificación

Ejecuta las verificaciones del README. `tests/sheets.test.mjs` cubre comparación de campos, conflictos, altas, borrados, variantes en filas, exclusión de Plantilla, adaptación automática con columnas ajenas, escaneos obsoletos, recuperación de entregas, los siete intervalos, pausa, vencimientos y ciclos sin escrituras. La comprobación real requiere una cuenta de servicio y un archivo compartido de prueba: verifica ida/vuelta, alta sin código, eliminación y cambios de estructura antes de utilizar un archivo operativo.
