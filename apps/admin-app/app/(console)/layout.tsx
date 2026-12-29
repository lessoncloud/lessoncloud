import type { ReactNode } from 'react';
import { ActionProvider } from '@/components/actions';
import { Shell } from '@/components/shell';
import { requireSession } from '@/server/auth';
import { env } from '@/server/env';

export default async function ConsoleLayout({ children }: { children: ReactNode }) {
  const session = await requireSession();
  return (
    <ActionProvider>
      <Shell name={session.name} role={session.role} database={env().database} webOrigin={env().webOrigin}>
        {children}
      </Shell>
    </ActionProvider>
  );
}
