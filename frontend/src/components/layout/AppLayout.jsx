import { Outlet } from 'react-router-dom';
import Sidebar from './Sidebar.jsx';
import Navbar from './Navbar.jsx';
import GlitterBackground from './GlitterBackground.jsx';

export default function AppLayout() {
  return (
    <>
      <div className="bg-layer" />
      <div className="grain" />
      <GlitterBackground />
      <div className="app-shell">
        <Sidebar />
        <main className="main">
          <Navbar />
          <div className="page-enter" key={window.location.pathname}>
            <Outlet />
          </div>
        </main>
      </div>
    </>
  );
}
