# Llave Maestra · LEAX | SJT 2.1.0-rc.1

**Candidata del 15 de diciembre de 2026.** Pendiente de validación integral en un entorno aislado y de autorización para publicar. El registro de módulos y rutas permanece en `index.html`. El artefacto web se construye en `dist/index.html`.

## Integración

La rama del [PR #21](https://github.com/alexander08af-debug/NEXLEX-RAF/pull/21) reúne `main` en `5670ccd` y `develop` en `ee9db0b`. Había 35 y 15 commits exclusivos respectivamente. Los PR #20, #23 y #24 comparaban las mismas puntas, con distinta dirección o rama de referencia. La configuración de Vercel era idéntica en las dos puntas.

Se usó la versión de contenido compartida con `0e0ac8e` para distinguir las incorporaciones anteriores de las diferencias pendientes. El commit `be8a43f` conserva ambos historiales, las escrituras de consultas por oficina del #19 y el tratamiento de errores de cierre del #22. Conserva las audiencias vinculadas, los modelos, el seguimiento de Connect, las referencias externas, los plazos y los canales de comunicación.

## Flujos y límites

- `/connect` admite consultas públicas. El seguimiento de este dispositivo conserva una credencial privada. Los envíos nuevos omiten el nombre, el relato, los contactos y el archivo en el historial persistente. Una solicitud sin confirmar se reintenta desde la misma pestaña. Un adjunto fallido requiere comprobar la carga por separado.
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
| `npm test` | 43 pruebas de aplicación, sintaxis y configuración |
| `npm run test:browser` | 9 pruebas en Chromium, anchos de 390 y 1280 px |
| `npm run build && cmp index.html dist/index.html` | Copia web idéntica a la probada |
| `git diff --check` | Sin errores de espacios o marcadores de conflicto |

## Antes de integrar y publicar

1. Confirmar los cambios de servidor en un proyecto aislado, con copia de seguridad y reversión probada. Verificar perfiles inactivos, roles, dos oficinas, dos clientes, Storage, mensajes y acceso directo mediante API.
2. Probar la activación, el reenvío de código, la recuperación y la revocación. Verificar que el cliente solo recibe datos autorizados. Usar transporte de correo simulado.
3. Repetir conversiones, cargas, plazos y sincronización con fallos de red. Comprobar el flujo Mapa → modelo → revisión → aprobación → documento final, la concurrencia de versiones y los modelos maestros.
4. Verificar Safari, iOS, Android y escritorio con dispositivos autorizados. Comprobar rutas, CSP, redirecciones de Auth, correo, mediciones de rendimiento y restauración.
5. Revisar la diferencia final y obtener autorización. La configuración Git de Vercel desactiva el despliegue de esta rama de integración. La fusión a `main` puede activar producción.
