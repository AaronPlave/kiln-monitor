import { Routes, Route } from 'react-router-dom';
import { Layout } from './components/Layout';
import { Dashboard } from './pages/Dashboard';
import { History } from './pages/History';
import { FiringDetail } from './pages/FiringDetail';
import { Settings } from './pages/Settings';
import { KilnStatusProvider } from './context/KilnStatusContext';

function App() {
  return (
    <KilnStatusProvider>
      <Routes>
        <Route path="/" element={<Layout />}>
          <Route index element={<Dashboard />} />
          <Route path="firings" element={<History />} />
          <Route path="firings/:id" element={<FiringDetail />} />
          <Route path="settings" element={<Settings />} />
        </Route>
      </Routes>
    </KilnStatusProvider>
  );
}

export default App;
