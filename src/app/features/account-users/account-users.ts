import { DatePipe } from '@angular/common';
import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatChipsModule } from '@angular/material/chips';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { MatSelectChange, MatSelectModule } from '@angular/material/select';
import { MatTooltipModule } from '@angular/material/tooltip';
import { AccountUsersService } from '../../core/account-users';
import { AccountInvitationResponse, AccountMemberResponse, RolDeCuenta, memberDisplayName } from '../../core/account-users.models';
import { BusinessAccountService } from '../../core/business-account';
import { BranchListItem } from '../../core/business-account.models';
import { GestionContextoService } from '../../core/gestion-contexto';

// E-Cuenta (17-ago-2026) -- pedido de Andres: "necesitamos otro menu lateral que
// maneje los usuarios" para PreciosIQ tambien. Idéntico al AccountUsersComponent de
// distribucioniq.panel (E4.7) -- mismo backend generico (AccountUsersEndpoints.cs),
// solo cambia BusinessAccountService en vez de ProductoraAccountService para resolver
// la cuenta (una sola cuenta Comercio por usuario, primera de GET /me).
//
// currentUserRole sale de la propia lista de miembros (el que tiene isCurrentUser=true)
// en vez de pedirlo aparte -- evita un segundo request solo para saber "que puedo hacer
// yo aca". Un Manager ve la lista igual (el backend no restringe GetAccountUsers a
// Owner) pero el formulario de invitar y los botones de quitar/revocar se ocultan.
@Component({
  selector: 'app-account-users',
  standalone: true,
  imports: [
    FormsModule,
    DatePipe,
    MatButtonModule,
    MatChipsModule,
    MatFormFieldModule,
    MatIconModule,
    MatInputModule,
    MatProgressSpinnerModule,
    MatSelectModule,
    MatTooltipModule,
  ],
  templateUrl: './account-users.html',
  styleUrl: './account-users.scss',
})
export class AccountUsersComponent implements OnInit {
  private readonly businessAccountService = inject(BusinessAccountService);
  private readonly accountUsersService = inject(AccountUsersService);
  private readonly gestion = inject(GestionContextoService);

  // BP-226 (8-nov-2026) -- el Encargado de sucursal: se ofrece con el plan Cadena y más de una sucursal.
  protected readonly branches = signal<BranchListItem[]>([]);
  protected readonly conTareas = signal(false);
  protected readonly puedeEncargado = computed(() => this.conTareas() && this.branches().length > 1);
  protected readonly inviteSucursales = signal<Set<string>>(new Set());
  /** userId del Encargado al que se le están cambiando las sucursales, con la elección en curso. */
  protected readonly editandoSucursales = signal<{ userId: string; elegidas: Set<string> } | null>(null);

  protected readonly loadingAccount = signal(true);
  protected readonly businessAccountId = signal<number | null>(null);
  protected readonly razonSocial = signal<string | null>(null);

  protected readonly loadingUsers = signal(false);
  protected readonly errorMessage = signal<string | null>(null);
  protected readonly members = signal<AccountMemberResponse[]>([]);
  protected readonly pendingInvitations = signal<AccountInvitationResponse[]>([]);

  protected readonly memberDisplayName = memberDisplayName;

  protected readonly currentUserRole = computed(
    () => this.members().find((m) => m.isCurrentUser)?.role ?? null,
  );
  protected readonly isOwner = computed(() => this.currentUserRole() === 'Owner');

  // Formulario de invitacion
  protected readonly inviteEmail = signal('');
  protected readonly inviteRole = signal<RolDeCuenta>('Manager');
  protected readonly inviting = signal(false);
  protected readonly inviteError = signal<string | null>(null);
  protected readonly inviteSuccess = signal<string | null>(null);

  // userId del miembro que se esta por quitar / id de la invitacion que se esta por
  // revocar -- confirmacion inline en vez de un modal aparte (mismo criterio liviano
  // que el resto del panel).
  protected readonly confirmingRemoveUserId = signal<string | null>(null);
  protected readonly confirmingRevokeInvitationId = signal<number | null>(null);

