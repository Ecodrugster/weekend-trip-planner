import { Route, Routes } from 'react-router-dom';
import { AppProvider } from './context/AppContext.jsx';
import Layout from './components/Layout.jsx';
import RatingPage from './pages/RatingPage.jsx';
import PlacesPage from './pages/PlacesPage.jsx';
import PlaceDetailPage from './pages/PlaceDetailPage.jsx';
import NotFoundPage from './pages/NotFoundPage.jsx';

export default function App() {
  return (
    <AppProvider>
      <Routes>
        <Route element={<Layout />}>
          <Route path="/" element={<RatingPage />} />
          <Route path="/places" element={<PlacesPage />} />
          <Route path="/place/:key" element={<PlaceDetailPage />} />
          <Route path="*" element={<NotFoundPage />} />
        </Route>
      </Routes>
    </AppProvider>
  );
}
