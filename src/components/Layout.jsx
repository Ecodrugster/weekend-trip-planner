import { NavLink, Outlet } from 'react-router-dom';
import { useApp } from '../context/AppContext.jsx';
import { VARIANT } from '../config/variant.js';

export default function Layout() {
  const { home, places } = useApp();

  return (
    <div className="app-shell">
      <header className="app-header">
        <div className="container header-inner">
          <div className="brand-block">
            <NavLink to="/" className="brand-title">
              Куда поехать на выходные
            </NavLink>
            <span className="brand-subtitle">
              Вариант {VARIANT.number} · {VARIANT.level} · Дом: <strong>{home.name}</strong>
            </span>
          </div>

          <nav className="nav-links" aria-label="Основная навигация">
            <NavLink
              to="/"
              end
              className={({ isActive }) => (isActive ? 'nav-link active' : 'nav-link')}
            >
              Рейтинг
            </NavLink>
            <NavLink
              to="/places"
              className={({ isActive }) => (isActive ? 'nav-link active' : 'nav-link')}
            >
              Места ({places.length}/10)
            </NavLink>
          </nav>
        </div>
      </header>

      <main className="container main-content">
        <Outlet />
      </main>

      <footer className="app-footer">
        <div className="container footer-inner">
          <span>Прогноз и архив: Open-Meteo (Asia/Almaty)</span>
          <span>Кеш прогноза: 30 мин · Лимит мест: 10</span>
        </div>
      </footer>
    </div>
  );
}
