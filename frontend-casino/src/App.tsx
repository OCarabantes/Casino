import React from 'react';
import { BrowserRouter as Router, Routes, Route } from 'react-router-dom';

// Importamos tus componentes nuevos
import Layout from './components/Layout';
import Dashboard from './pages/Dashboard';

function App() {
  return (
    <Router>
      {/* El Layout envuelve todo para que el menú lateral siempre esté visible */}
      <Layout>
        <Routes>
          {/* Cuando la ruta es "/", mostramos el Dashboard */}
          <Route path="/" element={<Dashboard />} />
          
          {/* Aquí agregarás las otras páginas cuando las crees */}
          {/* <Route path="/usuarios" element={<Usuarios />} /> */}
        </Routes>
      </Layout>
    </Router>
  );
}

export default App;