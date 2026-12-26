export type OrgRole = 'OWNER' | 'ADMIN' | 'PROJECT_MANAGER' | 'TEAM_LEADER' | 'EMPLOYEE' | 'VIEWER';
export type ProjectRole = 'MANAGER' | 'LEAD' | 'MEMBER' | 'VIEWER';
export type ProjectStatus = 'PLANNING' | 'ACTIVE' | 'ON_HOLD' | 'COMPLETED' | 'ARCHIVED';
export type Priority = 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';
export type TaskStatus = 'TODO' | 'IN_PROGRESS' | 'IN_REVIEW' | 'BLOCKED' | 'DONE';
export type SprintStatus = 'PLANNED' | 'ACTIVE' | 'COMPLETED';
export type Availability = 'AVAILABLE' | 'BUSY' | 'ON_LEAVE';

export interface Page<T> {
  items: T[];
  total: number;
  page: number;
  pageSize: number;
  pageCount: number;
}

export interface Person {
  id: string;
  name: string;
  email?: string;
  jobTitle?: string | null;
  hasAvatar: boolean;
}

export interface SessionOrg {
  id: string;
  name: string;
  slug: string;
  status: 'ACTIVE' | 'SUSPENDED';
  hasLogo: boolean;
  role: OrgRole;
  permissions: string[];
}

export interface Session {
  csrfToken: string;
  user: Person & { email: string; phone: string | null; bio: string | null; platformRole: 'USER' | 'SUPER_ADMIN'; emailVerified: boolean };
  organizations: SessionOrg[];
}

export interface Organization {
  id: string;
  name: string;
  description: string | null;
  website: string | null;
  industry: string | null;
  timezone: string;
  hasLogo: boolean;
  managersCanCreateProjects: boolean;
  deadlineWarningDays: number;
}

export interface Member extends Person {
  role: OrgRole;
  availability: Availability;
  weeklyCapacityHours: number;
  joinedAt: string;
  teams: { id: string; name: string }[];
  openTasks: number;
}

export interface Invitation {
  id: string;
  email: string;
  role: OrgRole;
  expiresAt: string;
  createdAt: string;
  invitedBy: { name: string } | null;
}

export interface Team {
  id: string;
  name: string;
  description: string | null;
  lead: Person | null;
  members: Person[];
}

export interface Project {
  id: string;
  key: string;
  name: string;
  description: string | null;
  status: ProjectStatus;
  priority: Priority;
  startDate: string | null;
  dueDate: string | null;
  owner: Person | null;
  manager: Person | null;
  memberCount: number;
  taskCount: number;
  doneCount: number;
  progress: number;
  createdAt: string;
}

export interface ProjectDetail extends Project {
  conversationId: string | null;
  role: ProjectRole;
  permissions: string[];
}

export interface ProjectMember extends Person {
  role: ProjectRole;
  availability: Availability;
}

export interface Label {
  id: string;
  name: string;
  color: string;
}

export interface Risk {
  level: 'none' | 'watch' | 'high';
  reasons: string[];
}

export interface Task {
  id: string;
  ref: string;
  project: { id: string; key: string; name: string };
  title: string;
  status: TaskStatus;
  priority: Priority;
  position: number;
  assignee: Person | null;
  startDate: string | null;
  dueDate: string | null;
  estimatedHours: number | null;
  actualHours: number;
  blockedReason: string | null;
  completedAt: string | null;
  createdAt: string;
  updatedAt: string;
  labels: Label[];
  sprint: { id: string; name: string; status: SprintStatus } | null;
  subtaskCount: number;
  subtaskDone: number;
  commentCount: number;
  attachmentCount: number;
  risk: Risk;
}

export interface BoardTask extends Task {
  allowedStatuses: TaskStatus[];
}

export interface Board {
  tasks: BoardTask[];
  doneTotal: number;
  canReorder: boolean;
}

export interface TaskDetail extends BoardTask {
  description: string | null;
  createdBy: Person | null;
  subtasks: { id: string; title: string; isDone: boolean }[];
  can: { edit: boolean; delete: boolean; logWork: boolean; comment: boolean; upload: boolean; moderate: boolean; useAi: boolean };
}

export interface Comment {
  id: string;
  body: string;
  author: Person | null;
  editedAt: string | null;
  createdAt: string;
}

export interface FileItem {
  id: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  canPreview: boolean;
  createdAt: string;
  uploadedBy: Person | null;
  project: { id: string; name: string; key: string } | null;
  task: { id: string; ref: string; title: string } | null;
}

