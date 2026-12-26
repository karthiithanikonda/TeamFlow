import { useState, type ReactNode } from 'react';
import { Bar, BarChart, CartesianGrid, Cell, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import type { MonthPoint, TaskStatus } from '@/types';
import { formatDay, formatMonth, label, STATUS_COLOR, TASK_STATUSES } from '@/utils/format';

const axis = { tick: { fill: 'var(--muted)', fontSize: 12 }, tickLine: false, axisLine: false } as const;
const tooltip = { contentStyle: { background: 'var(--surface)', border: '1px solid var(--line)', borderRadius: 8, fontSize: 13, color: 'var(--ink)' }, itemStyle: { color: 'var(--ink)' }, labelStyle: { color: 'var(--muted)' } } as const;

/** Every chart can be switched to a table, for screen readers and for exact values. */
function ChartFrame({ title, head, rows, height = 220, empty, children }: { title: string; head: string[]; rows: (string | number)[][]; height?: number; empty?: string; children: ReactNode }) {
  const [table, setTable] = useState(false);
  return (
    <section className="min-w-0 rounded-xl border bg-surface p-4 sm:p-5">
      <div className="mb-4 flex items-center justify-between gap-3">
        <h2 className="font-semibold">{title}</h2>
        {!empty && <button type="button" onClick={() => setTable(!table)} className="text-[0.8125rem] text-muted underline-offset-2 hover:underline">{table ? 'Show chart' : 'Show table'}</button>}
      </div>
      {empty ? <p className="py-10 text-center text-sm text-muted">{empty}</p> : table ? (
        <table className="w-full text-sm">
          <thead><tr>{head.map((cell) => <th key={cell} scope="col" className="border-b py-1.5 text-left font-medium text-muted">{cell}</th>)}</tr></thead>
          <tbody>{rows.map((row, index) => <tr key={index}>{row.map((cell, column) => <td key={column} className="border-b py-1.5 tabular-nums">{cell}</td>)}</tr>)}</tbody>
        </table>
      ) : <div style={{ height }}><ResponsiveContainer width="100%" height="100%">{children as never}</ResponsiveContainer></div>}
    </section>
  );
}

export function StatusChart({ byStatus }: { byStatus: Record<TaskStatus, number> }) {
  const data = TASK_STATUSES.map((status) => ({ status, name: label(status), count: byStatus[status] }));
  const total = data.reduce((sum, row) => sum + row.count, 0);
  return (
    <ChartFrame title="Tasks by status" head={['Status', 'Tasks']} rows={data.map((row) => [row.name, row.count])} empty={total === 0 ? 'No tasks yet' : undefined}>
      <BarChart data={data} layout="vertical" margin={{ left: 8, right: 32 }}>
        <XAxis type="number" hide allowDecimals={false} />
        <YAxis type="category" dataKey="name" width={86} {...axis} />
        <Tooltip {...tooltip} cursor={{ fill: 'var(--ink)', opacity: 0.05 }} />
        <Bar dataKey="count" name="Tasks" barSize={18} radius={[0, 4, 4, 0]} label={{ position: 'right', fill: 'var(--ink)', fontSize: 12 }} isAnimationActive={false}>
          {data.map((row) => <Cell key={row.status} fill={STATUS_COLOR[row.status]} />)}
        </Bar>
      </BarChart>
    </ChartFrame>
  );
}

export function MonthlyChart({ data }: { data: MonthPoint[] }) {
  const rows = data.map((point) => ({ ...point, name: formatMonth(point.month) }));
  return (
    <ChartFrame title="Completed tasks per month" head={['Month', 'Completed']} rows={rows.map((row) => [row.name, row.count])} empty={rows.every((row) => row.count === 0) ? 'No tasks were completed in the last six months' : undefined}>
      <BarChart data={rows} margin={{ left: -20, right: 8, top: 8 }}>
        <CartesianGrid vertical={false} stroke="var(--line)" />
        <XAxis dataKey="name" {...axis} />
        <YAxis allowDecimals={false} {...axis} />
        <Tooltip {...tooltip} cursor={{ fill: 'var(--ink)', opacity: 0.05 }} />
        <Bar dataKey="count" name="Completed" fill="var(--status-progress)" barSize={24} radius={[4, 4, 0, 0]} isAnimationActive={false} />
      </BarChart>
    </ChartFrame>
  );
}

export function CompletionChart({ projects }: { projects: { name: string; progress: number; done: number; total: number }[] }) {
  const rows = projects.slice(0, 10);
  return (
    <ChartFrame title="Project completion" head={['Project', 'Done', 'Total', 'Progress']} rows={projects.map((row) => [row.name, row.done, row.total, `${row.progress}%`])} height={Math.max(140, rows.length * 34)} empty={rows.length === 0 ? 'No projects yet' : undefined}>
      <BarChart data={rows} layout="vertical" margin={{ left: 8, right: 44 }}>
        <XAxis type="number" domain={[0, 100]} hide />
        <YAxis type="category" dataKey="name" width={130} {...axis} />
        <Tooltip {...tooltip} cursor={{ fill: 'var(--ink)', opacity: 0.05 }} formatter={(value) => `${String(value)}%`} />
        <Bar dataKey="progress" name="Complete" fill="var(--status-progress)" barSize={16} radius={[0, 4, 4, 0]} label={{ position: 'right', fill: 'var(--ink)', fontSize: 12, formatter: (value: unknown) => `${String(value)}%` }} isAnimationActive={false} />
      </BarChart>
    </ChartFrame>
  );
}

export function WorkloadChart({ rows }: { rows: { person: { name: string }; dueThisWeekHours: number; weeklyCapacityHours: number }[] }) {
  const data = rows.map((row) => ({ name: row.person.name, hours: row.dueThisWeekHours, capacity: row.weeklyCapacityHours }));
  return (
    <ChartFrame title="Hours due within 7 days" head={['Person', 'Hours due', 'Capacity']} rows={data.map((row) => [row.name, row.hours, row.capacity])} height={Math.max(140, data.length * 34)} empty={data.length === 0 ? 'No people to show' : undefined}>
      <BarChart data={data} layout="vertical" margin={{ left: 8, right: 44 }}>
        <XAxis type="number" hide />
        <YAxis type="category" dataKey="name" width={120} {...axis} />
        <Tooltip {...tooltip} cursor={{ fill: 'var(--ink)', opacity: 0.05 }} formatter={(value, _name, item) => `${String(value)} h of ${String((item.payload as { capacity: number }).capacity)} h`} />
        <Bar dataKey="hours" name="Due" fill="var(--status-progress)" barSize={16} radius={[0, 4, 4, 0]} label={{ position: 'right', fill: 'var(--ink)', fontSize: 12, formatter: (value: unknown) => `${String(value)} h` }} isAnimationActive={false} />
      </BarChart>
    </ChartFrame>
  );
}

export function BurndownChart({ data }: { data: { date: string; ideal: number; remaining: number | null }[] }) {
  const rows = data.map((point) => ({ ...point, name: formatDay(point.date, { day: 'numeric', month: 'short' }) }));
  return (
    <ChartFrame title="Burndown" head={['Day', 'Ideal', 'Remaining']} rows={rows.map((row) => [row.name, row.ideal, row.remaining ?? ''])} height={260}>
      <LineChart data={rows} margin={{ left: -20, right: 16, top: 8 }}>
        <CartesianGrid vertical={false} stroke="var(--line)" />
        <XAxis dataKey="name" minTickGap={24} {...axis} />
        <YAxis allowDecimals={false} {...axis} />
        <Tooltip {...tooltip} />
        <Line dataKey="ideal" name="Ideal" stroke="var(--status-todo)" strokeWidth={2} strokeDasharray="5 4" dot={false} isAnimationActive={false} />
        <Line dataKey="remaining" name="Remaining" stroke="var(--status-progress)" strokeWidth={2} dot={{ r: 4, fill: 'var(--status-progress)' }} isAnimationActive={false} />
      </LineChart>
    </ChartFrame>
  );
}
