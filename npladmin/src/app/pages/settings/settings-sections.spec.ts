import { ComponentFixture, TestBed } from '@angular/core/testing';
import { of } from 'rxjs';
import { signal } from '@angular/core';
import { AdminApiService } from '../../core/services/admin-api.service';
import { BrandingService } from '../../core/services/branding.service';
import { UiService } from '../../core/services/ui.service';
import { BrandingSettingsComponent } from './branding-settings.component';
import { OrganiserManagementComponent } from './organiser-management.component';

const PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
const pngFile = () => new File([Uint8Array.from(atob(PNG), (c) => c.charCodeAt(0))], 'logo.png', { type: 'image/png' });
async function choose(input: HTMLInputElement, file: File): Promise<void> {
  const dt = new DataTransfer();
  dt.items.add(file);
  input.files = dt.files;
  input.dispatchEvent(new Event('change'));
  await new Promise((r) => setTimeout(r, 100));
}
const ui = () => jasmine.createSpyObj<UiService>('UiService', ['toast', 'error', 'confirm', 'apiMessage']);

describe('Branding settings', () => {
  let f: ComponentFixture<BrandingSettingsComponent>;
  let el: HTMLElement;
  let save: jasmine.Spy;
  const data = signal({ name: null as string | null, tagline: null, logo: 'old.png' as string | null, favicon: null });
  const button = (t: string) => Array.from(el.querySelectorAll('button')).find((b) => b.textContent!.includes(t))!;

  beforeEach(() => {
    data.set({ name: null, tagline: null, logo: 'old.png', favicon: null });
    save = jasmine.createSpy('save').and.callFake((b) => { data.update((d) => ({ ...d, name: b.name })); return of({ status: true }); });
    TestBed.configureTestingModule({
      imports: [BrandingSettingsComponent],
      providers: [{ provide: BrandingService, useValue: { data, save, url: (x: string | null) => (x ? '/b/' + x : null) } }, { provide: UiService, useValue: ui() }],
    });
    f = TestBed.createComponent(BrandingSettingsComponent);
    f.detectChanges();
    el = f.nativeElement;
  });

  it('BS-01 saves the name only when something changed', async () => {
    await f.whenStable();
    expect(button('Update branding').disabled).toBeTrue();
    const name = el.querySelector<HTMLInputElement>('#b-name')!;
    name.value = 'Premier Cup'; name.dispatchEvent(new Event('input')); f.detectChanges();
    expect(el.querySelector('.brand-preview strong')!.textContent).toBe('Premier Cup');
    button('Update branding').click(); f.detectChanges();
    expect(save).toHaveBeenCalledOnceWith({ name: 'Premier Cup', tagline: '' });
    expect(button('Update branding').disabled).toBeTrue();
  });

  it('BS-02 previews a new logo before it is saved', async () => {
    await choose(el.querySelector<HTMLInputElement>('input[type=file]')!, pngFile()); f.detectChanges();
    expect(el.querySelector('.brand-preview img')!.getAttribute('src')).toContain('data:image/png');
    button('Update branding').click();
    expect(save.calls.mostRecent().args[0].logo).toContain('data:image/png');
  });

  it('BS-03 removes the logo and falls back to the built-in one', () => {
    button('Remove').click(); f.detectChanges();
    expect(el.querySelector('.brand-preview img')!.getAttribute('src')).toContain('assets/img/npl-logo.png');
    button('Update branding').click();
    expect(save.calls.mostRecent().args[0].remove_logo).toBeTrue();
  });

  it('BS-04 refuses files that are not images', async () => {
    await choose(el.querySelector<HTMLInputElement>('input[type=file]')!, new File(['x'], 'x.pdf', { type: 'application/pdf' })); f.detectChanges();
    expect(button('Update branding').disabled).toBeTrue();
  });
});

describe('Organiser management', () => {
  let f: ComponentFixture<OrganiserManagementComponent>;
  let el: HTMLElement;
  let api: Record<string, jasmine.Spy>;
  let box: jasmine.SpyObj<UiService>;
  const org = (id: number) => ({ id, name: 'Org ' + id, designation: 'President', photo: null, phone: null, season_year: null, display_order: id, is_active: 1, show_in_presentation: 1 });

  beforeEach(() => {
    const ok = () => of({ status: true, data: [org(1), org(2)] });
    api = { organisers: jasmine.createSpy().and.returnValue(of([org(1), org(2)])) };
    for (const m of ['saveOrganiser', 'setOrganiserStatus', 'reorderOrganisers', 'deleteOrganiser']) api[m] = jasmine.createSpy(m).and.callFake(ok);
    box = ui();
    TestBed.configureTestingModule({
      imports: [OrganiserManagementComponent],
      providers: [{ provide: AdminApiService, useValue: { ...api, img: { organiser: '/o/' } } }, { provide: UiService, useValue: box }],
    });
    f = TestBed.createComponent(OrganiserManagementComponent);
    f.detectChanges();
    el = f.nativeElement;
  });
  const byLabel = (l: string) => el.querySelector<HTMLElement>(`[aria-label="${l}"]`)!;

  it('OM-01 adds an organiser, and requires name and position', () => {
    el.querySelector<HTMLButtonElement>('.panel-head button')!.click(); f.detectChanges();
    const submit = () => { document.querySelector<HTMLButtonElement>('button[form=orgForm]')!.click(); f.detectChanges(); };
    submit();
    expect(api['saveOrganiser']).not.toHaveBeenCalled();
    for (const [id, v] of [['o-name', 'Asha'], ['o-pos', 'Secretary']]) {
      const i = document.getElementById(id) as HTMLInputElement; i.value = v; i.dispatchEvent(new Event('input'));
    }
    submit();
    expect(api['saveOrganiser']).toHaveBeenCalledWith(jasmine.objectContaining({ name: 'Asha', designation: 'Secretary', is_active: true, show_in_presentation: true, id: undefined }));
    expect(document.getElementById('orgForm')).toBeNull();
  });

  it('OM-02 edits an existing organiser', () => {
    byLabel('Edit Org 2').click(); f.detectChanges();
    expect((document.getElementById('o-name') as HTMLInputElement).value).toBe('Org 2');
    document.querySelector<HTMLButtonElement>('button[form=orgForm]')!.click();
    expect(api['saveOrganiser'].calls.mostRecent().args[0].id).toBe(2);
  });

  it('OM-03 deactivates, hides from the presentation and reorders', () => {
    byLabel('Org 1 is active').click();
    expect(api['setOrganiserStatus']).toHaveBeenCalledWith(1, { is_active: false });
    byLabel('Show Org 2 in the auction presentation').click();
    expect(api['setOrganiserStatus']).toHaveBeenCalledWith(2, { show_in_presentation: false });
    byLabel('Move Org 2 up').click();
    expect(api['reorderOrganisers']).toHaveBeenCalledWith([2, 1]);
  });

  it('OM-04 deletes only after confirmation', async () => {
    box.confirm.and.resolveTo(false);
    byLabel('Delete Org 1').click(); await f.whenStable();
    expect(api['deleteOrganiser']).not.toHaveBeenCalled();
    box.confirm.and.resolveTo(true);
    byLabel('Delete Org 1').click(); await f.whenStable();
    expect(api['deleteOrganiser']).toHaveBeenCalledWith(1);
  });
});
