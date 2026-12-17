import { DatePipe } from '@angular/common';
import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { ConectorIaClave, ConectorIaService } from '../../core/conector-ia';
import { BusinessContextService } from '../../core/business-context';

// BP-428 bloque 1 (17-dic-2026) -- "Conectá tu IA": el administrador crea y revoca las claves con las que Claude, Claude Code
// o Cursor consultan buscaprecios.online/mcp en nombre de la cuenta, y la pantalla explica cómo cargarlas. Solo Cadena;
// los demás planes ven la explicación con el candado. Misma pantalla que la del panel de DistribucionIQ.
type Cliente = 'claude' | 'claudecode' | 'cursor' | 'chatgpt';
const URL_POR_DEFECTO = 'https://buscaprecios.online/mcp';

@Component({
  selector: 'app-conecta-tu-ia',
  standalone: true,
  imports: [FormsModule, DatePipe, RouterLink, MatButtonModule, MatFormFieldModule, MatIconModule, MatInputModule, MatProgressSpinnerModule],
  templateUrl: './conecta-tu-ia.html',
  styleUrl: './conecta-tu-ia.scss',
})
export class ConectaTuIaComponent implements OnInit {
  private readonly contexto = inject(BusinessContextService);
  private readonly api = inject(ConectorIaService);

  protected readonly cargando = signal(true);
  protected readonly error = signal<string | null>(null);
  protected readonly businessAccountId = signal<number | null>(null);
  protected readonly razonSocial = signal<string | null>(null);
  protected readonly habilitada = signal(false);
  protected readonly plan = signal('');
  protected readonly esAdministrador = signal(false);
  protected readonly maximo = signal(10);
  protected readonly url = signal(URL_POR_DEFECTO);
  protected readonly claves = signal<ConectorIaClave[]>([]);
  protected readonly activas = computed(() => this.claves().filter((c) => !c.revocadaAtUtc).length);

  protected readonly clientes: { id: Cliente; nombre: string }[] = [
    { id: 'claude', nombre: 'Claude' },
    { id: 'claudecode', nombre: 'Claude Code' },
    { id: 'cursor', nombre: 'Cursor' },
    { id: 'chatgpt', nombre: 'ChatGPT' },
  ];
  protected readonly cliente = signal<Cliente>('claude');

  protected readonly nombre = signal('');
  protected readonly creando = signal(false);
  /** La clave recién creada: se muestra una sola vez. */
  protected readonly nueva = signal<string | null>(null);
  protected readonly copiado = signal<string | null>(null);
  protected readonly confirmandoRevocar = signal<number | null>(null);

  private readonly claveParaCodigo = computed(() => this.nueva() ?? 'PEGÁ_ACÁ_TU_CLAVE');
  protected readonly header = computed(() => 'Bearer ' + this.claveParaCodigo());
  protected readonly comandoClaudeCode = computed(
    () => `claude mcp add --transport http buscaprecios ${this.url()} --header "Authorization: Bearer ${this.claveParaCodigo()}"`,
  );
  protected readonly jsonCursor = computed(() =>
    JSON.stringify({ mcpServers: { buscaprecios: { url: this.url(), headers: { Authorization: 'Bearer ' + this.claveParaCodigo() } } } }, null, 2),
  );

  ngOnInit(): void {
    this.contexto.load().subscribe({
      next: (ctx) => {
        if (!ctx) { this.cargando.set(false); return; }
        this.businessAccountId.set(ctx.account.businessAccountId);
        this.razonSocial.set(ctx.account.razonSocial);
        this.cargar();
      },
      error: () => { this.cargando.set(false); this.error.set('No se pudo cargar tu cuenta. Recargá la página.'); },
    });
  }

  private cargar(): void {
    const id = this.businessAccountId();
    if (!id) return;
    this.api.estado(id).subscribe({
      next: (e) => {
        this.cargando.set(false);
        this.habilitada.set(e.habilitada);
        this.plan.set(e.plan);
        this.esAdministrador.set(e.esAdministrador);
        this.maximo.set(e.maximo);
        this.url.set(e.url || URL_POR_DEFECTO);
        this.claves.set(e.claves);
      },
      error: (err) => {
        this.cargando.set(false);
        this.error.set(err?.error?.error ?? 'No se pudo cargar Conectá tu IA. Probá de nuevo en unos minutos.');
      },
    });
  }

  protected crear(): void {
    const id = this.businessAccountId();
    if (!id) return;
    this.creando.set(true);
    this.error.set(null);
    this.api.crear(id, this.nombre().trim()).subscribe({
      next: (r) => {
        this.creando.set(false);
        this.nueva.set(r.enClaro);
        this.nombre.set('');
        this.claves.update((l) => [r.clave, ...l]);
      },
      error: (err) => {
        this.creando.set(false);
        this.error.set(err?.error?.error ?? 'No se pudo crear la clave. Probá de nuevo.');
      },
    });
  }

  protected revocar(c: ConectorIaClave): void {
    const id = this.businessAccountId();
    if (!id) return;
    this.error.set(null);
    this.api.revocar(id, c.id).subscribe({
      next: () => {
        this.confirmandoRevocar.set(null);
        this.claves.update((l) => l.map((x) => (x.id === c.id ? { ...x, revocadaAtUtc: new Date().toISOString() } : x)));
      },
      error: (err) => {
        this.confirmandoRevocar.set(null);
        this.error.set(err?.error?.error ?? 'No se pudo revocar la clave. Probá de nuevo.');
      },
    });
  }

  protected async copiar(texto: string, que: string): Promise<void> {
    try {
      await navigator.clipboard.writeText(texto);
      this.copiado.set(que);
      setTimeout(() => this.copiado.set(null), 2500);
    } catch {
      this.copiado.set(null);
    }
  }
}
