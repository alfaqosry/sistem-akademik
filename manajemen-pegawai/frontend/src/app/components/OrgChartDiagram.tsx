'use client';

import React, { useMemo, useState } from 'react';
import {
  AssignmentWithEmployee,
  EmployeeProfile,
  OrgUnitDto,
  OrgUnitType,
} from '../types';
import {
  IconChevronDown,
  IconChevronRight,
  IconDownload,
  IconPlus,
  IconPrinter,
  IconUserCheck,
} from './SimpegIcons';

interface OrgChartDiagramProps {
  orgUnits: OrgUnitDto[];
  employees: EmployeeProfile[];
  allAssignments: AssignmentWithEmployee[];
  hrisApiBase: string;
  onOpenQuickAssign: (opts: { unit?: OrgUnitDto; positionCode?: string }) => void;
  onOpenUnitModal: (mode: 'create' | 'edit', unit?: OrgUnitDto, presetParent?: OrgUnitDto) => void;
  onSelectEmployee: (employeeId: string) => void;
  onPrintSk: (employee: EmployeeProfile, claim: AssignmentWithEmployee) => void;
  getSuggestedPositionCode: (unitType: OrgUnitType) => string | undefined;
}

const UNIT_COLOR_META: Record<
  OrgUnitType,
  { headerBg: string; headerText: string; border: string; label: string }
> = {
  UNIVERSITAS: {
    headerBg: '#064e3b',
    headerText: '#ffffff',
    border: '#059669',
    label: 'Universitas',
  },
  REKTORAT: {
    headerBg: '#312e81',
    headerText: '#ffffff',
    border: '#4f46e5',
    label: 'Rektorat',
  },
  BIRO: {
    headerBg: '#0369a1',
    headerText: '#ffffff',
    border: '#0284c7',
    label: 'Biro',
  },
  BAGIAN: {
    headerBg: '#b45309',
    headerText: '#ffffff',
    border: '#d97706',
    label: 'Bagian',
  },
  SUBBAGIAN: {
    headerBg: '#475569',
    headerText: '#ffffff',
    border: '#64748b',
    label: 'Subbagian',
  },
  FAKULTAS: {
    headerBg: '#047857',
    headerText: '#ffffff',
    border: '#10b981',
    label: 'Fakultas',
  },
  PRODI: {
    headerBg: '#0f766e',
    headerText: '#ffffff',
    border: '#14b8a6',
    label: 'Program Studi',
  },
  LEMBAGA: {
    headerBg: '#6d28d9',
    headerText: '#ffffff',
    border: '#8b5cf6',
    label: 'Lembaga',
  },
  UNIT: {
    headerBg: '#0e7490',
    headerText: '#ffffff',
    border: '#06b6d4',
    label: 'Unit / UPT',
  },
};

interface TreeNode {
  unit: OrgUnitDto;
  officials: AssignmentWithEmployee[];
  homebaseCount: number;
  children: TreeNode[];
}

interface LayoutBox {
  node: TreeNode;
  x: number;
  y: number;
  width: number;
  height: number;
  children: LayoutBox[];
}

function escapeXml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function wrapLines(text: string, maxChars: number, maxLines = 2): string[] {
  const words = text.trim().split(/\s+/);
  const lines: string[] = [];
  let current = '';
  for (const w of words) {
    const candidate = current ? `${current} ${w}` : w;
    if (candidate.length <= maxChars) {
      current = candidate;
    } else {
      if (current) lines.push(current);
      current = w;
      if (lines.length >= maxLines) break;
    }
  }
  if (current && lines.length < maxLines) {
    lines.push(current);
  }
  if (lines.length === maxLines && words.join(' ').length > lines.join(' ').length) {
    lines[maxLines - 1] = `${lines[maxLines - 1].slice(0, Math.max(3, maxChars - 1))}…`;
  }
  return lines;
}

function measureBoxHeight(node: TreeNode): number {
  const nameLines = wrapLines(node.unit.name, 26, 2).length;
  const officialRows = Math.max(1, Math.min(3, node.officials.length));
  return 34 + nameLines * 15 + 10 + officialRows * 28 + 14;
}

