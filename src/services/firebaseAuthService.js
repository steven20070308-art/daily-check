const FIREBASE_SDK_VERSION = '13.4.0';
let clientPromise;

async function getClient() {
  clientPromise ??= (async () => {
    const configResponse = await fetch(new URL('../../firebase-config.json', import.meta.url), { cache: 'no-store' });
    if (!configResponse.ok) throw new Error('無法載入 Firebase 設定。');
    const config = await configResponse.json();
    if (!config.apiKey || !config.projectId || !config.appId || !config.authDomain) {
      throw new Error('Firebase Authentication 尚未完成設定。');
    }

    const sdkRoot = `https://www.gstatic.com/firebasejs/${FIREBASE_SDK_VERSION}`;
    const [appSdk, authSdk] = await Promise.all([
      import(`${sdkRoot}/firebase-app.js`),
      import(`${sdkRoot}/firebase-auth.js`),
    ]);
    const app = appSdk.getApps().find((candidate) => candidate.name === '[DEFAULT]') || appSdk.initializeApp(config);
    const auth = authSdk.getAuth(app);
    await authSdk.setPersistence(auth, authSdk.browserLocalPersistence);
    return { auth, authSdk };
  })().catch((error) => {
    clientPromise = undefined;
    throw error;
  });
  return clientPromise;
}

export async function observeGoogleAuth(onUser, onError) {
  const { auth, authSdk } = await getClient();
  return authSdk.onAuthStateChanged(auth, onUser, onError);
}

export async function signInWithGoogle() {
  const { auth, authSdk } = await getClient();
  const provider = new authSdk.GoogleAuthProvider();
  provider.setCustomParameters({ prompt: 'select_account' });
  const result = await authSdk.signInWithPopup(auth, provider);
  return result.user;
}

export async function signOutGoogle() {
  const { auth, authSdk } = await getClient();
  await authSdk.signOut(auth);
}