export interface Activity {
  id: string;
  action: string;
  entityType: string;
  entityId: string | null;
  entityLabel: string | null;
  projectId: string | null;
  before: Record<string, unknown> | null;
  after: Record<string, unknown> | null;
  createdAt: string;
  actor: Person | null;
}

export interface Sprint {
  id: string;
  projectId: string;
  name: string;
  goal: string | null;
  status: SprintStatus;
  startDate: string;
  endDate: string;
  completedAt: string | null;
  taskCount: number;
  doneCount: number;
  estimatedHours: number;
  progress: number;
}

export interface SprintReport extends Sprint {
  burndown: { date: string; ideal: number; remaining: number | null; remainingHours: number | null }[];
  tasks: { id: string; ref: string; title: string; status: TaskStatus; assignee: { name: string } | null; estimatedHours: number | null; done: boolean }[];
}

export interface Message {
  id: string;
  conversationId: string;
  sender: Person | null;
  body: string;
  deleted: boolean;
  editedAt: string | null;
  createdAt: string;
  attachments: { id: string; fileName: string; mimeType: string; sizeBytes: number }[];
}

export interface Conversation {
  id: string;
  type: 'DIRECT' | 'PROJECT';
  title: string;
  project: { id: string; name: string; key: string } | null;
  person: Person | null;
  lastMessage: Message | null;
  lastMessageAt: string;
  unreadCount: number;
}

export interface MessagePage {
  messages: Message[];
  hasMore: boolean;
  readBy: { userId: string; name: string; lastReadAt: string }[];
  canSend: boolean;
  canModerate: boolean;
}

export interface Notification {
  id: string;
  organizationId: string | null;
  type: string;
  title: string;
  body: string | null;
  link: string | null;
  readAt: string | null;
  createdAt: string;
}

export interface TaskNumbers {
  byStatus: Record<TaskStatus, number>;
  total: number;
  completed: number;
  pending: number;
  blocked: number;
  overdue: number;
}

export interface MonthPoint {
  month: string;
  count: number;
}

export interface Workload {
  activeTasks: number;
  remainingHours: number;
  dueThisWeekHours: number;
  overdueTasks: number;
  upcomingTasks: number;
  unestimatedTasks: number;
  loadPercent: number;
  overloaded: boolean;
  reasons: string[];
}

export interface WorkloadRow extends Workload {
  person: Person;
  role: OrgRole;
  availability: Availability;
  weeklyCapacityHours: number;
}

export interface PersonalAnalytics {
  person: Person & { role: OrgRole; availability: Availability; weeklyCapacityHours: number; joinedAt: string };
  tasks: TaskNumbers;
  monthlyCompletion: MonthPoint[];
  workload: Workload;
  upcoming: { id: string; ref: string; title: string; dueDate: string; status: TaskStatus; priority: Priority }[];
}

export interface ProjectProgress {
  id: string;
  key: string;
  name: string;
  status: ProjectStatus;
  dueDate: string | null;
  total: number;
  done: number;
  progress: number;
}

export interface OrgTotals {
  employees: number;
  teams: number;
  projects: number;
  activeProjects: number;
  completedProjects: number;
  pendingTasks: number;
  overdueTasks: number;
}

export interface OrgAnalytics {
  totals: OrgTotals;
  projectsByStatus: { status: ProjectStatus; count: number }[];
  tasks: TaskNumbers;
  monthlyCompletion: MonthPoint[];
  projects: ProjectProgress[];
}

export interface ProjectAnalytics {
  tasks: TaskNumbers;
  progress: number;
  members: number;
  hours: { estimated: number; actual: number };
  openByPriority: { priority: Priority; count: number }[];
  monthlyCompletion: MonthPoint[];
  activeSprint: Sprint | null;
  sprints: Sprint[];
}

export interface TeamAnalytics {
  team: { id: string; name: string };
  tasks: TaskNumbers;
  monthlyCompletion: MonthPoint[];
  workload: WorkloadRow[];
  sprints: { id: string; name: string; status: SprintStatus; total: number; done: number }[];
}

export interface RiskTask extends Risk {
  id: string;
  ref: string;
  title: string;
  status: TaskStatus;
  priority: Priority;
  dueDate: string | null;
  project: { id: string; name: string };
  assignee: Person | null;
}

export interface Dashboard {
  me: PersonalAnalytics;
  projects: ProjectProgress[];
  risks: RiskTask[];
  riskCount: number;
  organization: OrgTotals | null;
}

export interface AiAnswer {
  source: 'ai' | 'rules';
  text: string;
}
