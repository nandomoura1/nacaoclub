import { initializeApp, getApps, cert, type App } from 'firebase-admin/app';
import { getFirestore as adminFirestore } from 'firebase-admin/firestore';

let app: App | null = null;

export function getFirestore() {
  if (!app) {
    const projectId = process.env.FIREBASE_PROJECT_ID;
    const clientEmail = process.env.FIREBASE_CLIENT_EMAIL;
    const privateKey = process.env.FIREBASE_PRIVATE_KEY?.replace(/\\n/g, '\n');

    if (!projectId || !clientEmail || !privateKey) {
      throw new Error(
        'Firebase Admin não configurado. Defina FIREBASE_PROJECT_ID, ' +
          'FIREBASE_CLIENT_EMAIL e FIREBASE_PRIVATE_KEY no .env',
      );
    }

    app = getApps()[0] ?? initializeApp({
      credential: cert({ projectId, clientEmail, privateKey }),
    });
  }

  return adminFirestore(app);
}
