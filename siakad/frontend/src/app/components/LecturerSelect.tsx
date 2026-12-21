'use client';

import { useMemo, useState } from 'react';

export interface LecturerOption {
  employeeId: string;
  fullName: string;
  nidnOrNip: string | null;
  homebaseUnitName: string | null;
  roles?: string[];
}

function optionLabel(l: LecturerOption): string {
  return `${l.fullName}${l.nidnOrNip ? ` · NIDN ${l.nidnOrNip}` : ''}${l.homebaseUnitName ? ` · ${l.homebaseUnitName}` : ''}`;
}

function matches(lecturer: LecturerOption, rawQuery: string): boolean {
  const q = rawQuery.trim().toLowerCase();
  if (!q) return true;
  if (lecturer.fullName.toLowerCase().includes(q)) return true;
  const qDigits = q.replace(/\D/g, '');
  if (qDigits && (lecturer.nidnOrNip ?? '').replace(/\D/g, '').includes(qDigits)) return true;
  return false;
}

/**
 * Dropdown dosen dari SIMPEG yang bisa dicari berdasarkan nama atau NIDN.
 * Ketik untuk menyaring daftar, klik nama untuk memilih.
 */
export default function LecturerSelect({
  lecturers,
  value,
  onChange,
  placeholder = 'Cari nama atau NIDN dosen…',
  allowEmpty = false,
  emptyNote,
  required = false,
}: {
  lecturers: LecturerOption[];
  value: string;
  onChange: (employeeId: string) => void;
  placeholder?: string;
  allowEmpty?: boolean;
  emptyNote?: string;
  required?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState<string | null>(null);

  const selected = lecturers.find((l) => l.employeeId === value) ?? null;
  const filtered = useMemo(
    () => lecturers.filter((l) => matches(l, query ?? '')),
    [lecturers, query],
  );

  const displayValue =
    query ??
    (selected
      ? optionLabel(selected)
      : value
        ? `${value} (tidak ada di daftar dosen aktif)`
        : '');

  function choose(employeeId: string) {
    onChange(employeeId);
    setQuery(null);
    setOpen(false);
  }

  return (
    <div style={{ position: 'relative' }}>
      <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
        <input
          className="input"
          style={{ flex: 1 }}
          value={displayValue}
          required={required}
          placeholder={placeholder}
          autoComplete="off"
          onFocus={() => {
            setQuery('');
            setOpen(true);
          }}
          onChange={(e) => {
            setQuery(e.target.value);
            setOpen(true);
          }}
          onBlur={() => {
            setQuery(null);
            setOpen(false);
          }}
          onKeyDown={(e) => {
            if (e.key === 'Escape') {
              setQuery(null);
              setOpen(false);
              (e.target as HTMLInputElement).blur();
            } else if (e.key === 'Enter') {
              e.preventDefault();
              if (filtered[0]) choose(filtered[0].employeeId);
            }
          }}
          aria-label="Cari dosen berdasarkan nama atau NIDN"
        />
        {allowEmpty && value ? (
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            title="Kosongkan pilihan dosen"
            onMouseDown={(e) => {
              e.preventDefault();
              choose('');
            }}
          >
            ×
          </button>
        ) : null}
      </div>
      {open ? (
        <div
          style={{
            position: 'absolute',
            top: 'calc(100% + 4px)',
            left: 0,
            right: 0,
            zIndex: 30,
            background: 'var(--bg-surface)',
            border: '1px solid var(--border)',
            borderRadius: 10,
            boxShadow: '0 10px 30px rgba(15, 23, 42, 0.14)',
            maxHeight: 240,
            overflowY: 'auto',
            padding: 6,
          }}
        >
          {filtered.length === 0 ? (
            <div style={{ padding: '8px 10px', fontSize: 13, color: 'var(--text-soft)' }}>
              {lecturers.length === 0
                ? 'Belum ada dosen aktif di SIMPEG.'
                : `Tidak ada dosen yang cocok dengan "${query ?? ''}". Coba nama lain atau sebagian NIDN.`}
            </div>
          ) : (
            filtered.map((l) => (
              <button
                key={l.employeeId}
                type="button"
                style={{
                  display: 'block',
                  width: '100%',
                  textAlign: 'left',
                  padding: '8px 10px',
                  borderRadius: 8,
                  border: 'none',
                  background: l.employeeId === value ? 'var(--bg-subtle)' : 'transparent',
                  cursor: 'pointer',
                }}
                onMouseDown={(e) => {
                  e.preventDefault();
                  choose(l.employeeId);
                }}
              >
                <span style={{ display: 'block', fontWeight: 600, fontSize: 13.5, color: 'var(--text-main)' }}>
                  {l.fullName}
                </span>
                <span style={{ display: 'block', fontSize: 12, color: 'var(--text-soft)' }}>
                  {l.nidnOrNip ? `NIDN ${l.nidnOrNip}` : 'NIDN belum ada'}
                  {l.homebaseUnitName ? ` · ${l.homebaseUnitName}` : ''}
                </span>
              </button>
            ))
          )}
        </div>
      ) : null}
      {lecturers.length === 0 && emptyNote ? (
        <div style={{ fontSize: 12, color: 'var(--text-soft)', marginTop: 4 }}>{emptyNote}</div>
      ) : null}
    </div>
  );
}
