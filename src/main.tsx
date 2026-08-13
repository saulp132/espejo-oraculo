import {createRoot} from 'react-dom/client';
import './styles.css';
import './intro.css';
import './session.css';
import {Oracle} from './oracle';
createRoot(document.getElementById('root')!).render(<Oracle/>);
