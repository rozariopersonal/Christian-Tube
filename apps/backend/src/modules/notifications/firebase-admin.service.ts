import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

@Injectable()
export class FirebaseAdminService {
  private readonly logger = new Logger(FirebaseAdminService.name);
  private firebaseApp: any = null;
  private initAttempted = false;

  constructor(private readonly configService: ConfigService) {}

  isConfigured(): boolean {
    const rawJson =
      this.configService.get<string>('FIREBASE_SERVICE_ACCOUNT_JSON') ||
      process.env.FIREBASE_SERVICE_ACCOUNT_JSON ||
      '';
    return rawJson.trim().length > 0;
  }

  getApp(): any {
    if (this.firebaseApp) return this.firebaseApp;
    if (this.initAttempted) return null;
    this.initAttempted = true;

    const rawJson =
      this.configService.get<string>('FIREBASE_SERVICE_ACCOUNT_JSON') ||
      process.env.FIREBASE_SERVICE_ACCOUNT_JSON ||
      '';
    if (!rawJson.trim()) {
      return null;
    }

    try {
      // Dynamic require so backend boots cleanly even if firebase-admin is unavailable in a test env
      // eslint-disable-next-line @typescript-eslint/no-var-requires
      const admin = require('firebase-admin');
      const serviceAccount = JSON.parse(rawJson);
      if (admin.apps && admin.apps.length > 0) {
        this.firebaseApp = admin.app();
      } else {
        this.firebaseApp = admin.initializeApp({
          credential: admin.credential.cert(serviceAccount),
        });
      }
      this.logger.log('Firebase Admin SDK initialized');
      return this.firebaseApp;
    } catch (err: any) {
      this.logger.warn(`Firebase Admin init skipped/failed: ${err?.message || err}`);
      return null;
    }
  }
}
