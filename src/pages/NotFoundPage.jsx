import { Link } from 'react-router-dom';

export default function NotFoundPage() {
  return (
    <section className="card empty-state">
      <h1>404 — Страница не найдена</h1>
      <p className="muted-text">
        Такого маршрута в приложении нет. Вернитесь к рейтингу выходных или списку мест.
      </p>
      <div className="empty-actions">
        <Link to="/" className="btn btn-primary">
          На главную
        </Link>
        <Link to="/places" className="btn btn-secondary">
          Выбрать места
        </Link>
      </div>
    </section>
  );
}
