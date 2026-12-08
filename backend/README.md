# Backend de Notas de Estudios

El backend procesa los Excel y sustituye los marcadores del DOCX por hipervínculos. Edita el paquete OOXML directamente con Python y `lxml`, por lo que el servidor puede generar el Word sin Microsoft Office.

## Flujo y descargas

1. Crear la entrega con reporte y período.
2. Cargar y validar el Excel, y generar los archivos.
3. Cargar el DOCX con marcadores y validarlo con `POST /api/v1/entregas/{id}/word/validar`.
4. Ejecutar `POST /api/v1/entregas/{id}/procesar-word` para generar el DOCX con los enlaces.
5. Descargar el Word desde `GET /api/v1/entregas/{id}/word/documento` o la entrega completa desde `GET /api/v1/entregas/{id}/paquete`. Las nuevas entregas incluyen el DOCX en la raíz y los Excel en `archivos/`.

Los ZIP históricos conservan sus archivos originales. La conversión a PDF está desactivada y su código se conserva comentado.

## Arranque en Windows

```powershell
cd backend
py -3.12 -m venv venv
.\venv\Scripts\python.exe -m pip install -r requirements.txt
.\venv\Scripts\python.exe -m uvicorn app.main:app --host 127.0.0.1 --port 8001
```

Comprueba el backend en <http://127.0.0.1:8001/api/v1/health>. El frontend usa el puerto `3001` y reenvía las solicitudes `/api/v1` a ese backend.

Todos los reportes usan la misma plantilla de BCRPData. El código se construye con el tipo de reporte, el período y, cuando corresponde, la hoja. Por ejemplo, `NEINF202604C1` identifica la hoja `C1` del reporte `INF` del período `202604`. Si cambia la ruta común, configura la variable de entorno `NE_BCRPDATA_URL_TEMPLATE` con una URL HTTPS que incluya `{code}` una sola vez.

## Validación del documento

- Un Word con marcadores huérfanos o duplicados no genera documentos finales. Las hojas Excel sin marcador se muestran como advertencias (no bloqueantes).
- El DOCX se edita como paquete OOXML: se sustituye solo el texto de las etiquetas,
  conservando imágenes, marcas de edición, campos adyacentes y formato del resto.
  Los enlaces bajo imágenes se alinean según el ancho y la posición de cada imagen,
  sin una sangría fija. Si la etiqueta comparte párrafo con una imagen, se coloca
  el enlace en un párrafo independiente debajo. Las etiquetas dentro de un enlace
  o una revisión pendiente requieren aceptar el cambio y escribir la etiqueta como
  texto normal antes de generar.
- No se ejecutan operaciones SharePoint/OneDrive, Oracle ni publicación en BCRPData.
- Esta API todavía no dispone de autenticación de usuarios, controles completos de concurrencia ni endurecimiento de seguridad. **No desplegar públicamente**.

<!-- Referencia para reactivar la conversión a PDF.
## Requisitos adicionales

### Motor actual docx2pdf

El motor predeterminado es `docx2pdf`. Requiere Windows y Microsoft Word
instalado, activado y configurado para la cuenta que ejecuta el backend.
El Word instalado en las computadoras de los usuarios no está disponible para
el servidor web. No funciona en un servidor Linux.

```powershell
cd generador-ne-web/backend
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
# Iniciar la web con este motor:
$env:NE_PDF_ENGINE = 'docx2pdf'
.\.venv\Scripts\python.exe -m uvicorn app.main:app --port 8001
```

Cada conversión abre una instancia independiente de Word y la cierra al terminar,
sin cerrar los documentos del usuario. El PDF se verifica antes de publicarse.
Si Word falla, la API informa el error y no cambia automáticamente a otro motor.
El proceso tiene un límite de 120 segundos; si Word se bloquea, puede ser necesario
cerrar manualmente la instancia de automatización que haya quedado abierta.
Esta integración debe validarse en el servidor y la cuenta de despliegue antes de
utilizarse como servicio desatendido.

### Prueba con Aspose Words sin licencia

Esta prueba usa un entorno separado con Python 3.12 o 3.13. Aspose 26.10 no
admite Python 3.14. El motor predeterminado es `docx2pdf`; para probar
Aspose se selecciona explícitamente `NE_PDF_ENGINE=aspose`. No hay cambio
automático de motor si falla la conversión.

```powershell
cd generador-ne-web/backend
# Preparación en otro equipo con Python 3.12 instalado:
py -3.12 -m venv .venv-aspose
.\.venv-aspose\Scripts\python.exe -m pip install -r requirements-aspose.txt
$env:NE_PDF_ENGINE = 'aspose'
.\.venv-aspose\Scripts\python.exe -m uvicorn app.main:app --port 8001
```

El PDF de evaluación tiene marca de agua y puede quedar truncado por los límites
de Aspose sin licencia. Se muestra una advertencia en los resultados de la web.
Si faltan hipervínculos por truncamiento, la generación final seguirá bloqueada;
No se modifica el DOCX original ni se compra o aplica ninguna licencia.
El entorno local de prueba utiliza el Python 3.12 disponible en este equipo;
en el servidor se debe preparar su propio entorno compatible.

Instala las dependencias de `requirements.txt` en el entorno que ejecuta FastAPI.
El Word se edita con `lxml` y las librerías estándar de Python; el PDF se verifica
con `pypdf`. El motor alternativo `NE_PDF_ENGINE=word2pdf` usa ReportLab y Pillow
y no requiere aplicaciones de escritorio. `docx2pdf` sí requiere Microsoft Word.

```powershell
python -m pip install -r requirements.txt
```

La variable antigua `NE_SOFFICE_BIN` ya no se utiliza. Las fuentes instaladas en el
servidor afectan el diseño: instala las mismas que usa el documento original.
Los avisos del conversor y las fuentes sustituidas se incluyen en las filas de resultados.

### Límites del motor alternativo word2pdf

La distribución de páginas puede variar respecto de Word o del conversor anterior.
`word2pdf` no divide filas de tablas entre páginas ni ajusta texto alrededor de
imágenes flotantes. Omite imágenes EMF/WMF; gráficos y SmartArt necesitan una
imagen de respaldo en el DOCX. Los campos complejos utilizan el valor guardado
por Word. Revisa visualmente los documentos que usen estas características;
la comprobación de enlaces no certifica la fidelidad visual ni detecta todos los
objetos omitidos. Véase https://pypi.org/project/word2pdf/.

-->
