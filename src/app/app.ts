import { Component } from '@angular/core';
import { RouterOutlet } from '@angular/router';
import { ConfirmarHostComponent } from './layout/confirmar/confirmar';

@Component({
  selector: 'app-root',
  imports: [RouterOutlet, ConfirmarHostComponent],
  templateUrl: './app.html',
  styleUrl: './app.scss',
})
export class App {}
