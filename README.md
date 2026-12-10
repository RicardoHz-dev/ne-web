## Requisitos en Windows
- Node.js 24 LTS recomendado, con npm.
- Python 3.12 recomendado.
- El servidor edita directamente el archivo `.docx` con Python y `lxml`. El proceso funciona sin Microsoft Office instalado.

## Probar en el servidor por Escritorio remoto
Desde la raíz del proyecto, abre una ventana de PowerShell para FastAPI:

```powershell
cd backend
py -3.12 -m venv venv

.\venv\Scripts\python.exe -m pip install -r requirements.txt
.\venv\Scripts\python.exe -m uvicorn app.main:app --host 127.0.0.1 --port 8001
```

```powershell
cd frontend
npm.cmd ci --no-audit --no-fund
npm.cmd run build
npm.cmd run start -- --hostname 127.0.0.1
```

- Abre <http://127.0.0.1:3001> en el navegador de la sesión remota. 
- Comprueba que FastAPI responde en <http://127.0.0.1:8001/api/v1/health> y que 
- Next.js reenvía las solicitudes a FastAPI en <http://127.0.0.1:3001/api/v1/health>.


## Desarrollo local

```powershell
cd frontend
npm.cmd run typecheck
npm.cmd run dev
```

Para activar la recarga automática de FastAPI durante el desarrollo, añade `--reload --reload-dir app` al comando de Uvicorn. Consulta [backend/README.md](backend/README.md) para el flujo de Word y las variables opcionales de BCRPData.


```powershell
npm run build && npm run start -- --hostname 0.0.0.0 --port 3001
```

```powershell
npm run start -- --hostname 0.0.0.0 --port 3001
```
