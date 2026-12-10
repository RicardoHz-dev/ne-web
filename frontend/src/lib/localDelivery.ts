type Directory = FileSystemDirectoryHandle & {
  values(): AsyncIterable<FileSystemHandle>;
  queryPermission(options: { mode: "readwrite" }): Promise<PermissionState>;
  requestPermission(options: { mode: "readwrite" }): Promise<PermissionState>;
};
type Picker = Window & { showDirectoryPicker?: (options: {mode: "read"}) => Promise<Directory> };

export async function pickDestination(expected: string) {
  const picker = (window as Picker).showDirectoryPicker;
  if (!picker) throw Error("Usa Edge o Chrome en HTTPS o localhost para elegir una carpeta.");
  const dir = await picker.call(window, {mode: "read"});
  if (dir.name !== expected) throw Error("Ruta incorrecta. Elige la carpeta " + expected + ".");
  return dir;
}

export function rememberedDestination(expected: string, folder?: Directory): Promise<Directory | undefined> {
  return new Promise((resolve, reject) => {
    const open = indexedDB.open("ne-destinos", 1);
    open.onupgradeneeded = () => open.result.createObjectStore("folders");
    open.onblocked = () => reject(new Error("El almacenamiento de carpetas está bloqueado."));
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const db = open.result;
      try {
        const transaction = db.transaction("folders", folder ? "readwrite" : "readonly");
        const store = transaction.objectStore("folders");
        const request = folder ? store.put(folder, expected) : store.get(expected);
        transaction.onabort = () => reject(transaction.error);
        transaction.oncomplete = () => {
          const result = folder ?? (request.result as Directory | undefined);
          resolve(result?.kind === "directory" && result.name === expected ? result : undefined);
        };
      } catch (error) {
        reject(error);
      } finally {
        db.close();
      }
    };
  });
}

function dayNumber(s: string) {
  if (!/^\d{8}$/.test(s)) return NaN;
  const date = new Date(s.slice(0,4)+"-"+s.slice(4,6)+"-"+s.slice(6)+"T00:00:00Z");
  return Number.isFinite(+date) && date.toISOString().slice(0,10).replaceAll("-", "") === s
    ? +date / 86400000 : NaN;
}

export function folderFor(report: string, names: string[], today: string) {
  const prefix = "NE_" + report + "_";
  const now = dayNumber(today);
  if (!Number.isFinite(now)) throw Error("Fecha de entrega inválida.");
  return names.filter(name => {
    if (!name.startsWith(prefix)) return false;
    const age = now - dayNumber(name.slice(prefix.length));
    return age >= 0 && age <= 5;
  }).sort().pop() ?? prefix + today;
}

async function list(dir: FileSystemDirectoryHandle) {
  const items = [];
  for await (const item of (dir as Directory).values()) items.push(item);
  return items;
}

export async function preview(dir: Directory, report: string, names: string[]) {
  const today = new Intl.DateTimeFormat("sv-SE", {timeZone:"America/Lima"}).format(new Date()).replaceAll("-", "");
  const entries = await list(dir);
  const name = folderFor(report, entries.filter(e => e.kind === "directory").map(e => e.name), today);
  const exists = entries.some(e => e.name === name);
  const stale: string[] = [];
  const current: string[] = [];
  if (exists) {
    const root = await dir.getDirectoryHandle(name);
    const children = await list(root);
    const excel = new RegExp("^NE"+report+"[0-9]{6}(?:[CG][0-9]+)?[.]xlsx$", "i");
    const word = new RegExp("^NotaEstudio_"+report+"_[a-z]{3}[0-9]{2}_procesado[.]docx$", "i");
    for (const item of children) {
      if (item.kind === "file" && word.test(item.name)) current.push(item.name);
      if (item.name === "archivos") {
        for (const file of await list(await root.getDirectoryHandle("archivos"))) {
          if (file.kind === "file" && excel.test(file.name)) current.push(file.name);
        }
      }
    }
    stale.push(...current.filter(old => !names.some(n => n.toLowerCase() === old.toLowerCase())));
  }
  return {name, exists, stale: stale.sort(), current: current.sort()};
}

export async function digest(blob: Blob) {
  const hash = await crypto.subtle.digest("SHA-256", await blob.arrayBuffer());
  return Array.from(new Uint8Array(hash), b => b.toString(16).padStart(2,"0")).join("");
}

export async function saveLocal(dir: Directory, report: string, plan: Awaited<ReturnType<typeof preview>>,
  files: Map<string, Blob>, onFileSaved?: () => void) {
  const fresh = await preview(dir, report, [...files.keys()]);
  if (JSON.stringify(plan) !== JSON.stringify(fresh)) throw Error("El destino cambió. Revisa la carpeta otra vez.");
  const root = await dir.getDirectoryHandle(plan.name, {create:true});
  const excel = await root.getDirectoryHandle("archivos", {create:true});
  const parent = (name: string) => name.endsWith(".xlsx") ? excel : root;
  for (const [name, blob] of files) {
    const handle = await parent(name).getFileHandle(name, {create:true});
    const stream = await handle.createWritable();
    try {
      await stream.write(blob);
      await stream.close();
    } catch (error) {
      await stream.abort().catch(() => {});
      throw error;
    }
    if (await digest(await handle.getFile()) !== await digest(blob)) throw Error("Falló la verificación de " + name);
    onFileSaved?.();
  }
  for (const old of plan.stale) await parent(old.toLowerCase()).removeEntry(old);
}
