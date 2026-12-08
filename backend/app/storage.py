"""Persistencia temporal de desarrollo: NO sustituye Oracle en producción."""
from datetime import datetime, timezone
from pathlib import Path
from threading import RLock
from uuid import uuid4
import json
import os
import secrets
from fastapi import HTTPException

DEFAULT_DATA_ROOT = Path(__file__).resolve().parent.parent / ".local-data"

class LocalStorage:
    def __init__(self):
        self.root = Path(os.environ.get("NE_DATA_ROOT", str(DEFAULT_DATA_ROOT)))
        self.lock = RLock()
        self.root.mkdir(parents=True, exist_ok=True)

    def folder(self, delivery_id: int) -> Path:
        return self.root / str(delivery_id)

    def create(self, report: str, period: str, destination: str) -> dict:
        with self.lock:
            # IDs numéricos compatibles con el contrato inicial del frontend.
            while True:
                delivery_id = secrets.randbelow(9_000_000_000_000) + 1_000_000_000_000
                folder = self.folder(delivery_id)
                try:
                    folder.mkdir(parents=True, exist_ok=False)
                    break
                except FileExistsError:
                    continue
            (folder / "inputs").mkdir()
            created_at = datetime.now(timezone.utc).isoformat()
            record = {
                "delivery_id": delivery_id,
                "report": report,
                "period": period,
                "destination_folder": destination,
                "created_at": created_at,
                "execution_started_at": created_at,
                "execution_completed_at": None,
                "excel_validation": None,
                "word_validation": None,
                "phase": "CREADA",
                "excel_processed": False,
                "word_processed": False,
                "backed_up": False,
            }
            self.save(record)
            return record

    def load(self, delivery_id: int) -> dict:
        if delivery_id < 1:
            raise HTTPException(404, "Entrega no encontrada")
        f = self.folder(delivery_id) / "record.json"
        if not f.is_file():
            raise HTTPException(404, "Entrega no encontrada")
        try:
            return json.loads(f.read_text(encoding="utf-8"))
        except (OSError, ValueError) as e:
            raise HTTPException(500, "No se pudo leer el registro") from e

    def list_records(self) -> list[dict]:
        records = []
        for child in self.root.iterdir():
            if not child.is_dir() or not child.name.isdigit():
                continue
            try:
                records.append(self.load(int(child.name)))
            except HTTPException:
                continue
        return sorted(records, key=lambda record: record.get("created_at", ""), reverse=True)

    def save(self, record: dict) -> None:
        folder = self.folder(record["delivery_id"])
        target = folder / "record.json"
        temp = folder / f".record-{uuid4().hex}.tmp"
        temp.write_text(json.dumps(record, ensure_ascii=False, indent=2), encoding="utf-8")
        temp.replace(target)

store = LocalStorage()
