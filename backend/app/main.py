"""API v1 - motores Excel y Word con OOXML (sin SharePoint)."""
from pathlib import Path
from datetime import datetime, timezone
from zoneinfo import ZoneInfo
from uuid import uuid4
import hashlib
from io import BytesIO
import tempfile
from zipfile import ZipFile, ZIP_DEFLATED
from fastapi.responses import FileResponse
import os
from fastapi import FastAPI, File, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware

from .catalog import REPORTS, base_code, processed_word_filename, sharepoint_folder_name
from .schemas import DeliveryCreate, ValidationResponse
from .storage import store
from .validation import validate_excel, validate_word, OfficeValidation
from .excel_engine import EXCEL_OUTPUT_MODE, generate_excel_documents, verify_excel_values, ExcelEngineError
from .word_engine import generate_docx, WordEngineError
# from .word_engine import convert_to_pdf
import shutil

app = FastAPI(
    title="Generador de Notas de Estudios - Backend",
    description="Generación Excel OOXML, sustitución de marcadores en Word, almacenamiento local de entrega.",
    version="0.3.0",
)
app.add_middleware(
    CORSMiddleware,
    allow_origins=[s.strip() for s in os.environ.get(
        "NE_CORS_ORIGINS", "http://localhost:3001,http://127.0.0.1:3001"
    ).split(",") if s.strip()],
    allow_credentials=True,
    allow_methods=["GET", "POST"],
    allow_headers=["Content-Type"],
)

MAX_UPLOAD_BYTES = 80 * 1024 * 1024

@app.get("/api/v1/health")
def health():
    return {"status": "ok", "phase": "MOTOR_WORD", "engine_excel": True,
            "engine_word": True, "sharepoint": False, "oracle": False,
            "excel_output_mode": EXCEL_OUTPUT_MODE}

@app.get("/api/v1/reportes")
def list_reports():
    return [{"code": r.code, "name": r.name, "destination_folder": r.folder}
            for r in REPORTS.values()]

@app.post("/api/v1/entregas", status_code=201)
def create_delivery(config: DeliveryCreate):
    report = REPORTS[config.report]
    return store.create(config.report, config.period, report.folder)


def _history_entry(record: dict) -> dict:
    excel = record.get("excel_generation") or {}
    word = record.get("word_generation") or {}
    phase = record.get("phase", "CREADA")

    def process_status(kind: str, generation: dict) -> str:
        if generation.get("status") == "COMPLETADO":
            return "COMPLETADO"
        if phase in {f"VALIDANDO_{kind}", f"PROCESANDO_{kind}"}:
            return "PROCESANDO"
        if record.get(f"{kind.lower()}_generation_error"):
            return "ERROR"
        validation = record.get(f"{kind.lower()}_validation") or {}
        if validation.get("status") == "ERROR":
            return "ERROR"
        if kind == "WORD" and record.get("excel_processed"):
            return "SIN_INICIAR"
        return "SIN_INICIAR"

    excel_status = process_status("EXCEL", excel)
    word_status = process_status("WORD", word)
    download_kind = None
    download_filename = None
    delivery_folder = store.folder(record["delivery_id"])
    if word.get("archive") and (delivery_folder / "packages" / word["archive"]).is_file():
        download_kind = "COMPLETO"
        download_filename = word["archive"]
    elif excel.get("archive") and (delivery_folder / "packages" / excel["archive"]).is_file():
        download_kind = "EXCEL"
        download_filename = excel["archive"]

    metrics_excel = excel.get("metrics") or {}
    metrics_word = word.get("metrics") or {}
    created_at = record.get("created_at")
    return {
        "delivery_id": record["delivery_id"],
        "source_delivery_id": record.get("source_delivery_id"),
        "created_at": created_at,
        "started_at": record.get("execution_started_at", created_at),
        "completed_at": (record.get("execution_completed_at") or word.get("completed_at") or excel.get("completed_at")
                         or record.get("word_generation_completed_at")
                         or record.get("excel_generation_completed_at")),
        "report": record["report"],
        "report_name": REPORTS[record["report"]].name,
        "period": record["period"],
        "code_base": base_code(record["report"], record["period"]),
        "folder_name": excel.get("folder_name"),
        "phase": phase,
        "excel_status": excel_status,
        "word_status": word_status,
        "excel_metrics": metrics_excel,
        "word_metrics": metrics_word,
        "excel_error": record.get("excel_generation_error") or (record.get("excel_validation") or {}).get("message"),
        "word_error": record.get("word_generation_error") or (record.get("word_validation") or {}).get("message"),
        "excel_files": len(excel.get("files", [])),
        "excel_source_name": record.get("excel_source_name"),
        "word_source_name": record.get("word_source_name"),
        "excel_archive": excel.get("archive"),
        "word_archive": word.get("archive"),
        "download_kind": download_kind,
        "download_filename": download_filename,
    }


