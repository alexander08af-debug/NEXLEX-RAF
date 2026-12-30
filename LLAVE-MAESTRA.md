# Llave Maestra · LEAX | SJT 2.1.0-rc.5.1

**Candidata de Connect en pruebas locales.** Pendiente de validación integral en un entorno aislado y de autorización para publicar. El registro de módulos y rutas permanece en `index.html`. El artefacto web se construye en `dist/index.html` y `dist/connect/index.html`.

## Integración

La rama del [PR #21](https://github.com/alexander08af-debug/NEXLEX-RAF/pull/21) incluye `main` hasta `f3b71d6` y `develop` hasta `ee9db0b`. El aviso de pruebas se crea solo en localhost. En la reconciliación inicial había 35 y 15 commits exclusivos respectivamente. Los PR #20, #23 y #24 comparaban las mismas puntas, con distinta dirección o rama de referencia. La configuración de Vercel era idéntica en las dos puntas.

Se usó la versión de contenido compartida con `0e0ac8e` para distinguir las incorporaciones anteriores de las diferencias pendientes. El commit `be8a43f` conserva ambos historiales, las escrituras de consultas por oficina del #19 y el tratamiento de errores de cierre del #22. Conserva las audiencias vinculadas, los modelos, el seguimiento de Connect, las referencias externas, los plazos y los canales de comunicación.

## Prioridad de la candidata · Captación individual

La ruta pública es `/connect`. Desde la bandeja profesional, **Copiar enlace público** copia únicamente esa ruta en el dominio público configurado o, en pruebas locales, en el dominio actual. Hay una oficina receptora configurada por el servidor. Antes de compartir el enlace hay que comprobar el dominio, el destino y las personas autorizadas en él. Elegir una oficina en la sesión interna no modifica el destino del enlace.

1. La persona elige un área, describe la consulta y facilita al menos una vía de contacto. Nombre, provincia y un adjunto son opcionales. La autorización de contacto es independiente de la opción de recordar el seguimiento. La comunicación del primer contacto no equivale a un contrato profesional.
2. Al recibir confirmación se muestra una referencia. Sin marcar **Guardar el acceso**, el acceso solo permanece en memoria hasta cerrar o recargar la página. Si se elige guardarlo, la referencia, una credencial privada, la versión y la caducidad local permanecen hasta 30 días. El navegador retira accesos vencidos al volver a consultar el historial. Quitar el acceso no elimina la solicitud ni revoca una copia externa. Conocer únicamente la referencia no permite abrir mensajes.
3. En **Mis consultas** se pide al servidor un resumen. La conversación solo se carga al abrirla. El mismo borrador se puede reintentar desde la pestaña original con la misma referencia e identificador. Si un adjunto queda sin confirmar, hay que conciliar el archivo por separado.
4. En **Bandeja de consultas** se puede actualizar, filtrar por estado o por atención pendiente, ver el horario, asignarse la consulta y responder. Los documentos se consultan bajo demanda en **Conversación**. La vista avisa cuando no se pudo actualizar o el historial es parcial. El filtro usa el último autor conocido o, si no se dispone de ese dato, el estado. Omite asuntos cerrados o convertidos.

La candidata web depende de la versión privada de Connect. Revisar el texto de privacidad, identificar al responsable y su canal de contacto antes de habilitar captación real. Comprobar la transición de accesos y cargas anteriores y los roles que pueden ver avisos o expedientes. Probar con dos oficinas, credenciales vencidas, permisos heredados, pérdida de respuesta, envíos simultáneos y archivos rechazados.

## Connect · Selección de consultas y anuncios

La marca pública es LEAX Connect. El administrador del piloto recibe las consultas, las filtra por materia y decide cuáles tomar y cuáles asignar a profesionales activos del mismo equipo. La selección requiere confirmación. Las referencias externas son informativas. Un abogado solo debe recibir sus consultas asignadas. Verificar permisos y acceso a documentos con el servidor privado de esta versión. Conciliar las asignaciones históricas por nombre antes de habilitar el piloto.

Desde **Bandeja → Preparar anuncio**, elegir el canal y el mensaje. El panel prepara imágenes, texto, enlace y, para páginas web, un enlace HTML. El contador mensual de envíos confirmados requiere autorización opcional e independiente. No se instala un píxel ni se generan audiencias de clientes. Los parámetros del enlace llegan al alojamiento en la primera petición. Revisar la retención de registros antes de compartir el enlace.

El build admite `LEAX_PUBLIC_ORIGIN` (origen HTTPS) y los dominios de Vercel. En local sin origen se omiten URL absolutas. Revisar la tarjeta social y el destino del formulario en el dominio público aprobado. La campaña debe dirigirse a un público general sin inferir asuntos personales. Verificar las [normas de Meta](https://www.facebook.com/business/help/2557868957763449) y las obligaciones profesionales y de privacidad aplicables.

### RC5.1 · Avisos de Connect

La campana sincroniza los avisos de la sesión activa. Con la pestaña visible y en línea, comprueba novedades cada 60 segundos y cuando recupera el foco o la conexión. Los avisos recibidos también por Realtime se deduplican. Al cerrar sesión se cancela el sondeo. Para enterarse con la aplicación cerrada se requiere un canal externo operativo.

Ante una entrega fallida, revisar el estado en la campana y el registro del proveedor. Un proveedor configurado puede rechazar el envío. Evitar reenviar un aviso cuyo resultado es incierto hasta comprobarlo. La corrección de la entrega y los datos del diagnóstico requieren la versión privada del servidor.

### RC5 · Contratación antes de convertir

Aceptar una consulta permite atenderla. Tras el acuerdo con el interesado, seleccionar **Contratado** en la bandeja o en la conversación y confirmar. Entonces se puede usar **Convertir en caso**. Este paso registra una confirmación profesional, sin firma electrónica ni cobro.

Si otra sesión cambia el estado antes de convertir, el servidor debe rechazar el alta y la aplicación actualizará la bandeja. El usuario conserva el borrador y decide cómo continuar. La aplicación evita repetir la petición automáticamente. Una conversión anterior sigue devolviendo el mismo cliente y expediente.

Esta garantía requiere la actualización privada de servidor RC5. Validarla en un entorno aislado, incluidos los reintentos y dos sesiones simultáneas, antes de publicar la interfaz.

### Novedades de RC4

1. El formulario público admite una urgencia orientativa. No constituye un cálculo legal ni una promesa de respuesta. En la bandeja, combinar provincia, materia, urgencia, asignación, decisión y estado.
2. En **Especialidades**, la administración registra las materias verificadas del equipo. El selector destaca las coincidencias. Una decisión de aceptación permite tramitar la consulta. La contratación se confirma por separado antes de convertirla desde la interfaz. Rechazar y archivar cierran el hilo.
3. Confirmar el responsable antes de la conversión. Al reintentar una respuesta sin confirmación se conserva el identificador mientras siga abierta esa sesión. Evitar reenviar el mismo texto desde otra pestaña.
4. En **Preparar anuncio**, la campaña general admite un código opcional del 01 al 99. Reservar un código distinto para cada iniciativa. La medición de anuncios autorizada cuenta altas, agrupadas por mes, código, canal y pieza. La tasa de conversión es independiente y se calcula con las consultas públicas del mes que ya tienen cliente y expediente. No permite atribuir una contratación a un anuncio individual.
5. Recorrido simulado en Chromium con datos ficticios desde el enlace de campaña hasta el expediente. Repetir contra todos los servicios aislados antes de captar solicitudes reales.

## Flujos y límites

- `/app` abre el acceso profesional. La recuperación vuelve a `/app?reset=1`. La sesión de Auth vive en memoria. Las respuestas pendientes se comprueban frente a la sesión y oficina. Las políticas del servidor son imprescindibles para el aislamiento.
- `/?portal=1` abre el Portal. La activación pide seguimiento, correo, código y contraseña. Las sesiones posteriores usan correo y contraseña. Notas y archivos internos requieren controles en el servidor.
- La conversión de Connect requiere la RPC atómica existente. El cliente solo acepta vínculos completos. Gestión y audiencias esperan confirmación de escritura. El calendario usa hora dominicana. La propuesta de días hábiles omite fines de semana y requiere verificar feriados, suspensiones y reglas aplicables.
- En Mapa, los borradores del editor duran la sesión y están separados por oficina. El guardado de versiones de tareas requiere confirmación del servidor. La preparación de un documento y su aprobación corresponden al profesional. Los extractos de jurisprudencia se obtienen localmente y requieren cotejo con las fuentes.
- Los documentos usan el almacenamiento privado y enlaces temporales. Si una respuesta incierta impide comprobar los metadatos, se debe conciliar la carga antes de repetirla. La transferencia y el registro son operaciones separadas.
- Las integraciones de correo se gestionan en el servidor. Los adaptadores heredados del navegador deben permanecer desactivados.

## Reproducción local

Node 24, npm y Chromium. Las pruebas usan datos ficticios. Playwright intercepta la navegación, simula el servicio y bloquea el tráfico externo. Puede indicarse el ejecutable con `CHROMIUM_PATH` o instalar el navegador con `npx playwright install chromium`.

| Comando | Resultado de la candidata |
| --- | --- |
| `npm ci --ignore-scripts` | Instala las versiones del archivo de bloqueo |
| `npm test` | 81 pruebas de aplicación, sintaxis y configuración |
| `npm run test:browser` | 27 pruebas en Chromium, anchos de 320, 390 y 1280 px |
| `npm run media` | Tres publicaciones, tres historias y una portada generadas sin conexión |
| `npm run build` | Aplicación, entrada social y siete PNG |
| `git diff --check` | Sin errores de espacios o marcadores de conflicto |

## Antes de integrar y publicar

1. Confirmar los cambios de servidor en un proyecto aislado, con copia de seguridad y reversión probada. Verificar perfiles inactivos, roles, dos oficinas, dos clientes, Storage, mensajes y acceso directo mediante API.
2. Probar la activación, el reenvío de código, la recuperación y la revocación. Verificar que el cliente solo recibe datos autorizados. Usar transporte de correo simulado.
3. Repetir conversiones, cargas, plazos y sincronización con fallos de red. Comprobar el flujo Mapa → modelo → revisión → aprobación → documento final, la concurrencia de versiones y los modelos maestros.
4. Verificar Safari, iOS, Android y escritorio con dispositivos autorizados. Comprobar rutas, CSP, redirecciones de Auth, correo, mediciones de rendimiento y restauración.
5. Revisar la diferencia final y obtener autorización. La configuración Git de Vercel desactiva el despliegue de esta rama de integración. La fusión a `main` puede activar producción.
