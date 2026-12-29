const sdk = 'https://www.gstatic.com/firebasejs/11.10.0/';
const firebaseConfig = {
  apiKey: 'AIzaSyAV7TnpPDqy_bXKfqSzT6vAL7lfFgLwrH4',
  authDomain: 'gramfuel-7d2cc.firebaseapp.com',
  projectId: 'gramfuel-7d2cc',
  appId: '1:143792260155:web:4ebf9692f85344d7e3881e'
};

const ownerKey = 'gramfuel-sync-owner';
const revisionKey = 'gramfuel-sync-revision';
const digestKey = 'gramfuel-sync-digest';
const emailKey = 'gramfuel-signin-email';
const chunkSize = 140000;
const maxChunks = 50;

export async function setupAccountSync({ captureBackup, checkedBackup, applyBackup, localDay }) {
  const byId = id => document.getElementById(id);
  const panel = byId('account-sync');
  const signin = byId('account-signin');
  const actions = byId('account-actions');
  const google = byId('account-google');
  const form = byId('account-email-form');
  const email = byId('account-email');
  const emailButton = byId('account-email-button');
  const enable = byId('account-enable');
  const useCloud = byId('account-use-cloud');
  const logout = byId('account-signout');
  const status = byId('account-status');

  const [appSdk, authSdk, store] = await Promise.all([
    import(sdk + 'firebase-app.js'),
    import(sdk + 'firebase-auth.js'),
    import(sdk + 'firebase-firestore.js')
  ]);
  const app = appSdk.initializeApp(firebaseConfig);
  const auth = authSdk.getAuth(app);
  const db = store.getFirestore(app);
  const meta = uid => store.doc(db, 'users', uid);
  const part = (uid, index) => store.doc(db, 'users', uid, 'snapshot', String(index));

  let busy = false;
  let cloudChoice = null;
  let paused = false;

  function showChoice(text, remote) {
    cloudChoice = remote;
    useCloud.hidden = !remote;
    status.textContent = text;
  }

  function signedInText(user) {
    return 'Signed in as ' + (user.email || 'your account') + '.';
  }

  function updateControls(user) {
    signin.hidden = Boolean(user);
    actions.hidden = !user;
    [google, emailButton, enable, useCloud, logout].forEach(button => { button.disabled = busy; });
    enable.hidden = Boolean(user && localStorage.getItem(ownerKey) === user.uid && !paused);
  }

  async function run(action) {
    if (busy) return;
    busy = true;
    updateControls(auth.currentUser);
    try {
      await action();
    } catch {
      status.textContent = 'Could not complete account sync. Check your connection and try again.';
    } finally {
      busy = false;
      updateControls(auth.currentUser);
    }
  }

  async function readCloud(uid, head) {
    if (!head || !Number.isInteger(head.count) || head.count < 1 || head.count > maxChunks) throw new Error('Invalid cloud backup');
    const chunks = await Promise.all(Array.from({ length: head.count }, (_, index) => store.getDocFromServer(part(uid, index))));
    const data = chunks.map(chunk => chunk.data());
    if (data.some(chunk => chunk?.revision !== head.revision || typeof chunk.payload !== 'string')) {
      throw new Error('Cloud copy changed during read');
    }
    return checkedBackup(JSON.parse(data.map(chunk => chunk.payload).join('')));
  }

  async function upload(uid, payload, expectedRevision, digest) {
    const chunks = [];
    for (let index = 0; index < payload.length;) {
      let end = Math.min(payload.length, index + chunkSize);
      const last = payload.charCodeAt(end - 1);
      if (last >= 0xd800 && last <= 0xdbff) end--;
      chunks.push(payload.slice(index, end));
      index = end;
    }
    if (chunks.length > maxChunks || new Blob([payload]).size > 7 * 1024 * 1024) {
      status.textContent = 'This backup exceeds the cloud sync size limit. Your data remains on this device.';
      paused = true;
      return;
    }
    const revision = crypto.randomUUID();
    const outcome = await store.runTransaction(db, async tx => {
      const current = (await tx.get(meta(uid))).data();
      if ((current?.revision || null) !== expectedRevision) return { conflict: current };
      for (const [index, chunk] of chunks.entries()) tx.set(part(uid, index), { revision, payload: chunk });
      for (let index = chunks.length; index < (current?.count || 0); index++) tx.delete(part(uid, index));
      tx.set(meta(uid), { revision, count: chunks.length });
      return { revision };
    });
    if (!outcome.revision) {
      paused = true;
      showChoice('Cloud data has changed on another device. Your local changes are still here.', outcome.conflict);
      return;
    }
    localStorage.setItem(ownerKey, uid);
    localStorage.setItem(revisionKey, outcome.revision);
    localStorage.setItem(digestKey, digest);
    paused = false;
    status.textContent = 'Synced to your account.';
  }

  async function download(uid, remote) {
    const backup = await readCloud(uid, remote);
    if (auth.currentUser?.uid !== uid) return;
    await applyBackup(backup);
    localStorage.setItem(ownerKey, uid);
    localStorage.setItem(revisionKey, remote.revision);
    localStorage.setItem(digestKey, await digestPayload(JSON.stringify(await captureBackup())));
    location.reload();
  }

  async function digestPayload(payload) {
    const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(payload));
    return Array.from(new Uint8Array(bytes), byte => byte.toString(16).padStart(2, '0')).join('');
  }

  async function sync(user) {
    if (localStorage.getItem(ownerKey) !== user.uid || paused) return;
    const revision = localStorage.getItem(revisionKey);
    const payload = JSON.stringify(await captureBackup());
    const digest = await digestPayload(payload);
    if (digest !== localStorage.getItem(digestKey)) {
      await upload(user.uid, payload, revision, digest);
      return;
    }
    const remote = (await store.getDocFromServer(meta(user.uid))).data();
    if (remote?.revision !== revision) {
      paused = true;
      showChoice('A newer cloud copy is available. Review before replacing this device’s data.', remote);
    }
  }

  const finishingLink = authSdk.isSignInWithEmailLink(auth, location.href);
  if (finishingLink) {
    panel.open = true;
    email.value = localStorage.getItem(emailKey) || '';
    emailButton.textContent = 'Finish email sign-in';
    status.textContent = 'Enter the email address that received this link.';
  }

  google.addEventListener('click', () => run(async () => {
    await authSdk.signInWithPopup(auth, new authSdk.GoogleAuthProvider());
  }));
  form.addEventListener('submit', event => {
    event.preventDefault();
    void run(async () => {
      if (finishingLink) {
        await authSdk.signInWithEmailLink(auth, email.value.trim(), location.href);
        localStorage.removeItem(emailKey);
        history.replaceState(null, '', location.pathname + '#account-sync');
        return;
      }
      const address = email.value.trim();
      await authSdk.sendSignInLinkToEmail(auth, address, {
        url: location.origin + location.pathname + '#account-sync',
        handleCodeInApp: true
      });
      localStorage.setItem(emailKey, address);
      status.textContent = 'Check your email for the GramFuel sign-in link.';
    });
  });

  enable.addEventListener('click', () => run(async () => {
    const user = auth.currentUser;
    if (!user) return;
    const remote = (await store.getDocFromServer(meta(user.uid))).data();
    if (remote) {
      paused = true;
      showChoice('This account already has a cloud copy. Restoring it replaces the data on this device.', remote);
      return;
    }
    const owner = localStorage.getItem(ownerKey);
    if (owner && owner !== user.uid) {
      status.textContent = 'This device’s data is linked to another account. Use a separate browser profile for a new account.';
      return;
    }
    const payload = JSON.stringify(await captureBackup());
    await upload(user.uid, payload, null, await digestPayload(payload));
  }));
  useCloud.addEventListener('click', () => run(async () => {
    if (auth.currentUser && cloudChoice) await download(auth.currentUser.uid, cloudChoice);
  }));
  logout.addEventListener('click', () => run(async () => {
    await authSdk.signOut(auth);
    paused = false;
    useCloud.hidden = true;
    status.textContent = 'Signed out. Your device copy is still available.';
  }));

  authSdk.onAuthStateChanged(auth, user => {
    updateControls(user);
    if (!user) return;
    status.textContent = signedInText(user);
    if (localStorage.getItem(ownerKey) === user.uid) {
      void run(() => sync(user));
    } else {
      panel.open = true;
      status.textContent = signedInText(user) + ' Select Sync this device to connect your data.';
    }
  });

  let syncTimer;
  function syncVisibleAccount() {
    const user = auth.currentUser;
    if (user && localStorage.getItem(ownerKey) === user.uid && document.visibilityState === 'visible' && !paused) {
      void run(() => sync(user));
    }
  }
  document.addEventListener('gramfuel-data-changed', () => {
    clearTimeout(syncTimer);
    syncTimer = setTimeout(syncVisibleAccount, 800);
  });
  document.addEventListener('visibilitychange', syncVisibleAccount);
  setInterval(syncVisibleAccount, 30000);
}
