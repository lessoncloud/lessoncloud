import { mssCatalog } from '../../../server/api/lib/mss-catalog';
import { publicSimulations, type PublicSimulation } from '../../../server/api/lib/public-simulations';
import Gallery, { type Models } from './gallery';

/** Not awaited: the page's header and search show at once and the cards follow when they arrive. */
export default function Catalog({ experiences = false }: { experiences?: boolean }) {
  const models: Promise<Models> = mssCatalog(process.env).then(
    (items) => ({ items, failed: false }),
    () => ({ items: [], failed: true }),
  );
  // A problem here only hides the teachers' simulations; the models still show.
  const simulations: Promise<PublicSimulation[]> = publicSimulations(process.env.JWT_REFRESH_SECRET ?? '').catch(
    (error: Error) => {
      console.warn('[gallery] public simulations', error.message);
      return [];
    },
  );
  return <Gallery experiences={experiences} models={models} simulations={simulations} />;
}
