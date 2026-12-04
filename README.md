# Gusti al piatto

CMS para un restaurante. El catálogo vive en `/menu` y el panel privado en `/admin`. La aplicación usa Next.js, Prisma y PostgreSQL.

## Desarrollo

Requisitos: Node.js 24, pnpm 10.34.9 y PostgreSQL. Puedes levantar PostgreSQL con Docker Compose.

```bash
cp .env.example .env
pnpm install --frozen-lockfile
docker compose up -d --wait db
pnpm db:deploy
pnpm dev
```

Abre <http://localhost:3000/menu> o <http://localhost:3000/admin>. La base arranca vacía. Crea el primer administrador desde el mismo directorio. Usa tu correo y escribe una contraseña de al menos 12 caracteres cuando el comando `read` la espere.

```bash
read -rs GUSTI_ADMIN_PASSWORD
printf '%s\n' "$GUSTI_ADMIN_PASSWORD" | pnpm admin:create admin@example.com "Administración"
unset GUSTI_ADMIN_PASSWORD
```

Entra al panel, publica una categoría y un platillo y ajusta el diseño y las monedas. En **Pedidos y WhatsApp**, guarda el número internacional sin espacios ni `+` y activa las solicitudes. La restricción por horarios es opcional y usa la zona horaria IANA del restaurante. Configura en Monedas y precios el tipo de cambio para los importes en moneda alternativa.

El pedido se guarda en el navegador. El servidor comprueba la disponibilidad y calcula el importe a partir del catálogo vigente. El cliente abre WhatsApp con el mensaje, y la confirmación se realiza en esa conversación.

El rol Administrador gestiona cuentas, auditoría, integraciones, monedas y pedidos. El rol Editor administra el contenido y puede descargar las exportaciones. Las cuentas nuevas se crean en el panel y su acceso se puede desactivar.

## Docker y Coolify

El [manual de instalación y despliegue](docs/instalacion.md) cubre la publicación desde Antigravity, las variables de entorno, DNS y HTTPS, la actualización y la prueba de consumo en un VPS de 2 vCPU y 4 GB.

Para una instalación local, copia `.env.example` a `.env`, sustituye la contraseña de ejemplo y ejecuta:

```bash
docker compose up -d --build --wait
curl -fsS http://localhost:3000/api/health
```

La aplicación espera a PostgreSQL y aplica las migraciones antes de abrir el puerto. En producción usa `docker-compose.yml` sin el override local. Antes de actualizar una instalación antigua, identifica y adopta los volúmenes existentes siguiendo el manual. Consulta el [procedimiento de respaldo y recuperación](docs/respaldos.md) para activar las copias externas.

## Integraciones

### Google Sheets

Habilita Sheets API, crea una cuenta de servicio de Google y comparte la hoja con esa cuenta como editora. Crea una pestaña dedicada llamada `Gusti`. Configura `GOOGLE_SHEETS_ID`, `GOOGLE_SERVICE_ACCOUNT_EMAIL` y `GOOGLE_SERVICE_ACCOUNT_KEY` en el servidor. La clave admite saltos de línea reales o secuencias literales `\n`.

En **Google Sheets**, envía primero el catálogo para crear los encabezados. Importa los cambios después de editar la pestaña. Conserva los UUID y usa `CATEGORY` o `PRODUCT` en «Tipo». Puedes agregar filas con UUID nuevos y únicos. La importación aplica los datos por ID, conserva los archivos asociados y deja intactos los registros de las filas omitidas. El panel pide confirmación explícita si detecta cambios en el destino desde la última sincronización. Evita editar la pestaña mientras corre una exportación.