@app.get("/api/v1/entregas/historial")
def list_delivery_history():
    return {"items": [_history_entry(record) for record in store.list_records()]}


@app.post("/api/v1/entregas/{delivery_id}/nueva-version", status_code=201)
def create_delivery_version(delivery_id: int):
    """Crea una versión aislada desde Excel para volver a generar el Word."""
    with store.lock:
        source = store.load(delivery_id)
        if (source.get("phase") or "").startswith("PROCESANDO_"):
            raise HTTPException(409, "No se puede versionar una entrega mientras se procesa")
        excel = source.get("excel_generation") or {}
        if not source.get("excel_processed") or not excel.get("archive"):
            raise HTTPException(409, "La entrega no tiene un paquete Excel listo para versionar")
        excel_package = store.folder(delivery_id) / "packages" / excel["archive"]
        if not excel_package.is_file():
            raise HTTPException(404, "No se encontró el paquete Excel de la entrega original")
        version = store.create(source["report"], source["period"], source["destination_folder"])

    target_id = version["delivery_id"]
    source_folder = store.folder(delivery_id)
    target_folder = store.folder(target_id)
    try:
        shutil.copytree(source_folder / "inputs", target_folder / "inputs", dirs_exist_ok=True)
        source_outputs = source_folder / "outputs"
        if source_outputs.is_dir():
            shutil.copytree(source_outputs, target_folder / "outputs", dirs_exist_ok=True)
        packages = target_folder / "packages"
        packages.mkdir(exist_ok=True)
        shutil.copy2(excel_package, packages / excel["archive"])

        folder_name = excel["folder_name"]
        output_folder = target_folder / "outputs" / folder_name
        if not output_folder.is_dir():
            raise HTTPException(409, "No se encontró la carpeta Excel que se necesita para versionar")
        old_word = source.get("word_generation") or {}
        # Limpia el PDF heredado al versionar entregas de antes del cambio.
        word_outputs = {old_word.get("docx"), old_word.get("pdf"),
                        f"Nota_{base_code(source['report'], source['period'])}.docx",
                        f"Nota_{base_code(source['report'], source['period'])}.pdf"}
        for filename in word_outputs:
            if filename:
                (output_folder / filename).unlink(missing_ok=True)
        if old_word.get("archive"):
            (packages / old_word["archive"]).unlink(missing_ok=True)

        cloned = dict(source)
        cloned.update({
            "delivery_id": target_id,
            "created_at": version["created_at"],
            "execution_started_at": version["created_at"],
            "execution_completed_at": None,
            "source_delivery_id": delivery_id,
            "phase": "EXCEL_GENERADO",
            "word_validation": None,
            "word_generation": None,
            "word_generation_error": None,
            "word_generation_started_at": None,
            "word_generation_completed_at": None,
            "word_processed": False,
        })
        if cloned.get("excel_validation"):
            cloned["excel_validation"] = dict(cloned["excel_validation"])
            cloned["excel_validation"]["delivery_id"] = target_id
        store.save(cloned)
        return {
            "delivery_id": target_id,
            "report": cloned["report"],
            "period": cloned["period"],
            "destination_folder": cloned["destination_folder"],
            "folder_name": folder_name,
            "source_delivery_id": delivery_id,
        }
    except Exception:
        shutil.rmtree(target_folder, ignore_errors=True)
        raise

