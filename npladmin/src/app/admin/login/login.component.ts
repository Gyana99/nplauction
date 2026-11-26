import { Component, OnInit } from '@angular/core'; // <--- Added OnInit here
import { HttpErrorResponse } from '@angular/common/http';
import { ActivatedRoute, Router } from '@angular/router';
import { CommonService } from 'src/app/services/common.service';
import { EncryptionService } from 'src/app/services/encryption.service';
import { AuthService, LoginResponse } from 'src/app/services/auth.service';
import Swal from 'sweetalert2';

@Component({
  selector: 'app-login',
  templateUrl: './login.component.html',
  styleUrls: ['./login.component.scss'], // Make sure this matches your actual file name (.sass or .scss)
})
export class LoginComponent implements OnInit {
  // <--- Added implements OnInit here

  loginData = {
    username: '',
    password: '',
    captchaInput: '',
  };

  generatedCaptcha: string = '';
  captchaError: boolean = false;

  constructor(
    private router: Router,
    private CS: CommonService,
    private en: EncryptionService,
    private auth: AuthService,
    private route: ActivatedRoute
  ) {}

  // This runs automatically when the component loads
  ngOnInit(): void {
    this.generateCaptcha();
    if (this.route.snapshot.queryParamMap.get('reason') === 'expired') {
      Swal.fire({ icon: 'info', title: 'Session ended', text: 'Your session expired. Please log in again.' });
    }
  }

  private loginFailed(message?: string, title = 'Login Failed'): void {
    Swal.fire({ icon: 'error', title, text: message || 'Invalid username or password' });
  }

  // Generate a random 6-character string
  generateCaptcha() {
    const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // No confusing chars like I, 1, 0, O
    let result = '';
    for (let i = 0; i < 6; i++) {
      result += chars.charAt(Math.floor(Math.random() * chars.length));
    }
    this.generatedCaptcha = result;
  }

  onLogin() {
    this.captchaError = false;
    // 1. Check Captcha
    if (this.loginData.username == '') {
      Swal.fire({
        icon: 'warning',
        title: 'Username Required',
        text: 'Please enter your username',
        showConfirmButton: true,
      });
    } else if (this.loginData.password == '') {
      Swal.fire({
        icon: 'warning',
        title: 'Password Required',
        text: 'Please enter your password',
        showConfirmButton: true,
      });
    } else if (this.loginData.captchaInput !== this.generatedCaptcha) {
      this.generateCaptcha();
      this.captchaError = true;
      Swal.fire({
        icon: 'error',
        title: 'Invalid Captcha',
        text: 'Please enter the correct captcha',
        showConfirmButton: true,
      });
    } else {
      let param = {
        userid: this.loginData.username,
        password: this.loginData.password,
      };
      this.CS.registerPlayer(param).subscribe({
        next: (res: LoginResponse) => {
          if (res.status && res.token) {
            this.auth.saveSession(res); // JWT + legacy encrypted id/username/roll
            Swal.fire({
              icon: 'success',
              title: 'Login Successful',
              text: 'Redirecting to dashboard...',
              timer: 1500,
              showConfirmButton: false,
            }).then(() => {
              window.location.href = 'dashboard';
            });
          } else {
            this.loginFailed(res.message);
          }
        },
        error: (err: HttpErrorResponse) => {
          this.generateCaptcha();
          this.loginData.captchaInput = '';
          this.loginFailed(
            err.status === 0 ? 'Cannot reach the server. Is XAMPP running?' : err.error?.message,
            err.status === 429 ? 'Too Many Attempts' : undefined,
          );
        },
      });
    }
  }
}
