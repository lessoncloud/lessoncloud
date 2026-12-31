import { Mail as MailIcon } from 'lucide-react';
import { Mail } from '../../components/legal/legal-page';
import { MarketFooter, MarketHeader } from '../../components/market-shell';
import { ContactForm } from './contact-form';
import './contact.css';

export const metadata = {
  title: 'Contact us · LessonCloud',
  description: 'Contact the LessonCloud team about your account, teaching tools, plans or workshops.',
};

export default function ContactPage() {
  return (
    <>
      <MarketHeader />
      <div className="legal">
      <main id="main" className="contact-main">
        <div className="contact-intro">
          <p className="legal-kicker">Contact us</p>
          <h1>How can we help?</h1>
          <p>Ask about LessonCloud, tell us what went wrong or talk to us about bringing it to your school or college.</p>
          <div className="contact-email"><MailIcon size={19} aria-hidden /><Mail /></div>
        </div>
        <ContactForm />
      </main>
      </div>
      <MarketFooter />
    </>
  );
}
