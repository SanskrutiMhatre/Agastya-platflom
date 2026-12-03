// About the application and the people who built it.

import { BrandMark } from '../components/BrandMark';
import { Icon, type IconName } from '../components/Icon';
import { initialsOf } from '../components/ui';
import { useApp } from '../store/appSettings';
import '../styles/pages/help.css';
import { AdmHead } from './adminParts';

const VERSION = typeof __AGASTYA_CLIENT_VERSION__ === 'string' ? __AGASTYA_CLIENT_VERSION__ : '';
export const TEAM_NAME = 'Team Prathamesh';
export const TEAM = ['Prathamesh Naik', 'Darpan Mhatre', 'Ammar Nagarji', 'Sanskruti Mhatre'];
const FORMATS: Array<{ name: string; icon: IconName; text: string }> = [
  { name: 'S1000D', icon: 'package', text: 'Data modules and publication modules, checked against the schemas and business rules.' },
  { name: 'JSS', icon: 'book', text: 'Joint Services Specification books for Land and Naval equipment.' },
  { name: 'JSG', icon: 'file', text: 'User Handbooks and Illustrated Spare Parts Lists.' },
];

export function AboutPage() {
  const appName = useApp((s) => s.settings.appName);
  return (
    <div className="v2-page adm help-about" data-testid="about-page">
      <div className="help-wrap">
        <AdmHead title="About" sub="The application and its development team." />

        <section className="help-hero" aria-labelledby="about-app">
          <span className="help-mark" aria-hidden="true"><BrandMark size={44} /></span>
          <div className="help-hero-text">
            <h3 id="about-app">{appName}</h3>
            <p>Offline, on-premises authoring and publishing for technical manuals.</p>
          </div>
          {VERSION ? <span className="help-version">Version {VERSION}</span> : null}
        </section>

        <section aria-labelledby="about-team">
          <div className="help-section-head">
            <h3 id="about-team">Development team</h3>
            <p className="muted">{appName} was designed and developed by the <strong>{TEAM_NAME}</strong>.</p>
          </div>
          <ul className="help-team">
            {TEAM.map((name) => (
              <li key={name} className="card help-person" data-testid="team-member">
                <span className="help-avatar" aria-hidden="true">{initialsOf(name)}</span>
                <strong className="help-name">{name}</strong>
                <span className="badge accent">{TEAM_NAME}</span>
              </li>
            ))}
          </ul>
        </section>

        <section aria-labelledby="about-formats">
          <div className="help-section-head"><h3 id="about-formats">What the team built</h3></div>
          <ul className="help-formats">
            {FORMATS.map((f) => (
              <li key={f.name} className="card help-format">
                <span className="help-format-icon" aria-hidden="true"><Icon name={f.icon} size={20} /></span>
                <div><strong>{f.name}</strong><p className="muted">{f.text}</p></div>
              </li>
            ))}
          </ul>
        </section>
      </div>
    </div>
  );
}