  // 09-oct-2026 -- userId del miembro al que se le esta cambiando el rol (el select queda deshabilitado).
  protected readonly changingRoleUserId = signal<string | null>(null);

  ngOnInit(): void {
    this.businessAccountService.getMine().subscribe({
      next: (accounts) => {
        this.loadingAccount.set(false);
        if (accounts.length === 0) return;

        const account = accounts[0];
        this.businessAccountId.set(account.businessAccountId);
        this.razonSocial.set(account.razonSocial);
        this.loadUsers(account.businessAccountId);
        this.gestion.load().subscribe({
          next: (g) => {
            if (!g) return;
            this.branches.set(g.branches);
            this.conTareas.set(g.tareasSucursales);
          },
          error: () => {},
        });
      },
      error: () => {
        this.loadingAccount.set(false);
        this.errorMessage.set('No se pudo cargar tu cuenta. Probá de nuevo en unos minutos.');
      },
    });
  }

  private loadUsers(businessAccountId: number): void {
    this.loadingUsers.set(true);
    this.errorMessage.set(null);

    this.accountUsersService.list(businessAccountId).subscribe({
      next: (response) => {
        this.loadingUsers.set(false);
        this.members.set(response.members);
        this.pendingInvitations.set(response.pendingInvitations);
      },
      error: (err) => {
        this.loadingUsers.set(false);
        this.errorMessage.set(err?.error?.error ?? 'No se pudo cargar la lista de usuarios. Probá de nuevo.');
      },
    });
  }

  protected sendInvite(): void {
    const businessAccountId = this.businessAccountId();
    if (!businessAccountId) return;

    const email = this.inviteEmail().trim();
    if (!email) {
      this.inviteError.set('Ingresá un email.');
      return;
    }

    this.inviting.set(true);
    this.inviteError.set(null);
    this.inviteSuccess.set(null);

    const esEncargado = this.inviteRole() === 'Encargado';
    if (esEncargado && this.inviteSucursales().size === 0) {
      this.inviting.set(false);
      this.inviteError.set('Elegí la sucursal (o las sucursales) del encargado.');
      return;
    }
    const request = esEncargado
      ? { email, role: this.inviteRole(), sucursales: [...this.inviteSucursales()] }
      : { email, role: this.inviteRole() };
    this.accountUsersService.invite(businessAccountId, request).subscribe({
      next: (invitation) => {
        this.inviting.set(false);
        this.inviteSuccess.set(esEncargado
          ? `Invitación enviada a ${invitation.email}. Cuando la acepte, va a ver sus tareas en Mis tareas, desde el teléfono.`
          : `Invitación enviada a ${invitation.email}.`);
        this.inviteEmail.set('');
        this.inviteSucursales.set(new Set());
        this.pendingInvitations.update((list) => [...list, invitation]);
      },
      error: (err) => {
        this.inviting.set(false);
        this.inviteError.set(err?.error?.error ?? 'No se pudo enviar la invitación. Probá de nuevo.');
      },
    });
  }

  protected confirmRemoveMember(userId: string): void {
    this.confirmingRemoveUserId.set(userId);
  }

  protected cancelRemoveMember(): void {
    this.confirmingRemoveUserId.set(null);
  }

  protected removeMember(userId: string): void {
    const businessAccountId = this.businessAccountId();
    if (!businessAccountId) return;

    this.errorMessage.set(null);
    this.accountUsersService.removeMember(businessAccountId, userId).subscribe({
      next: () => {
        this.confirmingRemoveUserId.set(null);
        this.members.update((list) => list.filter((m) => m.userId !== userId));
      },
      error: (err) => {
        this.confirmingRemoveUserId.set(null);
        this.errorMessage.set(err?.error?.error ?? 'No se pudo quitar al miembro. Probá de nuevo.');
      },
    });
  }

