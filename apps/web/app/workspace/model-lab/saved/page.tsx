import { redirect } from 'next/navigation';
import { modelLabPath } from '@/lib/studio-paths';

/** The list of saved models is 3D Model Lab's first page now; old links still work. */
export default function Page() {
  redirect(modelLabPath);
}
