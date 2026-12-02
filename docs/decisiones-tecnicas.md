# Decisiones técnicas

- Un solo restaurante con configuración centralizada. PostgreSQL proporciona claves foráneas para categorías, paquetes, multimedia, sesiones y auditoría.
- Los registros de contenido comparten campos básicos y validan sus opciones con un esquema Zod por tipo. Las relaciones de catálogo y la identidad de usuario viven en columnas o tablas dedicadas.
- El menú público excluye borradores y promociones fuera de su vigencia. Los paquetes no se pueden solicitar cuando alguno de sus platillos deja de estar disponible. Los turnos pueden pasar de medianoche.
- El carrito conserva identificadores y cantidades en el navegador. La API recalcula el total y construye el enlace de WhatsApp con los precios vigentes.
- Multimedia almacena los archivos en disco persistente y sus metadatos en PostgreSQL. Las imágenes se normalizan a WebP. Los videos admiten rangos HTTP.
- El PDF y el PNG comparten una cuadrícula de dos columnas, con fotos del catálogo, encabezado por página y logotipo por plantilla. El titular, los colores y la posición del logotipo se guardan con el formato en las opciones de la plantilla.
- Sheets sincroniza categorías y platillos por ID en ambas direcciones mediante acciones del administrador. Se comparan las huellas de ambos lados antes de sobrescribir el destino. Google Sheets carece de una operación de comparación y escritura atómica para este flujo.
- Canva Connect usa OAuth con PKCE para importar una exportación PDF. El servidor cifra los tokens guardados en PostgreSQL.
- La imagen final distribuye la salida standalone, sus recursos estáticos y un paquete independiente con el CLI de Prisma y las herramientas de arranque. `app` aplica el historial de Prisma antes de ejecutar Next.js y usa un pool de cinco conexiones. `/api/health` devuelve HTTP 503 cuando falla la conexión a PostgreSQL.

## Gestión del catálogo

- Los importes persistentes usan columnas enteras para precios y valores enteros en las configuraciones de complementos y promociones. La migración convierte el catálogo existente y conserva UUID, vínculos y archivos.
- Los horarios se interpretan en la zona IANA del restaurante, incluido el día de apertura para turnos nocturnos. El menú refresca los datos mientras la pestaña está visible y el servidor revalida las solicitudes de WhatsApp.
- Los archivos nuevos usan un almacenamiento en disco con claves relativas, carpetas por tipo y miniaturas separadas. Sharp redimensiona y FFmpeg transcodifica MP4, MOV y WebM a H.264 en MP4 con arranque rápido. El ejecutable seleccionado proviene de la ruta configurada, del directorio local de herramientas o de PATH.

## Diseño visual y moneda

- PostgreSQL guarda dos documentos JSON validados con Zod. La vista previa privada consume el borrador y el menú público consume la versión publicada. Las secciones aceptan texto, enlaces HTTP(S), referencias a multimedia y componentes predefinidos.
- El editor usa dnd-kit para ordenar con puntero, pantalla táctil y teclado. La vista previa usa el renderizador público dentro de un marco de ancho configurable.
- La conversión usa enteros y aritmética BigInt a partir de un tipo de cambio manual de hasta seis decimales. El servidor rechaza pedidos con una moneda deshabilitada, vuelve a cotizar los importes y devuelve el total original y los datos del tipo de cambio.

## Solicitudes de pedido

- El checkout distingue cotización y confirmación. La cotización requiere carrito habilitado y valida artículos, variantes, moneda y entrega; puede devolver un resumen con `submissionError` si no se permite enviar. La confirmación vuelve a verificar habilitación, WhatsApp y horarios antes de generar el enlace o registrar el historial.

- La interacción con el carrito depende de `cartEnabled` y de la disponibilidad del platillo. La habilitación de solicitudes, el número de WhatsApp y el horario general controlan únicamente el checkout. Los grupos de variantes se muestran en el detalle incluso cuando no se puede agregar o enviar; los botones de compra respetan esas restricciones. Esto evita ocultar las variantes cuando el restaurante desactiva temporalmente las solicitudes.

- El navegador conserva la selección y las notas por línea. El servidor cotiza dos veces, al mostrar el resumen y al confirmar, con datos actuales del catálogo y los horarios. Una huella vincula la confirmación al resumen exacto.
- El flujo usa Click to Chat. El registro opcional conserva la cotización y la referencia cuando se genera el enlace. El estado registrado describe una acción local y la confirmación del restaurante sucede en WhatsApp.
- El mensaje muestra la selección y un único total. Los importes por línea y la referencia se conservan en la cotización y el historial administrativo.

