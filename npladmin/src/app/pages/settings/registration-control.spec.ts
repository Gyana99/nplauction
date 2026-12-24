import { ComponentFixture, TestBed } from '@angular/core/testing';
import { of, throwError } from 'rxjs';
import { Settings } from '../../core/models/models';
import { AdminApiService } from '../../core/services/admin-api.service';
import { UiService } from '../../core/services/ui.service';
import { RegistrationControlComponent } from './registration-control.component';

describe('Registration control', () => {
  let f: ComponentFixture<RegistrationControlComponent>;
  let update: jasmine.Spy;
  let ui: jasmine.SpyObj<UiService>;
  const show = (open: string, closes = '') => { f.componentRef.setInput('settings', { registration_open: open, registration_closes_at: closes } as unknown as Settings); f.detectChanges(); };
  const text = () => (f.nativeElement as HTMLElement).textContent!;
  const click = async () => { f.nativeElement.querySelector('button').click(); await new Promise((r) => setTimeout(r)); f.detectChanges(); };

  beforeEach(() => {
    update = jasmine.createSpy('updateSettings').and.callFake((b) => of({ status: true, data: b }));
    ui = jasmine.createSpyObj<UiService>('UiService', ['toast', 'error', 'confirm', 'apiMessage']);
    ui.confirm.and.resolveTo(true);
    TestBed.configureTestingModule({ imports: [RegistrationControlComponent], providers: [{ provide: AdminApiService, useValue: { updateSettings: update } }, { provide: UiService, useValue: ui }] });
    f = TestBed.createComponent(RegistrationControlComponent);
  });

  it('RC-01 stops open registration and reports the new settings', async () => {
    const changed = jasmine.createSpy();
    f.componentInstance.changed.subscribe(changed);
    show('1');
    expect(text()).toContain('OPEN');
    await click();
    expect(update).toHaveBeenCalledOnceWith({ registration_open: 0 });
    expect(changed).toHaveBeenCalled();
  });

  it('RC-02 starts stopped registration and keeps a future closing time', async () => {
    show('0', '2099-01-01T00:00');
    expect(text()).toContain('STOPPED');
    await click();
    expect(update).toHaveBeenCalledOnceWith({ registration_open: 1 });
  });

  it('RC-03 clears a closing time that has passed when starting', async () => {
    show('1', '2020-01-01T00:00');
    expect(text()).toContain('STOPPED');
    await click();
    expect(update).toHaveBeenCalledOnceWith({ registration_open: 1, registration_closes_at: '' });
  });

  it('RC-04 does nothing when cancelled, and shows an error when saving fails', async () => {
    show('1');
    ui.confirm.and.resolveTo(false);
    await click();
    expect(update).not.toHaveBeenCalled();
    ui.confirm.and.resolveTo(true);
    update.and.returnValue(throwError(() => ({ status: 500 })));
    await click();
    expect(ui.error).toHaveBeenCalled();
    expect(text()).toContain('OPEN');
  });
});
