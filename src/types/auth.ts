export type EmailActionMode = 'resetPassword' | 'recoverEmail' | 'verifyEmail' | null;

export interface EmailActionState {
  status: 'loading' | 'success' | 'error' | 'resetPassword';
  mode: EmailActionMode;
  message: string;
}
