import { Injectable } from '@nestjs/common';
import PDFDocument from 'pdfkit';

export interface KrsSheetForPdf {
  profile: {
    nim: string;
    fullName: string;
    advisorName?: string | null;
    studyProgramName: string;
    degreeLevel: string;
  };
  semester: { code: string; name: string; type: string };
  courses: Array<{
    courseCode: string;
    courseName: string;
    sks: number;
    className?: string | null;
    lecturerName?: string | null;
  }>;
  totalSks: number;
  institution?: { name: string; address: string | null } | null;
  facultyName?: string | null;
  programHeadName?: string | null;
  academicYearLabel?: string | null;
  semesterTypeLabel?: string | null;
  semesterNumber?: number | null;
  printedAtIso: string;
}

export interface KrsPhotoFile {
  buffer: Buffer;
  contentType?: string | null;
}

const MARGIN = 34;

const COLUMNS = [
  { label: 'NO', width: 20, align: 'center' as const },
  { label: 'KODE\nMATA KULIAH', width: 55, align: 'center' as const },
  { label: 'NAMA MATA KULIAH', width: 138, align: 'left' as const },
  { label: 'SKS', width: 24, align: 'center' as const },
  { label: 'PROGRAM', width: 40, align: 'center' as const },
  { label: 'DOSEN', width: 147, align: 'left' as const },
  { label: 'KELAS', width: 32, align: 'center' as const },
  { label: 'UMS', width: 35.5, align: 'center' as const },
  { label: 'UAS', width: 35.78, align: 'center' as const },
];

function fmtLongDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '-';
  return new Intl.DateTimeFormat('id-ID', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'Asia/Jakarta',
  }).format(d);
}

@Injectable()
export class KrsPdfService {
  /** Membuat lembar KRS resmi dalam format PDF A4 landscape, mengikuti formulir cetak kampus. */
  buildKrsPdf(sheet: KrsSheetForPdf, photo?: KrsPhotoFile | null): Promise<Buffer> {
    return new Promise((resolve, reject) => {
      try {
        const doc = new PDFDocument({
          size: 'A4',
          layout: 'landscape',
          margins: { top: MARGIN, bottom: MARGIN, left: MARGIN, right: MARGIN },
          autoFirstPage: true,
          info: {
            Title: `KRS ${sheet.profile.nim} ${sheet.semester.code}`,
            Author: sheet.institution?.name ?? 'SIAKAD',
          },
        });
        const chunks: Buffer[] = [];
        doc.on('data', (chunk: Buffer) => chunks.push(chunk));
        doc.on('end', () => resolve(Buffer.concat(chunks)));
        doc.on('error', (err: Error) => reject(err));
        this.render(doc, sheet, photo ?? null);
        doc.end();
      } catch (err) {
        reject(err);
      }
    });
  }

