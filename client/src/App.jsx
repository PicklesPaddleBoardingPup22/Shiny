import { useState, useEffect } from 'react';

function App() {
  const [message, setMessage] = useState('Loading...');

  useEffect(() => {
    fetch('/api/hello')
      .then(res => res.json())
      .then(data => setMessage(data.message))
      .catch(() => setMessage('Failed to connect to server'));
  }, []);

  return (
    <div className="app">
      <h1>Shiny</h1>
      <p>Server says: {message}</p>
    </div>
  );
}

export default App;