  // 09-oct-2026 (pedido de Andres) -- antes habia que quitar a la persona y volver a invitarla.
  // Si el backend lo rechaza (por ejemplo, bajar al unico Owner), el select vuelve al rol real.
  // Un Owner que se baja a si mismo a Manager pierde los controles en el acto (isOwner se recalcula).
  protected changeRole(member: AccountMemberResponse, event: MatSelectChange): void {
    const businessAccountId = this.businessAccountId();
    const role = event.value as RolDeCuenta;
    if (!businessAccountId || role === member.role) return;

    this.errorMessage.set(null);
    this.changingRoleUserId.set(member.userId);
    this.accountUsersService.changeRole(businessAccountId, member.userId, role).subscribe({
      next: () => {
        this.changingRoleUserId.set(null);
        this.members.update((list) => list.map((m) => (m.userId === member.userId ? { ...m, role, sucursales: role === 'Encargado' ? [] : null } : m)));
        // BP-226: un Encargado nuevo arranca sin sucursales; se abren para elegirlas.
        if (role === 'Encargado') this.editandoSucursales.set({ userId: member.userId, elegidas: new Set() });
      },
      error: (err) => {
        this.changingRoleUserId.set(null);
        event.source.value = member.role;
        this.errorMessage.set(err?.error?.error ?? 'No se pudo cambiar el rol. Probá de nuevo.');
      },
    });
  }

  // ------------------------------------------------------------------ BP-226: sucursales del Encargado
  protected nombreSucursal(id: string): string {
    return this.branches().find((b) => b.branchId === id)?.branchName ?? id;
  }

  protected nombresSucursales(ids: string[] | null | undefined): string {
    return (ids ?? []).map((id) => this.nombreSucursal(id)).join(', ');
  }

  protected alternarInvite(id: string): void {
    const s = new Set(this.inviteSucursales());
    if (s.has(id)) s.delete(id); else s.add(id);
    this.inviteSucursales.set(s);
  }

  protected editarSucursales(member: AccountMemberResponse): void {
    this.editandoSucursales.set({ userId: member.userId, elegidas: new Set(member.sucursales ?? []) });
  }

  protected alternarEdicion(id: string): void {
    const e = this.editandoSucursales();
    if (!e) return;
    const s = new Set(e.elegidas);
    if (s.has(id)) s.delete(id); else s.add(id);
    this.editandoSucursales.set({ ...e, elegidas: s });
  }

  protected guardarSucursales(): void {
    const businessAccountId = this.businessAccountId();
    const e = this.editandoSucursales();
    if (!businessAccountId || !e) return;
    if (e.elegidas.size === 0) {
      this.errorMessage.set('Elegí al menos una sucursal para el encargado.');
      return;
    }
    this.errorMessage.set(null);
    this.accountUsersService.changeSucursales(businessAccountId, e.userId, [...e.elegidas]).subscribe({
      next: (r) => {
        this.members.update((list) => list.map((m) => (m.userId === e.userId ? { ...m, sucursales: r.sucursales } : m)));
        this.editandoSucursales.set(null);
      },
      error: (err) => this.errorMessage.set(err?.error?.error ?? 'No se pudieron guardar las sucursales.'),
    });
  }

  protected confirmRevokeInvitation(invitationId: number): void {
    this.confirmingRevokeInvitationId.set(invitationId);
  }

  protected cancelRevokeInvitation(): void {
    this.confirmingRevokeInvitationId.set(null);
  }

  protected revokeInvitation(invitationId: number): void {
    const businessAccountId = this.businessAccountId();
    if (!businessAccountId) return;

    this.errorMessage.set(null);
    this.accountUsersService.revokeInvitation(businessAccountId, invitationId).subscribe({
      next: () => {
        this.confirmingRevokeInvitationId.set(null);
        this.pendingInvitations.update((list) => list.filter((i) => i.id !== invitationId));
      },
      error: (err) => {
        this.confirmingRevokeInvitationId.set(null);
        this.errorMessage.set(err?.error?.error ?? 'No se pudo revocar la invitación. Probá de nuevo.');
      },
    });
  }

  // 4-dic-2026 (KB del asistente, punto 9) -- los roles en castellano. El valor que se guarda sigue siendo Owner/Manager.
  protected nombreRol(role: string): string {
    return role === 'Owner' ? 'Dueño' : role === 'Manager' ? 'Gerente' : role === 'Encargado' ? 'Encargado de sucursal' : role;
  }
}
