import { createPublicKey, JsonWebKey as CryptoJsonWebKey, verify } from 'node:crypto';
import {
  Injectable,
  Optional,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import { RoleGrant } from './role-context';

export interface SsoUserProfile {
  sub: string;
  username: string;
  name: string;
  email?: string;
  roles: string[];
  employeeId?: string;
  nim?: string;
  activeRoleFamily?: string;
  roleGrants?: RoleGrant[];
  issuer: string;
  expiresAtIso: string;
}

export interface JwkKey {
  kid: string;
  kty: string;
  alg?: string;
  use?: string;
  n?: string;
  e?: string;
}

@Injectable()
export class KeycloakAuthService {
  private jwksCache: JwkKey[] = [];
  private jwksFetchedAt = 0;

  constructor(
    @Optional() private readonly keycloakUrlOverride?: string,
    @Optional() private readonly realmOverride?: string,
    @Optional() private readonly clientIdOverride?: string,
  ) {}

  getKeycloakUrl(): string {
    return (
      this.keycloakUrlOverride ??
      process.env.KEYCLOAK_URL ??
      'http://localhost:8081'
    ).replace(/\/$/, '');
  }

  getRealm(): string {
    return this.realmOverride ?? process.env.KEYCLOAK_REALM ?? 'kampus';
  }

  getClientId(): string {
    return this.clientIdOverride ?? process.env.KEYCLOAK_CLIENT_ID ?? 'kampus-portal';
  }

  isAuthRequired(): boolean {
    return process.env.KEYCLOAK_AUTH_REQUIRED === 'true';
  }

  getPublicConfig() {
    const base = `${this.getKeycloakUrl()}/realms/${this.getRealm()}/protocol/openid-connect`;
    return {
      keycloakUrl: this.getKeycloakUrl(),
      realm: this.getRealm(),
      clientId: this.getClientId(),
      issuer: `${this.getKeycloakUrl()}/realms/${this.getRealm()}`,
      authorizationEndpoint: `${base}/auth`,
      tokenEndpoint: `${base}/token`,
      certsEndpoint: `${base}/certs`,
      logoutEndpoint: `${base}/logout`,
      authRequired: this.isAuthRequired(),
    };
  }

  setStaticJwksForTest(keys: JwkKey[]): void {
    this.jwksCache = keys;
    this.jwksFetchedAt = Date.now() + 60 * 60 * 1000;
  }

  private async fetchJwks(forceRefresh = false): Promise<JwkKey[]> {
    const cacheValid = !forceRefresh && this.jwksCache.length > 0 && Date.now() - this.jwksFetchedAt < 5 * 60 * 1000;
    if (cacheValid) {
      return this.jwksCache;
    }

    const certsUrl = this.getPublicConfig().certsEndpoint;
    try {
      const res = await fetch(certsUrl);
      if (!res.ok) {
        throw new Error(`HTTP ${res.status}`);
      }
      const data = (await res.json()) as { keys?: JwkKey[] };
      this.jwksCache = data.keys ?? [];
      this.jwksFetchedAt = Date.now();
      return this.jwksCache;
    } catch (error) {
      if (this.jwksCache.length > 0) {
        return this.jwksCache;
      }
      throw new ServiceUnavailableException(
        `Gagal mengambil kunci publik JWKS Keycloak (${certsUrl}): ${
          error instanceof Error ? error.message : 'unknown error'
        }`,
      );
    }
  }

  async verifyBearerToken(authHeaderOrToken: string): Promise<SsoUserProfile> {
    const token = authHeaderOrToken.startsWith('Bearer ')
      ? authHeaderOrToken.slice(7).trim()
      : authHeaderOrToken.trim();

    if (!token) {
      throw new UnauthorizedException('Token Bearer SSO kosong');
    }

    const parts = token.split('.');
    if (parts.length !== 3) {
      throw new UnauthorizedException('Format token JWT tidak valid');
    }

    const [encodedHeader, encodedPayload, encodedSignature] = parts;
    let header: { kid?: string; alg?: string };
    let payload: {
      sub?: string;
      preferred_username?: string;
      name?: string;
      email?: string;
      realm_access?: { roles?: string[] };
      employeeId?: string;
      nim?: string;
      iss?: string;
      exp?: number;
    };

    try {
      header = JSON.parse(Buffer.from(encodedHeader, 'base64url').toString('utf8'));
      payload = JSON.parse(Buffer.from(encodedPayload, 'base64url').toString('utf8'));
    } catch {
      throw new UnauthorizedException('Isi token JWT tidak dapat dibaca');
    }

    if (header.alg !== 'RS256') {
      throw new UnauthorizedException(`Algoritma token ${header.alg ?? 'unknown'} tidak didukung`);
    }

    let keys = await this.fetchJwks(false);
    let jwk = keys.find((k) => k.kid === header.kid && k.kty === 'RSA');
    if (!jwk) {
      keys = await this.fetchJwks(true);
      jwk = keys.find((k) => k.kid === header.kid && k.kty === 'RSA');
    }
    if (!jwk) {
      throw new UnauthorizedException('Kunci penanda tangan token (kid) tidak ditemukan di Keycloak');
    }

    const publicKey = createPublicKey({
      key: jwk as unknown as CryptoJsonWebKey,
      format: 'jwk',
    });
    const signingInput = Buffer.from(`${encodedHeader}.${encodedPayload}`, 'utf8');
    const signature = Buffer.from(encodedSignature, 'base64url');
    const validSig = verify('RSA-SHA256', signingInput, publicKey, signature);
    if (!validSig) {
      throw new UnauthorizedException('Tanda tangan token JWT Keycloak tidak valid');
    }

    const nowSec = Math.floor(Date.now() / 1000);
    if (!payload.exp || payload.exp <= nowSec) {
      throw new UnauthorizedException('Sesi token SSO sudah kedaluwarsa');
    }

    const expectedIssuer = this.getPublicConfig().issuer;
    if (payload.iss && payload.iss !== expectedIssuer) {
      throw new UnauthorizedException(`Issuer token tidak cocok (${payload.iss})`);
    }

    return {
      sub: payload.sub ?? '',
      username: payload.preferred_username ?? payload.sub ?? 'unknown',
      name: payload.name ?? payload.preferred_username ?? 'Pengguna SSO',
      email: payload.email,
      roles: payload.realm_access?.roles ?? [],
      employeeId: payload.employeeId,
      nim: payload.nim,
      issuer: payload.iss ?? expectedIssuer,
      expiresAtIso: new Date(payload.exp * 1000).toISOString(),
    };
  }

  async loginWithPassword(username: string, password: string): Promise<{
    accessToken: string;
    refreshToken?: string;
    expiresIn: number;
    user: SsoUserProfile;
  }> {
    const config = this.getPublicConfig();
    const body = new URLSearchParams({
      grant_type: 'password',
      client_id: config.clientId,
      username,
      password,
    });

    let tokenData: {
      access_token?: string;
      refresh_token?: string;
      expires_in?: number;
      error_description?: string;
    };

    try {
      const res = await fetch(config.tokenEndpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: body.toString(),
      });
      tokenData = (await res.json()) as typeof tokenData;
      if (!res.ok || !tokenData.access_token) {
        throw new UnauthorizedException(
          tokenData.error_description ?? 'Username atau kata sandi SSO Keycloak salah',
        );
      }
    } catch (error) {
      if (error instanceof UnauthorizedException) {
        throw error;
      }
      throw new ServiceUnavailableException(
        `Gagal menghubungi server Keycloak (${config.tokenEndpoint}): ${
          error instanceof Error ? error.message : 'unknown error'
        }`,
      );
    }

    const user = await this.verifyBearerToken(tokenData.access_token);
    return {
      accessToken: tokenData.access_token,
      refreshToken: tokenData.refresh_token,
      expiresIn: tokenData.expires_in ?? 300,
      user,
    };
  }

  async logout(refreshToken?: string): Promise<{ loggedOut: boolean }> {
    if (!refreshToken) {
      return { loggedOut: true };
    }
    const config = this.getPublicConfig();
    const body = new URLSearchParams({
      client_id: config.clientId,
      refresh_token: refreshToken,
    });
    try {
      await fetch(config.logoutEndpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: body.toString(),
      });
    } catch {
      // Tetap anggap sesi lokal dibersihkan jika endpoint logout tidak terjangkau
    }
    return { loggedOut: true };
  }
}
