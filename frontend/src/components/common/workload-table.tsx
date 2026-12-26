import { Link } from 'react-router';
import type { WorkloadRow } from '@/types';
import { label } from '@/utils/format';
import { Badge, PersonLine, Table } from './bits';

export const WorkloadTable = ({ rows }: { rows: WorkloadRow[] }) => (
  <Table head={['Person', 'Open tasks', 'Hours left', 'Due in 7 days', 'Overdue', 'Suggestion']}>
    {rows.map((row) => (
      <tr key={row.person.id}>
        <td className="min-w-52"><Link to={`/people/${row.person.id}`} className="hover:underline"><PersonLine person={row.person} detail={label(row.availability)} /></Link></td>
        <td className="tabular-nums">{row.activeTasks}</td>
        <td className="tabular-nums">{row.remainingHours} h{row.unestimatedTasks > 0 && <span className="block text-xs text-muted">{row.unestimatedTasks} without estimate</span>}</td>
        <td className="tabular-nums">{row.dueThisWeekHours} of {row.weeklyCapacityHours} h</td>
        <td className="tabular-nums">{row.overdueTasks}</td>
        <td className="min-w-52">{row.overloaded ? <><Badge tone="danger">Overloaded</Badge><span className="mt-1 block text-[0.8125rem] text-muted">{row.reasons.join('. ')}. Consider moving some work.</span></> : <span className="text-muted">Fits the week</span>}</td>
      </tr>
    ))}
  </Table>
);
