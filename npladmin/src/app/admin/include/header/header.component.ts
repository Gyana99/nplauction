import { Component, EventEmitter, Output } from '@angular/core';
import { Router } from '@angular/router';
import { EncryptionService } from 'src/app/services/encryption.service';
import { AuthService } from 'src/app/services/auth.service';

@Component({
  selector: 'app-header',
  templateUrl: './header.component.html',
  styleUrls: ['./header.component.scss']
})
export class HeaderComponent {
// Create an event sender
  @Output() toggleSidebar = new EventEmitter<void>();
  id:any;
  user:any;
  roll:any;
  constructor(private r:Router,private en:EncryptionService,private auth:AuthService) {
    this.id = this.en.decrypt(localStorage.getItem('id'));
    this.user = this.en.decrypt(localStorage.getItem('username'));
    this.roll = this.en.decrypt(localStorage.getItem('roll'));
  }

  // This function runs when the button is clicked
  onToggle() {
   // alert(';hyu')
    this.toggleSidebar.emit();
  }
  logout(){
    this.auth.logout(); // clears the JWT and the legacy keys, then goes to /login
  }
}
