import { devInboxEnabled } from '../config/env.js';
import { adminModule } from './admin/admin.routes.js';
import { aiModule } from './ai/ai.routes.js';
import { analyticsModule } from './analytics/analytics.routes.js';
import { attachmentsModule } from './attachments/attachments.routes.js';
import { activityModule } from './audit/audit.routes.js';
import { authModule } from './auth/auth.routes.js';
import { commentsModule } from './comments/comments.routes.js';
import { devModule } from './dev/dev.routes.js';
import { invitationsModule } from './invitations/invitations.routes.js';
import { labelsModule } from './labels/labels.routes.js';
import { conversationsModule, messagesModule } from './messaging/messaging.routes.js';
import { notificationsModule } from './notifications/notifications.routes.js';
import { organizationsModule } from './organizations/organizations.routes.js';
import { projectsModule } from './projects/projects.routes.js';
import { searchModule } from './search/search.routes.js';
import { sprintsModule } from './sprints/sprints.routes.js';
import { tasksModule } from './tasks/tasks.routes.js';
import { teamsModule } from './teams/teams.routes.js';
import { usersModule } from './users/users.routes.js';

export const modules = [
  authModule,
  usersModule,
  organizationsModule,
  invitationsModule,
  teamsModule,
  projectsModule,
  tasksModule,
  commentsModule,
  labelsModule,
  sprintsModule,
  conversationsModule,
  messagesModule,
  notificationsModule,
  attachmentsModule,
  activityModule,
  analyticsModule,
  searchModule,
  aiModule,
  adminModule,
  ...(devInboxEnabled ? [devModule] : []),
];
