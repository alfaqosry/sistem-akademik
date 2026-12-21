'use client';

import { FormEvent, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';

const SIAKAD_API = process.env.NEXT_PUBLIC_SIAKAD_API ?? 'http://localhost:4001';

export default function LoginPage() {
  const router = useRouter();
  const [username, setUsername] = useState('budi.santoso');
  const [password, setPassword] = useState('kampus123');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const savedToken = window.sessionStorage.getItem('siakad_sso_token');
    const savedUser = window.sessionStorage.getItem('siakad_sso_user');
    if (savedToken && savedUser) {
      router.replace('/');
      return;
    }

    if ('BroadcastChannel' in window) {
      const channel = new BroadcastChannel('siakad_sso_auth');
      channel.onmessage = (event) => {
        const msg = event.data;
        if (msg?.type === 'SSO_LOGIN_SUCCESS' && msg.accessToken && msg.user) {
          window.sessionStorage.setItem('siakad_sso_token', msg.accessToken);
          window.sessionStorage.setItem('siakad_sso_user', JSON.stringify(msg.user));
          router.replace('/');
        }
      };
      return () => channel.close();
    }
  }, [router]);

  async function handleLogin(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const res = await fetch(`${SIAKAD_API}/api/v1/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: username.trim(), password }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.message ?? 'Username atau kata sandi salah');
        setLoading(false);
        return;
      }
      window.sessionStorage.setItem('siakad_sso_token', data.accessToken);
      window.sessionStorage.setItem('siakad_sso_user', JSON.stringify(data.user));
      router.replace('/');
    } catch {
      setError('Tidak dapat terhubung ke server SIAKAD');
      setLoading(false);
    }
  }

  return (
    <div
      style={{
        minHeight: '100vh',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        background: 'linear-gradient(135deg, #f0f4ff 0%, #e6eeff 50%, #f8fafc 100%)',
        padding: 24,
      }}
    >
      <div
        style={{
          width: '100%',
          maxWidth: 420,
          background: '#ffffff',
          borderRadius: 16,
          boxShadow: '0 10px 35px rgba(15, 23, 42, 0.08)',
          border: '1px solid #e2e8f0',
          padding: '36px 32px',
        }}
      >
        <div style={{ textAlign: 'center', marginBottom: 28 }}>
          <div
            style={{
              width: 48,
              height: 48,
              borderRadius: 12,
              background: 'var(--primary, #2563eb)',
              color: '#fff',
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              fontWeight: 700,
              fontSize: 20,
              marginBottom: 12,
            }}
          >
            S
          </div>
          <h1 style={{ fontSize: 22, fontWeight: 700, color: '#0f172a', margin: 0 }}>
            SIAKAD Kampus
          </h1>
          <p style={{ fontSize: 14, color: '#64748b', marginTop: 6, marginBottom: 0 }}>
            Masuk untuk mengakses layanan akademik
          </p>
        </div>

        <form onSubmit={handleLogin} style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <div className="field" style={{ margin: 0 }}>
            <label style={{ fontSize: 13, fontWeight: 600, color: '#334155', marginBottom: 6, display: 'block' }}>
              Username
            </label>
            <input
              className="input"
              required
              placeholder="Contoh: budi.santoso"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              style={{ width: '100%', padding: '10px 12px' }}
            />
          </div>

          <div className="field" style={{ margin: 0 }}>
            <label style={{ fontSize: 13, fontWeight: 600, color: '#334155', marginBottom: 6, display: 'block' }}>
              Kata Sandi
            </label>
            <input
              type="password"
              className="input"
              required
              placeholder="Masukkan kata sandi"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              style={{ width: '100%', padding: '10px 12px' }}
            />
          </div>

          {error && (
            <p style={{ color: '#dc2626', fontSize: 13, margin: 0 }}>{error}</p>
          )}

          <button
            type="submit"
            disabled={loading}
            className="btn btn-primary"
            style={{
              width: '100%',
              padding: '11px 16px',
              fontSize: 15,
              fontWeight: 600,
              justifyContent: 'center',
              marginTop: 4,
            }}
          >
            {loading ? 'Memproses...' : 'Masuk ke Sistem'}
          </button>
        </form>

        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 12,
            margin: '20px 0',
            color: '#94a3b8',
            fontSize: 12,
          }}
        >
          <div style={{ flex: 1, height: 1, background: '#e2e8f0' }} />
          <span>atau</span>
          <div style={{ flex: 1, height: 1, background: '#e2e8f0' }} />
        </div>

        <button
          type="button"
          className="btn btn-secondary"
          onClick={() => window.open('/sso-login', '_blank')}
          style={{
            width: '100%',
            padding: '11px 16px',
            fontSize: 14,
            fontWeight: 600,
            justifyContent: 'center',
            display: 'flex',
            alignItems: 'center',
            gap: 8,
            background: '#fff',
            border: '1px solid #cbd5e1',
            color: '#1e293b',
          }}
        >
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
            <path d="M15 3h4a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-4" />
            <polyline points="10 17 15 12 10 7" />
            <line x1="15" y1="12" x2="3" y2="12" />
          </svg>
          Login ke SSO
        </button>

        <div style={{ marginTop: 20, padding: 12, background: '#f8fafc', borderRadius: 8, border: '1px solid #e2e8f0' }}>
          <small style={{ color: '#64748b', fontSize: 12, lineHeight: 1.5, display: 'block' }}>
            <strong>Akun uji:</strong> <code>super.uji</code>, <code>rina.akademik</code>,{' '}
            <code>budi.santoso</code>, <code>dewi.stafprodi</code>, <code>andi.pratama</code>,{' '}
            <code>siti.aminah</code> (sandi: <code>kampus123</code>)
          </small>
        </div>
      </div>
    </div>
  );
}
