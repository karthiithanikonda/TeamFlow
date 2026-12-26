import { BarChart3, Bell, FileLock2, FolderKanban, MessageSquare, ShieldCheck, Timer, Users } from 'lucide-react';
import type { ReactNode } from 'react';
import { Link, useNavigate } from 'react-router';
import { FlowBar, PageHeader, Panel } from '@/components/common/bits';
import { Logo } from '@/components/layout/logo';
import { Button } from '@/components/ui/button';
import { useSession } from '@/context/session';

function PublicLayout({ children }: { children: ReactNode }) {
  const { session } = useSession();
  return (
    <div className="mx-auto flex min-h-dvh max-w-6xl flex-col px-4 sm:px-6">
      <header className="flex items-center justify-between gap-4 py-5">
        <Link to="/"><Logo /></Link>
        <nav className="flex items-center gap-1 sm:gap-2" aria-label="Main">
          <Button asChild variant="ghost"><Link to="/features">Features</Link></Button>
          {session ? <Button asChild><Link to="/dashboard">Open TeamFlow</Link></Button> : <><Button asChild variant="ghost"><Link to="/login">Log in</Link></Button><Button asChild className="max-sm:hidden"><Link to="/register">Create account</Link></Button></>}
        </nav>
      </header>
      <main className="flex-1">{children}</main>
      <footer className="mt-20 border-t py-6 text-sm text-muted">TeamFlow, project management and team collaboration.</footer>
    </div>
  );
}

const EXAMPLE = [
  { name: 'Customer portal', byStatus: { DONE: 14, IN_REVIEW: 3, IN_PROGRESS: 5, BLOCKED: 1, TODO: 6 }, note: '1 task is blocked: waiting for API keys' },
  { name: 'Mobile app', byStatus: { DONE: 6, IN_REVIEW: 2, IN_PROGRESS: 7, BLOCKED: 0, TODO: 12 }, note: 'Sprint 3 ends on Friday' },
  { name: 'Office move', byStatus: { DONE: 9, IN_REVIEW: 0, IN_PROGRESS: 2, BLOCKED: 2, TODO: 1 }, note: '2 tasks may miss their deadline' },
];

export function LandingPage() {
  return (
    <PublicLayout>
      <section className="grid items-center gap-10 py-10 lg:grid-cols-[1.05fr_1fr] lg:py-20">
        <div>
          <h1 className="max-w-xl text-4xl leading-[1.08] font-semibold tracking-tight sm:text-5xl">See where every project stands, and who needs help.</h1>
          <p className="mt-5 max-w-lg text-lg text-muted">TeamFlow keeps your company's projects, tasks, deadlines, files and conversations in one place, so nothing gets lost between five different apps.</p>
          <div className="mt-8 flex flex-wrap gap-3">
            <Button asChild size="lg"><Link to="/register">Create your workspace</Link></Button>
            <Button asChild size="lg" variant="outline"><Link to="/features">What it does</Link></Button>
          </div>
        </div>
        <figure className="space-y-5 rounded-2xl border bg-surface p-5 sm:p-7">
          {EXAMPLE.map((project) => (
            <div key={project.name}>
              <div className="mb-2 flex flex-wrap items-baseline justify-between gap-x-4">
                <span className="font-medium">{project.name}</span>
                <span className="text-[0.8125rem] text-muted">{project.note}</span>
              </div>
              <FlowBar byStatus={project.byStatus} legend={project === EXAMPLE[0]} />
            </div>
          ))}
          <figcaption className="border-t pt-3 text-[0.8125rem] text-muted">Example data. Each bar shows how the tasks of one project are spread over the workflow.</figcaption>
        </figure>
      </section>
      <section className="grid gap-x-10 gap-y-8 border-t pt-12 sm:grid-cols-3">
        {[
          ['Managers', 'Plan sprints, assign work, and get a warning with a reason when a deadline is at risk.'],
          ['Teams', 'Move tasks across a shared board and talk about the work right next to it.'],
          ['Companies', 'Run every department in one workspace, with its data kept apart from every other company.'],
        ].map(([title, text]) => <div key={title}><h2 className="text-lg font-semibold">{title}</h2><p className="mt-1.5 text-muted">{text}</p></div>)}
      </section>
    </PublicLayout>
  );
}