@app.get("/api/v1/entregas/{delivery_id}")
def get_delivery(delivery_id: int):
    return store.load(delivery_id)

async def _save_upload(file: UploadFile, folder: Path, ext: str) -> Path:
    name = Path(file.filename or "").name
    if not name.lower().endswith(ext):
        raise HTTPException(422, f"Solo se admiten archivos {ext}")
    folder.mkdir(parents=True, exist_ok=True)
    path = folder / f".upload-{uuid4().hex}{ext}"
    size = 0
    try:
        with path.open("wb") as out:
            while True:
                chunk = await file.read(1024 * 1024)
                if not chunk:
                    break
                size += len(chunk)
                if size > MAX_UPLOAD_BYTES:
                    raise HTTPException(413, "El archivo supera el límite de 80 MB")
                out.write(chunk)
        if size == 0:
            raise HTTPException(422, "El archivo está vacío")
    except Exception:
        path.unlink(missing_ok=True)
        raise
    finally:
        await file.close()
    return path


def _reply(delivery_id: int, kind: str, validation: OfficeValidation) -> dict:
    valid = validation.valid
    return ValidationResponse(
        delivery_id=delivery_id,
        kind=kind,
        status="VALIDADO" if valid else "ERROR",
        # La validación no sustituye al procesamiento; se controla por separado.
        can_process=False,
        rows=validation.rows,
        issues=validation.issues,
        metrics=validation.metrics,
        message=("Validación estructural correcta."
                 if valid else "Se detectaron errores de validación. Revisa los resultados."),
    ).model_dump()

@app.post("/api/v1/entregas/{delivery_id}/excel/validar", response_model=ValidationResponse)
async def upload_and_validate_excel(delivery_id: int, file: UploadFile = File(...)):
    with store.lock:
        record = store.load(delivery_id)
        if record.get("excel_processed"):
            raise HTTPException(409, "Esta entrega ya tiene una versión Excel. Inicia una ejecución nueva.")
        # Si se reemplaza Excel, Word debe volver a validarse.
        record["word_validation"] = None
        record["word_generation"] = None
        record["excel_validation"] = None
        record["excel_generation"] = None
        record["phase"] = "VALIDANDO_EXCEL"
        record["excel_processed"] = False
        record["word_processed"] = False
        record["excel_source_name"] = Path(file.filename or "").name
        record["execution_completed_at"] = None
        record["excel_validation_completed_at"] = None
        store.save(record)
    uploaded = await _save_upload(file, store.folder(delivery_id) / "inputs", ".xlsx")
    try:
        validation = validate_excel(uploaded, record["report"], record["period"])
        response = _reply(delivery_id, "excel", validation)
        upload_fingerprint = hashlib.sha256(uploaded.read_bytes()).hexdigest() if validation.valid else None
        if validation.valid:
            uploaded.replace(store.folder(delivery_id) / "inputs" / "excel.xlsx")
        else:
            uploaded.unlink(missing_ok=True)
            (store.folder(delivery_id) / "inputs" / "excel.xlsx").unlink(missing_ok=True)
        with store.lock:
            record = store.load(delivery_id)
            record["excel_validation"] = response
            record["excel_generation"] = None
            record["excel_input_sha256"] = upload_fingerprint
            record["phase"] = "EXCEL_VALIDADO" if validation.valid else "ERROR_VALIDACION_EXCEL"
            record["excel_validation_completed_at"] = datetime.now(timezone.utc).isoformat()
            if not validation.valid:
                record["execution_completed_at"] = record["excel_validation_completed_at"]
            store.save(record)
        return response
    finally:
        uploaded.unlink(missing_ok=True)

