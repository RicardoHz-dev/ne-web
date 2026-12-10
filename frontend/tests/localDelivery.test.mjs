import {test} from "node:test";
import assert from "node:assert/strict";
import {folderFor, pickDestination, preview, rememberedDestination, saveLocal} from "../src/lib/localDelivery.ts";

test("Fecha original, cinco días inclusivos y separación por reporte", () => {
  const names = ["NE_PBI_20261207","NE_PBI_20261205","NE_INF_20261210","NE_PBI_20261231","NE_PBI_20261131"];
  for (const day of ["20261207","20261208","20261212"])
    assert.equal(folderFor("PBI",names,day),names[0]);
  assert.equal(folderFor("PBI",names,"20261213"),"NE_PBI_20261213");
  assert.equal(folderFor("PBI",["NE_PBI_20261231"],"20270105"),"NE_PBI_20261231");
});

function directory(name) {
  const items = new Map();
  return {name, kind:"directory", values:()=>items.values(), removeEntry:n=>items.delete(n),
    getDirectoryHandle(n,{create}={}) {
      if(create && !items.has(n)) items.set(n,directory(n));
      return items.get(n);
    },
    getFileHandle(n,{create}={}) {
      if(create && !items.has(n)) {
        let data;
        items.set(n,{name:n,kind:"file",getFile:()=>data,createWritable:()=>({
          write:blob=>{data=blob;},close:()=>{},abort:async()=>{}
        })});
      }
      return items.get(n);
    }};
}
test("Cambio de período, falla de escritura y conservación de archivos ajenos",async()=>{
  const dir=directory("Nota_Estudios_PBI");
  const content=new Map([["NEPBI202611C1.xlsx",new Blob(["1"])],["NotaEstudio_PBI_Nov26_procesado.docx",new Blob(["word"])]]);
  const plan=await preview(dir,"PBI",[...content.keys()]);
  await saveLocal(dir,"PBI",plan,content);
  const root=dir.getDirectoryHandle(plan.name);
  root.getFileHandle("manual.txt",{create:true});
  const excel=root.getDirectoryHandle("archivos");
  const next=new Map([["NEPBI202612.xlsx",new Blob(["2"])],["NotaEstudio_PBI_Dic26_procesado.docx",new Blob(["word"])]]);
  const update=await preview(dir,"PBI",[...next.keys()]);
  assert.equal(update.name,plan.name);
  assert.equal(update.stale.length,2);
  const original=excel.getFileHandle;
  excel.getFileHandle=()=>{throw Error("bloqueado");};
  await assert.rejects(saveLocal(dir,"PBI",update,next),/bloqueado/);
  excel.getFileHandle=original;
  assert.ok(excel.getFileHandle("NEPBI202611C1.xlsx"));
  await saveLocal(dir,"PBI",update,next);
  assert.ok(root.getFileHandle("manual.txt"));
  assert.equal(excel.getFileHandle("NEPBI202611C1.xlsx"),undefined);
  assert.equal(await excel.getFileHandle("NEPBI202612.xlsx").getFile().text(),"2");
});

test("El selector abre en lectura y rechaza una carpeta de otro reporte", async (t) => {
  const handle = { name: "Nota_Estudios_Inflacion", requestPermission: t.mock.fn() };
  const showDirectoryPicker = t.mock.fn(async () => handle);
  globalThis.window = { showDirectoryPicker };
  t.after(() => { delete globalThis.window; });

  await assert.rejects(pickDestination("Nota_Estudios_PBI"), /Ruta incorrecta/);
  assert.deepEqual(showDirectoryPicker.mock.calls[0].arguments, [{mode: "read"}]);
  assert.equal(handle.requestPermission.mock.callCount(), 0);
  assert.equal(await pickDestination("Nota_Estudios_Inflacion"), handle);
});

test("La carpeta autorizada se recupera solo para su reporte", async (t) => {
  const records = new Map();
  const database = {
    close() {},
    transaction(_, mode) {
      const tx = {
        objectStore() {
          return {
            get: (key) => ({ result: records.get(key) }),
            put: (folder, key) => {
              assert.equal(mode, "readwrite");
              records.set(key, folder);
              return {};
            },
          };
        },
      };
      queueMicrotask(() => tx.oncomplete());
      return tx;
    },
  };
  const previous = Object.getOwnPropertyDescriptor(globalThis, "indexedDB");
  Object.defineProperty(globalThis, "indexedDB", {
    configurable: true,
    value: {
      open() {
        const request = { result: database };
        queueMicrotask(() => request.onsuccess());
        return request;
      },
    },
  });
  t.after(() => {
    if (previous) Object.defineProperty(globalThis, "indexedDB", previous);
    else delete globalThis.indexedDB;
  });

  const folder = { kind: "directory", name: "Nota_Estudios_PBI" };
  await rememberedDestination(folder.name, folder);
  assert.equal(await rememberedDestination(folder.name), folder);
  assert.equal(await rememberedDestination("Nota_Estudios_Inflacion"), undefined);
  records.set("Nota_Estudios_Inflacion", folder);
  assert.equal(await rememberedDestination("Nota_Estudios_Inflacion"), undefined);
});