[Documentación oficial de Google Sheets API](https://developers.google.com/workspace/sheets/api/reference/rest/v4/spreadsheets/batchUpdate).

### Canva

Registra una integración de Canva y concede `design:content:write`. Configura `CANVA_CLIENT_ID`, `CANVA_CLIENT_SECRET` y `CANVA_REDIRECT_URI` (URL exacta de `/api/admin/canva/callback`). Genera una clave con `openssl rand -hex 32` y guárdala en `INTEGRATION_ENCRYPTION_KEY`. Conserva la clave para poder leer las autorizaciones guardadas.

Conecta una cuenta desde el panel, publica una plantilla, envía el PDF y consulta el resultado para abrirlo en Canva. La cuenta y la aplicación deben tener acceso a la API de importación. Las descargas propias de PDF y PNG están disponibles desde **Plantillas y exportaciones**.

[Documentación oficial de Canva para importación de diseños](https://www.canva.dev/docs/apps/rest-apis/reference/design-imports/create-design-import-job/).

## Verificación

En **Diseño del menú**, **Hoy se come con gusto** es el contenido inicial de una sección de **Información**. Permite editar sus textos, imágenes, botón y presentación; puedes arrastrarla, duplicarla, ocultarla o eliminarla. La opción **Usar la fotografía original si no hay una seleccionada** conserva la pasta del diseño inicial. Sin URL personalizada, su botón abre el menú si hay una sección de catálogo. Guarda el borrador para revisar la vista previa y publica el diseño para mostrarlo a los clientes.

```bash
pnpm db:validate
pnpm lint --max-warnings 0
pnpm test
pnpm typecheck
pnpm build
docker compose config --quiet
```

Con PostgreSQL local disponible, `node scripts/check-catalog-db.mjs` verifica los movimientos de categorías y la eliminación con dependencias usando registros temporales en una transacción que siempre se revierte. No conserva datos de prueba.

Consulta [las directivas](directivas/directivas.md), [las decisiones técnicas](docs/decisiones-tecnicas.md) y [el roadmap](directivas/roadmap.md) antes de cambiar la arquitectura o el despliegue.

## Avisos emergentes programados

En **Operación → Avisos emergentes** (`/admin/avisos`), crea un registro, selecciona o arrastra una imagen o un video desde la biblioteca y elige el estado **Activo**. Usa **Vista previa del pop-up** para revisarlo antes de guardar. Los avisos nuevos comienzan como **Borrador**; **Desactivado** conserva el aviso sin mostrarlo.

Las fechas y horas usan la zona del restaurante configurada en **Pedidos y WhatsApp**. Puedes establecer inicio y fin, días de la semana y una franja horaria diaria. Los campos vacíos no restringen la disponibilidad; una franja como 22:00–02:00 continúa al día siguiente. El inicio se incluye y el fin deja de mostrar el aviso. Si coinciden varios, se muestra el de mayor prioridad; en un empate se respeta el orden del listado.

El aviso se abre al cargar el menú público, ocupa toda la pantalla en móvil y conserva la imagen o video completo sin recortar. Se recomienda formato vertical 9:16. El video intenta reproducirse automáticamente sin sonido y ofrece controles; si el navegador impide la reproducción automática, aparece **Reproducir video**. Puede cerrarse con la X, Escape o **Continuar al menú**. Una actualización interna del catálogo no lo vuelve a abrir; una recarga completa vuelve a evaluar la programación. La vista previa del diseño no abre avisos automáticamente.

La migración `20261202010000_scheduled_announcements` agrega el tipo de contenido de avisos. Ejecuta `pnpm db:deploy` y regenera el cliente Prisma antes de iniciar la versión actualizada; Compose ya realiza estos pasos durante su compilación y arranque.

## Promociones y platillos por días

En **Promociones**, el banner usa directamente el nombre y la descripción del registro. El beneficio se genera desde **¿Qué vas a ofrecer?** y el alcance desde **¿Dónde aplica?**. No se agrega otra explicación automática debajo. En **Textos del banner público** solo se personaliza el texto superior («Para disfrutar más»), que puedes dejar vacío para ocultarlo. La descripción y las condiciones adicionales también son opcionales. Guarda la promoción para aplicar los cambios; los descuentos, horarios y condiciones del detalle del platillo conservan sus reglas.

En **Promociones**, el formulario ofrece **Porcentaje de descuento**, **2×1**, **3×2**, **Disponibilidad de platillos por días** y avisos informativos. Elige **Activo** para habilitarla, **Borrador** para dejarla pendiente o **Desactivado** para suspenderla. Las promociones existentes de importe fijo o precio por grupo mantienen su configuración.

Elige categorías, subcategorías o platillos en **Incluir**. Una categoría incluye a sus subcategorías; **Excluir** tiene precedencia, por ejemplo para ofrecer 3×2 en Pizzas excepto Clásicas. La búsqueda filtra la selección al escribir. La programación comparte el control de fechas, días y horas de los avisos, con la zona horaria del restaurante; desmarcar **Activar programación** retira todas las restricciones temporales.

Ejemplos de configuración:

| Día | Beneficio | Incluir | Excluir |
| --- | --- | --- | --- |
| Lunes | 10% | Pizzas clásicas | — |
| Martes | 2×1 | Limonadas | — |
| Miércoles | 2×1 | Pizzas clásicas | — |
| Miércoles | 3×2 | Pizzas | Pizzas clásicas |
| Jueves | 2×1 | Pastas clásicas | — |
| Jueves | Porcentaje elegido | Pastas italianas | — |
| Viernes, sábado y domingo | Disponibilidad por días | Lasaña | — |

El 2×1 y el 3×2 reúnen unidades del mismo platillo, aunque tengan variantes distintas; no mezclan platillos diferentes. Se cobran a precio regular las unidades sobrantes y todos los adicionales. El porcentaje se aplica al precio base. Las promociones nuevas no se acumulan: entre las de igual prioridad interna gana el mayor descuento para la cantidad elegida. Las prioridades y la acumulación de registros anteriores se conservan, pero la prioridad ya no se pide en el formulario.

Un platillo con promoción vigente muestra **Promoción disponible**; pulsarla abre el detalle con el beneficio, alcance y condiciones. El pedido muestra el ahorro y el servidor vuelve a calcularlo al revisar y confirmar.

El detalle muestra una sola promoción entre las que corresponden al platillo, respetando las exclusiones. Si coinciden varias, presenta un descuento antes que un aviso informativo o de disponibilidad; elige la mayor prioridad y después el mayor ahorro por unidad al cumplir la cantidad mínima de cada promoción. Los empates se resuelven por ID. Esta selección solo afecta al detalle: los banners conservan las promociones vigentes y el pedido calcula el descuento según la cantidad pedida y las reglas de acumulación existentes.

**Mostrar estos platillos solo mientras esta promoción esté vigente** permite ocultarlos fuera de sus fechas/días/horas o al desactivar o pasar a borrador la promoción. Requiere una selección específica y se activa automáticamente en el tipo **Disponibilidad de platillos por días**. Si hay varias reglas de visibilidad para el mismo platillo basta con que una esté vigente. Eliminar la regla, o desmarcar esa opción en otro tipo de promoción, retira esa restricción. Las promociones normales que no tienen esta casilla dejan el platillo visible a precio regular. Los artículos ocultos no pueden confirmarse desde un pedido antiguo.

## Rendimiento y controles de seguridad

- El menú usa la caché de datos de Next.js para el catálogo publicado, con invalidación al guardar, publicar, sincronizar o cambiar archivos. La disponibilidad se evalúa a la hora de cada respuesta. La confirmación del pedido vuelve a consultar PostgreSQL y valida cantidades, variantes e importes.
- Las imágenes subidas se normalizan a WebP y la mayoría se carga de forma diferida. Los videos del catálogo muestran una portada y descargan el archivo al pulsar Reproducir; el video de un aviso descarga y comienza a reproducirse cuando se abre su ventana.
- El panel pagina catálogo, multimedia, cuentas, auditoría e historial de solicitudes. Los filtros de catálogo buscan en toda la base. Los editores cargan solo los archivos ya asociados y buscan otros archivos cuando lo solicitas.
- El pedido acepta JSON del mismo origen con un máximo de 32 KiB. El límite es de 180 solicitudes por minuto por proceso. Puedes habilitar 30 por minuto por cliente con `ORDER_TRUST_PROXY=true` solo si el proxy sobrescribe `X-Real-IP` y la aplicación solo recibe tráfico a través de ese proxy. En varias réplicas aplica además un límite compartido en el proxy.
- Las sesiones administrativas usan cookies HttpOnly y tokens guardados como hashes. El inicio de sesión limita intentos en PostgreSQL. Las exportaciones y operaciones de Sheets tienen límites propios. Sheets conserva la autorización de administrador y rechaza otra sincronización mientras una está en curso.

## Esquema PostgreSQL y datos de prueba

Para actualizar una instalación existente, respalda PostgreSQL y ejecuta `pnpm db:deploy` antes de arrancar la versión nueva. La migración conserva usuarios, sesiones, archivos e historial de WhatsApp.

La migración `20261125120000_remove_dish_tags_and_allergens` retira etiquetas y alérgenos de los platillos. Elimina las claves heredadas de `Content.options` y las columnas correspondientes de `dishes`.

Apunta `DATABASE_URL` a una base desechable para cargar la semilla:

```bash
pnpm db:deploy
pnpm db:generate
GUSTI_SEED_TEST=1 pnpm db:seed
```

La semilla es idempotente. Incluye una categoría, un platillo con variantes y complementos, un paquete, monedas y una solicitud de ejemplo. Los datos del catálogo sembrado se consultan en las tablas normalizadas. El menú y el panel de catálogo todavía consultan `Content`.

## Administración del catálogo

- La barra lateral agrupa el catálogo, las herramientas de operación y las integraciones. **Configuración** reúne usuarios y auditoría. **Vista previa** abre el borrador privado en otra pestaña y **Menú** abre la carta publicada.
- **Platillos**, **Categorías**, **Paquetes**, **Promociones** y **Horarios** muestran el listado en el área principal. **Agregar nuevo registro** y **Editar** abren el formulario en una ventana. Usa los filtros y el menú de estado de cada fila. Selecciona varias filas para aplicar cambios en lote y usa el asa o los botones de subir y bajar para ordenar.
- **Estado del registro** ofrece solo **Activo**, **Borrador** y **Desactivado** en platillos, categorías, paquetes, promociones, horarios y avisos. El listado, los filtros y las acciones en lote usan los mismos estados. Activo habilita el registro respetando sus horarios, relaciones y disponibilidad para el pedido. Borrador y Desactivado no lo publican. Las casillas del listado seleccionan registros para acciones en lote; no cambian su estado.
- El orden se administra desde el listado; el formulario ya no pide un número. Los registros nuevos y las copias se agregan al final, y editar conserva la posición. Al guardar aparece una confirmación con un botón para volver al listado.
- La búsqueda filtra automáticamente al escribir y los selectores se aplican al cambiar. En **Platillos**, la barra superior permite cambiar de categoría rápidamente y conserva los demás filtros.
- **Duplicar** crea un borrador con la configuración, variantes, precios, multimedia y componentes del registro. Genera otro UUID y slug, y deja libre el identificador externo de Sheets. En categorías se copia la categoría seleccionada, sin duplicar sus subcategorías ni platillos.
- Al seleccionar registros aparecen los botones **Duplicar** y **Eliminar**, además del icono de papelera en cada fila seleccionada. Eliminar pide confirmación y borra definitivamente; **Desactivado** permite conservar el registro sin habilitarlo. **Archivo anterior** permite recuperar registros archivados antes de esta versión como borradores. Si otro elemento utiliza un registro seleccionado, el panel indica qué relación debes retirar primero. Los archivos de la biblioteca y las solicitudes históricas se conservan.
- **Categorías** muestra el árbol completo de categorías y subcategorías. Arrastra con el asa para ordenar entre hermanos, suelta en la zona de una categoría principal para anidar o en **Categorías principales** para sacar una subcategoría. El selector de ubicación permite lo mismo sin arrastrar. Se admiten dos niveles y los platillos asociados acompañan a su categoría. Antes de anidar una categoría con subcategorías, mueve esas subcategorías a otra ubicación.
- En un platillo, el desplegable de categoría muestra las subcategorías debajo de su categoría padre y el identificador de URL se genera al guardar.
- En **Variantes y complementos**, pulsa **Agregar variante** o **Editar** para abrir el subpanel. Usa mínimo 0 para un grupo opcional. **Guardar variante** la aplica al formulario del platillo. Elige **Borrador** y pulsa **Guardar cambios** para guardar un platillo sin activarlo.
- Captura el precio y los importes adicionales del platillo en MXN. Puedes entrar a **Monedas y precios** para ajustar la conversión visible en USD.
- El registro de platillos reúne ID de Sheets, nombre y precio, categoría y estado en recuadros compactos. Debajo aparecen descripciones, ingredientes, variantes, multimedia y disponibilidad para el pedido. La información alimentaria deja de mostrarse.
- Cada opción de variante admite una fotografía opcional desde la biblioteca. Aparece junto al selector del cliente y conserva su adicional. Guarda la variante y después el platillo para publicar los cambios.
- Los filtros del listado administrativo muestran solo categorías principales; la columna **Tipo** indica la categoría y subcategoría del platillo.
- El catálogo público aprovecha el ancho disponible en escritorio y tablet, con márgenes laterales. En móvil, las tarjetas muestran la fotografía, el nombre, la descripción corta completa y la acción de pedido; el precio se consulta al abrir el detalle. El detalle conserva el precio y muestra únicamente la descripción larga bajo **Descripción completa**, si está capturada.
- El listado de platillos muestra el precio base en MXN y sus variantes junto al nombre. Pulsa el importe con el lápiz para editarlo y **Guardar** para confirmar sin abrir el formulario completo. Las filas separan platillo, categoría, precio, estado y acciones; en pantallas estrechas se reorganizan en bloques.
- En **Horarios**, elige horario general, horario de menú o cierre. Selecciona días en la semana o una fecha específica. Para un feriado elige **Cierre o feriado**, marca **Todo el día** y publica la regla. Para un turno como desayuno puedes elegir **Horario de menú** y asignarlo a las categorías o platillos correspondientes. En reglas simultáneas de menú gana la de mayor prioridad que esté dentro de horario.
- En **Promociones**, selecciona directamente porcentaje, 2×1, 3×2 o disponibilidad por días, con alcance y exclusiones. Los complementos se cobran aparte. Las promociones anteriores de precio fijo por grupo siguen respetando su cantidad y precio guardados.
- Los **paquetes** admiten precio fijo o calculado a partir de sus componentes y cantidades. Publica una plantilla de paquetes o promociones para descargar un PDF/PNG o enviar el PDF a Canva.
- En **Multimedia**, sube imágenes o videos MP4, MOV y WebM. El medio principal aparece primero en el carrusel del platillo, seguido de la galería en el orden elegido. Los límites se ajustan con `MEDIA_MAX_MB` y `MEDIA_VIDEO_MAX_SECONDS`. Las cargas utilizan la imagen completa, sin controles de recorte ni portada manual.
- En los editores, **Seleccionar archivo** abre la biblioteca con miniaturas y búsqueda. Una carga desde esa ventana queda seleccionada en el editor. Guarda el platillo o el diseño para aplicar la selección.
- **Fotos y videos** reúne portada y galería en una sola lista para platillos, categorías, paquetes, promociones y plantillas. El primer archivo es la portada; arrastra los archivos o usa las flechas para ordenarlos. La biblioteca admite soltar uno o varios archivos dentro de su ventana y muestra los errores de cada carga. El logotipo de las plantillas mantiene su selector propio.
- Las tarjetas del menú muestran únicamente la portada estática (o la miniatura si la portada es un video). La galería y la reproducción de videos están en el detalle del platillo o paquete.
- El detalle presenta la galería a todo el ancho disponible en un marco 16:9, con la imagen completa sin recorte ni deformación. Las imágenes con otra proporción dejan márgenes dentro del marco.
- El detalle móvil se abre como un panel inferior con nombre, precio base y cierre accesibles al desplazarse. Las variantes con fotos se presentan en dos columnas; las opciones sin fotos usan filas. La barra de agregar indica las selecciones obligatorias pendientes y permanece accesible durante la elección.
- Puedes seleccionar o arrastrar varios archivos a la cola multimedia. Cada archivo muestra una miniatura y el resultado de su carga. La biblioteca muestra tarjetas con vista previa, búsqueda, reemplazo y eliminación; las imágenes conservan su proporción y se optimizan a WebP.
- La nueva hoja de Sheets usa las columnas A a K, con precio en moneda base e identificador externo. El UUID sigue siendo la clave de sincronización. Al migrar una hoja anterior, envía el catálogo para actualizar los encabezados y verifica la pestaña antes de volver a importar.

Las imágenes, videos y miniaturas nuevas viven bajo `/app/storage/uploads/` en Docker. Los archivos cargados antes del cambio siguen leyéndose desde su ubicación anterior en el mismo volumen.

Docker instala FFmpeg y FFprobe. En ejecución local, coloca las dos herramientas de tu plataforma en `.local-tools/bin/` o instálalas en `PATH`. Puedes definir `FFMPEG_PATH` y `FFPROBE_PATH` para priorizar rutas específicas. Ejecuta `pnpm media:check` para verificar ambas herramientas y el codificador H.264. [Distribuciones de FFmpeg](https://ffmpeg.org/download.html).

## Plantillas y exportaciones

En **Exportaciones**, crea o edita una plantilla y elige su contenido, formato y colores. Escribe un titular, por ejemplo «Menú del día», y selecciona el logotipo y su posición. Publica la plantilla y descarga el PDF o el PNG. La cuadrícula usa las fotografías asociadas, agrupa los platillos por categoría y repite el encabezado al paginar. Canva importa el mismo PDF.

## Constructor visual y monedas

En **Configuración general**, **Mostrar el nombre junto al logotipo** permite elegir entre imagen sola o imagen con nombre en escritorio. El logotipo aprovecha casi toda la altura de la cabecera, conservando su proporción. Sin imagen ni marca se conserva el nombre como identificación. **Enlaces de la cabecera en escritorio → Personalizar enlaces** permite marcar secciones visibles y editar sus etiquetas; siguen el orden de la página y las secciones ocultas o eliminadas no generan enlaces. Desmarcarlos todos deja la cabecera sin navegación. En móvil se ocultan los enlaces y el nombre junto a la imagen para reservar espacio al logo, la moneda y el carrito. Guarda y publica el diseño para aplicar estos ajustes.

El menú público usa un marco centrado de **1,360 px** en escritorio, compartido por encabezado, portada, secciones y pie. En pantallas menores ocupa el ancho disponible. En **Diseño del sitio → Configuración general → Fondo exterior del sitio** puedes cambiar el color que rodea ese marco; inicialmente es negro. Guarda y publica el diseño para aplicarlo. El fondo interior y los fondos de cada sección se configuran por separado.

En la sección **Promociones** del diseño, **Estilo de los banners de promociones** permite elegir Tarjeta (imagen arriba), Horizontal (imagen al lado) o Cartel (imagen protagonista). Las imágenes conservan su proporción y se muestran completas, sin recortes. En móvil el texto queda debajo. Guarda el borrador y publica el diseño para aplicar el estilo.

Cuando una sección muestra varias promociones vigentes, sus banners aparecen en una fila horizontal: dos visibles en escritorio y tablet, y desplazamiento lateral para consultar los demás o navegar en móvil. Una sola promoción conserva su presentación anterior. Se respetan la programación y el límite de elementos configurados.

El catálogo inicial muestra una fila horizontal de platillos por categoría, con la foto ampliada hasta los bordes de cada tarjeta. No necesita publicar un diseño para usar el carrusel. Puedes deslizar con el dedo o el panel táctil, arrastrar con el ratón o usar las flechas y el teclado. La fila conserva las variantes, los precios y la leyenda de promoción.

En **Diseño del sitio → Categorías y platillos → Presentación**, elige **Carrusel horizontal** o vuelve a **Cuadrícula**, **Lista** o **Ancho completo**. Las secciones de menú del día y paquetes también admiten carrusel. **Avanzar automáticamente** permite elegir de 3 a 20 segundos entre avances; está desactivado inicialmente. El avance se pausa al interactuar, respeta la preferencia de reducir movimiento y se detiene mientras el carrusel no está visible, la pestaña está oculta o hay una ventana abierta. Los diseños guardados conservan su presentación elegida. Guarda el borrador para probarlo y pulsa **Publicar diseño** para aplicarlo al menú público.

En **Diseño del menú** o **Constructor de secciones**, agrega secciones y configura sus propiedades. Los campos dependen del tipo de sección. Para los bloques que lo admiten, elige **Cuadrícula**, **Lista** o **Ancho completo**. **Galería** solo permite cuadrícula y no tiene botón de sección. Arrastra desde el asa para cambiar el orden. Con teclado, enfoca el asa, pulsa espacio, usa las flechas y pulsa espacio de nuevo. **Guardar y ver vista previa** abre el borrador en la sección seleccionada en un marco de escritorio o móvil. **Publicar diseño** reemplaza el diseño público con esa versión.

**Portada / banner** reúne ambos componentes. **Información** incluye el antiguo bloque «Hoy se come con gusto». Sus variantes permiten conservar el diseño original, colocar la imagen a la izquierda o derecha, apilar imagen y texto o mostrar solo texto. En portada puedes editar los detalles de ubicación, los textos sobre la fotografía y la franja decorativa. Las secciones admiten mostrar u ocultar sus botones y detalles; los enlaces de botón aceptan direcciones web, rutas del sitio y anclas.

**Estilo de esta sección** permite personalizar fondo, color principal, acentos y tipografías de títulos, descripciones, detalles y botones. Cada ajuste hereda inicialmente el estilo del sitio. **Configuración general** define también las tipografías por elemento; **Restablecer estilo del sitio** elimina las excepciones locales. Los diseños anteriores conservan contenido, imágenes, posición y presentación al abrirse, salvo la galería que pasa a cuadrícula y el pie que pasa a una línea. No requiere migración de base de datos.

En **Contacto**, edita título, descripción y agrega hasta 16 enlaces con texto: `https://` para redes, `mailto:hola@restaurante.com` para correo y `tel:+525555555555` para teléfonos. Puedes incluir los teléfonos y redes de la configuración general u ofrecer únicamente los enlaces propios. La dirección y el mapa se pueden ocultar; la información de horarios siempre proviene de **Horarios**.

El **Pie de página** se edita en un solo campo. Escribe enlaces como `[Privacidad](/privacidad)` o `[Instagram](https://instagram.com/tu-cuenta)`. El texto se adapta al ancho de la pantalla y no admite HTML ejecutable. Los pies anteriores reúnen sus textos y enlaces en esa línea, incluido el acceso a Administración, que puedes editar o retirar.

Las secciones de categorías, platillos, menú del día, paquetes y promociones siguen usando el catálogo vigente: cambiar el diseño no activa registros, amplía horarios ni modifica precios o descuentos. Las reglas de disponibilidad y moneda continúan en sus paneles y el servidor vuelve a validarlas al revisar el pedido.

En **Monedas y precios**, habilita USD si quieres mostrarlo junto a MXN y registra el tipo de cambio en cualquiera de las dos direcciones. MXN es la moneda base. Si una instalación tenía USD como base, al guardar la configuración convierte los importes del catálogo a MXN con el tipo de cambio anterior. El servidor registra la fecha cuando cambia el valor o la dirección. Puedes configurar el redondeo de conversiones y mostrar símbolos, códigos ISO o ambos. La selección del cliente dura lo que dura la sesión de la pestaña.

Los precios alternativos se derivan del único importe en moneda base. Los precios fijos USD heredados se conservan en la base de datos como datos históricos. La columna histórica de USD en Google Sheets se deja vacía en las exportaciones nuevas. El servidor vuelve a calcular el pedido y conserva en la cotización el total base y el tipo de cambio aplicado. El mensaje usa siempre el código ISO de la moneda seleccionada y distingue conversión de referencia de tipo de cambio garantizado.

## Pedido y solicitudes por WhatsApp

El pedido se abre a pantalla completa en móvil y escritorio. Las partidas se pueden desplazar y los controles de revisión quedan accesibles al pie.

El botón **Elegir variantes** abre las opciones del platillo; selecciona las obligatorias y pulsa **Agregar a mi pedido**. Las variantes también se pueden consultar al abrir el detalle. Con el pedido habilitado puedes agregar platillos disponibles aunque las solicitudes por WhatsApp estén desactivadas o fuera de horario. El envío conserva sus propias validaciones de disponibilidad, horarios y configuración; el pedido muestra el motivo cuando no se puede enviar.

En **Pedidos y WhatsApp**, configura el número internacional completo, los textos, la disponibilidad y el registro opcional. **Monedas visibles** lleva a la configuración monetaria compartida por el menú y el pedido. Puedes usar los horarios generales y añadir una ventana específica para pedidos. Los cierres especiales se respetan en ambos casos.

El pedido comienza con **Pedido en restaurante**, para recoger o para una mesa con referencia opcional. Activa **Ofrecer pedidos a domicilio** para mostrar la alternativa de entrega; carga la imagen de la zona y escribe sus condiciones en el mismo panel. Al elegir domicilio se abre esa información y el cliente confirma que está dentro de la zona antes de escribir su dirección. Es una confirmación del cliente, sin cálculo geográfico de cobertura ni tarifa de envío. El tipo de pedido, la mesa o la dirección aparecen en el resumen y en WhatsApp. El historial conserva el tipo de servicio y omite la dirección, igual que el nombre del cliente.

El servidor valida el resumen y genera un enlace que incluye artículos, cantidades, notas y el total de la cuenta. Si cambia un importe, vuelve a revisar el resumen actualizado. El cliente revisa y envía el mensaje dentro de WhatsApp o WhatsApp Web. [Documentación oficial de Click to Chat](https://faq.whatsapp.com/5913398998672934).

**Revisar solicitud** calcula el resumen aunque el envío por WhatsApp esté desactivado o fuera de horario, siempre que el pedido esté habilitado y los artículos estén disponibles. En ese caso muestra el motivo que impide confirmar. **Generar pedido** exige las solicitudes habilitadas, un número configurado y estar dentro del horario permitido. La revisión no genera enlaces ni guarda solicitudes en el historial.

Al activar el historial se guardan los importes, el tipo de cambio, los artículos y sus notas. El nombre obligatorio del cliente se incluye en el mensaje de WhatsApp y las notas por platillo o adicionales permanecen plegadas bajo botones compactos hasta que el cliente decide agregarlas. El historial distingue entre enlace generado y referencia cancelada localmente. La cancelación local afecta al registro administrativo. Los mensajes compartidos se gestionan en WhatsApp.

## Demostración local

Para abrir el catálogo de ejemplo, prepara un PostgreSQL local con una base llamada
`gusti_demo`. Configura `DATABASE_URL` y `MEDIA_DIRECTORY` en `.env` con los datos de
esa base y un directorio exclusivo para multimedia de la demo. Luego ejecuta:

```bash
pnpm db:deploy
pnpm db:generate
pnpm db:demo
pnpm dev --hostname 127.0.0.1
```

Usa `admin@gusti.test` y `Gusti-Demo-Local-2026` para el panel. Las credenciales y el
número para WhatsApp son ficticios y están reservados al entorno local. La semilla
agrega categorías, platillos, variantes, un paquete, una promoción, horarios,
monedas, multimedia, un diseño publicado y una plantilla de exportación.

## Actualización de estados del catálogo

La migración `20261202020000_simplify_catalog_status` elimina únicamente los indicadores de destacado de `Content`, `dishes` y `bundles`, y el resaltado de banners de promociones. Los horarios con comportamiento «Destacar» pasan a «Mostrar normalmente»; conservan fechas, días, alcance y bloqueo del pedido. Las secciones antiguas de destacados pasan a catálogo con sus textos, imágenes, orden y filtros existentes.

Respalda la base y ejecuta `pnpm db:deploy` y `pnpm db:generate` antes de iniciar esta versión; Compose aplica la migración al arrancar. Se conservan los estados de publicación y actividad existentes, los productos, precios, variantes, relaciones, archivos e historial. Un registro antes destacado mantiene su disponibilidad anterior. Google Sheets conserva su columna de publicación y no cambia el indicador interno de actividad de registros existentes.

Después de aplicar una migración durante el desarrollo, regenera Prisma y reinicia `pnpm dev` antes de continuar en el panel. El proceso abierto puede conservar módulos del cliente anterior y consultar columnas retiradas. Ante ese error no restaures datos ni vuelvas a crear columnas: comprueba la migración y reinicia el servidor con el cliente actualizado.