@app.post("/api/v1/entregas/{delivery_id}/word/validar", response_model=ValidationResponse)
async def upload_and_validate_word(delivery_id: int, file: UploadFile = File(...)):
    record = store.load(delivery_id)
    if record.get("word_processed"):
        raise HTTPException(409, "Esta entrega ya tiene una versión Word. Inicia una nueva versión.")
    excel_result = record.get("excel_validation")
    if not excel_result or excel_result["status"] != "VALIDADO" or not record.get("excel_processed"):
        raise HTTPException(409, "Primero debes generar correctamente los archivos Excel")
    excel_sheets = [r["sheet"] for r in excel_result["rows"] if r["status"] == "OK"]
    with store.lock:
        record["word_validation"] = None
        record["word_generation"] = None
        record["word_processed"] = False
        record["phase"] = "VALIDANDO_WORD"
        record["word_source_name"] = Path(file.filename or "").name
        record["word_validation_completed_at"] = None
        record["execution_completed_at"] = None
        store.save(record)
    uploaded = await _save_upload(file, store.folder(delivery_id) / "inputs", ".docx")
    try:
        validation = validate_word(uploaded, record["report"], record["period"], excel_sheets)
        response = _reply(delivery_id, "word", validation)
        if validation.valid:
            uploaded.replace(store.folder(delivery_id) / "inputs" / "word.docx")
        else:
            uploaded.unlink(missing_ok=True)
            (store.folder(delivery_id) / "inputs" / "word.docx").unlink(missing_ok=True)
        with store.lock:
            record = store.load(delivery_id)
            record["word_validation"] = response
            record["phase"] = "WORD_VALIDADO" if validation.valid else "ERROR_VALIDACION_WORD"
            record["word_validation_completed_at"] = datetime.now(timezone.utc).isoformat()
            if not validation.valid:
                record["execution_completed_at"] = record["word_validation_completed_at"]
            store.save(record)
        return response
    finally:
        uploaded.unlink(missing_ok=True)

