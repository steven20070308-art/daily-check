const FIREBASE_SDK_VERSION = '13.4.0';
let firestoreClientPromise;
let writeQueue = Promise.resolve();

async function getFirestoreClient() {
  firestoreClientPromise ??= (async () => {
    const response = await fetch(new URL('../../firebase-config.json', import.meta.url), { cache: 'no-store' });
    if (!response.ok) throw new Error('無法載入 Firebase 設定。');
    const config = await response.json();
    if (!config.apiKey || !config.projectId || !config.appId) throw new Error('Firebase 專案設定不完整。');
    const sdkRoot = `https://www.gstatic.com/firebasejs/${FIREBASE_SDK_VERSION}`;
    const [appSdk, firestoreSdk] = await Promise.all([
      import(`${sdkRoot}/firebase-app.js`),
      import(`${sdkRoot}/firebase-firestore.js`),
    ]);
    const app = appSdk.getApps().find((candidate) => candidate.name === '[DEFAULT]') || appSdk.initializeApp(config);
    return { db: firestoreSdk.getFirestore(app), firestoreSdk };
  })().catch((error) => {
    firestoreClientPromise = undefined;
    throw error;
  });
  return firestoreClientPromise;
}

function dataReference(db, firestoreSdk, uid) {
  return firestoreSdk.doc(db, 'users', uid, 'appData', 'current');
}

export async function readUserData(uid) {
  const { db, firestoreSdk } = await getFirestoreClient();
  const snapshot = await firestoreSdk.getDoc(dataReference(db, firestoreSdk, uid));
  return snapshot.exists() ? snapshot.data() : null;
}

export function writeUserData(uid, state) {
  const operation = async () => {
    const { db, firestoreSdk } = await getFirestoreClient();
    const payload = { schemaVersion: 1, ownerUid: uid, updatedAt: new Date().toISOString(), state };
    const serialized = JSON.stringify(payload);
    if (new Blob([serialized]).size > 900_000) throw new Error('雲端資料接近 Firestore 單文件大小上限；請先匯出備份並聯絡管理者調整資料結構。');
    await firestoreSdk.setDoc(dataReference(db, firestoreSdk, uid), payload);
    return payload.updatedAt;
  };
  const result = writeQueue.then(operation, operation);
  writeQueue = result.catch(() => {});
  return result;
}

export async function watchUserData(uid, onData, onError) {
  const { db, firestoreSdk } = await getFirestoreClient();
  return firestoreSdk.onSnapshot(dataReference(db, firestoreSdk, uid), (snapshot) => {
    if (snapshot.exists()) onData(snapshot.data());
  }, onError);
}
