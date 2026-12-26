import { useQuery } from '@tanstack/react-query';
import type { ComponentProps } from 'react';
import { api } from '@/api/client';
import { Select } from '@/components/ui/fields';
import { useOrg } from '@/context/session';
import type { Member, Page, ProjectMember } from '@/types';

export function useMembers() {
  const org = useOrg();
  return useQuery({ queryKey: ['members', org.id, 'all'], queryFn: () => api.get<Page<Member>>(`/organizations/${org.id}/members`, { pageSize: 100 }) });
}
export const useProjectMembers = (projectId: string | undefined) =>
  useQuery({ queryKey: ['project', projectId, 'members'], queryFn: () => api.get<ProjectMember[]>(`/projects/${projectId}/members`), enabled: Boolean(projectId) });

/** Everyone in the organization who can take part in the work. */
export function MemberSelect({ exclude = [], includeViewers, empty = 'Choose a person', ...props }: ComponentProps<'select'> & { exclude?: string[]; includeViewers?: boolean; empty?: string }) {
  const { data } = useMembers();
  return (
    <Select {...props}>
      <option value="">{empty}</option>
      {data?.items.filter((member) => !exclude.includes(member.id) && (includeViewers || member.role !== 'VIEWER')).map((member) => <option key={member.id} value={member.id}>{member.name}</option>)}
    </Select>
  );
}
