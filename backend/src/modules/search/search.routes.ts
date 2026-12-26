import { z } from 'zod';
import { db } from '../../config/db.js';
import { visibleProjects } from '../../services/access.js';
import { apiModule } from '../../utils/http.js';
import { pageArgs, pageQuery, pageResult } from '../../utils/pagination.js';

export const searchModule = apiModule('/search', 'Search');

const TYPES = ['projects', 'tasks', 'people', 'teams', 'comments', 'files'] as const;
type SearchType = (typeof TYPES)[number];

interface Hit {
  type: SearchType;
  id: string;
  title: string;
  subtitle: string | null;
  link: string;
  date: Date | null;
}

const excerpt = (text: string, term: string) => {
  const at = Math.max(0, text.toLowerCase().indexOf(term.toLowerCase()) - 40);
  return `${at > 0 ? '…' : ''}${text.slice(at, at + 140)}${text.length > at + 140 ? '…' : ''}`;
};

searchModule.get(
  '/',
  {
    access: 'org',
    permission: 'Results are limited to what I can open',
    summary: 'Search projects, tasks, people, teams, comments and files',
    query: pageQuery.extend({
      q: z.string().trim().min(2, 'Type at least 2 characters.').max(100),
      type: z.enum(TYPES).optional(),
      sort: z.enum(['newest', 'oldest', 'title']).default('newest'),
    }),
  },
  async ({ ctx, query }) => {
    const match = { contains: query.q, mode: 'insensitive' as const };
    const project = visibleProjects(ctx);
    const byDate = query.sort === 'oldest' ? ('asc' as const) : ('desc' as const);
    const by = <T extends object>(title: T, date: object) => (query.sort === 'title' ? title : date);
    const taskNumber = query.q.match(/^[A-Za-z][A-Za-z0-9]*-(\d{1,7})$/)?.[1];

    // One entry per type: how to count it and how to fetch a page of it.
    const searches: Record<SearchType, { count: () => Promise<number>; find: (page: { skip: number; take: number }) => Promise<Hit[]> }> = (() => {
      const projects = { ...project, OR: [{ name: match }, { key: match }, { description: match }] };
      const tasks = { organizationId: ctx.orgId, project, OR: [{ title: match }, { description: match }, ...(taskNumber ? [{ number: Number(taskNumber) }] : [])] };
      const people = { organizationId: ctx.orgId, user: { OR: [{ name: match }, { email: match }, { jobTitle: match }] } };
      const teams = { organizationId: ctx.orgId, OR: [{ name: match }, { description: match }] };
      const comments = { body: match, task: { organizationId: ctx.orgId, project } };
      const files = { organizationId: ctx.orgId, project, fileName: match };
      return {
        projects: {
          count: () => db.project.count({ where: projects }),
          find: async (page) =>
            (await db.project.findMany({ where: projects, orderBy: by({ name: 'asc' as const }, { createdAt: byDate }), ...page })).map((row) => ({
              type: 'projects', id: row.id, title: row.name, subtitle: row.key, link: `/projects/${row.id}`, date: row.createdAt,
            })),
        },
        tasks: {
          count: () => db.task.count({ where: tasks }),
          find: async (page) =>
            (await db.task.findMany({ where: tasks, orderBy: by({ title: 'asc' as const }, { createdAt: byDate }), include: { project: { select: { key: true, name: true } } }, ...page })).map((row) => ({
              type: 'tasks', id: row.id, title: row.title, subtitle: `${row.project.key}-${row.number} in ${row.project.name}`, link: `/tasks/${row.id}`, date: row.createdAt,
            })),
        },
        people: {
          count: () => db.organizationMember.count({ where: people }),
          find: async (page) =>
            (await db.organizationMember.findMany({ where: people, orderBy: by({ user: { name: 'asc' as const } }, { joinedAt: byDate }), include: { user: { select: { name: true, email: true, jobTitle: true } } }, ...page })).map((row) => ({
              type: 'people', id: row.userId, title: row.user.name, subtitle: row.user.jobTitle ?? row.user.email, link: `/people/${row.userId}`, date: row.joinedAt,
            })),
        },
        teams: {
          count: () => db.team.count({ where: teams }),
          find: async (page) =>
            (await db.team.findMany({ where: teams, orderBy: by({ name: 'asc' as const }, { createdAt: byDate }), ...page })).map((row) => ({
              type: 'teams', id: row.id, title: row.name, subtitle: row.description, link: `/teams`, date: row.createdAt,
            })),
        },
        comments: {
          count: () => db.comment.count({ where: comments }),
          find: async (page) =>
            (
              await db.comment.findMany({ where: comments, orderBy: { createdAt: byDate }, include: { author: { select: { name: true } }, task: { select: { id: true, number: true, title: true, project: { select: { key: true } } } } }, ...page })
            ).map((row) => ({
              type: 'comments', id: row.id, title: excerpt(row.body, query.q), subtitle: `${row.author?.name ?? 'Former member'} on ${row.task.project.key}-${row.task.number} ${row.task.title}`, link: `/tasks/${row.task.id}`, date: row.createdAt,
            })),
        },
        files: {
          count: () => db.attachment.count({ where: files }),
          find: async (page) =>
            (await db.attachment.findMany({ where: files, orderBy: by({ fileName: 'asc' as const }, { createdAt: byDate }), include: { project: { select: { id: true, name: true } } }, ...page })).map((row) => ({
              type: 'files', id: row.id, title: row.fileName, subtitle: row.project?.name ?? null, link: row.taskId ? `/tasks/${row.taskId}` : `/projects/${row.projectId}/files`, date: row.createdAt,
            })),
        },
      };
    })();

    const totals = await Promise.all(TYPES.map((type) => searches[type].count()));
    const counts = Object.fromEntries(TYPES.map((type, index) => [type, totals[index]])) as Record<SearchType, number>;
    if (query.type) return { ...pageResult(await searches[query.type].find(pageArgs(query)), counts[query.type], query), counts };
    // Without a type the first few of each kind are returned, as an overview.
    const hits = await Promise.all(TYPES.map((type) => (counts[type] > 0 ? searches[type].find({ skip: 0, take: 5 }) : [])));
    const items = hits.flat();
    return { ...pageResult(items, items.length, { page: 1, pageSize: 100 }), counts };
  },
);
