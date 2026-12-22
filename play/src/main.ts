import { App } from './ui/app.js';
import './styles.css';

const root = document.querySelector<HTMLElement>('#app');
if (!root) throw new Error('Missing #app');
new App(root).start();
