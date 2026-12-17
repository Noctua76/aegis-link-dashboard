import alerts from '../assets/settings/aegis-settings-alerts.webp';
import sites from '../assets/settings/aegis-settings-sites.webp';
import guards from '../assets/settings/aegis-settings-guards.webp';
import users from '../assets/settings/aegis-settings-users.webp';
import system from '../assets/settings/aegis-settings-system.webp';
import owner from '../assets/settings/aegis-settings-owner.webp';

const illustrations = { alerts, sites, guards, users, system, owner };

export default function SettingsIllustration({ theme, children }) {
  return (
    <div className="settings-illustration-column">
      {children}
      <div className="settings-illustration" data-theme={theme} aria-hidden="true">
        <img src={illustrations[theme]} alt="" loading="lazy"
          onError={event => { event.currentTarget.hidden = true; }} />
      </div>
    </div>
  );
}