@app.post("/api/v1/entregas/{delivery_id}/procesar-excel")
def process_excel(delivery_id: int):
    """Genera XLSX reales en una carpeta de entrega local por fecha de ejecución.

    La estructura resultante es NE_TIPO_YYYYMMDD/archivos/*.xlsx. El Word
    se ubicará en NE_TIPO_YYYYMMDD/ después de procesarlo.
    NO guarda ni sobrescribe archivos en SharePoint.
    """
    with store.lock:
        record = store.load(delivery_id)
        result = record.get("excel_validation")
        source = store.folder(delivery_id) / "inputs" / "excel.xlsx"
        if not result or result.get("status") != "VALIDADO" or not source.is_file():
            raise HTTPException(409, "Primero carga y valida un archivo Excel correcto")
        if record.get("phase") == "PROCESANDO_EXCEL":
            raise HTTPException(409, "Ya hay un procesamiento Excel en curso")
        if record.get("excel_processed"):
            raise HTTPException(409, "Esta entrega ya tiene una versión Excel. Inicia una ejecución nueva.")
        fingerprint = record.get("excel_input_sha256")
        record["phase"] = "PROCESANDO_EXCEL"
        record["excel_processed"] = False
        started_at = datetime.now(timezone.utc).isoformat()
        record["excel_generation_started_at"] = started_at
        record["excel_generation_completed_at"] = None
        record["excel_generation_error"] = None
        record["execution_completed_at"] = None
        store.save(record)
    delivery_folder = store.folder(delivery_id)
    try:
        # Fecha local del SERVIDOR en Perú, no el período de información.
        execution_day = datetime.now(ZoneInfo("America/Lima")).date()
        folder_name = sharepoint_folder_name(record["report"], execution_day)
        with tempfile.TemporaryDirectory(prefix=".excel-job-", dir=delivery_folder) as temp:
            temporary = Path(temp)
            staging_root = temporary / folder_name
            staging_excel = staging_root / "archivos"
            manifest = generate_excel_documents(
                source, staging_excel, record["report"], record["period"]
            )
            # ZIP descargable con carpeta raíz + subcarpeta 'archivos'.
            archive_name = f"{folder_name}_Excel.zip"
            temporary_archive = temporary / archive_name
            with ZipFile(temporary_archive, "w", ZIP_DEFLATED, compresslevel=6) as archive:
                for file in sorted(staging_excel.glob("*.xlsx")):
                    archive.write(file, arcname=f"{folder_name}/archivos/{file.name}")
            with ZipFile(temporary_archive) as archive:
                if archive.testzip() is not None:
                    raise ExcelEngineError("El paquete ZIP descargable tiene errores")
                if len([n for n in archive.namelist() if n.endswith(".xlsx")]) != len(manifest["files"]):
                    raise ExcelEngineError("El paquete no contiene todos los libros generados")

            # Registrar cada archivo Excel e incorporar el consolidado como fila.
            rows = []
            for info in manifest["files"]:
                is_consolidated = info["sheet"].casefold() == "consolidado"
                code = Path(info["name"]).stem
                rows.append({
                    "sheet": "CONSOLIDADO" if is_consolidated else info["sheet"],
                    "code": code,
                    "link": f"BCRPData/{code}",
                    "status": "OK",
                    "detail": "Consolidado Excel generado correctamente." if is_consolidated
                              else "Excel individual generado correctamente.",
                })

            with store.lock:
                latest = store.load(delivery_id)
                if latest.get("excel_input_sha256") != fingerprint or latest.get("phase") != "PROCESANDO_EXCEL":
                    raise HTTPException(409, "El Excel cambió durante el procesamiento. Vuelve a ejecutar.")
                completed_at = datetime.now(timezone.utc).isoformat()
                output_base = delivery_folder / "outputs"
                output_base.mkdir(parents=True, exist_ok=True)
                destination = output_base / folder_name
                package_dir = delivery_folder / "packages"
                package_dir.mkdir(parents=True, exist_ok=True)
                package = package_dir / archive_name
                previous = temporary / "previous"
                previous_package = temporary / "previous.zip"
                if destination.exists():
                    destination.rename(previous)
                if package.exists():
                    package.rename(previous_package)
                try:
                    staging_root.rename(destination)
                    temporary_archive.replace(package)
                except Exception:
                    if destination.exists():
                        import shutil
                        shutil.rmtree(destination)
                    if previous.exists():
                        previous.rename(destination)
                    if previous_package.exists():
                        previous_package.rename(package)
                    raise
                latest["excel_generation"] = {
                    "status": "COMPLETADO",
                    "started_at": started_at,
                    "completed_at": completed_at,
                    "folder_name": folder_name,
                    "execution_date": execution_day.isoformat(),
                    "excel_subfolder": "archivos",
                    "storage": "LOCAL",
                    "metrics": manifest["metrics"],
                    "files": manifest["files"],
                    "archive": archive_name,
                }
                latest["excel_processed"] = True
                latest["word_processed"] = False
                latest["phase"] = "EXCEL_GENERADO"
                latest["execution_completed_at"] = completed_at
                store.save(latest)
                return {
                    "delivery_id": delivery_id,
                    "kind": "excel",
                    "status": "COMPLETADO",
                    # Word se habilita únicamente tras Excel generado correctamente.
                    "can_process_word": True,
                    "can_validate_word": True,
                    "message": f"Se generaron {len(manifest['files'])} archivos Excel en {folder_name}/archivos.",
                    "folder_name": folder_name,
                    "execution_date": execution_day.isoformat(),
                    "excel_subfolder": "archivos",
                    "storage": "LOCAL",
                    "metrics": manifest["metrics"],
                    "files": manifest["files"],
                    "rows": rows,
                    "zip_endpoint": f"/api/v1/entregas/{delivery_id}/excel/paquete",
                }
    except HTTPException:
        raise
    except (ExcelEngineError, ValueError, OSError, KeyError) as exc:
        with store.lock:
            latest = store.load(delivery_id)
            if latest.get("phase") == "PROCESANDO_EXCEL":
                latest["phase"] = "ERROR_GENERACION_EXCEL"
                latest["excel_processed"] = False
                latest["excel_generation"] = None
                latest["excel_generation_error"] = str(exc)
                latest["excel_generation_completed_at"] = datetime.now(timezone.utc).isoformat()
                latest["execution_completed_at"] = latest["excel_generation_completed_at"]
                store.save(latest)
        raise HTTPException(422, f"No se pudieron generar los archivos Excel: {exc}") from exc


