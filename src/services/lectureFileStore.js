export const LECTURE_FILE_DATABASE = 'yujian-lecture-files';
export const LECTURE_FILE_STORE = 'files';
export const LECTURE_FILE_MAX_BYTES = 200 * 1024 * 1024;

async function contentBytes(content) {
  if (typeof content === 'string') return new TextEncoder().encode(content);
  if (content instanceof ArrayBuffer) return new Uint8Array(content);
  if (ArrayBuffer.isView(content)) return new Uint8Array(content.buffer, content.byteOffset, content.byteLength);
  if (typeof content?.arrayBuffer === 'function') return new Uint8Array(await content.arrayBuffer());
  throw new Error('Unsupported lecture content.');
}

export async function lectureContentHash(content, cryptoProvider = globalThis.crypto) {
  if (!cryptoProvider?.subtle?.digest) throw new Error('SHA-256 is unavailable.');
  const digest = await cryptoProvider.subtle.digest('SHA-256', await contentBytes(content));
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, '0')).join('');
}

function requestValue(request) {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error || new Error('IndexedDB request failed.'));
  });
}

function transactionDone(transaction) {
  return new Promise((resolve, reject) => {
    transaction.oncomplete = () => resolve();
    transaction.onabort = transaction.onerror = () => reject(transaction.error || new Error('IndexedDB transaction failed.'));
  });
}

export function createIndexedDbLectureAdapter(indexedDB = globalThis.indexedDB) {
  let databasePromise;
  const open = () => {
    if (!indexedDB) return Promise.reject(new Error('IndexedDB is unavailable.'));
    databasePromise ||= new Promise((resolve, reject) => {
      const request = indexedDB.open(LECTURE_FILE_DATABASE, 1);
      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains(LECTURE_FILE_STORE)) {
          const store = db.createObjectStore(LECTURE_FILE_STORE, { keyPath:'id' });
          store.createIndex('namespace', 'namespace', { unique:false });
          store.createIndex('lectureName', ['namespace', 'lectureName'], { unique:false });
        }
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error || new Error('Could not open IndexedDB.'));
    }).catch((error) => { databasePromise = null; throw error; });
    return databasePromise;
  };
  return {
    async getAll() {
      const db = await open();
      return requestValue(db.transaction(LECTURE_FILE_STORE, 'readonly').objectStore(LECTURE_FILE_STORE).getAll());
    },
    async get(id) {
      const db = await open();
      return requestValue(db.transaction(LECTURE_FILE_STORE, 'readonly').objectStore(LECTURE_FILE_STORE).get(id));
    },
    async put(file) {
      const db = await open();
      const transaction = db.transaction(LECTURE_FILE_STORE, 'readwrite');
      transaction.objectStore(LECTURE_FILE_STORE).put(file);
      await transactionDone(transaction);
      return file;
    },
    async delete(id) {
      const db = await open();
      const transaction = db.transaction(LECTURE_FILE_STORE, 'readwrite');
      transaction.objectStore(LECTURE_FILE_STORE).delete(id);
      await transactionDone(transaction);
    },
    async clearNamespace(namespace) {
      const db = await open();
      const transaction = db.transaction(LECTURE_FILE_STORE, 'readwrite');
      const store = transaction.objectStore(LECTURE_FILE_STORE);
      const request = store.index('namespace').openCursor(IDBKeyRange.only(namespace));
      request.onsuccess = () => {
        const cursor = request.result;
        if (!cursor) return;
        cursor.delete();
        cursor.continue();
      };
      await transactionDone(transaction);
    },
  };
}

