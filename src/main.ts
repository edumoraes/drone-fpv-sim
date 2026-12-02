import './style.css';
import { Game } from './game/game';

const game = new Game(document.getElementById('app')!);
game.start();

// Acesso para depuração pelo console do navegador.
(window as unknown as { __game: Game }).__game = game;
