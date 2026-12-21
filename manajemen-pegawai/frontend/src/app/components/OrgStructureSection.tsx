'use client';

import { useMemo, useState } from 'react';
import {
  AssignmentWithEmployee,
  EmployeeProfile,
  ORG_UNIT_TYPES,
  OrgUnitDto,
  OrgUnitType,
  POSITION_CATEGORIES,
  PositionMasterDto,
} from '../types';
import {
  IconEdit,
  IconGitBranch,
  IconNetwork,
  IconPlus,
  IconPrinter,
  IconSearch,
  IconSparkles,
  IconTrash,
  IconUserCheck,
} from './SimpegIcons';
import { OrgChartDiagram } from './OrgChartDiagram';

interface OrgStructureSectionProps {
  orgUnits: OrgUnitDto[];
  employees: EmployeeProfile[];
  positions: PositionMasterDto[];
  allAssignments: AssignmentWithEmployee[];
  hrisApiBase: string;
  onOpenUnitModal: (mode: 'create' | 'edit', unit?: OrgUnitDto, presetParent?: OrgUnitDto) => void;
  onOpenAutoGenerate: () => void;
  onDeleteUnit: (unit: OrgUnitDto) => void;
  onOpenQuickAssign: (opts: { unit?: OrgUnitDto; positionCode?: string }) => void;
  onPrintSk: (employee: EmployeeProfile, claim: AssignmentWithEmployee) => void;
  onRevokeSk: (employeeId: string, assignmentId?: string) => void;
  onSelectEmployee: (employeeId: string) => void;
}

const UNIT_BADGE_STYLE: Record<OrgUnitType, string> = {
  UNIVERSITAS: 'badge-info',
  REKTORAT: 'badge-success',
  BIRO: 'badge-info',
  BAGIAN: 'badge-warning',
  SUBBAGIAN: 'badge-neutral',
  FAKULTAS: 'badge-success',
  PRODI: 'badge-info',
  LEMBAGA: 'badge-warning',
  UNIT: 'badge-neutral',
};

