import type { Response } from 'express';
import PDFDocument from 'pdfkit';
import { db } from '../../config/db.js';
import { requireOrgPermission, requireProject } from '../../services/access.js';
import { audit } from '../../services/audit.js';
import type { OrgContext } from '../../types/context.js';
import { isoDay } from '../../utils/dates.js';
import { organizationAnalytics, projectAnalytics } from './analytics.service.js';

type Cell = string | number | null | undefined;
interface Report {
  fileName: string;
  title: string;
  facts: [string, Cell][];
  columns: string[];
  rows: Cell[][];
}

/** Quotes a value and defuses spreadsheet formulas: a task titled "=HYPERLINK(...)" must stay text. */
export function csvCell(value: Cell) {
  const text = value === null || value === undefined ? '' : String(value);
  const safe = typeof value === 'string' && /^[=+\-@\t\r]/.test(text) ? `'${text}` : text;
  return /[",\r\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

const label = (value: string) => value.charAt(0) + value.slice(1).toLowerCase().replace(/_/g, ' ');

async function projectReport(ctx: OrgContext, projectId: string): Promise<Report> {
  await requireProject(ctx, projectId, 'project.report');
  const data = await projectAnalytics(ctx, projectId);
  const tasks = await db.task.findMany({ where: { projectId }, include: { assignee: { select: { name: true } } }, orderBy: { number: 'asc' }, take: 5000 });
  return {
    fileName: `${data.project.key}-report-${isoDay(new Date())}`,
    title: `${data.project.name} project report`,
    facts: [
      ['Progress', `${data.progress}%`],
      ['Tasks', data.tasks.total],
      ['Completed', data.tasks.completed],
      ['Blocked', data.tasks.blocked],
      ['Overdue', data.tasks.overdue],
      ['Members', data.members],
      ['Estimated hours', data.hours.estimated],
      ['Hours spent', data.hours.actual],
    ],
    columns: ['ID', 'Title', 'Status', 'Priority', 'Assignee', 'Due', 'Est. h', 'Spent h'],
    rows: tasks.map((task) => [
      `${data.project.key}-${task.number}`, task.title, label(task.status), label(task.priority), task.assignee?.name ?? 'Unassigned', task.dueDate && isoDay(task.dueDate), task.estimatedHours, task.actualHours,
    ]),
  };
}

async function organizationReport(ctx: OrgContext): Promise<Report> {
  requireOrgPermission(ctx, 'org.analytics');
  const data = await organizationAnalytics(ctx);
  return {
    fileName: `organization-report-${isoDay(new Date())}`,
    title: `${ctx.orgName} organization report`,
    facts: [
      ['Employees', data.totals.employees],
      ['Teams', data.totals.teams],
      ['Active projects', data.totals.activeProjects],
      ['Completed projects', data.totals.completedProjects],
      ['Pending tasks', data.totals.pendingTasks],
      ['Overdue tasks', data.totals.overdueTasks],
    ],
    columns: ['Key', 'Project', 'Status', 'Due', 'Tasks', 'Done', 'Progress'],
    rows: data.projects.map((project) => [project.key, project.name, label(project.status), project.dueDate && isoDay(project.dueDate), project.total, project.done, `${project.progress}%`]),
  };
}

const COLUMN_WEIGHTS: Record<string, number> = { Title: 3.4, Project: 3.4, Assignee: 1.7, Status: 1.3, Due: 1.2 };

function writePdf(res: Response, report: Report, author: string) {
  const doc = new PDFDocument({ size: 'A4', layout: 'landscape', margin: 40, info: { Title: report.title } });
  doc.pipe(res);
  const width = doc.page.width - 80;
  const bottom = doc.page.height - 40;
  // The built-in PDF fonts only cover Latin text, so other characters are replaced instead of printed as noise.
  const printable = (value: Cell) => (value === null || value === undefined ? '-' : String(value).replace(/[^\x20-\x7e\xa0-\xff]/g, '?'));

  doc.font('Helvetica-Bold').fontSize(18).fillColor('#14211e').text(printable(report.title));
  doc.font('Helvetica').fontSize(9).fillColor('#5b6b67').text(`Created ${isoDay(new Date())} by ${printable(author)}`);
  doc.moveDown();
  doc.fontSize(10).fillColor('#14211e').text(report.facts.map(([name, value]) => `${name}: ${printable(value)}`).join('     '), { width });
  doc.moveDown();

  const weights = report.columns.map((column) => COLUMN_WEIGHTS[column] ?? 1);
  const unit = width / weights.reduce((sum, weight) => sum + weight, 0);
  const drawRow = (cells: Cell[], header = false) => {
    if (doc.y + 18 > bottom) {
      doc.addPage();
      if (!header) drawRow(report.columns, true);
    }
    const y = doc.y;
    let x = 40;
    doc.font(header ? 'Helvetica-Bold' : 'Helvetica').fontSize(8.5).fillColor(header ? '#0f5c4d' : '#14211e');
    cells.forEach((cell, index) => {
      const cellWidth = unit * weights[index]!;
      doc.text(printable(cell), x, y, { width: cellWidth - 6, height: 11, ellipsis: true, lineBreak: false });
      x += cellWidth;
    });
    doc.moveTo(40, y + 14).lineTo(40 + width, y + 14).strokeColor('#dde4e2').lineWidth(0.5).stroke();
    doc.y = y + 18;
  };
  drawRow(report.columns, true);
  report.rows.forEach((row) => drawRow(row));
  if (report.rows.length === 0) doc.text('Nothing to report yet.', 40);
  doc.end();
}

export async function exportReport(ctx: OrgContext, res: Response, options: { scope: 'organization' | 'project'; projectId?: string; format: 'csv' | 'pdf' }) {
  const report = options.scope === 'project' ? await projectReport(ctx, options.projectId!) : await organizationReport(ctx);
  await audit({
    organizationId: ctx.orgId, projectId: options.projectId, actorId: ctx.user.id, action: 'report.exported', entityType: options.scope === 'project' ? 'Project' : 'Organization',
    entityId: options.projectId ?? ctx.orgId, entityLabel: report.title, after: { format: options.format },
  });
  res.setHeader('Content-Disposition', `attachment; filename="${report.fileName}.${options.format}"`);
  if (options.format === 'pdf') {
    res.setHeader('Content-Type', 'application/pdf');
    writePdf(res, report, ctx.user.name);
    return;
  }
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  const lines = [report.columns, ...report.rows].map((row) => row.map(csvCell).join(','));
  // The byte order mark makes Excel read the file as UTF-8.
  res.send(`\uFEFF${lines.join('\r\n')}\r\n`);
}
