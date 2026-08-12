import React from 'react';
import {createRoot} from 'react-dom/client';
import './styles.css';
import {Oracle} from './oracle';
createRoot(document.getElementById('root')!).render(<React.StrictMode><Oracle/></React.StrictMode>);