def _verify_excel_download(path: Path) -> None:
    """Impide descargar libros con fórmulas, incluidas las entregas guardadas."""
    try:
        with ZipFile(path) as archive:
            if path.suffix == ".xlsx":
                verify_excel_values(archive, path.name)
            else:
                for member in archive.infolist():
                    if member.filename.lower().endswith(".xlsx"):
                        with ZipFile(BytesIO(archive.read(member))) as book:
                            verify_excel_values(book, Path(member.filename).name)
    except ExcelEngineError as exc:
        raise HTTPException(
            409, f"{exc}. Vuelve a procesar el Excel original para descargar una entrega solo con valores."
        ) from exc


@app.get("/api/v1/entregas/{delivery_id}/excel/paquete")
def download_excel_package(delivery_id: int):
    record = store.load(delivery_id)
    generation = record.get("excel_generation")
    if not generation or not record.get("excel_processed"):
        raise HTTPException(409, "Esta entrega todavía no tiene Excel generados")
    filename = generation["archive"]
    path = store.folder(delivery_id) / "packages" / filename
    if not path.is_file():
        raise HTTPException(404, "Paquete Excel no encontrado")
    _verify_excel_download(path)
    return FileResponse(path, media_type="application/zip", filename=filename)


@app.get("/api/v1/entregas/{delivery_id}/excel/archivos")
def list_excel_outputs(delivery_id: int):
    record = store.load(delivery_id)
    generation = record.get("excel_generation")
    if not generation or not record.get("excel_processed"):
        raise HTTPException(409, "No hay Excel generados")
    return generation


@app.get("/api/v1/entregas/{delivery_id}/excel/archivos/{filename}")
def download_excel_output(delivery_id: int, filename: str):
    record = store.load(delivery_id)
    generation = record.get("excel_generation")
    if not generation or not record.get("excel_processed"):
        raise HTTPException(409, "No hay Excel generados")
    allowed_names = {item.get("name") for item in generation.get("files", [])}
    if Path(filename).name != filename or filename not in allowed_names:
        raise HTTPException(404, "Archivo Excel no encontrado")
    path = store.folder(delivery_id) / "outputs" / generation["folder_name"] / "archivos" / filename
    if not path.is_file():
        raise HTTPException(404, "Archivo Excel no encontrado")
    _verify_excel_download(path)
    return FileResponse(
        path,
        media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        filename=filename,
    )


