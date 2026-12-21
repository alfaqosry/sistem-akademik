'use client';

import { FormEvent, useState } from 'react';

const SIAKAD_API = process.env.NEXT_PUBLIC_SIAKAD_API ?? 'http://localhost:4001';

const DEMO_ACCOUNTS = [
  { username: 'budi.santoso', label: 'Budi Santoso', role: 'Kaprodi & Dosen' },
  { username: 'siti.aminah', label: 'Siti Aminah', role: 'Mahasiswa' },
  { username: 'andi.pratama', label: 'Andi Pratama', role: 'Dosen' },
  { username: 'rina.akademik', label: 'Rina Akademik', role: 'Staf Akademik' },
  { username: 'super.uji', label: 'Super Admin', role: 'Super Admin' },
];

export default function SsoLoginPage() {
  const [step, setStep] = useState<'username' | 'password' | 'success'>('username');
  const [username, setUsername] = useState('budi.santoso');
  const [password, setPassword] = useState('kampus123');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loggedInName, setLoggedInName] = useState('');

  function handleNextStep(e: FormEvent) {
    e.preventDefault();
    if (!username.trim()) {
      setError('Masukkan username SSO Anda');
      return;
    }
    setError(null);
    setStep('password');
  }

  async function handleSsoSubmit(e: FormEvent) {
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
        setError(data.message ?? 'Username atau kata sandi SSO salah');
        setLoading(false);
        return;
      }

      if (typeof window !== 'undefined') {
        window.sessionStorage.setItem('siakad_sso_token', data.accessToken);
        window.sessionStorage.setItem('siakad_sso_user', JSON.stringify(data.user));
        if ('BroadcastChannel' in window) {
          const channel = new BroadcastChannel('siakad_sso_auth');
          channel.postMessage({
            type: 'SSO_LOGIN_SUCCESS',
            accessToken: data.accessToken,
            user: data.user,
          });
          channel.close();
        }
      }

      setLoggedInName(data.user?.name ?? username);
      setStep('success');
      setTimeout(() => {
        window.close();
      }, 900);
    } catch {
      setError('Tidak dapat terhubung ke server SSO');
    } finally {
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
        background: '#f0f4f9',
        padding: 24,
        fontFamily: 'system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif',
      }}
    >
      <div
        style={{
          width: '100%',
          maxWidth: 440,
          background: '#ffffff',
          borderRadius: 28,
          padding: '40px 36px 36px',
          boxShadow: '0 4px 24px rgba(0, 0, 0, 0.06)',
          border: '1px solid #e3e8ef',
        }}
      >
        {/* Logo SSO */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 20 }}>
          <div
            style={{
              width: 32,
              height: 32,
              borderRadius: '50%',
              background: 'linear-gradient(135deg, #1a73e8 0%, #4285f4 50%, #34a853 100%)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              color: '#fff',
              fontWeight: 700,
              fontSize: 15,
            }}
          >
            K
          </div>
          <span style={{ fontSize: 15, fontWeight: 600, color: '#444746' }}>
            Kampus SSO
          </span>
        </div>

        {step === 'username' && (
          <>
            <h1 style={{ fontSize: 26, fontWeight: 500, color: '#1f1f1f', margin: '0 0 8px' }}>
              Masuk
            </h1>
            <p style={{ fontSize: 15, color: '#444746', margin: '0 0 28px' }}>
              Gunakan Akun Kampus Anda untuk masuk ke SIAKAD
            </p>

            <form onSubmit={handleNextStep}>
              <div style={{ marginBottom: 16 }}>
                <label
                  htmlFor="sso-username"
                  style={{ display: 'block', fontSize: 12, fontWeight: 600, color: '#1a73e8', marginBottom: 6 }}
                >
                  Username atau Email Kampus
                </label>
                <input
                  id="sso-username"
                  type="text"
                  autoFocus
                  required
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder="nama.pengguna"
                  style={{
                    width: '100%',
                    padding: '14px 16px',
                    fontSize: 16,
                    borderRadius: 8,
                    border: '1px solid #747775',
                    outline: 'none',
                    boxSizing: 'border-box',
                    color: '#1f1f1f',
                  }}
                />
              </div>

              {error && (
                <p style={{ color: '#b3261e', fontSize: 13, margin: '0 0 16px' }}>{error}</p>
              )}

              <div style={{ marginBottom: 24 }}>
                <div style={{ fontSize: 12, color: '#444746', marginBottom: 8 }}>
                  Pilih cepat akun uji:
                </div>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                  {DEMO_ACCOUNTS.map((acc) => (
                    <button
                      key={acc.username}
                      type="button"
                      onClick={() => setUsername(acc.username)}
                      style={{
                        padding: '5px 10px',
                        borderRadius: 999,
                        border: username === acc.username ? '1px solid #1a73e8' : '1px solid #c4c7c5',
                        background: username === acc.username ? '#e8f0fe' : '#fff',
                        color: username === acc.username ? '#1a73e8' : '#444746',
                        fontSize: 12,
                        cursor: 'pointer',
                      }}
                    >
                      {acc.label}
                    </button>
                  ))}
                </div>
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
                <button
                  type="submit"
                  style={{
                    background: '#0b57d0',
                    color: '#fff',
                    border: 'none',
                    borderRadius: 999,
                    padding: '10px 24px',
                    fontSize: 14,
                    fontWeight: 500,
                    cursor: 'pointer',
                  }}
                >
                  Berikutnya
                </button>
              </div>
            </form>
          </>
        )}

        {step === 'password' && (
          <>
            <h1 style={{ fontSize: 26, fontWeight: 500, color: '#1f1f1f', margin: '0 0 12px' }}>
              Selamat datang
            </h1>
            <button
              type="button"
              onClick={() => {
                setError(null);
                setStep('username');
              }}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 8,
                padding: '6px 12px 6px 8px',
                borderRadius: 999,
                border: '1px solid #c4c7c5',
                background: '#fff',
                color: '#1f1f1f',
                fontSize: 13,
                fontWeight: 500,
                cursor: 'pointer',
                marginBottom: 24,
              }}
            >
              <span
                style={{
                  width: 22,
                  height: 22,
                  borderRadius: '50%',
                  background: '#1a73e8',
                  color: '#fff',
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  fontSize: 12,
                  fontWeight: 600,
                }}
              >
                {username.charAt(0).toUpperCase()}
              </span>
              <span>{username}</span>
              <span style={{ color: '#444746', fontSize: 11 }}>▼</span>
            </button>

            <form onSubmit={handleSsoSubmit}>
              <div style={{ marginBottom: 12 }}>
                <label
                  htmlFor="sso-password"
                  style={{ display: 'block', fontSize: 12, fontWeight: 600, color: '#1a73e8', marginBottom: 6 }}
                >
                  Masukkan sandi Anda
                </label>
                <input
                  id="sso-password"
                  type={showPassword ? 'text' : 'password'}
                  autoFocus
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  style={{
                    width: '100%',
                    padding: '14px 16px',
                    fontSize: 16,
                    borderRadius: 8,
                    border: '1px solid #747775',
                    outline: 'none',
                    boxSizing: 'border-box',
                    color: '#1f1f1f',
                  }}
                />
              </div>

              <label
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 8,
                  fontSize: 13,
                  color: '#444746',
                  cursor: 'pointer',
                  marginBottom: 20,
                }}
              >
                <input
                  type="checkbox"
                  checked={showPassword}
                  onChange={(e) => setShowPassword(e.target.checked)}
                />
                Tampilkan sandi
              </label>

              {error && (
                <p style={{ color: '#b3261e', fontSize: 13, margin: '0 0 16px' }}>{error}</p>
              )}

              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <button
                  type="button"
                  onClick={() => setStep('username')}
                  style={{
                    background: 'transparent',
                    color: '#0b57d0',
                    border: 'none',
                    padding: '8px 12px',
                    fontSize: 14,
                    fontWeight: 500,
                    cursor: 'pointer',
                  }}
                >
                  Kembali
                </button>
                <button
                  type="submit"
                  disabled={loading}
                  style={{
                    background: '#0b57d0',
                    color: '#fff',
                    border: 'none',
                    borderRadius: 999,
                    padding: '10px 24px',
                    fontSize: 14,
                    fontWeight: 500,
                    cursor: loading ? 'wait' : 'pointer',
                    opacity: loading ? 0.7 : 1,
                  }}
                >
                  {loading ? 'Memeriksa...' : 'Masuk'}
                </button>
              </div>
            </form>
          </>
        )}

        {step === 'success' && (
          <div style={{ textAlign: 'center', padding: '16px 0' }}>
            <div
              style={{
                width: 48,
                height: 48,
                borderRadius: '50%',
                background: '#e6f4ea',
                color: '#137333',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                fontSize: 24,
                marginBottom: 16,
              }}
            >
              ✓
            </div>
            <h1 style={{ fontSize: 22, fontWeight: 500, color: '#1f1f1f', margin: '0 0 8px' }}>
              Login SSO Berhasil
            </h1>
            <p style={{ fontSize: 14, color: '#444746', margin: '0 0 24px' }}>
              Selamat datang, <strong>{loggedInName}</strong>. Anda sudah masuk ke SIAKAD.
            </p>
            <button
              type="button"
              onClick={() => window.close()}
              style={{
                background: '#0b57d0',
                color: '#fff',
                border: 'none',
                borderRadius: 999,
                padding: '10px 24px',
                fontSize: 14,
                fontWeight: 500,
                cursor: 'pointer',
              }}
            >
              Tutup Tab Ini
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
