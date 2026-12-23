import { mssCatalog } from '../../../server/api/lib/mss-catalog';
import Gallery from './gallery';

export default async function Catalog({ experiences = false }: { experiences?: boolean }) {
  try {
    const items = await mssCatalog(process.env);
    return <Gallery experiences={experiences} models={items} />;
  } catch {
    return <Gallery experiences={experiences} models={[]} modelsFailed />;
  }
}
