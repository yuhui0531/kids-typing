// 入口挂载后由设备检查和主程序分片的启动页接手。by AI.Coding
import { mount } from 'svelte';
import './fonts.css';
import './app.css';
import DesktopGate from './DesktopGate.svelte';

mount(DesktopGate, { target: document.getElementById('app')! });
document.getElementById('boot-help')?.remove();