@app.post("/api/v1/entregas/{delivery_id}/procesar-word")
def process_word(delivery_id: int):
    """Genera el DOCX con enlaces y publica la entrega local al finalizar."""
    with store.lock:
        record = store.load(delivery_id)
        check = record.get("word_validation")
        excel = record.get("excel_generation")
        source = store.folder(delivery_id) / "inputs" / "word.docx"
        if not record.get("excel_processed") or not excel:
            raise HTTPException(409, "Primero debes completar el procesamiento Excel")
        if not check or check.get("status") != "VALIDADO" or not source.is_file():
            raise HTTPException(409, "Primero carga y valida un Word sin errores críticos")
        if record.get("phase") == "PROCESANDO_WORD":
            raise HTTPException(409, "Ya hay un proceso Word en ejecución")
        if record.get("word_processed"):
            raise HTTPException(409, "Esta entrega ya tiene un paquete con el Word. Inicia una nueva versión.")
        word_fingerprint = hashlib.sha256(source.read_bytes()).hexdigest()
        record["phase"] = "PROCESANDO_WORD"
        record["word_processed"] = False
        started_at = datetime.now(timezone.utc).isoformat()
        record["word_generation_started_at"] = started_at
        record["word_generation_completed_at"] = None
        record["word_generation_error"] = None
        record["execution_completed_at"] = None
        store.save(record)
    delivery_dir = store.folder(delivery_id)
    folder_name = excel["folder_name"]
    docx_name = processed_word_filename(record["report"], record["period"])
    # pdf_name = Path(docx_name).with_suffix(".pdf").name
    try:
        with tempfile.TemporaryDirectory(prefix=".word-job-", dir=delivery_dir) as temp_path:
            temp = Path(temp_path)
            staging_root = temp / folder_name
            original_folder = delivery_dir / "outputs" / folder_name
            if not original_folder.is_dir() or not (original_folder / "archivos").is_dir():
                raise WordEngineError("No se encontró la carpeta de Excel generados")
            # Trabajar sobre una copia para publicar la entrega al completar el Word y el ZIP.
            shutil.copytree(original_folder, staging_root)
            word_output = staging_root / docx_name
            # pdf_output = staging_root / pdf_name
            sheets = [r["sheet"] for r in record["excel_validation"]["rows"] if r["status"] == "OK"]
            result = generate_docx(source, word_output, record["report"], record["period"], sheets)
            # Conversión a PDF desactivada.
            # pdf_result = convert_to_pdf(word_output, pdf_output)
            # pdf_warnings = pdf_result["warnings"]
            # if pdf_result["missing_fonts"]:
            #     pdf_warnings.append("Fuentes sustituidas: " + ", ".join(pdf_result["missing_fonts"]))
            # for warning in pdf_warnings:
            #     result["rows"].append({
            #         "sheet": "PDF", "code": "AVISO_RENDERIZADO", "link": "",
            #         "status": "ADVERTENCIA", "detail": warning,
            #     })
            # # El PDF tiene que conservar enlaces externos funcionales.
            # from pypdf import PdfReader
            # pdf = PdfReader(str(pdf_output))
            # link_count = 0
            # for page in pdf.pages:
            #     for ref in page.get("/Annots", []) or []:
            #         ann = ref.get_object()
            #         action = ann.get("/A")
            #         if action and action.get("/S") == "/URI":
            #             link_count += 1
            # if link_count < result["metrics"]["enlaces"]:
            #     raise WordEngineError(
            #         f"El PDF solo contiene {link_count} hipervínculos externos de "
            #         f"{result['metrics']['enlaces']} esperados."
            #     )
            # El nombre del ZIP determina la carpeta que Windows crea al extraerlo.
            # Al guardar sus archivos relativos a staging_root, se evita duplicar
            # la carpeta del periodo dentro de otra carpeta con sufijo _Completo.
            final_zip_name = f"{folder_name}.zip"
            zip_path = temp / final_zip_name
            with ZipFile(zip_path, "w", ZIP_DEFLATED, compresslevel=6) as zip_out:
                for file in sorted(staging_root.rglob("*")):
                    if file.is_file():
                        zip_out.write(file, arcname=file.relative_to(staging_root).as_posix())
            with ZipFile(zip_path) as verify:
                if verify.testzip() is not None:
                    raise WordEngineError("El paquete final ZIP está dañado")
            with store.lock:
                latest = store.load(delivery_id)
                actual = delivery_dir / "inputs" / "word.docx"
                if not actual.is_file() or hashlib.sha256(actual.read_bytes()).hexdigest() != word_fingerprint \
                        or latest.get("phase") != "PROCESANDO_WORD" or not latest.get("excel_processed"):
                    raise HTTPException(409, "Los archivos de origen cambiaron durante el proceso")
                backup = temp / "prior-output"
                original_folder.rename(backup)
                try:
                    staging_root.rename(original_folder)
                except Exception:
                    backup.rename(original_folder)
                    raise
                packages = delivery_dir / "packages"
                packages.mkdir(exist_ok=True)
                zip_path.replace(packages / final_zip_name)
                completed_at = datetime.now(timezone.utc).isoformat()
                generation = {
                    "status": "COMPLETADO", "docx": docx_name,
                    # "pdf": pdf_name,
                    "started_at": started_at,
                    "completed_at": completed_at,
                    "archive": final_zip_name, "folder_name": folder_name,
                    "metrics": result["metrics"],
                    # "metrics": {**result["metrics"], "paginas_pdf": len(pdf.pages), "enlaces_pdf": link_count},
                    "rows": result["rows"],
                }
                latest["word_generation"] = generation
                latest["word_processed"] = True
                latest["phase"] = "WORD_GENERADO"
                # latest["phase"] = "WORD_PDF_GENERADOS"
                latest["execution_completed_at"] = completed_at
                store.save(latest)
            return {
                "delivery_id": delivery_id, "kind": "word", "status": "COMPLETADO",
                "message": "Se generó el Word con los hipervínculos.",
                # "message": f"Word y PDF generados correctamente ({len(pdf.pages)} páginas).",
                "folder_name": folder_name, "storage": "LOCAL",
                "rows": result["rows"], "metrics": generation["metrics"],
                "files": [docx_name],
                # "files": [docx_name, pdf_name],
                "zip_endpoint": f"/api/v1/entregas/{delivery_id}/paquete",
            }
    except HTTPException:
        raise
    except (WordEngineError, ValueError, OSError, KeyError) as exc:
        with store.lock:
            latest = store.load(delivery_id)
            if latest.get("phase") == "PROCESANDO_WORD":
                latest["phase"] = "ERROR_GENERACION_WORD"
                latest["word_processed"] = False
                latest["word_generation"] = None
                latest["word_generation_error"] = str(exc)
                latest["word_generation_completed_at"] = datetime.now(timezone.utc).isoformat()
                latest["execution_completed_at"] = latest["word_generation_completed_at"]
                store.save(latest)
        raise HTTPException(422, f"No se pudo completar el Word: {exc}") from exc


