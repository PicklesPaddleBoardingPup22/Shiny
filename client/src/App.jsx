import { BrowserRouter, Routes, Route } from 'react-router-dom';
import { AuthProvider } from './contexts/AuthContext';
import { PageContextProvider } from './contexts/PageContext';
import ProtectedRoute from './components/ProtectedRoute';
import Layout from './components/Layout';
import Login from './pages/Login';
import Dashboard from './pages/Dashboard';
import Experiments from './pages/Experiments';
import NewExperiment from './pages/NewExperiment';
import ExperimentDetail from './pages/ExperimentDetail';
import EditExperiment from './pages/EditExperiment';
import EditResults from './pages/EditResults';
import CompleteExperiment from './pages/CompleteExperiment';
import Report from './pages/Report';
import Backlog from './pages/Backlog';
import Team from './pages/Team';
import TeamMemberProfile from './pages/TeamMemberProfile';

function App() {
  return (
    <AuthProvider>
      <PageContextProvider>
        <BrowserRouter>
          <Routes>
            {/* Public route */}
            <Route path="/login" element={<Login />} />

            {/* Protected routes */}
            <Route
              path="/"
              element={
                <ProtectedRoute>
                  <Layout />
                </ProtectedRoute>
              }
            >
              <Route index element={<Dashboard />} />
              <Route path="experiments" element={<Experiments />} />
              <Route path="experiments/new" element={<NewExperiment />} />
              <Route path="experiments/:id" element={<ExperimentDetail />} />
              <Route path="experiments/:id/edit" element={<EditExperiment />} />
              <Route path="experiments/:id/edit-results" element={<EditResults />} />
              <Route path="experiments/:id/complete" element={<CompleteExperiment />} />
              <Route path="experiments/:id/report" element={<Report />} />
              <Route path="backlog" element={<Backlog />} />
              <Route path="team" element={<Team />} />
              <Route path="team/:id" element={<TeamMemberProfile />} />
            </Route>
          </Routes>
        </BrowserRouter>
      </PageContextProvider>
    </AuthProvider>
  );
}

export default App;
