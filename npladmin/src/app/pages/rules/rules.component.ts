import { Component } from '@angular/core';

/** ICC rules the scoring engine applies (text ported from Run Count). */
@Component({
  selector: 'app-rules',
  standalone: true,
  templateUrl: './rules.component.html',
  styles: [':host ::ng-deep .rules li { margin-bottom: .35rem; }'],
})
export class RulesComponent {}
