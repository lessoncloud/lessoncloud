import { redirect } from 'next/navigation';
import { modelLabPath } from '@/lib/studio-paths';

/** The list of saved models is Model Lab's first page now; old links still work. */
export default function Page() {
  redirect(modelLabPath);
}
