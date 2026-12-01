import Sidebar from './Sidebar.jsx';
import Topbar from './Topbar.jsx';

export default function AdminLayout({ children }) {
  return (
    <div className="flex h-screen w-full bg-background print:block print:h-auto">
      <div className="contents print:hidden"><Sidebar /></div>
      <div className="flex flex-col flex-1 min-w-0 overflow-hidden print:overflow-visible">
        <div className="print:hidden"><Topbar /></div>
        <main className="flex-1 overflow-y-auto p-6 print:overflow-visible print:p-0">
          <div className="w-full">
            {children}
          </div>
        </main>
      </div>
    </div>
  );
}
