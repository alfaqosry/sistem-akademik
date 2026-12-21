'use client';

import { FormEvent, useCallback, useEffect, useState } from 'react';

const SIAKAD_API = process.env.NEXT_PUBLIC_SIAKAD_API_URL ?? 'http://localhost:4001';

interface Institution {
  name: string;
  pddiktiPtCode: string | null;
  address: string | null;
  email: string | null;
  website: string | null;
  rectorName: string | null;
}

const EMPTY: Institution = {
  name: '',
  pddiktiPtCode: null,
  address: null,
  email: null,
  website: null,
  rectorName: null,
};

function nullable(v: unknown): string | null {
  if (v == null || v === '') return null;
  return String(v);
}

export default function CampusProfileSection({
  token,
  activeRoleFamily,
  onToast,
  isSuperAdmin,
  currentUserLabel,
}: {
  token: string | null;
  activeRoleFamily?: string | null;
  onToast: (kind: 'success' | 'error', text: string) => void;
  isSuperAdmin: boolean;
  currentUserLabel: string;
}) {
  const [institution, setInstitution] = useState<Institution | null>(null);
  const [loading, setLoading] = useState(true);
  const [modalOpen, setModalOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState<Record<string, string>>({});

  const headers = useCallback(
    (): Record<string, string> => ({
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(token && activeRoleFamily ? { 'x-active-role-family': activeRoleFamily } : {}),
    }),
    [token],
  );

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch(`${SIAKAD_API}/api/v1/master/institution`, { headers: headers() });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.message ?? `HTTP ${res.status}`);
      setInstitution(data);
    } catch (e) {
      onToast('error', `Gagal memuat profil kampus: ${e instanceof Error ? e.message : 'error'}`);
    } finally {
      setLoading(false);
    }
  }, [headers, onToast]);

  useEffect(() => {
    void load();
  }, [load]);

  function set(key: string, value: string) {
    setForm((prev) => ({ ...prev, [key]: value }));
  }

  function openEdit() {
    if (!isSuperAdmin) {
      onToast('error', 'Hanya Super Admin yang dapat mengubah profil kampus.');
      return;
    }
    const src = institution ?? EMPTY;
    setForm({
      name: src.name ?? '',
      pddiktiPtCode: src.pddiktiPtCode ?? '',
      rectorName: src.rectorName ?? '',
      email: src.email ?? '',
      website: src.website ?? '',
      address: src.address ?? '',
    });
    setModalOpen(true);
  }

  async function handleSave(ev: FormEvent) {
    ev.preventDefault();
    setSaving(true);
    try {
      const res = await fetch(`${SIAKAD_API}/api/v1/master/institution`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', ...headers() },
        body: JSON.stringify({
          name: form.name,
          pddiktiPtCode: nullable(form.pddiktiPtCode),
          rectorName: nullable(form.rectorName),
          email: nullable(form.email),
          website: nullable(form.website),
          address: nullable(form.address),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(Array.isArray(data.message) ? data.message.join(', ') : data.message ?? `HTTP ${res.status}`);
      }
      setInstitution(data);
      setModalOpen(false);
      onToast('success', 'Profil kampus disimpan.');
    } catch (e) {
      onToast('error', `Gagal menyimpan profil kampus: ${e instanceof Error ? e.message : 'error'}`);
    } finally {
      setSaving(false);
    }
  }

  const profile = institution ?? EMPTY;
  const rows: Array<{ label: string; value: string | null; link?: boolean }> = [
    { label: 'Nama kampus', value: profile.name || null },
    { label: 'Kode PT PDDikti', value: profile.pddiktiPtCode },
    { label: 'Rektor', value: profile.rectorName },
    { label: 'Email resmi', value: profile.email },
    { label: 'Website', value: profile.website, link: true },
    { label: 'Alamat', value: profile.address },
  ];

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
      <div className="card">
        <div className="card-header">
          <h2 className="card-title">Profil Kampus</h2>
          {isSuperAdmin ? (
            <button type="button" className="btn btn-primary btn-sm" onClick={openEdit}>
              Ubah Profil
            </button>
          ) : (
            <span className="badge badge-neutral">Hanya Super Admin</span>
          )}
        </div>

        <p style={{ fontSize: 13.5, color: 'var(--text-muted)', marginTop: 0 }}>
          Informasi umum kampus yang dipakai di seluruh sistem akademik (kop surat, laporan PDDikti, dan
          halaman portal). Isian ini hanya dapat diubah oleh <strong>Super Admin</strong>.
        </p>

        {!isSuperAdmin && (
          <div
            className="receipt-box"
            style={{ fontSize: 13.5, marginBottom: 16 }}
            role="note"
          >
            Anda login sebagai <strong>{currentUserLabel}</strong>. Profil kampus tampil sebagai
            tampilan saja. Untuk mengubahnya, masuk SSO dengan akun/peran <strong>SUPER_ADMIN</strong>.
          </div>
        )}

        {loading ? (
          <div>Memuat profil kampus…</div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10, fontSize: 14 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
              <strong style={{ fontSize: 18 }}>{profile.name || 'Nama kampus belum diisi'}</strong>
              {profile.pddiktiPtCode ? (
                <span className="badge badge-info">Kode PT PDDikti: {profile.pddiktiPtCode}</span>
              ) : null}
            </div>
            <div className="table-wrap">
              <table className="table">
                <tbody>
                  {rows.map((row) => (
                    <tr key={row.label}>
                      <th style={{ width: 180, textAlign: 'left', fontWeight: 600 }}>{row.label}</th>
                      <td>
                        {row.value ? (
                          row.link ? (
                            <a href={row.value.startsWith('http') ? row.value : `https://${row.value}`} target="_blank" rel="noreferrer">
                              {row.value}
                            </a>
                          ) : (
                            row.value
                          )
                        ) : (
                          <span style={{ color: 'var(--text-muted)' }}>Belum diisi</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>

      {modalOpen && (
        <div className="overlay-center" onClick={() => setModalOpen(false)}>
          <div className="modal" onClick={(e) => e.stopPropagation()} style={{ width: 'min(640px, 100%)' }}>
            <div className="card-header">
              <h2 className="card-title">Ubah Profil Kampus</h2>
              <button type="button" className="btn btn-secondary btn-sm" onClick={() => setModalOpen(false)}>
                Tutup
              </button>
            </div>
            <form onSubmit={handleSave}>
              <div className="form-grid">
                <div className="field full">
                  <label>Nama kampus</label>
                  <input className="input" value={form.name ?? ''} onChange={(e) => set('name', e.target.value)} required />
                </div>
                <div className="field">
                  <label>Kode PT PDDikti</label>
                  <input className="input" value={form.pddiktiPtCode ?? ''} onChange={(e) => set('pddiktiPtCode', e.target.value)} />
                </div>
                <div className="field">
                  <label>Rektor</label>
                  <input className="input" value={form.rectorName ?? ''} onChange={(e) => set('rectorName', e.target.value)} />
                </div>
                <div className="field">
                  <label>Email resmi</label>
                  <input className="input" value={form.email ?? ''} onChange={(e) => set('email', e.target.value)} />
                </div>
                <div className="field">
                  <label>Website</label>
                  <input className="input" value={form.website ?? ''} onChange={(e) => set('website', e.target.value)} />
                </div>
                <div className="field full">
                  <label>Alamat</label>
                  <textarea className="input" rows={3} value={form.address ?? ''} onChange={(e) => set('address', e.target.value)} />
                </div>
              </div>
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 18 }}>
                <button type="button" className="btn btn-secondary" onClick={() => setModalOpen(false)}>
                  Batal
                </button>
                <button type="submit" className="btn btn-primary" disabled={saving}>
                  {saving ? 'Menyimpan…' : 'Simpan'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