  private render(doc: PDFKit.PDFDocument, sheet: KrsSheetForPdf, photo: KrsPhotoFile | null): void {
    const pageWidth = doc.page.width;
    const contentWidth = pageWidth - MARGIN * 2;
    // Lebar kolom diskalakan agar tabel mengisi penuh halaman landscape.
    const baseWidth = COLUMNS.reduce((sum, col) => sum + col.width, 0);
    const colScale = contentWidth / baseWidth;
    const widths = COLUMNS.map((col) => col.width * colScale);
    const bottomLimit = doc.page.height - 96;
    let y = MARGIN;

    // Kop kampus dan foto mahasiswa (hanya bila foto sudah terverifikasi).
    let photoBottom = y;
    if (photo) {
      const pw = 74;
      const ph = 96;
      const px = pageWidth - MARGIN - pw;
      try {
        doc.image(photo.buffer, px, y, { cover: [pw, ph], align: 'center', valign: 'center' });
        doc.rect(px, y, pw, ph).lineWidth(0.7).stroke('#000');
        photoBottom = y + ph;
      } catch {
        photoBottom = y;
      }
    }

    const kampus = (sheet.institution?.name ?? '').toUpperCase();
    const fakultas = (sheet.facultyName ?? '').toUpperCase();
    let hy = y;
    if (kampus) {
      doc.font('Helvetica-Bold').fontSize(16).fillColor('#000')
        .text(kampus, MARGIN, hy, { width: contentWidth, align: 'center' });
      hy = doc.y + 1;
    }
    if (fakultas) {
      doc.font('Helvetica-Bold').fontSize(13.5)
        .text(fakultas, MARGIN, hy, { width: contentWidth, align: 'center' });
      hy = doc.y + 1;
    }
    doc.font('Helvetica-Bold').fontSize(12)
      .text('KARTU RENCANA STUDI', MARGIN, hy + 12, { width: contentWidth, align: 'center' });
    hy = doc.y;
    y = Math.max(hy + 6, photoBottom + 8);

    // Identitas mahasiswa dua kolom.
    const semesterType = sheet.semesterTypeLabel ?? sheet.semester.name.split(/\s+/).pop() ?? '';
    const tahunAkademik = `${sheet.academicYearLabel ?? '-'} ${semesterType}`.trim();
    const labelSemester = `${sheet.semesterNumber ?? '-'} - ${semesterType}`;
    const degree = sheet.profile.degreeLevel.toUpperCase();
    const prodi = `${degree} ${sheet.profile.studyProgramName.toUpperCase()} (${degree})`;
    const leftRows: Array<[string, string]> = [
      ['Nama Mahasiswa', sheet.profile.fullName.toUpperCase()],
      ['NIM', sheet.profile.nim],
      ['Penasehat Akademik', (sheet.profile.advisorName ?? '-').toUpperCase()],
    ];
    const rightRows: Array<[string, string]> = [
      ['Tahun Akademik', tahunAkademik],
      ['Semester', labelSemester],
      ['Prodi', prodi],
    ];
    const halfWidth = contentWidth / 2;
    const labelW = 100;
    const valueW = halfWidth - labelW - 10;
    const drawIdentity = (x: number, rows: Array<[string, string]>): number => {
      let ry = y;
      for (const [label, value] of rows) {
        doc.font('Helvetica').fontSize(9);
        doc.text(label, x, ry, { width: labelW, lineBreak: false });
        doc.text(':', x + labelW, ry, { lineBreak: false });
        doc.text(value, x + labelW + 8, ry, { width: valueW });
        ry += Math.max(13, doc.heightOfString(value, { width: valueW }) + 2);
      }
      return ry;
    };
    const leftEnd = drawIdentity(MARGIN, leftRows);
    const rightEnd = drawIdentity(MARGIN + halfWidth + 8, rightRows);
    y = Math.max(leftEnd, rightEnd) + 4;

    // Tabel mata kuliah.
    const colX: number[] = [0];
    for (const w of widths) colX.push(colX[colX.length - 1] + w);
    const headerTop = 30;
    const headerSub = 15;
    const headerH = headerTop + headerSub;
    const tableBottom = () => doc.page.height - MARGIN;

    const drawTableHeader = (top: number): void => {
      const left = MARGIN;
      doc.save().rect(left, top, contentWidth, headerH).fill('#f2f2f2').restore();
      doc.lineWidth(0.7).strokeColor('#000');

      // Garis luar dan garis vertikal kolom.
      doc.rect(left, top, contentWidth, headerH).stroke();
      for (let i = 1; i <= 6; i += 1) {
        doc.moveTo(left + colX[i], top).lineTo(left + colX[i], top + headerH).stroke();
      }
      doc.moveTo(left + colX[7], top).lineTo(left + colX[7], top + headerH).stroke();
      doc.moveTo(left + colX[8], top + headerTop).lineTo(left + colX[8], top + headerH).stroke();
      doc.moveTo(left + colX[7], top + headerTop).lineTo(left + colX[9], top + headerTop).stroke();

      const centered = (text: string, x: number, width: number, top: number, height: number, size: number): void => {
        doc.font('Helvetica-Bold').fontSize(size);
        const textH = doc.heightOfString(text, { width, align: 'center', lineGap: 0 });
        doc.text(text, x, top + Math.max(0, (height - textH) / 2), {
          width,
          align: 'center',
          lineGap: 0,
        });
      };

      for (let i = 0; i <= 6; i += 1) {
        centered(COLUMNS[i].label, left + colX[i] + 1, widths[i] - 2, top, headerH, i === 2 ? 7.5 : 7);
      }
      const examX = left + colX[7];
      const examW = colX[9] - colX[7];
      centered('TGL & PARAF\nPENGAWAS UJIAN', examX + 1, examW - 2, top, headerTop, 6.4);
      centered('UMS', left + colX[7] + 1, widths[7] - 2, top + headerTop, headerSub, 7);
      centered('UAS', left + colX[8] + 1, widths[8] - 2, top + headerTop, headerSub, 7);
    };

    drawTableHeader(y);
    y += headerH;

    const padX = 3;
    const padY = 3;
    for (let idx = 0; idx < sheet.courses.length; idx += 1) {
      const c = sheet.courses[idx];
      const name = c.courseName;
      const dosen = c.lecturerName ? `• ${c.lecturerName}` : '-';
      doc.font('Helvetica').fontSize(8.5);
      const hName = doc.heightOfString(name, { width: widths[2] - padX * 2 });
      const hDosen = doc.heightOfString(dosen, { width: widths[5] - padX * 2 });
      const rowH = Math.max(18, Math.max(hName, hDosen) + padY * 2);

      if (y + rowH > bottomLimit) {
        doc.addPage();
        y = MARGIN;
        drawTableHeader(y);
        y += headerH;
      }

      const left = MARGIN;
      doc.lineWidth(0.6).strokeColor('#000');
      doc.rect(left, y, contentWidth, rowH).stroke();
      for (let i = 1; i <= 8; i += 1) {
        doc.moveTo(left + colX[i], y).lineTo(left + colX[i], y + rowH).stroke();
      }

      const put = (colIdx: number, text: string, opts: { center?: boolean; bold?: boolean } = {}): void => {
        const col = COLUMNS[colIdx];
        doc.font(opts.bold ? 'Helvetica-Bold' : 'Helvetica').fontSize(8.5);
        const width = col.width - padX * 2;
        if (opts.center) {
          const textH = doc.heightOfString(text, { width, align: 'center' });
          doc.text(text, left + colX[colIdx] + padX, y + Math.max(padY, (rowH - textH) / 2), {
            width,
            align: 'center',
          });
        } else {
          doc.text(text, left + colX[colIdx] + padX, y + padY, { width, align: 'left' });
        }
      };

      put(0, String(idx + 1), { center: true });
      put(1, c.courseCode, { center: true });
      put(2, name);
      put(3, String(c.sks), { center: true });
      put(4, sheet.profile.degreeLevel, { center: true });
      put(5, dosen);
      put(6, c.className ?? '-', { center: true });
      put(7, '', { center: true });
      put(8, '', { center: true });
      y += rowH;
    }

    // Baris TOTAL SKS.
    const totalH = 18;
    if (y + totalH > tableBottom() - 30) {
      doc.addPage();
      y = MARGIN;
      drawTableHeader(y);
      y += headerH;
    }
    const totalLeft = MARGIN;
    doc.lineWidth(0.7);
    doc.rect(totalLeft, y, contentWidth, totalH).stroke();
    doc.moveTo(totalLeft + colX[3], y).lineTo(totalLeft + colX[3], y + totalH).stroke();
    doc.moveTo(totalLeft + colX[4], y).lineTo(totalLeft + colX[4], y + totalH).stroke();
    doc.font('Helvetica-Bold').fontSize(8.5);
    doc.text('TOTAL SKS', totalLeft, y + 5, { width: colX[3], align: 'center' });
    doc.text(String(sheet.totalSks), totalLeft + colX[3], y + 5, { width: widths[3], align: 'center' });
    y += totalH;

    // Blok tanda tangan tiga kolom.
    y += 18;
    if (y + 150 > doc.page.height - MARGIN) {
      doc.addPage();
      y = MARGIN;
    }
    const colW = contentWidth / 3;
    const drawSign = (x: number, lines: string[], name: string): number => {
      let sy = y;
      doc.font('Helvetica').fontSize(9).fillColor('#000');
      for (const line of lines) {
        doc.text(line, x, sy, { width: colW - 14 });
        sy = doc.y + 1;
      }
      sy += 48;
      doc.font('Helvetica-Bold').fontSize(9);
      doc.text(name, x, sy, { width: colW - 14 });
      const nameWidth = Math.min(doc.widthOfString(name), colW - 14);
      doc.moveTo(x, sy + 11).lineTo(x + nameWidth, sy + 11).lineWidth(0.7).stroke();
      return sy + 16;
    };
    const signEnd = Math.max(
      drawSign(MARGIN, ['Mengetahui,', 'Ketua Program Studi,'], (sheet.programHeadName ?? '-').toUpperCase()),
      drawSign(MARGIN + colW, ['Menyetujui,', 'Penasehat Akademik,'], (sheet.profile.advisorName ?? '-').toUpperCase()),
      drawSign(MARGIN + colW * 2, [fmtLongDate(sheet.printedAtIso), 'Mahasiswa,'], sheet.profile.fullName.toUpperCase()),
    );

    // Catatan kaki.
    let fy = signEnd + 8;
    if (fy + 44 > doc.page.height - MARGIN) {
      doc.addPage();
      fy = MARGIN;
    }
    doc.font('Helvetica').fontSize(8.5).fillColor('#000');
    doc.text('Dicetak 3 Rangkap --> Lembaran', MARGIN, fy, { lineBreak: false });
    doc.text('1. Bagian Akademik', MARGIN + 150, fy);
    doc.text('2. Prodi', MARGIN + 150, fy + 10.5);
    doc.text('3. Mahasiswa', MARGIN + 150, fy + 21);
    doc.text(
      'Gunakan Kertas Tebal / Karton warna putih ukuran A4 landscape untuk mencetak',
      MARGIN,
      fy + 39,
      { width: contentWidth },
    );
  }
}
