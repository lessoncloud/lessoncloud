import { MarketHeader, MarketFooter } from '../../components/market-shell';
import { Pricing } from './pricing';
import './pricing.css';

export const metadata = {
  title: 'Pricing · LessonCloud',
  description:
    'Compare monthly LessonCloud plans for creating lessons, building 3D simulations and planning together.',
};

export default function PricingPage() {
  return (
    <div className="pricing">
      <MarketHeader />
      <main id="main">
        <header>
          <p className="price-label">LessonCloud pricing</p>
          <h1>3D in Every Classroom</h1>
          <p>Plan school lessons, college labs and university lectures on your own or with your department.</p>
        </header>
        <Pricing />
      </main>
      <MarketFooter />
    </div>
  );
}