export function OrgStructureSection({
  orgUnits,
  employees,
  positions,
  allAssignments,
  hrisApiBase,
  onOpenUnitModal,
  onOpenAutoGenerate,
  onDeleteUnit,
  onOpenQuickAssign,
  onPrintSk,
  onRevokeSk,
  onSelectEmployee,
}: OrgStructureSectionProps) {
  const [viewMode, setViewMode] = useState<'chart' | 'tree' | 'matrix'>('chart');
  const [unitFilter, setUnitFilter] = useState<'ALL' | OrgUnitType>('ALL');
  const [searchTerm, setSearchTerm] = useState('');

  const structuralPositions = useMemo(
    () => positions.filter((p) => p.isStructural),
    [positions],
  );

  const unitByCode = useMemo(() => {
    const map = new Map<string, OrgUnitDto>();
    for (const u of orgUnits) map.set(u.code, u);
    return map;
  }, [orgUnits]);

  const childrenByParentCode = useMemo(() => {
    const map = new Map<string, OrgUnitDto[]>();
    for (const u of orgUnits) {
      const key = u.parentCode && unitByCode.has(u.parentCode) ? u.parentCode : '__ROOT__';
      const arr = map.get(key) ?? [];
      arr.push(u);
      map.set(key, arr);
    }
    return map;
  }, [orgUnits, unitByCode]);

  const filteredFlatUnits = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return orgUnits.filter((u) => {
      if (unitFilter !== 'ALL' && u.unitType !== unitFilter) return false;
      if (!q) return true;
      const unitOfficials = allAssignments.filter(
        (a) => a.scopeUnitId === u.code || a.scopeUnitName === u.name,
      );
      return (
        u.name.toLowerCase().includes(q) ||
        u.code.toLowerCase().includes(q) ||
        (u.description ?? '').toLowerCase().includes(q) ||
        unitOfficials.some(
          (o) =>
            o.employeeName.toLowerCase().includes(q) ||
            o.positionName.toLowerCase().includes(q),
        )
      );
    });
  }, [orgUnits, unitFilter, searchTerm, allAssignments]);

  function getSuggestedPositionCode(unitType: OrgUnitType): string | undefined {
    switch (unitType) {
      case 'REKTORAT':
      case 'UNIVERSITAS':
        return 'JAB_REKTOR';
      case 'BIRO':
        return 'JAB_KABIRO';
      case 'BAGIAN':
        return 'JAB_KABAG';
      case 'SUBBAGIAN':
        return 'JAB_KASUBAG';
      case 'FAKULTAS':
        return 'JAB_DEKAN';
      case 'PRODI':
        return 'JAB_KAPRODI';
      case 'LEMBAGA':
        return 'JAB_KETUA_LPM';
      case 'UNIT':
        return 'JAB_KEPALA_UNIT';
      default:
        return undefined;
    }
  }

  function renderUnitCard(unit: OrgUnitDto, recursive: boolean, depth = 0) {
    const members = employees.filter((e) => e.homebaseUnitCode === unit.code);
    const officials = allAssignments.filter(
      (a) => a.scopeUnitId === unit.code || a.scopeUnitName === unit.name,
    );
    const children = recursive ? childrenByParentCode.get(unit.code) ?? [] : [];

    return (
      <div key={unit.id} className="org-tree-branch">
        <article className="org-node-card">
          <div className="card-header" style={{ marginBottom: 10 }}>
            <div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                <span className={`badge ${UNIT_BADGE_STYLE[unit.unitType] ?? 'badge-neutral'}`}>
                  {unit.unitType}
                </span>
                <code>{unit.code}</code>
                {unit.parentName && (
                  <span style={{ fontSize: 12, color: 'var(--text-soft)' }}>
                    Induk: {unit.parentName}
                  </span>
                )}
              </div>
              <h3 className="card-title" style={{ marginTop: 6, fontSize: depth === 0 ? 17 : 15.5 }}>
                {unit.name}
              </h3>
              {unit.description && (
                <p style={{ margin: '3px 0 0', fontSize: 12.5, color: 'var(--text-soft)' }}>
                  {unit.description}
                </p>
              )}
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
              <span className="badge badge-neutral">{members.length} Pegawai Homebase</span>
              <button
                type="button"
                className="btn btn-primary btn-sm"
                onClick={() =>
                  onOpenQuickAssign({
                    unit,
                    positionCode: getSuggestedPositionCode(unit.unitType),
                  })
                }
              >
                <IconUserCheck size={14} /> Tugaskan Pejabat
              </button>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => onOpenUnitModal('create', undefined, unit)}
              >
                <IconPlus size={14} /> Sub-Unit
              </button>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => onOpenUnitModal('edit', unit)}
                aria-label={`Ubah ${unit.name}`}
              >
                <IconEdit size={14} />
              </button>
              {unit.code !== 'UNIV' && (
                <button
                  type="button"
                  className="btn btn-danger-outline btn-sm"
                  onClick={() => onDeleteUnit(unit)}
                  aria-label={`Hapus ${unit.name}`}
                >
                  <IconTrash size={14} />
                </button>
              )}
            </div>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            <div style={{ fontSize: 12.5, fontWeight: 600, color: 'var(--text-muted)' }}>
              Pejabat Struktural & Penugasan SK Aktif ({officials.length}):
            </div>
            {officials.length === 0 ? (
              <div
                style={{
                  fontSize: 12.5,
                  color: 'var(--text-soft)',
                  padding: '8px 12px',
                  borderRadius: 10,
                  border: '1px dashed var(--border)',
                  background: '#f8fafc',
                }}
              >
                Belum ada pejabat SK aktif pada unit ini. Klik <strong>Tugaskan Pejabat</strong> untuk
                menetapkan pimpinan/koordinator unit.
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                {officials.map((o, idx) => (
                  <div key={`${o.assignmentId ?? o.skNumber}-${idx}`} className="org-official-chip">
                    <div>
                      <button
                        type="button"
                        onClick={() => onSelectEmployee(o.employeeId)}
                        style={{
                          background: 'transparent',
                          border: 0,
                          padding: 0,
                          font: 'inherit',
                          fontWeight: 700,
                          color: 'var(--primary)',
                          cursor: 'pointer',
                          textAlign: 'left',
                        }}
                      >
                        {o.employeeName}
                      </button>{' '}
                      — <strong>{o.positionName}</strong>{' '}
                      <span className="badge badge-info">{o.roleCode}</span>{' '}
                      <code>{o.skNumber}</code>
                    </div>
                    <div style={{ display: 'flex', gap: 6 }}>
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        onClick={() => onPrintSk(o.employee, o)}
                      >
                        <IconPrinter size={13} /> SK
                      </button>
                      {o.assignmentId && (
                        <button
                          type="button"
                          className="btn btn-danger-outline btn-sm"
                          onClick={() => onRevokeSk(o.employeeId, o.assignmentId)}
                        >
                          Cabut
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </article>

        {children.length > 0 && (
          <div className="org-tree-children">
            {children.map((child) => renderUnitCard(child, true, depth + 1))}
          </div>
        )}
      </div>
    );
  }

  const rootUnits = childrenByParentCode.get('__ROOT__') ?? [];
  const isFiltered = unitFilter !== 'ALL' || searchTerm.trim().length > 0;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
      <section className="card no-print" style={{ padding: '18px 22px' }}>
        <div className="toolbar" style={{ marginBottom: 0 }}>
          <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap', flex: 1 }}>
            <div className="pill-tabs" style={{ width: 'auto' }}>
              <button
                type="button"
                className={`pill-tab ${viewMode === 'chart' ? 'active' : ''}`}
                onClick={() => setViewMode('chart')}
              >
                <IconNetwork size={14} /> Bagan Visual Otomatis
              </button>
              <button
                type="button"
                className={`pill-tab ${viewMode === 'tree' ? 'active' : ''}`}
                onClick={() => setViewMode('tree')}
              >
                <IconGitBranch size={14} /> Daftar Hierarki
              </button>
              <button
                type="button"
                className={`pill-tab ${viewMode === 'matrix' ? 'active' : ''}`}
                onClick={() => setViewMode('matrix')}
              >
                <IconUserCheck size={14} /> Matriks Jabatan
              </button>
            </div>

            {viewMode === 'tree' && (
              <>
                <div className="search-box" style={{ minWidth: 220, maxWidth: 320 }}>
                  <IconSearch />
                  <input
                    value={searchTerm}
                    onChange={(e) => setSearchTerm(e.target.value)}
                    placeholder="Cari biro, bagian, prodi, atau pejabat..."
                  />
                </div>
                <select
                  className="select"
                  value={unitFilter}
                  onChange={(e) => setUnitFilter(e.target.value as 'ALL' | OrgUnitType)}
                >
                  <option value="ALL">Semua Level Unit</option>
                  {ORG_UNIT_TYPES.map((t) => (
                    <option key={t.value} value={t.value}>
                      {t.label}
                    </option>
                  ))}
                </select>
              </>
            )}
          </div>

          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={onOpenAutoGenerate}
            >
              <IconSparkles size={14} /> Buat Struktur Otomatis
            </button>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => onOpenQuickAssign({})}
            >
              <IconUserCheck size={14} /> Tugaskan Pejabat
            </button>
            <button
              type="button"
              className="btn btn-primary btn-sm"
              onClick={() => onOpenUnitModal('create')}
            >
              <IconPlus size={14} /> Tambah Unit
            </button>
          </div>
        </div>
      </section>

      {viewMode === 'chart' ? (
        <OrgChartDiagram
          orgUnits={orgUnits}
          employees={employees}
          allAssignments={allAssignments}
          hrisApiBase={hrisApiBase}
          onOpenQuickAssign={onOpenQuickAssign}
          onOpenUnitModal={onOpenUnitModal}
          onSelectEmployee={onSelectEmployee}
          onPrintSk={onPrintSk}
          getSuggestedPositionCode={getSuggestedPositionCode}
        />
      ) : viewMode === 'tree' ? (
        <section className="org-tree-branch">
          {isFiltered ? (
            filteredFlatUnits.length === 0 ? (
              <div className="card" style={{ color: 'var(--text-soft)' }}>
                Tidak ada unit organisasi atau pejabat yang sesuai dengan filter.
              </div>
            ) : (
              filteredFlatUnits.map((unit) => renderUnitCard(unit, false, 0))
            )
          ) : (
            rootUnits.map((root) => renderUnitCard(root, true, 0))
          )}
        </section>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
          {POSITION_CATEGORIES.filter((c) => c.code !== 'FUNGSIONAL').map((cat) => {
            const catPositions = structuralPositions.filter(
              (p) => (p.category ?? 'LEMBAGA_UNIT') === cat.code,
            );
            if (catPositions.length === 0) return null;
            return (
              <section key={cat.code} className="card">
                <div className="card-header">
                  <h2 className="card-title">{cat.label}</h2>
                  <span className="badge badge-info">{catPositions.length} Jabatan</span>
                </div>
                <div className="grid-2">
                  {catPositions.map((pos) => {
                    const holders = allAssignments.filter((a) => a.positionCode === pos.code);
                    const isVacant = holders.length === 0;
                    return (
                      <div key={pos.id} className={`slot-card ${isVacant ? 'vacant' : ''}`}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, alignItems: 'flex-start' }}>
                          <div>
                            <div style={{ fontWeight: 700, fontSize: 15 }}>{pos.name}</div>
                            <div style={{ fontSize: 12, color: 'var(--text-soft)', marginTop: 2 }}>
                              <code>{pos.code}</code> · Role: <strong>{pos.defaultRoleCode ?? '-'}</strong> ·
                              Cakupan: {pos.defaultScopeType ?? 'UNIT'}
                              {pos.parentPositionCode ? ` · Lapor ke: ${pos.parentPositionCode}` : ''}
                            </div>
                          </div>
                          <span className={`badge ${isVacant ? 'badge-warning' : 'badge-success'}`}>
                            {isVacant ? 'Kosong / Vacant' : `${holders.length} Pejabat`}
                          </span>
                        </div>

                        {pos.authoritySummary && (
                          <div style={{ fontSize: 12.5, color: 'var(--text-muted)' }}>
                            {pos.authoritySummary}
                          </div>
                        )}

                        {holders.length > 0 && (
                          <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                            {holders.map((h, i) => (
                              <div key={`${h.assignmentId ?? h.skNumber}-${i}`} className="org-official-chip">
                                <div>
                                  <strong>{h.employeeName}</strong> ({h.scopeUnitName}) ·{' '}
                                  <code>{h.skNumber}</code>
                                </div>
                                <div style={{ display: 'flex', gap: 6 }}>
                                  <button
                                    type="button"
                                    className="btn btn-secondary btn-sm"
                                    onClick={() => onPrintSk(h.employee, h)}
                                  >
                                    <IconPrinter size={13} /> SK
                                  </button>
                                  {h.assignmentId && (
                                    <button
                                      type="button"
                                      className="btn btn-danger-outline btn-sm"
                                      onClick={() => onRevokeSk(h.employeeId, h.assignmentId)}
                                    >
                                      Cabut
                                    </button>
                                  )}
                                </div>
                              </div>
                            ))}
                          </div>
                        )}

                        <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 'auto' }}>
                          <button
                            type="button"
                            className="btn btn-primary btn-sm"
                            onClick={() => onOpenQuickAssign({ positionCode: pos.code })}
                          >
                            <IconUserCheck size={14} />{' '}
                            {isVacant ? 'Isi Jabatan Ini' : 'Tambah Penugasan Unit Lain'}
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </section>
            );
          })}
        </div>
      )}
    </div>
  );
}