const FEATURES = [
  { icon: FolderKanban, title: 'Projects and Kanban boards', text: 'Drag tasks between To Do, In Progress, In Review, Blocked and Done. Everyone looking at the board sees the move at once.' },
  { icon: Timer, title: 'Sprints and deadlines', text: 'Plan a backlog, run sprints and follow the burndown. Deadline warnings come from clear rules and always say why.' },
  { icon: MessageSquare, title: 'Messages', text: 'One-to-one and project chats with typing indicators, read receipts and files.' },
  { icon: Bell, title: 'Notifications', text: 'Hear about assignments, mentions and due dates in the app or by email, and choose which ones.' },
  { icon: Users, title: 'Teams and workload', text: 'Compare the hours due this week with the hours people have, and see who is overloaded before it hurts.' },
  { icon: BarChart3, title: 'Analytics and reports', text: 'Dashboards for the company, a project, a team or one person. Export reports as CSV or PDF.' },
  { icon: FileLock2, title: 'Files', text: 'Attach documents to tasks and projects. Every download checks who is asking.' },
  { icon: ShieldCheck, title: 'Roles and history', text: 'Six roles from owner to read-only client, and an activity history that nobody can edit.' },
];
export const FeaturesPage = () => (
  <PublicLayout>
    <h1 className="max-w-2xl pt-10 text-4xl font-semibold tracking-tight">Everything a project needs, from the first task to the final report</h1>
    <dl className="mt-12 grid gap-x-12 gap-y-9 sm:grid-cols-2">
      {FEATURES.map(({ icon: Icon, title, text }) => (
        <div key={title} className="flex gap-4">
          <Icon className="mt-0.5 size-5 shrink-0 text-brand" aria-hidden />
          <div><dt className="font-semibold">{title}</dt><dd className="mt-1 text-muted">{text}</dd></div>
        </div>
      ))}
    </dl>
  </PublicLayout>
);

export const NotFoundPage = () => (
  <PublicLayout>
    <div className="py-20 text-center">
      <h1 className="text-2xl font-semibold">This page does not exist</h1>
      <p className="mt-2 text-muted">The address may be wrong, or the page was moved.</p>
      <Button asChild className="mt-6"><Link to="/dashboard">Go to the dashboard</Link></Button>
    </div>
  </PublicLayout>
);

export function SuspendedPage() {
  const { org } = useSession();
  const navigate = useNavigate();
  return (
    <div className="mx-auto max-w-md py-16 text-center">
      <h1 className="text-xl font-semibold">{org?.name ?? 'This organization'} is suspended</h1>
      <p className="mt-2 text-muted">Its data is safe but nobody can open it right now. Contact the platform administrator, or switch to another organization in the menu.</p>
      <Button variant="outline" className="mt-6" onClick={() => void navigate('/organizations/new')}>Create another organization</Button>
    </div>
  );
}

const HELP = [
  ['How do I add someone to a project?', 'Open Organization settings and invite them by email. After they accept, open the project, choose Members and add them.'],
  ['Why can I not move my task to Done?', 'Finished work gets a review. Move the task to In Review, and a project manager or lead marks it as done.'],
  ['Why did a task get a deadline warning?', 'Hover over the warning to read the reason. Tasks are flagged when they are overdue, blocked, not started close to the due date, or need more hours than are left.'],
  ['What does overloaded mean?', 'The estimated hours due within seven days are higher than the weekly capacity set for that person. It is a planning hint, not a rating.'],
  ['Who can see my direct messages?', 'Only you and the other person. Project chats are open to everyone in the project.'],
  ['How do I stop some emails?', 'Open Settings, then Preferences, and switch off email for the kinds you do not need.'],
  ['Which files can I upload?', 'Images, PDF, Word, Excel, PowerPoint, text, CSV, JSON and ZIP files, up to 10 MB each unless your administrator changed the limit.'],
];
export const HelpPage = () => (
  <div className="max-w-3xl">
    <PageHeader title="Help" description="Answers to common questions. For access or account problems, ask an owner or admin of your organization." />
    <Panel className="divide-y py-1 sm:py-1">
      {HELP.map(([question, answer]) => (
        <details key={question} className="group py-3.5"><summary className="font-medium">{question}</summary><p className="mt-2 text-muted">{answer}</p></details>
      ))}
    </Panel>
  </div>
);
