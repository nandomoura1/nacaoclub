import PDFDocument from 'pdfkit';
import type { Template, TaskUser, Rotina } from './firebase-task-service';
import { weekdayPt } from './firebase-task-service';

const BRAND = { r: 1, g: 105, b: 233 }; // #0169E9

const PT_MONTHS = [
  'Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho',
  'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro',
];

/** Gera PDF da escala de uma equipe num determinado mês. Retorna Buffer. */
export async function generateSchedulePdf(params: {
  cargo: string;
  month: string; // "YYYY-MM"
  members: TaskUser[];
  templates: Template[];
  rotina?: Rotina;
}): Promise<Buffer> {
  const { cargo, month, members, templates, rotina } = params;
  const parts = month.split('-');
  const yearStr = parts[0] ?? '2024';
  const monthStr = parts[1] ?? '01';
  const year = parseInt(yearStr);
  const monthIndex = parseInt(monthStr) - 1;
  const monthLabel = PT_MONTHS[monthIndex] ?? month;

  const dailyTasks = templates.filter(t => t.type === 'recorrente_diaria');
  const weeklyTasks = templates.filter(t => t.type === 'recorrente_semanal');

  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: 'A4', margin: 40, info: { Title: `Escala ${cargo} — ${monthLabel} ${year}` } });
    const buffers: Buffer[] = [];
    doc.on('data', (chunk: Buffer) => buffers.push(chunk));
    doc.on('end', () => resolve(Buffer.concat(buffers)));
    doc.on('error', reject);

    // ── Cabeçalho ─────────────────────────────────────────────
    doc.rect(0, 0, doc.page.width, 70).fill(`rgb(${BRAND.r},${BRAND.g},${BRAND.b})`);
    doc.fillColor('white').fontSize(20).font('Helvetica-Bold')
      .text('NAÇÃO CLUB', 40, 20, { width: 400 });
    doc.fontSize(11).font('Helvetica')
      .text(`Escala — ${cargo}`, 40, 44);
    doc.text(`${monthLabel} ${year}`, 40, 56);

    // Data de geração
    const now = new Date().toLocaleDateString('pt-BR');
    doc.fontSize(9).text(`Gerado em ${now}`, doc.page.width - 150, 48, { width: 110, align: 'right' });

    doc.fillColor('black');
    let y = 90;

    // ── Horário ───────────────────────────────────────────────
    if (rotina?.startTime) {
      doc.fontSize(10).font('Helvetica-Bold').text('Horário de trabalho:', 40, y);
      doc.font('Helvetica').text(
        `${rotina.startTime}${rotina.endTime ? ` às ${rotina.endTime}` : ''}`,
        160, y,
      );
      y += 18;
    }

    // ── Equipe ────────────────────────────────────────────────
    y += 6;
    doc.fontSize(11).font('Helvetica-Bold').fillColor(`rgb(${BRAND.r},${BRAND.g},${BRAND.b})`)
      .text(`Equipe (${members.length} ${members.length === 1 ? 'membro' : 'membros'})`, 40, y);
    doc.fillColor('black');
    y += 16;

    for (const m of members) {
      doc.fontSize(10).font('Helvetica').text(`• ${m.name}`, 50, y);
      y += 14;
    }

    // ── Tarefas Diárias ───────────────────────────────────────
    if (dailyTasks.length > 0) {
      y += 10;
      doc.fontSize(11).font('Helvetica-Bold').fillColor(`rgb(${BRAND.r},${BRAND.g},${BRAND.b})`)
        .text('Tarefas Diárias', 40, y);
      doc.fillColor('black');
      y += 16;

      for (const t of dailyTasks.sort((a, b) => (a.scheduledTime ?? '').localeCompare(b.scheduledTime ?? ''))) {
        const time = t.scheduledTime ? `${t.scheduledTime} — ` : '';
        const pts = t.points ? `  (${t.points} pts)` : '';
        const checkin = t.isCheckIn ? ' 📍' : '';
        doc.fontSize(10).font('Helvetica').text(`• ${time}${t.title}${checkin}${pts}`, 50, y);
        y += 14;
      }
    }

    // ── Tarefas Semanais ──────────────────────────────────────
    if (weeklyTasks.length > 0) {
      y += 10;
      doc.fontSize(11).font('Helvetica-Bold').fillColor(`rgb(${BRAND.r},${BRAND.g},${BRAND.b})`)
        .text('Tarefas Semanais', 40, y);
      doc.fillColor('black');
      y += 16;

      for (const t of weeklyTasks.sort((a, b) => (a.scheduledTime ?? '').localeCompare(b.scheduledTime ?? ''))) {
        const time = t.scheduledTime ? `${t.scheduledTime} — ` : '';
        const pts = t.points ? `  (${t.points} pts)` : '';
        const days = t.weekDays?.map(weekdayPt).join(', ') ?? '';
        doc.fontSize(10).font('Helvetica-Bold').text(`[${days}]`, 50, y, { continued: true });
        doc.font('Helvetica').text(`  ${time}${t.title}${pts}`, { continued: false });
        y += 14;
      }
    }

    // ── Calendário do mês ─────────────────────────────────────
    y += 14;
    doc.fontSize(11).font('Helvetica-Bold').fillColor(`rgb(${BRAND.r},${BRAND.g},${BRAND.b})`)
      .text(`Calendário — ${monthLabel} ${year}`, 40, y);
    doc.fillColor('black');
    y += 16;

    const daysInMonth = new Date(year, monthIndex + 1, 0).getDate();
    const WEEKDAY_EN = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];
    const colW = (doc.page.width - 80) / 7;

    // Header da grade
    for (let d = 0; d < 7; d++) {
      const isWeekend = d === 0 || d === 6;
      doc.fontSize(9).font('Helvetica-Bold')
        .fillColor(isWeekend ? '#888' : '#333')
        .text(WEEKDAY_EN[d] ?? '', 40 + d * colW, y, { width: colW, align: 'center' });
    }
    y += 14;
    doc.fillColor('black');

    const firstDay = new Date(year, monthIndex, 1).getDay();
    let col = firstDay;
    let row = 0;

    for (let day = 1; day <= daysInMonth; day++) {
      const x = 40 + col * colW;
      const cellY = y + row * 20;
      const weekday = new Date(year, monthIndex, day).getDay();
      const isWeekend = weekday === 0 || weekday === 6;

      doc.rect(x, cellY, colW - 2, 18)
        .fill(isWeekend ? '#f5f5f5' : '#eef4ff');
      doc.fontSize(9).font('Helvetica').fillColor(isWeekend ? '#999' : '#333')
        .text(String(day), x, cellY + 4, { width: colW - 2, align: 'center' });

      col++;
      if (col === 7) { col = 0; row++; }
    }

    doc.end();
  });
}