@app.get("/api/v1/entregas/{delivery_id}/paquete")
def download_complete_package(delivery_id: int):
    record = store.load(delivery_id)
    word = record.get("word_generation")
    if not record.get("word_processed") or not word:
        raise HTTPException(409, "La entrega todavía no tiene un Word finalizado")
    archive = store.folder(delivery_id) / "packages" / word["archive"]
    if not archive.is_file():
        raise HTTPException(404, "No se encontró el ZIP final")
    _verify_excel_download(archive)
    return FileResponse(archive, media_type="application/zip", filename=word["archive"])


@app.get("/api/v1/entregas/{delivery_id}/word/documento")
def download_word(delivery_id: int):
    record = store.load(delivery_id)
    word = record.get("word_generation")
    if not record.get("word_processed") or not word:
        raise HTTPException(409, "El Word todavía no está disponible")
    path = store.folder(delivery_id) / "outputs" / word["folder_name"] / word["docx"]
    if not path.is_file():
        raise HTTPException(404, "Documento Word no encontrado")
    return FileResponse(path, media_type="application/vnd.openxmlformats-officedocument.wordprocessingml.document", filename=word["docx"])


# Conversión a PDF desactivada.
# @app.get("/api/v1/entregas/{delivery_id}/word/pdf")
# def download_pdf(delivery_id: int):
#     record = store.load(delivery_id)
#     word = record.get("word_generation")
#     if not record.get("word_processed") or not word:
#         raise HTTPException(409, "Word/PDF todavía no están disponibles")
#     path = store.folder(delivery_id) / "outputs" / word["folder_name"] / word["pdf"]
#     if not path.is_file():
#         raise HTTPException(404, "PDF no encontrado")
#     return FileResponse(path, media_type="application/pdf", filename=word["pdf"])


@app.get("/api/v1/entregas/{delivery_id}/carpeta-prevista")
def planned_folder(delivery_id: int):
    record = store.load(delivery_id)
    generation = record.get("excel_generation") or {}
    return {
        "report": record["report"],
        "destination_folder": record["destination_folder"],
        "local_execution_folder": generation.get("folder_name"),
        "excel_subfolder": "archivos" if generation.get("folder_name") else None,
        "policy": "PENDIENTE_DEFINIR",
        "note": "La carpeta local está preparada; no se ha definido la política de sobrescritura en SharePoint.",
    }
