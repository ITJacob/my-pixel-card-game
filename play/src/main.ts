import { App } from './ui/app.js';
import { setupPwa } from './pwa.js';
import './styles.css';

setupPwa();
const root = document.querySelector<HTMLElement>('#app');
if (!root) throw new Error('Missing #app');
new App(root).start();
