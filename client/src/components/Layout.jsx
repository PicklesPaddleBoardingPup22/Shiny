import { useState } from 'react';
import { NavLink, Outlet, Link } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import AssistantChat from './AssistantChat';

const navItems = [
  { path: '/', label: 'Dashboard', icon: '🏠' },
  { path: '/experiments', label: 'Experiments', icon: '🧪' },
  { path: '/backlog', label: 'Backlog', icon: '💡' },
  { path: '/team', label: 'Team', icon: '👤' },
];

export default function Layout() {
  const { user: currentUser, logout } = useAuth();
  const [showUserMenu, setShowUserMenu] = useState(false);

  return (
    <div className="flex h-screen bg-gradient-to-br from-blue-50 to-red-50">
      {/* Sidebar */}
      <aside className="w-64 bg-gradient-to-b from-blue-900 via-indigo-900 to-red-900 text-white flex flex-col shadow-xl">
        {/* Logo */}
        <div className="p-6 border-b border-blue-700/50">
          <h1 className="text-2xl font-bold flex items-center gap-2">
            <span className="text-3xl">✨</span>
            <span className="text-white">
              Shiny
            </span>
          </h1>
          <p className="text-blue-300 text-sm mt-1">Experimentation Lab</p>
        </div>

        {/* Navigation */}
        <nav className="flex-1 p-4">
          <ul className="space-y-2">
            {navItems.map((item) => (
              <li key={item.path}>
                <NavLink
                  to={item.path}
                  className={({ isActive }) =>
                    `flex items-center gap-3 px-4 py-3 rounded-lg transition-all duration-200 ${
                      isActive
                        ? 'bg-white/10 text-white shadow-lg'
                        : 'text-blue-200 hover:bg-white/5 hover:text-white'
                    }`
                  }
                >
                  <span className="text-xl">{item.icon}</span>
                  <span className="font-medium">{item.label}</span>
                </NavLink>
              </li>
            ))}
          </ul>
        </nav>
      </aside>

      {/* Main Content */}
      <div className="flex-1 flex flex-col overflow-hidden">
        {/* Header */}
        <header className="bg-white shadow-sm border-b border-gray-200 px-6 py-4">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-lg font-semibold text-gray-800">The Lab</h2>
              <p className="text-sm text-gray-500">Where Layercode's ideas come to life.</p>
            </div>
            <div className="relative">
              <button
                onClick={() => setShowUserMenu(!showUserMenu)}
                className="flex items-center gap-3 hover:bg-gray-50 rounded-lg px-3 py-2 -mr-3 transition-colors"
              >
                <div className="text-right">
                  <p className="text-sm font-medium text-gray-800">{currentUser?.name}</p>
                  <p className="text-xs text-blue-600">{currentUser?.scientistName}</p>
                </div>
                <img
                  src={currentUser?.profilePicUrl || `/team/${currentUser?.name?.toLowerCase()}.png`}
                  alt={currentUser?.name}
                  className="w-10 h-10 rounded-full object-cover shadow-md"
                />
              </button>

              {/* User dropdown menu */}
              {showUserMenu && (
                <>
                  <div
                    className="fixed inset-0 z-40"
                    onClick={() => setShowUserMenu(false)}
                  />
                  <div className="absolute right-0 mt-2 w-48 bg-white rounded-lg shadow-lg border border-gray-100 py-1 z-50">
                    <Link
                      to={`/team/${currentUser?.id}`}
                      onClick={() => setShowUserMenu(false)}
                      className="flex items-center gap-2 px-4 py-2 text-sm text-gray-700 hover:bg-gray-50"
                    >
                      <span>👤</span> My Profile
                    </Link>
                    <hr className="my-1 border-gray-100" />
                    <button
                      onClick={() => {
                        setShowUserMenu(false);
                        logout();
                      }}
                      className="w-full flex items-center gap-2 px-4 py-2 text-sm text-red-600 hover:bg-red-50"
                    >
                      <span>🚪</span> Sign Out
                    </button>
                  </div>
                </>
              )}
            </div>
          </div>
        </header>

        {/* Page Content */}
        <main className="flex-1 overflow-auto p-6">
          <Outlet />
        </main>
      </div>

      {/* Global Assistant Chat */}
      <AssistantChat />
    </div>
  );
}
