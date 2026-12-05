import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router';
import App from './App.jsx';
import { FlowProvider } from './state/flow.jsx';
import { SessionProvider } from './state/session.jsx';
import './index.css';

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <BrowserRouter>
      <SessionProvider>
        <FlowProvider>
          <App />
        </FlowProvider>
      </SessionProvider>
    </BrowserRouter>
  </StrictMode>,
);
