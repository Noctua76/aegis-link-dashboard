import {workspaceIdentityLabel} from '../utils/workspaceIdentity.js';
import './DashboardFooter.css';

export default function DashboardFooter({user, ready, version}) {
  return <footer className="dashboard-footer" aria-label="Operational workspace identity">
    <span>Aegis Link by Noctua Core</span>
    <span className="dashboard-footer-workspace">{workspaceIdentityLabel(user, ready)}</span>
    <span>Dashboard {version} · © {new Date().getFullYear()} Noctua Core</span>
  </footer>;
}
