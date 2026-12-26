import { lazy, Suspense, type ComponentType } from 'react';
import { createBrowserRouter, Navigate, Outlet, RouterProvider, useLocation } from 'react-router';
import { FullPageLoader } from './components/common/states';
import { AppLayout } from './components/layout/app-layout';
import { useSession } from './context/session';

/** Every page is its own bundle, loaded when it is first opened. */
const page = <K extends string>(load: () => Promise<Record<K, ComponentType>>, name: K) => {
  const Page = lazy(async () => ({ default: (await load())[name] as ComponentType }));
  return <Page />;
};

const Root = () => <Suspense fallback={<FullPageLoader />}><Outlet /></Suspense>;

function RequireUser() {
  const { session } = useSession();
  const { pathname, search } = useLocation();
  return session ? <AppLayout /> : <Navigate to={`/login?next=${encodeURIComponent(pathname + search)}`} replace />;
}

/** Pages with company data need an active organization. */
function RequireOrg() {
  const { org } = useSession();
  if (!org) return <Navigate to="/organizations/new" replace />;
  return org.status === 'ACTIVE' ? <Outlet /> : <Navigate to="/suspended" replace />;
}

function RequirePermission({ permission }: { permission: string }) {
  const { can } = useSession();
  return can(permission) ? <Outlet /> : <Navigate to="/dashboard" replace />;
}

function RequireSuperAdmin() {
  const { session } = useSession();
  return session?.user.platformRole === 'SUPER_ADMIN' ? <Outlet /> : <Navigate to="/dashboard" replace />;
}

const auth = () => import('./pages/auth/auth-pages');
const publicPages = () => import('./pages/public/public-pages');
const project = () => import('./pages/projects/project-pages');
const settings = () => import('./pages/settings/settings-pages');
const admin = () => import('./pages/admin/admin-pages');

const router = createBrowserRouter([
  {
    element: <Root />,
    children: [
      { path: '/', element: page(publicPages, 'LandingPage') },
      { path: '/features', element: page(publicPages, 'FeaturesPage') },
      { path: '/login', element: page(auth, 'LoginPage') },
      { path: '/register', element: page(auth, 'RegisterPage') },
      { path: '/forgot-password', element: page(auth, 'ForgotPasswordPage') },
      { path: '/reset-password', element: page(auth, 'ResetPasswordPage') },
      { path: '/verify-email', element: page(auth, 'VerifyEmailPage') },
      { path: '/invitations/accept', element: page(auth, 'AcceptInvitationPage') },
      ...(import.meta.env.DEV || import.meta.env.VITE_DEV_INBOX ? [{ path: '/dev/inbox', element: page(() => import('./pages/public/dev-inbox'), 'DevInboxPage') }] : []),
      {
        element: <RequireUser />,
        children: [
          { path: '/organizations/new', element: page(() => import('./pages/settings/new-organization'), 'NewOrganizationPage') },
          { path: '/suspended', element: page(publicPages, 'SuspendedPage') },
          { path: '/help', element: page(publicPages, 'HelpPage') },
          { path: '/notifications', element: page(() => import('./pages/notifications'), 'NotificationsPage') },
          { path: '/settings', element: page(settings, 'SettingsLayout'), children: [
            { index: true, element: <Navigate to="profile" replace /> },
            { path: 'profile', element: page(settings, 'ProfilePage') },
            { path: 'preferences', element: page(settings, 'PreferencesPage') },
            { path: 'security', element: page(settings, 'SecurityPage') },
          ] },
          { element: <RequireSuperAdmin />, children: [
            { path: '/admin', element: page(admin, 'AdminLayout'), children: [
              { index: true, element: page(admin, 'AdminOverviewPage') },
              { path: 'organizations', element: page(admin, 'AdminOrganizationsPage') },
              { path: 'users', element: page(admin, 'AdminUsersPage') },
            ] },
          ] },
          {
            element: <RequireOrg />,
            children: [
              { path: '/dashboard', element: page(() => import('./pages/dashboard'), 'DashboardPage') },
              { path: '/my-tasks', element: page(() => import('./pages/tasks/task-list-page'), 'MyTasksPage') },
              { path: '/tasks/:taskId', element: page(() => import('./pages/tasks/task-page'), 'TaskPage') },
              { path: '/projects', element: page(() => import('./pages/projects/projects-page'), 'ProjectsPage') },
              { path: '/projects/:projectId', element: page(project, 'ProjectLayout'), children: [
                { index: true, element: page(project, 'ProjectOverviewPage') },
                { path: 'board', element: page(() => import('./pages/projects/board-page'), 'BoardPage') },
                { path: 'tasks', element: page(() => import('./pages/tasks/task-list-page'), 'ProjectTasksPage') },
                { path: 'sprints', element: page(() => import('./pages/projects/sprints-page'), 'SprintsPage') },
                { path: 'sprints/:sprintId', element: page(() => import('./pages/projects/sprints-page'), 'SprintReportPage') },
                { path: 'files', element: page(project, 'ProjectFilesPage') },
                { path: 'members', element: page(project, 'ProjectMembersPage') },
                { path: 'activity', element: page(project, 'ProjectActivityPage') },
                { path: 'settings', element: page(project, 'ProjectSettingsPage') },
              ] },
              { path: '/calendar', element: page(() => import('./pages/calendar'), 'CalendarPage') },
              { path: '/messages/:conversationId?', element: page(() => import('./pages/messages/messages-page'), 'MessagesPage') },
              { path: '/files', element: page(() => import('./pages/files'), 'FilesPage') },
              { path: '/people', element: page(() => import('./pages/people/people-pages'), 'PeoplePage') },
              { path: '/people/:personId', element: page(() => import('./pages/people/people-pages'), 'PersonPage') },
              { path: '/teams', element: page(() => import('./pages/people/teams-page'), 'TeamsPage') },
              { element: <RequirePermission permission="workload.view" />, children: [{ path: '/workload', element: page(() => import('./pages/analytics/workload-page'), 'WorkloadPage') }] },
              { path: '/analytics', element: page(() => import('./pages/analytics/analytics-page'), 'AnalyticsPage') },
              { path: '/activity', element: page(() => import('./pages/activity'), 'ActivityPage') },
              { path: '/search', element: page(() => import('./pages/search'), 'SearchPage') },
              { element: <RequirePermission permission="org.update" />, children: [{ path: '/organization', element: page(() => import('./pages/settings/organization-page'), 'OrganizationPage') }] },
            ],
          },
        ],
      },
      { path: '*', element: page(publicPages, 'NotFoundPage') },
    ],
  },
]);

export const App = () => <RouterProvider router={router} />;
