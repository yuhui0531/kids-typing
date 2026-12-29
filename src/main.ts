import { mount } from 'svelte';
import './fonts.css';
import './app.css';
import DesktopGate from './DesktopGate.svelte';

mount(DesktopGate, { target: document.getElementById('app')! });
