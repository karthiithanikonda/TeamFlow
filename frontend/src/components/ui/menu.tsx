import { DropdownMenu } from 'radix-ui';
import type { ComponentProps, ReactNode } from 'react';
import { cn } from '@/utils/cn';

export function Menu({ trigger, children, align = 'end', className }: { trigger: ReactNode; children: ReactNode; align?: 'start' | 'end'; className?: string }) {
  return (
    <DropdownMenu.Root>
      <DropdownMenu.Trigger asChild>{trigger}</DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content align={align} sideOffset={6} className={cn('z-50 max-h-(--radix-dropdown-menu-content-available-height) min-w-48 overflow-y-auto rounded-lg border bg-surface p-1 text-sm shadow-lg', className)}>
          {children}
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );
}

export const MenuItem = ({ className, danger, ...props }: ComponentProps<typeof DropdownMenu.Item> & { danger?: boolean }) => (
  <DropdownMenu.Item
    className={cn('flex cursor-pointer items-center gap-2 rounded-md px-2.5 py-2 outline-none data-disabled:pointer-events-none data-disabled:opacity-50 data-highlighted:bg-ink/6 [&_svg]:size-4 [&_svg]:text-muted', danger && 'text-danger [&_svg]:text-danger', className)}
    {...props}
  />
);
export const MenuLabel = ({ className, ...props }: ComponentProps<typeof DropdownMenu.Label>) => <DropdownMenu.Label className={cn('px-2.5 py-1.5 text-xs text-muted', className)} {...props} />;
export const MenuSeparator = () => <DropdownMenu.Separator className="my-1 h-px bg-line" />;