function buildOrgSvgContent(roots: TreeNode[], title: string): {
  svg: string;
  width: number;
  height: number;
} {
  const NODE_W = 210;
  const H_GAP = 22;
  const V_GAP = 42;
  const PADDING = 28;
  const HEADER_H = 66;

  function computeSubtreeWidth(node: TreeNode): number {
    if (node.children.length === 0) return NODE_W;
    const childrenW =
      node.children.reduce((sum, c) => sum + computeSubtreeWidth(c), 0) +
      H_GAP * (node.children.length - 1);
    return Math.max(NODE_W, childrenW);
  }

  function layoutNode(node: TreeNode, leftX: number, topY: number): { box: LayoutBox; maxY: number } {
    const subW = computeSubtreeWidth(node);
    const boxH = measureBoxHeight(node);
    const boxX = leftX + (subW - NODE_W) / 2;

    const childStartY = topY + boxH + V_GAP;
    let cursorX = leftX;
    let maxY = topY + boxH;
    const childBoxes: LayoutBox[] = [];

    const totalChildrenW =
      node.children.length > 0
        ? node.children.reduce((sum, c) => sum + computeSubtreeWidth(c), 0) +
          H_GAP * (node.children.length - 1)
        : 0;
    if (totalChildrenW < subW) {
      cursorX += (subW - totalChildrenW) / 2;
    }

    for (const child of node.children) {
      const cw = computeSubtreeWidth(child);
      const res = layoutNode(child, cursorX, childStartY);
      childBoxes.push(res.box);
      if (res.maxY > maxY) maxY = res.maxY;
      cursorX += cw + H_GAP;
    }

    return {
      box: { node, x: boxX, y: topY, width: NODE_W, height: boxH, children: childBoxes },
      maxY,
    };
  }

  let cursorX = PADDING;
  let globalMaxY = PADDING + HEADER_H;
  const rootBoxes: LayoutBox[] = [];

  for (const r of roots) {
    const rw = computeSubtreeWidth(r);
    const res = layoutNode(r, cursorX, PADDING + HEADER_H);
    rootBoxes.push(res.box);
    if (res.maxY > globalMaxY) globalMaxY = res.maxY;
    cursorX += rw + H_GAP * 2;
  }

  const totalW = Math.max(900, cursorX - H_GAP * 2 + PADDING);
  const totalH = globalMaxY + PADDING;

  const linesSvg: string[] = [];
  const boxesSvg: string[] = [];

  function renderBoxSvg(b: LayoutBox) {
    const color = UNIT_COLOR_META[b.node.unit.unitType] ?? UNIT_COLOR_META.UNIT;
    const cx = b.x + b.width / 2;
    const bottomY = b.y + b.height;

    if (b.children.length > 0) {
      const midY = bottomY + V_GAP / 2;
      linesSvg.push(
        `<line x1="${cx}" y1="${bottomY}" x2="${cx}" y2="${midY}" stroke="#94a3b8" stroke-width="2" />`,
      );
      if (b.children.length > 1) {
        const firstCx = b.children[0].x + b.children[0].width / 2;
        const lastCx =
          b.children[b.children.length - 1].x + b.children[b.children.length - 1].width / 2;
        linesSvg.push(
          `<line x1="${firstCx}" y1="${midY}" x2="${lastCx}" y2="${midY}" stroke="#94a3b8" stroke-width="2" />`,
        );
      }
      for (const ch of b.children) {
        const chCx = ch.x + ch.width / 2;
        linesSvg.push(
          `<line x1="${chCx}" y1="${midY}" x2="${chCx}" y2="${ch.y}" stroke="#94a3b8" stroke-width="2" />`,
        );
        renderBoxSvg(ch);
      }
    }

    const nameLines = wrapLines(b.node.unit.name, 26, 2);
    const nameBlock = nameLines
      .map(
        (ln, i) =>
          `<text x="${b.x + 10}" y="${b.y + 42 + i * 15}" font-size="11.5" font-weight="700" fill="#0f172a">${escapeXml(ln)}</text>`,
      )
      .join('');

    const offStartY = b.y + 34 + nameLines.length * 15 + 10;
    const officialsToDraw = b.node.officials.slice(0, 3);
    const officialsSvg =
      officialsToDraw.length === 0
        ? `<rect x="${b.x + 8}" y="${offStartY}" width="${b.width - 16}" height="22" rx="5" fill="#f8fafc" stroke="#cbd5e1" stroke-dasharray="3 2" />
           <text x="${b.x + b.width / 2}" y="${offStartY + 14.5}" text-anchor="middle" font-size="9.5" fill="#64748b">Jabatan Belum Terisi</text>`
        : officialsToDraw
            .map((off, idx) => {
              const oy = offStartY + idx * 28;
              const empLabel = wrapLines(off.employeeName, 27, 1)[0] ?? off.employeeName;
              const posLabel = wrapLines(off.positionName, 29, 1)[0] ?? off.positionName;
              return `<rect x="${b.x + 8}" y="${oy}" width="${b.width - 16}" height="24" rx="5" fill="#f1f5f9" />
                      <text x="${b.x + 13}" y="${oy + 10.5}" font-size="9.5" font-weight="700" fill="#0f172a">${escapeXml(empLabel)}</text>
                      <text x="${b.x + 13}" y="${oy + 20.5}" font-size="8.5" fill="#475569">${escapeXml(posLabel)}</text>`;
            })
            .join('');

    boxesSvg.push(`
      <g>
        <rect x="${b.x}" y="${b.y}" width="${b.width}" height="${b.height}" rx="9" fill="#ffffff" stroke="${color.border}" stroke-width="1.6" />
        <path d="M ${b.x + 9} ${b.y} H ${b.x + b.width - 9} Q ${b.x + b.width} ${b.y} ${b.x + b.width} ${b.y + 9} V ${b.y + 24} H ${b.x} V ${b.y + 9} Q ${b.x} ${b.y} ${b.x + 9} ${b.y} Z" fill="${color.headerBg}" />
        <text x="${b.x + 10}" y="${b.y + 15.5}" font-size="9" font-weight="700" fill="${color.headerText}">${escapeXml(color.label.toUpperCase())} · ${escapeXml(b.node.unit.code)}</text>
        <text x="${b.x + b.width - 10}" y="${b.y + 15.5}" text-anchor="end" font-size="8.5" fill="#e2e8f0">${b.node.homebaseCount} SDM</text>
        ${nameBlock}
        ${officialsSvg}
      </g>
    `);
  }

  for (const rb of rootBoxes) {
    renderBoxSvg(rb);
  }

  const dateText = new Date().toLocaleDateString('id-ID', {
    day: '2-digit',
    month: 'long',
    year: 'numeric',
  });

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${totalW} ${totalH}" width="${totalW}" height="${totalH}" style="font-family: 'Plus Jakarta Sans', Arial, sans-serif; background: #ffffff;">
    <rect width="100%" height="100%" fill="#ffffff" />
    <text x="${totalW / 2}" y="30" text-anchor="middle" font-size="16" font-weight="800" fill="#0f172a">${escapeXml(title.toUpperCase())}</text>
    <text x="${totalW / 2}" y="48" text-anchor="middle" font-size="10.5" fill="#475569">Bagan Struktur Organisasi Otomatis · Dicetak pada ${escapeXml(dateText)}</text>
    <line x1="${PADDING}" y1="58" x2="${totalW - PADDING}" y2="58" stroke="#e2e8f0" stroke-width="1.5" />
    ${linesSvg.join('\n')}
    ${boxesSvg.join('\n')}
  </svg>`;

  return { svg, width: totalW, height: totalH };
}

export function OrgChartDiagram({
  orgUnits,
  employees,
  allAssignments,
  hrisApiBase,
  onOpenQuickAssign,
  onOpenUnitModal,
  onSelectEmployee,
  onPrintSk,
  getSuggestedPositionCode,
}: OrgChartDiagramProps) {
  const [focusRootCode, setFocusRootCode] = useState<string>('__AUTO__');
  const [showSubbagian, setShowSubbagian] = useState(true);
  const [zoomPct, setZoomPct] = useState<number>(90);
  const [collapsedCodes, setCollapsedCodes] = useState<Record<string, boolean>>({});
  const [isPrintingChart, setIsPrintingChart] = useState(false);

  const visibleUnits = useMemo(
    () => (showSubbagian ? orgUnits : orgUnits.filter((u) => u.unitType !== 'SUBBAGIAN')),
    [orgUnits, showSubbagian],
  );

  const unitMap = useMemo(() => {
    const map = new Map<string, OrgUnitDto>();
    for (const u of visibleUnits) map.set(u.code, u);
    return map;
  }, [visibleUnits]);

  const childrenMap = useMemo(() => {
    const map = new Map<string, OrgUnitDto[]>();
    for (const u of visibleUnits) {
      const key = u.parentCode && unitMap.has(u.parentCode) ? u.parentCode : '__ROOT__';
      const list = map.get(key) ?? [];
      list.push(u);
      map.set(key, list);
    }
    return map;
  }, [visibleUnits, unitMap]);

  const treeRoots = useMemo<TreeNode[]>(() => {
    function buildNode(unit: OrgUnitDto, respectCollapse: boolean): TreeNode {
      const officials = allAssignments.filter(
        (a) => a.scopeUnitId === unit.code || a.scopeUnitName === unit.name,
      );
      const homebaseCount = employees.filter((e) => e.homebaseUnitCode === unit.code).length;
      const rawChildren =
        respectCollapse && collapsedCodes[unit.code] ? [] : childrenMap.get(unit.code) ?? [];
      return {
        unit,
        officials,
        homebaseCount,
        children: rawChildren.map((c) => buildNode(c, respectCollapse)),
      };
    }

    if (focusRootCode !== '__AUTO__' && unitMap.has(focusRootCode)) {
      return [buildNode(unitMap.get(focusRootCode)!, true)];
    }
    const roots = childrenMap.get('__ROOT__') ?? [];
    return roots.map((r) => buildNode(r, true));
  }, [focusRootCode, unitMap, childrenMap, allAssignments, employees, collapsedCodes]);

  const rootTitle = useMemo(() => {
    if (focusRootCode !== '__AUTO__' && unitMap.has(focusRootCode)) {
      return `Struktur Organisasi ${unitMap.get(focusRootCode)!.name}`;
    }
    const univ = orgUnits.find((u) => u.unitType === 'UNIVERSITAS');
    return univ ? `Struktur Organisasi ${univ.name}` : 'Struktur Organisasi Kampus';
  }, [focusRootCode, unitMap, orgUnits]);

  const svgExport = useMemo(() => buildOrgSvgContent(treeRoots, rootTitle), [treeRoots, rootTitle]);

  function toggleCollapse(code: string) {
    setCollapsedCodes((prev) => ({ ...prev, [code]: !prev[code] }));
  }

  function handleDownloadSvg() {
    const blob = new Blob([svgExport.svg], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `struktur-organisasi-${focusRootCode === '__AUTO__' ? 'kampus' : focusRootCode.toLowerCase()}.svg`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  }

  function handlePrintChart() {
    setIsPrintingChart(true);
    setTimeout(() => {
      window.print();
      setTimeout(() => setIsPrintingChart(false), 300);
    }, 100);
  }

  function renderTreeBranch(node: TreeNode) {
    const { unit, officials, homebaseCount, children } = node;
    const rawChildCount = (childrenMap.get(unit.code) ?? []).length;
    const isCollapsed = Boolean(collapsedCodes[unit.code]);
    const color = UNIT_COLOR_META[unit.unitType] ?? UNIT_COLOR_META.UNIT;

    return (
      <li key={unit.id}>
        <div className="oc-node" style={{ borderColor: color.border }}>
          <div className="oc-node-head" style={{ background: color.headerBg, color: color.headerText }}>
            <span>
              {color.label.toUpperCase()} · {unit.code}
            </span>
            <span className="oc-sdm-pill">{homebaseCount} SDM</span>
          </div>

          <div className="oc-node-body">
            <div className="oc-unit-name">{unit.name}</div>

            {officials.length === 0 ? (
              <button
                type="button"
                className="oc-vacant-btn"
                onClick={() =>
                  onOpenQuickAssign({
                    unit,
                    positionCode: getSuggestedPositionCode(unit.unitType),
                  })
                }
              >
                <IconUserCheck size={12} /> Belum ada pejabat — Tugaskan
              </button>
            ) : (
              <div className="oc-officials-list">
                {officials.map((off, idx) => {
                  const initials = off.employeeName
                    .split(/\s+/)
                    .filter((w) => !/^(Prof\.|Dr\.|Ir\.|H\.|Hj\.|M\..*|S\..*)$/i.test(w))
                    .slice(0, 2)
                    .map((w) => w[0]?.toUpperCase() ?? '')
                    .join('') || 'PG';

                  return (
                    <div key={`${off.assignmentId ?? off.skNumber}-${idx}`} className="oc-official-row">
                      <div className="oc-mini-avatar">
                        {off.employee.photoDocumentId ? (
                          <img
                            src={`${hrisApiBase}/api/v1/employees/${off.employeeId}/documents/${off.employee.photoDocumentId}/file`}
                            alt={off.employeeName}
                          />
                        ) : (
                          initials
                        )}
                      </div>
                      <div className="oc-official-info">
                        <button
                          type="button"
                          className="oc-official-name"
                          onClick={() => onSelectEmployee(off.employeeId)}
                          title="Buka profil & SK pegawai"
                        >
                          {off.employeeName}
                        </button>
                        <div className="oc-official-pos">{off.positionName}</div>
                      </div>
                      <button
                        type="button"
                        className="oc-sk-icon"
                        onClick={() => onPrintSk(off.employee, off)}
                        title={`Cetak SK ${off.skNumber}`}
                        aria-label={`Cetak SK ${off.skNumber}`}
                      >
                        <IconPrinter size={12} />
                      </button>
                    </div>
                  );
                })}
              </div>
            )}

            <div className="oc-node-actions">
              <button
                type="button"
                className="oc-mini-btn"
                onClick={() =>
                  onOpenQuickAssign({
                    unit,
                    positionCode: getSuggestedPositionCode(unit.unitType),
                  })
                }
                title="Tugaskan pejabat pada unit ini"
              >
                <IconUserCheck size={11} /> Pejabat
              </button>
              <button
                type="button"
                className="oc-mini-btn"
                onClick={() => onOpenUnitModal('create', undefined, unit)}
                title="Tambah sub-unit di bawah unit ini"
              >
                <IconPlus size={11} /> Sub
              </button>
              {rawChildCount > 0 && (
                <button
                  type="button"
                  className="oc-mini-btn"
                  onClick={() => toggleCollapse(unit.code)}
                  title={isCollapsed ? 'Tampilkan cabang' : 'Lipat cabang'}
                >
                  {isCollapsed ? <IconChevronRight size={11} /> : <IconChevronDown size={11} />}
                  {isCollapsed ? `+${rawChildCount}` : rawChildCount}
                </button>
              )}
            </div>
          </div>
        </div>

        {children.length > 0 && <ul>{children.map((ch) => renderTreeBranch(ch))}</ul>}
      </li>
    );
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      <section className="card no-print" style={{ padding: '14px 18px' }}>
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: 12,
            flexWrap: 'wrap',
          }}
        >
          <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
            <label style={{ fontSize: 12.5, fontWeight: 600, color: 'var(--text-muted)' }}>
              Fokus Cabang:
            </label>
            <select
              className="select"
              value={focusRootCode}
              onChange={(e) => setFocusRootCode(e.target.value)}
            >
              <option value="__AUTO__">Semua Struktur Kampus (Dari Puncak)</option>
              {visibleUnits.map((u) => (
                <option key={u.id} value={u.code}>
                  [{u.unitType}] {u.name}
                </option>
              ))}
            </select>

            <label
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 6,
                fontSize: 12.5,
                color: 'var(--text-muted)',
                cursor: 'pointer',
              }}
            >
              <input
                type="checkbox"
                checked={showSubbagian}
                onChange={(e) => setShowSubbagian(e.target.checked)}
              />
              Tampilkan Subbagian
            </label>

            <div className="pill-tabs" style={{ width: 'auto', padding: 2 }}>
              {[70, 85, 100].map((pct) => (
                <button
                  key={pct}
                  type="button"
                  className={`pill-tab ${zoomPct === pct ? 'active' : ''}`}
                  style={{ padding: '5px 9px', fontSize: 12 }}
                  onClick={() => setZoomPct(pct)}
                >
                  {pct}%
                </button>
              ))}
            </div>
          </div>

          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => setCollapsedCodes({})}
            >
              Buka Semua Cabang
            </button>
            <button type="button" className="btn btn-secondary btn-sm" onClick={handleDownloadSvg}>
              <IconDownload size={14} /> Unduh Bagan (SVG)
            </button>
            <button type="button" className="btn btn-primary btn-sm" onClick={handlePrintChart}>
              <IconPrinter size={14} /> Cetak Bagan / PDF
            </button>
          </div>
        </div>
      </section>

      {/* Bagan Visual Interaktif di Layar */}
      <section className="card no-print" style={{ padding: 18 }}>
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: 10,
            flexWrap: 'wrap',
            marginBottom: 12,
          }}
        >
          <div>
            <h2 className="card-title" style={{ margin: 0 }}>
              {rootTitle}
            </h2>
            <p style={{ margin: '2px 0 0', fontSize: 12.5, color: 'var(--text-soft)' }}>
              Bagan dibuat otomatis dari hierarki unit &amp; SK aktif ({visibleUnits.length} unit,{' '}
              {allAssignments.length} penugasan SK). Klik nama pejabat untuk membuka berkas &amp; SK.
            </p>
          </div>
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            {(['REKTORAT', 'BIRO', 'BAGIAN', 'SUBBAGIAN', 'FAKULTAS', 'PRODI', 'LEMBAGA', 'UNIT'] as OrgUnitType[]).map(
              (ut) => (
                <span
                  key={ut}
                  style={{
                    fontSize: 11,
                    fontWeight: 600,
                    padding: '3px 8px',
                    borderRadius: 999,
                    background: UNIT_COLOR_META[ut].headerBg,
                    color: UNIT_COLOR_META[ut].headerText,
                  }}
                >
                  {UNIT_COLOR_META[ut].label}
                </span>
              ),
            )}
          </div>
        </div>

        <div className="oc-canvas-scroll">
          <div className="oc-tree" style={{ zoom: zoomPct / 100 }}>
            {treeRoots.length === 0 ? (
              <div style={{ color: 'var(--text-soft)', padding: 24 }}>
                Belum ada unit organisasi untuk digambarkan. Klik <strong>Buat Struktur Otomatis</strong>{' '}
                untuk membuat bagan kampus standar.
              </div>
            ) : (
              <ul>{treeRoots.map((root) => renderTreeBranch(root))}</ul>
            )}
          </div>
        </div>
      </section>

      {/* Lembar Cetak Bersih Khusus Bagan Organisasi (Tampil saat Cetak / Simpan PDF) */}
      {isPrintingChart && (
        <div className="overlay org-print-overlay">
          <div className="org-print-sheet">
            <div
              style={{
                width: '100%',
                background: '#ffffff',
              }}
              dangerouslySetInnerHTML={{ __html: svgExport.svg }}
            />
          </div>
        </div>
      )}
    </div>
  );
}