## Esquema PostgreSQL normalizado

- Las tablas nuevas usan UUID nativo, nombres SQL en snake_case y relaciones Prisma. Los importes se expresan en centavos enteros y las tasas en `DECIMAL(24,12)`. En `currency_settings`, la tasa expresa unidades de la moneda indicada por cada unidad de la moneda base. Los horarios guardan horas locales y las fechas de excepción usan el calendario de la zona del restaurante.
- Esta migración conserva las tablas de contenido y estado que sirven al panel y al menú. El catálogo, el diseño, la disponibilidad y las integraciones se trasladarán por dominio junto con sus lecturas y escrituras. Las tablas normalizadas de esos dominios quedan listas para datos de prueba.
- La tabla `users` incorpora los campos básicos de Better Auth, junto con los modelos de sesión, cuenta y verificación. El panel sigue usando sus sesiones y hashes administrativos actuales hasta implementar el cambio de autenticación. [Esquema oficial de Better Auth](https://better-auth.com/docs/concepts/database#core-schema).
- Las solicitudes usan partidas con nombre, importes y configuración congelados. El identificador de la partida es histórico y admite platillos o paquetes que se hayan eliminado; su clave foránea pertenece a la solicitud. La migración conserva la cotización original y materializa las partidas existentes. La tasa de una solicitud conserva la dirección anotada en la cotización. El nombre opcional del cliente sigue formando parte del mensaje de WhatsApp y se omite en el historial.
- La migración SQL añade restricciones de dominio e índices únicos parciales para las imágenes principales. Prisma administra el resto de las claves e índices.

## Experiencia del panel y del menú

- El orden de los registros se asigna en el servidor: los nuevos y duplicados se anexan, las ediciones preservan su posición y el listado reordena con arrastre o flechas. Las mutaciones del catálogo comparten un bloqueo transaccional para coordinar altas, cambios de jerarquía y orden.
- Las categorías se consultan completas con sus campos de resumen para mantener unidos padres e hijos; el resto de los listados conserva la paginación. Los filtros del árbol incluyen el padre de una coincidencia como contexto. Se mantienen los dos niveles existentes y el cambio de padre actualiza las referencias de los platillos dentro de la misma transacción.
- La búsqueda del panel aplica una espera de 250 ms y reemplaza los parámetros de la URL, reiniciando la paginación. El guardado devuelve un resultado explícito y el formulario muestra una ventana de éxito antes de volver al listado. La eliminación definitiva valida dependencias tanto relacionales como referencias de horarios y promociones en JSON; no borra multimedia ni historial.
- La secuencia multimedia del formulario se guarda usando las relaciones existentes: primer archivo en `Content.mediaId` y restantes en `ContentMedia`. No necesita migración. Las tarjetas públicas muestran una miniatura estática y el detalle conserva la galería. El selector permite carga múltiple al soltar archivos y mantiene las validaciones del servidor.
- El servicio del pedido se valida con Zod y forma parte de la huella de confirmación: restaurante (recoger o mesa) o domicilio. Domicilio requiere habilitación del restaurante, aceptación de la zona y dirección. La imagen y las condiciones se configuran en `CONTACT.options`; la referencia de imagen se valida y bloquea su eliminación mientras esté en uso. La dirección se envía en el mensaje preparado de WhatsApp y se excluye del historial persistente. La cobertura es informativa y no implica geocodificación ni cálculo de envío.
- ESLint excluye `diseño demo/dist`, el material estático de referencia con manifiesto propio; sigue verificando el código de la aplicación, scripts y pruebas.

- El panel comparte la navegación por rol y muestra el progreso dentro del enlace durante una transición. Los diálogos nativos gestionan el foco y permiten cancelar con Escape.
- Los listados de catálogo y horarios se muestran a ancho completo. El formulario se abre desde la URL del registro o desde el enlace de alta. Los horarios usan el mismo modelo de reglas con una selección semanal o por fecha.
- La carga múltiple envía cada archivo por separado a la acción existente. Así conserva los límites por archivo, permite reintentar fallos individuales y mantiene la clasificación de la cola.
- El menú público y su vista previa comparten los componentes y formatos del constructor. Los diseños guardados con la configuración de carrito anterior conservan la paleta y los títulos que mostraban. Los diseños nuevos aplican los títulos y colores editados directamente.
- La búsqueda ignora acentos y consulta el nombre, la descripción, los ingredientes y la categoría. Las tarjetas muestran una miniatura cuando hay multimedia asociada. El detalle, las variantes y la galería se abren en un diálogo.
- El carrito ocupa la pantalla completa y reserva un área desplazable para las partidas. Los importes aparecen con el mismo peso visual que el resto de la información secundaria.
- El editor de platillos conserva los indicadores de publicación, actividad y destacado. La selección de categoría resuelve en el servidor las referencias a su padre y subcategoría. El editor genera el identificador de URL al crear y conserva el existente al editar. El subpanel de variantes conserva los campos del platillo y comparte las validaciones del carrito.
- Los precios y adicionales de platillos se capturan en MXN. Al guardar la configuración monetaria, las instalaciones que usaban USD como base convierten el catálogo con la tasa previa y redondean al centavo. Hasta ese guardado, el editor convierte a MXN para la captura y conserva los importes históricos que no se editaron.
- La edición rápida del precio en el listado de platillos valida la sesión y el importe en el servidor, actualiza únicamente `priceCents`, registra auditoría e invalida el menú. Usa los mismos bloqueos y conversión monetaria del editor completo; no modifica variantes ni sus adicionales.
- La galería del detalle público usa un marco 16:9 con `object-fit: contain` y la imagen completa, sin sustituirla por la miniatura móvil. Las portadas estáticas de las tarjetas conservan su presentación.
- Las fotografías de opciones se almacenan como `mediaId` opcional en los grupos existentes de `Content.options`, sin migración. El guardado valida que sean imágenes y bloquea sus referencias durante la transacción. La eliminación comprueba estas referencias, incluidos borradores y archivados; el acceso público exige un platillo publicado, activo y no archivado. La conversión monetaria y la edición conservan las fotografías.
- El formulario de platillos tiene un componente propio con datos principales compactos y bloques de descripciones, variantes y multimedia. La información alimentaria heredada se conserva al guardar, pero no se muestra en el formulario ni en el detalle público. Los filtros administrativos ofrecen categorías principales y el tipo muestra la ruta de categoría/subcategoría.
- La adaptación visual del menú a la referencia se limita a pantallas de hasta 600 píxeles: filas compactas, tonos crema y navegación horizontal en burbujas. Conserva los controles del carrito y el detalle con variantes.
- La migración de etiquetas y alérgenos elimina las columnas normalizadas y las claves del JSON de platillos. Los ingredientes y la información alimentaria siguen disponibles.

## Rendimiento y operación

- Las secciones de promociones guardan `promotionStyle` (card, split o poster), con tarjeta como valor compatible para diseños anteriores. Sus imágenes usan altura automática y ancho completo, sin marcos que recorten el contenido; los videos conservan un marco con ajuste completo. La presentación se aplica tanto en la vista previa como en el menú publicado, sin cambiar precios ni reglas promocionales.

- El catálogo sin diseño publicado y las secciones nuevas de catálogo comparten una presentación inicial de carrusel horizontal manual. Los diseños ya guardados mantienen su elección explícita. `VisualSection` guarda `layout: carousel`, `autoplay` y `autoplaySeconds` con valores predeterminados compatibles, sin migración SQL. La fila usa desplazamiento nativo sin salto de línea, ancho limitado al contenedor y ajuste por tarjeta; se mantienen las categorías, filtros y controles del carrito. El ratón usa un umbral de arrastre para evitar abrir el detalle o agregar al carrito al deslizar.
- El avance automático es opcional, tiene control de pausa y se suspende por interacción, foco, movimiento reducido, pestaña oculta, ventana modal o falta de visibilidad. Las imágenes de portada llenan el lateral de la tarjeta; la galería del detalle conserva su marco 16:9 sin recorte.

- Las promociones mantienen `Content.options` y agregan el método `multibuy` (2 unidades pagando 1 o 3 pagando 2), `availability`, `exclusions` y `hideOutside`; no requieren otra migración SQL. Se aplican a cada platillo por separado, agrupando sus variantes y conservando los adicionales fuera del descuento. Las reglas de igual prioridad se ordenan por ahorro descendente y luego ID; se conservan prioridad y acumulación heredadas. El panel presenta tipos explícitos sin pedir prioridad ni unidades por grupo para las promociones nuevas.
- Las exclusiones prevalecen sobre el alcance (platillo, categoría o subcategoría) y se validan junto con las inclusiones en el servidor. Las referencias incluidas o excluidas bloquean la eliminación de sus destinos. La visibilidad programada es optativa y exige destinos explícitos: las promociones con `hideOutside` se leen incluso despublicadas/desactivadas para ocultar sus destinos. Basta una regla vigente entre las que controlan un platillo para mostrarlo; las archivadas dejan de controlarlo. La caché conserva datos, no resultados horarios, y el checkout obtiene el catálogo vigente para rechazar artículos ocultos o recalcular descuentos vencidos.
- Avisos y promociones comparten el formulario de programación. Desactivarlo envía fechas y horas vacías y omite días; activarlo permite combinar rango de fechas, semana y horario nocturno en la zona del restaurante. El menú muestra la leyenda de promoción incluso antes de completar la cantidad necesaria; el detalle explica requisitos y el carrito muestra el ahorro realmente calculado.

- Los avisos emergentes usan `ContentKind.ANNOUNCEMENT`, las referencias multimedia y las operaciones autenticadas y auditadas del catálogo. La migración solo amplía el enum. Su programación se valida en el servidor y se evalúa al recibir la visita, fuera de la caché de datos, con la zona horaria del restaurante y los intervalos compartidos de horarios. Se elige un aviso publicado, activo y con archivo; gana la prioridad mayor y luego el orden del listado. No interviene en descuentos ni en disponibilidad del carrito.
- El aviso público conserva la selección inicial de la visita para evitar reaperturas al refrescar internamente el catálogo. El diálogo nativo permite cerrar y restaura el foco; usa contenido completo con `object-fit: contain` y pantalla completa en móvil. El video se carga al abrir, intenta reproducirse silenciado y ofrece reproducción manual si el navegador la bloquea. Al cerrar se pausa y descarga su recurso. La vista previa administrativa funciona sin publicar y el constructor visual no abre avisos automáticamente.

- El bloque de presentación anterior a contacto es una sección `story` del constructor visual. Los diseños anteriores se normalizan a versión 2 incorporando ese bloque en su posición previa, con un identificador estable y respetando la visibilidad del contacto. La versión persistida evita que reaparezca tras eliminarlo. Usa la biblioteca multimedia y el ciclo de borrador/publicación existentes; no requiere migración SQL. Se permite una sección adicional para conservar diseños antiguos que ya alcanzaban el límite.

- El desarrollo local usa Webpack, igual que la compilación de producción. Tailwind busca clases en los directorios de interfaz para limitar la vigilancia de archivos durante la recarga en desarrollo.

- El servidor almacena durante 60 segundos los datos públicos del catálogo en la caché de Next.js. Las mutaciones invalidan la etiqueta del menú. Los horarios se evalúan al renderizar y la vista previa y el checkout consultan datos vigentes. Los clientes con reglas temporales consultan cambios mientras el menú está visible.
- El panel consulta 24 elementos por página y un elemento adicional para detectar la siguiente página. La edición consulta el registro elegido y sus archivos asociados. El selector multimedia exige una sesión y pagina sus búsquedas.
- Los límites de pedidos, exportaciones y sincronización están acotados en memoria por proceso. Los intentos de acceso conservan además una ventana persistente por correo y global. Los límites del proxy permiten aplicar una cuota compartida cuando haya varias réplicas.
- El respaldo captura PostgreSQL y multimedia mientras se detienen las escrituras de la aplicación. La transferencia externa se realiza después de volver a iniciar el servicio. Restic cifra el repositorio y el procedimiento restaura en volúmenes nuevos.

### Medición local inicial

Se compararon dos compilaciones de producción en loopback contra PostgreSQL local, con 51 platillos y 12 referencias multimedia. En cada compilación se hicieron 30 solicitudes HTTP secuenciales a `/menu` después del calentamiento. La mediana hasta recibir las cabeceras pasó de 15.6 ms a 6.9 ms y el percentil 95 pasó de 44.1 ms a 42.6 ms. El documento inicial pasó de 16 elementos de video a cero. Los videos se crean tras la interacción.

La prueba mide la respuesta HTTP del servidor. Quedan por medir LCP, INP y CLS en un navegador en el VPS, con red móvil y con la biblioteca real.