export function createLectureFileStore({ adapter = createIndexedDbLectureAdapter(), estimate = () => globalThis.navigator?.storage?.estimate?.() || Promise.resolve(null), now = () => new Date(), idFactory = () => `lecture-file-${globalThis.crypto?.randomUUID?.() || Math.random().toString(36).slice(2)}`, cryptoProvider = globalThis.crypto } = {}) {
  return {
    async save({ namespace, lectureName, fileName, mimeType, size, content, hashContent = content }, { allowReuseAcrossLectures = true } = {}) {
      if (!namespace || !fileName || !Number.isFinite(Number(size)) || Number(size) < 0 || content === undefined) return { saved:false, reason:'invalid' };
      try {
        const files = await adapter.getAll();
        const contentHash = await lectureContentHash(hashContent, cryptoProvider);
        let existing = null;
        for (const item of files) {
          if (item.namespace !== namespace) continue;
          let itemHash = item.contentHash;
          if (!itemHash) {
            itemHash = await lectureContentHash(item.content, cryptoProvider);
            item.contentHash = itemHash;
            await adapter.put(item);
          }
          if (itemHash === contentHash && (allowReuseAcrossLectures || item.lectureName === String(lectureName || fileName).slice(0, 120))) {
            existing = item;
            break;
          }
        }
        if (existing) {
          existing.lastUsedAt = now().toISOString();
          await adapter.put(existing);
          return { saved:true, file:existing, replaced:false, reused:true };
        }
        const otherBytes = files.reduce((sum, item) => sum + (item.id === existing?.id ? 0 : Number(item.size) || 0), 0);
        if (otherBytes + Number(size) > LECTURE_FILE_MAX_BYTES) return { saved:false, reason:'capacity' };
        const usage = await Promise.resolve().then(() => estimate()).catch(() => null);
        if (usage?.quota && Number(usage.usage || 0) + Number(size) > Number(usage.quota)) return { saved:false, reason:'capacity' };
        const savedAt = now().toISOString();
        const record = {
          id:existing?.id || idFactory(), namespace, lectureName:String(lectureName || fileName).slice(0, 120),
          fileName:String(fileName).slice(0, 255), mimeType:String(mimeType || 'text/plain').slice(0, 100),
          size:Number(size), contentHash, conceptCache:null, savedAt, lastUsedAt:savedAt, content,
        };
        await adapter.put(record);
        return { saved:true, file:record, replaced:false, reused:false };
      } catch (error) {
        return { saved:false, reason:error?.name === 'QuotaExceededError' ? 'capacity' : 'storage', error };
      }
    },
    async get(id, namespace) {
      const record = await adapter.get(id);
      return record?.namespace === namespace ? record : null;
    },
    async touch(id, namespace) {
      const record = await this.get(id, namespace);
      if (!record) return null;
      record.lastUsedAt = now().toISOString();
      await adapter.put(record);
      return record;
    },
    async setConceptCache(id, namespace, concepts) {
      const record = await this.get(id, namespace);
      if (!record || !Array.isArray(concepts)) return null;
      record.conceptCache = { concepts:structuredClone(concepts), extractedAt:now().toISOString() };
      record.lastUsedAt = now().toISOString();
      await adapter.put(record);
      return record;
    },
    async rename(id, namespace, lectureName) {
      const record = await this.get(id, namespace);
      const name = String(lectureName || '').trim().slice(0, 120);
      if (!record || !name) return null;
      record.lectureName = name;
      record.lastUsedAt = now().toISOString();
      await adapter.put(record);
      return record;
    },
    async list(namespace) {
      return (await adapter.getAll()).filter((item) => item.namespace === namespace)
        .sort((a, b) => String(b.lastUsedAt || b.savedAt).localeCompare(String(a.lastUsedAt || a.savedAt)));
    },
    async findByLecture(namespace, lectureName) {
      return (await this.list(namespace)).find((item) => item.lectureName === lectureName) || null;
    },
    async delete(id, namespace) {
      const record = await this.get(id, namespace);
      if (!record) return false;
      await adapter.delete(id);
      return true;
    },
    async deleteNamespace(namespace) {
      await adapter.clearNamespace(namespace);
    },
    async estimate() {
      try { return await estimate(); } catch { return null; }
    },
    async totalBytes(namespace) {
      return (await this.list(namespace)).reduce((sum, item) => sum + (Number(item.size) || 0), 0);
    },
  };
}

export const lectureFileStore = createLectureFileStore();

export async function readLectureFileSnapshot(store, namespace) {
  if (!store || !namespace) return { files:[], estimate:null };
  const [files, estimate] = await Promise.all([store.list(namespace), store.estimate()]);
  return { files, estimate };
}

export async function reimportLectureFileWithStore(store, record) {
  if (!store || typeof store.save !== 'function' || !record?.namespace || !record?.lectureName) return { saved:false, reason:'invalid' };
  const result=await store.save(record,{allowReuseAcrossLectures:false});
  if(!result.saved) return result;
  return result;
}
